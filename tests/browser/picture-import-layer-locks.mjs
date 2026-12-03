import assert from 'node:assert/strict';
import { openPcb, screenPoint, viewCentre, viewportSettled } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'picture-import-layers-show-grey-lock-markers',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { PCB_LAYERS } = await import('/src/pcb/modules/layers.js');
            const { showPictureImport } = await import('/src/pcb/modules/picture-import.js');
            for (const layer of PCB_LAYERS) { layer.locked = false; layer.visible = true; }
            PCB_LAYERS.find(layer => layer.id === 'top-silk').locked = true;
            PCB_LAYERS.find(layer => layer.id === 'bottom-copper').locked = true;
            PCB_LAYERS.find(layer => layer.id === 'bottom-silk').visible = false;
            showPictureImport(window.bootstrap.pcbApp);
        });
        const image = await page.evaluate(() => {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 4;
            const context = canvas.getContext('2d');
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, 4, 4);
            return canvas.toDataURL().split(',')[1];
        });
        await page.locator('#pcb-picture-import input[name="file"]').setInputFiles({
            name: 'layer-colour-probe.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
        });
        await page.waitForFunction(() => document.querySelector('#pcb-picture-import .picture-error')
            .textContent.includes('Choose an unlocked, visible layer.'));
        const artwork = page.locator('#pcb-picture-import [data-preview="artwork"]');
        assert.equal(await artwork.getAttribute('data-preview-state'), 'error');
        assert.match(await artwork.getAttribute('aria-label'), /preview unavailable/i);
        await artwork.hover();
        assert.equal(await page.locator('#pcb-picture-import .picture-full-preview').isHidden(), true,
            'Invalid artwork cannot open a stale magnified preview');
        const select = page.locator('#pcb-picture-import select[name="layer"]');
        const locked = select.locator('option[value="bottom-copper"]');
        assert.equal(await locked.textContent(), 'Bottom Copper \u{1F512}\uFE0E');
        assert.equal(await locked.evaluate(option => option.disabled), true, 'Locked destination is disabled');
        const hidden = select.locator('option[value="bottom-silk"]');
        assert.equal(await hidden.evaluate(option => option.disabled), true, 'Hidden destinations remain unavailable');
        assert.equal(await hidden.textContent(), 'Bottom Silk', 'Hidden-only layers are not marked as locked');
        assert.equal(await select.locator('option[value="top-silk"]').evaluate(option => option.disabled), true);
        assert.equal(await select.inputValue(), 'top-silk', 'The existing import default is unchanged');
        for (const theme of ['dark', 'light']) {
            await page.evaluate(async theme => (await import('/src/shared/ui/theme.js')).applyTheme(theme), theme);
            const colors = await locked.evaluate(option => {
                const probe = document.createElement('span');
                probe.style.color = 'var(--text-muted)';
                document.body.appendChild(probe);
                const expected = getComputedStyle(probe).color;
                probe.remove();
                return { actual: getComputedStyle(option).color, expected };
            });
            assert.equal(colors.actual, colors.expected, `${theme}: locked option uses the grey disabled color`);
            const selected = await select.evaluate(control => {
                const option = control.selectedOptions[0];
                return { color: getComputedStyle(control).color, textColor: getComputedStyle(control).webkitTextFillColor,
                    enabled: !control.disabled, disabledOption: option.disabled };
            });
            assert.equal(selected.color, colors.expected, `${theme}: closed dropdown shows the locked selection in grey`);
            assert.equal(selected.textColor, colors.expected);
            assert.equal(selected.enabled, true, 'Dropdown stays usable to choose an unlocked layer');
            assert.equal(selected.disabledOption, true);
        }
        await select.selectOption('top-document');
        await page.waitForFunction(() => !document.querySelector('#pcb-picture-import .app-modal-ok').disabled);
        assert.equal(await artwork.getAttribute('data-preview-state'), 'ready',
            'Choosing a valid layer restores the artwork preview');
        const conversion = page.locator('#pcb-picture-import select[name="conversion"]');
        assert.deepEqual(await conversion.locator('option').evaluateAll(options => options.map(option => option.value)),
            ['pixels', 'trace', 'halftone']);
        await conversion.selectOption('trace');
        await page.waitForFunction(() => document.querySelector('#pcb-picture-import .picture-summary').textContent.includes('Contours:'));
        assert.equal(await page.locator('#pcb-picture-import .app-modal-ok').isDisabled(), false);
        assert.equal(await page.locator('#pcb-picture-import input[name="simplify"]').isVisible(), true);
        await conversion.selectOption('pixels');
        await page.waitForFunction(() => document.querySelector('#pcb-picture-import .picture-summary').textContent.includes('Rectangles:'));
        const available = await select.evaluate(control => ({
            color: getComputedStyle(control).color,
            optionColor: getComputedStyle(control.selectedOptions[0]).color,
            textColor: getComputedStyle(control.selectedOptions[0]).webkitTextFillColor,
        }));
        assert.equal(available.color, available.optionColor, 'Choosing an unlocked layer restores normal display colour');
        assert.equal(available.textColor, available.optionColor, 'Available list entries do not inherit grey selected text');
        await page.evaluate(async () => {
            const { setPcbLayerLocked } = await import('/src/pcb/modules/layers.js');
            setPcbLayerLocked(window.bootstrap.pcbApp, 'top-document', true);
        });
        assert.match(await select.locator('option[value="top-document"]').textContent(), /🔒/);
        assert.equal(await select.locator('option[value="top-document"]').evaluate(option => option.disabled), true,
            'Live layer locks update the image dialog');
        await page.evaluate(async () => {
            const { setPcbLayerLocked } = await import('/src/pcb/modules/layers.js');
            const app = window.bootstrap.pcbApp;
            setPcbLayerLocked(app, 'top-document', false);
            setPcbLayerLocked(app, 'bottom-silk', true);
            setPcbLayerLocked(app, 'bottom-silk', false);
        });
        assert.equal(await select.locator('option[value="bottom-silk"]').evaluate(option => option.disabled), true,
            'Unlocking a hidden image destination does not make it selectable');
        await page.evaluate(async () => {
            const { setPcbLayerVisible } = await import('/src/pcb/modules/layers.js');
            setPcbLayerVisible(window.bootstrap.pcbApp, 'bottom-silk', true);
        });
        assert.equal(await select.locator('option[value="bottom-silk"]').evaluate(option => option.disabled), false,
            'Showing a now-unlocked image destination makes it selectable');
        await page.locator('#pcb-picture-import [data-cancel]').click();
        assert.equal(await page.locator('#pcb-picture-import').count(), 0);
    },
}, {
    name: 'PCB bottom images stay behind top tracks pads and silk',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { pictureShape } = await import('/src/shared/pcb/picture-raster.js');
            const { renderBoardShape } = await import('/src/pcb/modules/board-shape-render.js');
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            const { placeFootprints } = await import('/src/pcb/modules/schematic-sync.js');
            const { PCB_LAYERS } = await import('/src/pcb/modules/layers.js');
            for (const layer of PCB_LAYERS) layer.visible = true;
            const pin = { number: '1', x: 0, y: 0, width: 2, height: 2, shape: 'rect',
                layer: 'top', drill: 0, mask: true, paste: false };
            const bounds = { x: -1, y: -1, width: 2, height: 2 };
            placeFootprints(app, new Map([['image-layer-pad', {
                ...centre, reference: 'U1', side: 'top', rotation: 0, mirror: false, refVisible: false,
                pads: new Map([['1', { ...centre }]]),
                padOffsets: [{ ...pin, padId: '1' }],
                geometry: { pads: [pin], outline: bounds, courtyard: bounds, silks: [] },
            }]]));
            app.history.execute(new AddTrackCommand(app, new Track({
                layer: 'top-copper', width: 2,
                points: [{ x: centre.x - 4, y: centre.y }, { x: centre.x - 2, y: centre.y }],
            })));
            const silk = { id: 'top-silk-probe', kind: 'circle', layer: 'top-silk', filled: true,
                x: centre.x + 3, y: centre.y, radius: 1, lineWidth: 0.1 };
            app.boardShapes.push(silk);
            renderBoardShape(app, silk);
            const image = { ...pictureShape({
                width: 4, height: 4, rectangles: [{ x: 0, y: 0, width: 4, height: 4 }],
            }, { widthMm: 12, layer: 'bottom-silk', center: centre }), id: 'bottom-image-probe' };
            app.boardShapes.push(image);
            renderBoardShape(app, image);
        }, centre);
        await page.mouse.move(0, 0);
        await viewportSettled(page, 'pcb');
        const points = await Promise.all([[-3, 0], [0.65, 0.65], [3, 0], [0, 3]]
            .map(([dx, dy]) => screenPoint(page, 'pcb', centre.x + dx, centre.y + dy)));
        for (const layer of ['bottom-silk', 'bottom-document', 'top-silk']) {
            const { colors, trackOpacity } = await page.evaluate(async layer => {
                const app = window.bootstrap.pcbApp;
                const { renderBoardShape } = await import('/src/pcb/modules/board-shape-render.js');
                const { PCB_LAYERS } = await import('/src/pcb/modules/layers.js');
                const image = app.boardShapes.find(shape => shape.id === 'bottom-image-probe');
                image.layer = layer;
                renderBoardShape(app, image);
                return {
                    colors: ['top-copper', 'top-silk', layer].map(id =>
                        PCB_LAYERS.find(item => item.id === id).color.match(/[\da-f]{2}/gi).map(hex => parseInt(hex, 16))),
                    trackOpacity: Number(getComputedStyle(app.getLayerGroup('top-copper')
                        .querySelector('.pcb-track')).strokeOpacity),
                };
            }, layer);
            const screenshot = await page.screenshot();
            const pixels = await page.evaluate(async ({ bytes, points }) => {
                const image = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }));
                const canvas = new OffscreenCanvas(image.width, image.height);
                const context = canvas.getContext('2d');
                context.drawImage(image, 0, 0);
                const scale = image.width / window.innerWidth;
                const pixels = points.map(point => [...context.getImageData(
                    Math.floor(point.x * scale), Math.floor(point.y * scale), 1, 1).data].slice(0, 3));
                image.close();
                return pixels;
            }, { bytes: [...screenshot], points });
            const [copper, silk, imageColor] = colors;
            const trackColor = copper.map((channel, i) =>
                Math.round(channel * trackOpacity + imageColor[i] * (1 - trackOpacity)));
            const expected = layer === 'top-silk'
                ? [imageColor, imageColor, imageColor, imageColor]
                : [trackColor, copper, silk, imageColor];
            for (const [index, label] of ['track', 'pad', 'silk', 'uncovered image'].entries()) {
                assert.ok(pixels[index].every((channel, i) => Math.abs(channel - expected[index][i]) <= 8),
                    `${layer}: ${label} has the correct visible color (${pixels[index]} vs ${expected[index]})`);
            }
        }
    },
}, {
    name: 'PCB image hover shows a one pixel frame at different zoom levels',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        const expected = await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { pictureShape } = await import('/src/shared/pcb/picture-raster.js');
            const { shapePathD } = await import('/src/shared/pcb/board-shape-geometry.js');
            const { renderBoardShape } = await import('/src/pcb/modules/board-shape-render.js');
            const { syncPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            const image = { ...pictureShape({ width: 3, height: 3,
                rectangles: [{ x: 1, y: 1, width: 1, height: 1 }] },
            { widthMm: 6, layer: 'top-silk', center: centre }), id: 'hover-frame-image' };
            app.boardShapes.push(image);
            renderBoardShape(app, image);
            syncPcbSelection(app);
            return shapePathD(image);
        }, centre);
        for (const zoom of [150, 1000]) {
            await page.evaluate(({ zoom, centre }) => {
                const v = window.bootstrap.pcbApp.viewport;
                v.zoomToLevel(v.zoomPercents.indexOf(zoom));
                v.viewBox.x = centre.x - v.viewBox.width / 2;
                v.viewBox.y = centre.y - v.viewBox.height / 2;
                v._updateViewBox();
                v._notifyViewChanged();
            }, { zoom, centre });
            await viewportSettled(page, 'pcb');
            const point = await screenPoint(page, 'pcb', centre.x + 2, centre.y + 2);
            await page.mouse.move(point.x, point.y);
            const outline = page.locator('.pcb-image-hover-outline');
            await outline.waitFor({ state: 'visible' });
            assert.equal(await outline.getAttribute('d'), expected, 'Hovering transparent margins shows the whole frame');
            assert.deepEqual(await outline.evaluate(el => ({
                width: getComputedStyle(el).strokeWidth, effect: getComputedStyle(el).vectorEffect,
            })), { width: '1px', effect: 'non-scaling-stroke' }, `${zoom}%: the frame stays one screen pixel`);
            const exported = await page.evaluate(async () => {
                const { clonePcbViewportForExport } = await import('/src/pcb/modules/pcb-export.js');
                return clonePcbViewportForExport(window.bootstrap.pcbApp).svgNode
                    .querySelectorAll('.pcb-image-hover-outline').length;
            });
            assert.equal(exported, 0, 'Hover frames do not leak into exported artwork');
            assert.equal(await outline.count(), 1, 'Export leaves the live outline untouched');
            const blank = await screenPoint(page, 'pcb', centre.x + 4, centre.y);
            await page.mouse.move(blank.x, blank.y);
            await outline.waitFor({ state: 'detached' });
        }
    },
}];
