import assert from 'node:assert/strict';
import { openPcb, viewportSettled } from './helpers/editor-helpers.mjs';

function changedPixels(page, first, second, hole = null) {
    return page.evaluate(async ([before, after, hole]) => {
        const images = await Promise.all([before, after].map(bytes =>
            createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))));
        const arrays = images.map(image => {
            const canvas = new OffscreenCanvas(image.width, image.height);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height).data;
        });
        const { width, height } = images[0];
        images.forEach(image => image.close());
        if (hole) {
            // Composited SVG and settled SVG can antialias differently. Compare copper
            // coverage within one device pixel, not the grid or edge intensities.
            const masks = arrays.map(bytes => Uint8Array.from({ length: width * height }, (_, i) => {
                const r = bytes[i * 4], g = bytes[i * 4 + 1], b = bytes[i * 4 + 2];
                return r - g > 32 && r - b > 32 ? 1 : b - r > 32 && b - g > 32 ? 2 : 0;
            }));
            const matches = (mask, x, y, colour) => {
                for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                    const xx = x + dx, yy = y + dy;
                    if (xx >= 0 && xx < width && yy >= 0 && yy < height
                        && mask[yy * width + xx] === colour) return true;
                }
                return false;
            };
            const scale = width / window.innerWidth;
            const cx = hole.x * scale, cy = hole.y * scale, radius = (hole.radius - 2) * scale;
            const holeCopper = [0, 0];
            let changed = 0, holePixels = 0;
            for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
                const i = y * width + x;
                if (masks[0][i] !== masks[1][i]
                    && (masks[0][i] && !matches(masks[1], x, y, masks[0][i])
                        || masks[1][i] && !matches(masks[0], x, y, masks[1][i]))) changed++;
                if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < radius ** 2) {
                    holePixels++;
                    for (let index = 0; index < masks.length; index++) {
                        if (masks[index][i]) holeCopper[index]++;
                    }
                }
            }
            return { changed, total: width * height, holeCopper, holePixels };
        }
        let changed = 0;
        for (let i = 0; i < arrays[0].length; i += 4) {
            if ([0, 1, 2].some(c => Math.abs(arrays[0][i + c] - arrays[1][i + c]) > 8)) changed++;
        }
        return { changed, total: arrays[0].length / 4 };
    }, [[...first], [...second], hole]);
}

const copperPanScenario = {
    name: 'PCB pan reuses copper clips while retaining board holes',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { PcbDocument } = await import('/src/core/PcbDocument.js');
            const { Track } = await import('/src/shapes/track.js');
            const { rectangleBoardOutline } = await import('/src/shared/pcb/board-outline.js');
            const model = new PcbDocument();
            model.setBoardOutline(rectangleBoardOutline(100, 80));
            model.boardShapes.push({ id: 'hole', kind: 'circle', layer: 'hole',
                x: 40, y: -40, radius: 3, filled: true });
            for (let i = 0; i < 600; i++) {
                const y = -5 - (i % 60);
                model.tracks.push(new Track({ net: i % 10 === 0 ? 'GND' : '', layer: i % 2 ? 'top-copper' : 'bottom-copper', width: 0.4,
                    points: [{ x: 5, y }, { x: 95, y }] }));
            }
            const project = window.bootstrap.project;
            const data = project.serialize();
            data.pcb = model.serializeSection();
            await project.load(data);
            const { syncFromSchematic } = await import('/src/pcb/modules/schematic-sync.js');
            syncFromSchematic(window.bootstrap.pcbApp);
            window.bootstrap.pcbApp.fitToContent();
            // The hole's foreground drawing must not conceal a broken copper clip.
            window.bootstrap.pcbApp.getLayerGroup('hole').setAttribute('visibility', 'hidden');
        });
        await viewportSettled(page, 'pcb');
        const start = await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            const svg = app.viewport.svg;
            const defs = svg.querySelector('[data-pcb-defs]');
            const paths = ['top', 'bottom'].map(side => defs.querySelector(`#pcb-copper-cut-${side} path`));
            if (paths.some(path => !path)) throw new Error('Expected copper hole clips');
            window.pcbPanProbe = { paths, mutations: 0 };
            window.pcbPanObserver = new MutationObserver(records => {
                window.pcbPanProbe.mutations += records.filter(record =>
                    record.target.closest('[id^="pcb-copper-cut-"]')
                    || [...record.addedNodes, ...record.removedNodes].some(node => node.id?.startsWith('pcb-copper-cut-'))).length;
            });
            window.pcbPanObserver.observe(defs, { subtree: true, attributes: true, childList: true });
            const rect = svg.getBoundingClientRect();
            return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, viewBox: svg.getAttribute('viewBox') };
        });
        await page.mouse.move(start.x, start.y);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(start.x + 160, start.y + 80, { steps: 30 });
        await viewportSettled(page, 'pcb');
        const during = await page.evaluate(() => {
            const v = window.bootstrap.pcbApp.viewport;
            const centre = v.worldToScreen({ x: 40, y: -40 });
            const rect = v.container.getBoundingClientRect();
            return { viewBox: v.svg.getAttribute('viewBox'), transform: v.panWrapper.style.transform,
                hole: { x: rect.left + centre.x, y: rect.top + centre.y, radius: 3 * v.scale } };
        });
        assert.equal(during.viewBox, start.viewBox, 'Pan translates artwork without changing the SVG viewBox');
        assert.match(during.transform, /^translate3d\(160px, 80px, 0px\)$/, 'Artwork follows the wrapper');
        const beforeRelease = await page.screenshot();
        await page.mouse.up({ button: 'right' });
        await viewportSettled(page, 'pcb');
        const afterRelease = await page.screenshot();
        const pixels = await changedPixels(page, beforeRelease, afterRelease, during.hole);
        assert.ok(pixels.holePixels > 0, 'The hole interior is included in the visual check');
        assert.deepEqual(pixels.holeCopper, [0, 0], 'The hole contains no copper during or after panning');
        assert.ok(pixels.changed / pixels.total < 0.005,
            `Translated copper coverage matches settled rendering: ${JSON.stringify(pixels)}`);
        const result = await page.evaluate(() => {
            const svg = window.bootstrap.pcbApp.viewport.svg;
            const probe = window.pcbPanProbe;
            window.pcbPanObserver.disconnect();
            return {
                viewBox: svg.getAttribute('viewBox'), mutations: probe.mutations,
                reused: probe.paths.every(path => path.isConnected),
                holes: probe.paths.every(path => (path.getAttribute('d').match(/ M /g) || []).length > 0),
                transform: window.bootstrap.pcbApp.viewport.panWrapper.style.transform,
            };
        });
        assert.notEqual(result.viewBox, start.viewBox, 'Real right-button dragging pans the editable board');
        assert.equal(result.mutations, 0, 'Ordinary pan must not rewrite copper clip definitions');
        assert.ok(result.reused && result.holes, 'Both original hole clips remain attached');
        assert.equal(result.transform, 'none', 'Release removes the compositing transform');
        console.log(`  PCB pan: ${result.mutations} copper-definition mutations over 30 pointer steps`);
        await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            app.fitToContent();
            app.viewport.zoomToLevel(app.viewport.zoomPercents.indexOf(500));
        });
        await viewportSettled(page, 'pcb');
        const culled = await page.evaluate(() => ({
            labels: document.querySelectorAll('.pcb-track-label.culled').length,
            runs: document.querySelectorAll('.pcb-track.culled').length,
        }));
        assert.ok(culled.labels > 0 && culled.runs > 0, 'Off-screen labels and track runs are skipped even on boards without placements');
        const withCulling = await page.screenshot();
        await page.evaluate(async () => {
            const { updateTrackViewportCulling } = await import('/src/pcb/modules/track-render.js');
            const app = window.bootstrap.pcbApp;
            updateTrackViewportCulling(app.tracks, app.vias, null);
        });
        const cullingPixels = await changedPixels(page, withCulling, await page.screenshot());
        assert.equal(cullingPixels.changed, 0,
            `Culling does not change visible artwork at 500%: ${JSON.stringify(cullingPixels)}`);
        const exported = await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { updatePcbCulling } = await import('/src/pcb/modules/component-selection.js');
            const { clonePcbViewportForExport } = await import('/src/pcb/modules/pcb-export.js');
            updatePcbCulling(app);
            const { svgNode } = clonePcbViewportForExport(app);
            return { tracks: svgNode.querySelectorAll('.pcb-track').length,
                culled: svgNode.querySelectorAll('.culled').length,
                hiddenTracks: svgNode.querySelectorAll('.pcb-track[display="none"]').length,
                restored: app.viewport.svg.querySelectorAll('.pcb-track-label.culled').length };
        });
        assert.equal(exported.tracks, 600, 'Export includes every track, including off-screen runs');
        assert.equal(exported.culled, 0, 'Export never carries viewport culling');
        assert.equal(exported.hiddenTracks, 0, 'Computed export styles cannot bake off-screen visibility into tracks');
        assert.ok(exported.restored > 0, 'Live viewport culling is reapplied after export');
        const panel = await page.evaluate(async () => {
            const { createPanelArtworkRaster } = await import('/src/pcb/modules/panelization-raster.js');
            const app = window.bootstrap.pcbApp;
            const target = document.createElementNS('http://www.w3.org/2000/svg', 'image');
            const createUrl = URL.createObjectURL;
            let source;
            URL.createObjectURL = blob => {
                if (blob.type === 'image/svg+xml') source = blob.text();
                return createUrl.call(URL, blob);
            };
            const dispose = createPanelArtworkRaster(app, [['top-copper', app.getLayerGroup('top-copper')]], target,
                { x: 0, y: -80, w: 100, h: 80, points: [{ x: 0, y: 0 }, { x: 100, y: 0 },
                    { x: 100, y: -80 }, { x: 0, y: -80 }] });
            try {
                await new Promise((resolve, reject) => {
                    const timer = setTimeout(() => { observer.disconnect(); reject(new Error('Panel raster did not finish')); }, 10000);
                    const observer = new MutationObserver(() => {
                        clearTimeout(timer); observer.disconnect(); resolve();
                    });
                    observer.observe(target, { attributes: true, attributeFilter: ['href'] });
                });
                const svg = new DOMParser().parseFromString(await source, 'image/svg+xml');
                return { tracks: svg.querySelectorAll('.pcb-track').length,
                    hidden: svg.querySelectorAll('.pcb-track[display="none"], .pcb-track.culled').length };
            } finally {
                dispose();
                URL.createObjectURL = createUrl;
            }
        });
        assert.equal(panel.tracks, 300, 'Panel raster includes all top-side runs, not just visible ones');
        assert.equal(panel.hidden, 0, 'Panel artwork does not bake viewport culling into its bitmap');
    },
};

export const scenarios = [copperPanScenario, {
    name: 'PCB copper pan retains holes at fractional display scaling',
    async run(page, url) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1400, height: 900, deviceScaleFactor: 1.25, mobile: false,
        });
        await copperPanScenario.run(page, url);
    },
}, {
    name: 'pad-and-via-ghosts-follow-right-drag-pan',
    async run(page, url) {
        await openPcb(page, url);
        for (const { button, selector } of [
            { button: '#pcbToolPad', selector: '.pcb-pad-preview' },
            { button: '#pcbToolVia', selector: '.pcb-via-preview' },
        ]) {
            await page.locator(button).evaluate(node => node.click());
            const canvas = await page.evaluate(() => {
                const rect = window.bootstrap.pcbApp.viewport.svg.getBoundingClientRect();
                return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
            });
            const start = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 };
            await page.mouse.move(start.x, start.y);
            await page.waitForFunction(previewSelector => document.querySelector(previewSelector), selector);
            const before = await page.locator(selector).boundingBox();
            assert.ok(before, `${selector} is visible before panning`);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(start.x + 120, start.y + 60, { steps: 8 });
            const during = await page.locator(selector).boundingBox();
            assert.ok(during, `${selector} remains visible while panning`);
            assert.ok(Math.abs((during.x - before.x) - 120) < 2,
                `${selector} follows horizontal right-drag movement`);
            assert.ok(Math.abs((during.y - before.y) - 60) < 2,
                `${selector} follows vertical right-drag movement`);
            assert.equal(await page.locator(selector).evaluate(node =>
                node.parentElement === window.bootstrap.pcbApp.viewport.interactionLayer), true,
            `${selector} uses the pan-translated interaction layer`);
            await page.mouse.up({ button: 'right' });
            await viewportSettled(page, 'pcb');
        }
    },
}];
