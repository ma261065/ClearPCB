import assert from 'node:assert/strict';
import { openPcb, clickWorld, screenPoint, waitForPage, viewportSettled } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'track-cross-layer-node-drop-inserts-via-and-undoes',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            app.designSettings.update({ viaDiameter: 0.8, viaDrill: 0.4 });
            app.history.execute(new AddTrackCommand(app, new Track({ id: 'top-source', net: 'SIGNAL',
                points: [{ x: 40, y: -40 }, { x: 40, y: -50 }], layer: 'top-copper' })));
            app.history.execute(new AddTrackCommand(app, new Track({ id: 'bottom-target', net: 'SIGNAL',
                points: [{ x: 60, y: -20 }, { x: 70, y: -20 }], layer: 'bottom-copper' })));
        });
        const before = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry());
        await page.locator('#pcbToolSelect').click();
        await clickWorld(page, 'pcb', 40, -45);
        const start = await screenPoint(page, 'pcb', 40, -40);
        const end = await screenPoint(page, 'pcb', 60, -20);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(end.x + 3, end.y + 2, { steps: 8 });
        await waitForPage(page, async () => {
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            return getVertexDrag(window.bootstrap.pcbApp)?.snapTargetNode?.track.id === 'bottom-target';
        });
        assert.equal(await page.locator('.track-snap-highlight').getAttribute('fill'), '#ffff00');
        assert.deepEqual(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry()), before,
            'Neither graph nor Via is committed while hovering');
        await page.mouse.up();
        await waitForPage(page, () => window.bootstrap.pcbApp.pcbDocument.vias.length === 1);
        const after = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry());
        const data = await page.evaluate(() => {
            const { tracks, vias } = window.bootstrap.pcbApp.pcbDocument;
            return { via: { x: vias[0].x, y: vias[0].y, net: vias[0].net,
                diameter: vias[0].diameter, drill: vias[0].drill },
                tracks: tracks.map(track => ({ id: track.id, nodes: track.nodes.size, layer: track.layer })) };
        });
        assert.deepEqual(data.via, { x: 60, y: -20, net: 'SIGNAL', diameter: 0.8, drill: 0.4 });
        assert.deepEqual(data.tracks, [
            { id: 'top-source', nodes: 2, layer: 'top-copper' },
            { id: 'bottom-target', nodes: 2, layer: 'bottom-copper' },
        ]);
        await page.keyboard.press('Control+z');
        assert.deepEqual(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry()), before);
        await page.keyboard.press('Control+y');
        assert.deepEqual(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry()), after);
    },
}, {
    name: 'track-draw-from-pin19-to-bottom-node-inserts-via',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            app.designSettings.update({ viaDiameter: 0.8, viaDrill: 0.4 });
            app.placements.set('U1', { x: 30, y: -20, side: 'top', rotation: 0,
                pads: new Map([['19', { x: 30, y: -20, number: '19' }]]),
                padOffsets: [{ padId: '19', number: '19', dx: 0, dy: 0,
                    width: 2, height: 1, shape: 'rect', layer: 'top' }] });
            app.netlist = [{ net: 'Net0002', pins: [{ componentId: 'U1', pinNumber: '19' }] }];
            const pad = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            for (const [key, value] of Object.entries({ x: 29, y: -20.5, width: 2, height: 1,
                fill: '#e74c3c', 'data-pad': '19', 'data-component-id': 'U1' })) pad.setAttribute(key, String(value));
            app.getLayerGroup('top-copper').appendChild(pad);
            app.history.execute(new AddTrackCommand(app, new Track({ id: 'blue-node', net: 'Net0002',
                layer: 'bottom-copper', points: [{ x: 60, y: -20 }, { x: 75, y: -20 }, { x: 75, y: -35 }] })));
        });
        const before = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry());
        await page.locator('#pcbToolTrack').click();
        await clickWorld(page, 'pcb', 30, -20);
        await waitForPage(page, async () => {
            const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
            return getTrackDraw(window.bootstrap.pcbApp)?.startPad?.pinNumber === '19';
        });
        const target = await screenPoint(page, 'pcb', 60, -20);
        await page.mouse.move(target.x + 2, target.y, { steps: 8 });
        await page.locator('.track-snap-highlight').waitFor();
        const snapshot = await page.evaluate(async () => {
            const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
            const app = window.bootstrap.pcbApp;
            return { layer: getTrackDraw(app).currentLayer, viaCount: app.pcbDocument.vias.length,
                target: getTrackDraw(app).snap.trackNode.track.id };
        });
        assert.deepEqual(snapshot, { layer: 'top-copper', viaCount: 0, target: 'blue-node' });
        await page.mouse.click(target.x + 2, target.y);
        await waitForPage(page, async () => {
            const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
            const app = window.bootstrap.pcbApp;
            return getTrackDraw(app) === null && app.pcbDocument.vias.length === 1;
        });
        const after = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry());
        const connection = await page.evaluate(async () => {
            const { collectBondedCopper } = await import('/src/pcb/modules/track-connections.js');
            const { runDRC } = await import('/src/pcb/modules/drc.js');
            const app = window.bootstrap.pcbApp;
            const drawn = app.pcbDocument.tracks.find(track => track.id !== 'blue-node');
            const via = app.pcbDocument.vias[0];
            return { layers: app.pcbDocument.tracks.map(track => track.layer),
                via: { x: via.x, y: via.y, diameter: via.diameter, drill: via.drill, net: via.net },
                bonded: [...collectBondedCopper(app, { track: drawn }).tracks].some(track => track.id === 'blue-node'),
                violations: runDRC(app, app.getRoutingParams()).violations };
        });
        assert.deepEqual(connection.layers, ['bottom-copper', 'top-copper']);
        assert.deepEqual(connection.via, { x: 60, y: -20, diameter: 0.8, drill: 0.4, net: 'Net0002' });
        assert.equal(connection.bonded, true, 'New red track really connects to the blue track through the Via');
        assert.deepEqual(connection.violations, [], 'Drawn transition Via passes current DRC rules');
        await page.keyboard.press('Control+z');
        assert.deepEqual(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry()), before);
        await page.keyboard.press('Control+y');
        assert.deepEqual(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.captureGeometry()), after);
    },
}, {
    name: 'track-node-repeated-pin-pull-aways-temporarily-disable-snapping',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(() => {
            const view = window.bootstrap.pcbApp.viewport;
            view.zoomToLevel(view.zoomScales.findIndex(scale => scale >= 20));
            view.gridVisible = false;
        });
        await viewportSettled(page);
        const points = await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp, view = app.viewport;
            const rect = view.svg.getBoundingClientRect();
            const pin = view.screenToWorld({ x: rect.width / 2, y: rect.height / 2 });
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            const start = { x: pin.x - 6, y: pin.y - 3 };
            const fixed = { x: pin.x - 12, y: pin.y - 6 };
            app.placements.set('pull-away-pin', { x: pin.x, y: pin.y, side: 'top', rotation: 0,
                pads: new Map([['1', { ...pin, number: '1' }]]),
                padOffsets: [{ padId: '1', number: '1', dx: 0, dy: 0,
                    width: 2, height: 2, shape: 'rect', layer: 'top' }] });
            app.netlist = [{ net: 'SIGNAL', pins: [{ componentId: 'pull-away-pin', pinNumber: '1' }] }];
            app.history.execute(new AddTrackCommand(app, new Track({ id: 'pull-away-track', net: 'SIGNAL',
                points: [fixed, start] })));
            return { pin, start, middle: { x: (fixed.x + start.x) / 2, y: (fixed.y + start.y) / 2 },
                inside: { x: pin.x + 0.3, y: pin.y + 0.35 },
                outside: { x: pin.x + 1.1, y: pin.y + 0.35 } };
        });
        await page.locator('#pcbToolSelect').click();
        await clickWorld(page, 'pcb', points.middle.x, points.middle.y);
        const start = await screenPoint(page, 'pcb', points.start.x, points.start.y);
        const inside = await screenPoint(page, 'pcb', points.inside.x, points.inside.y);
        const outside = await screenPoint(page, 'pcb', points.outside.x, points.outside.y);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        for (let index = 0; index < 3; index++) {
            await page.mouse.move(inside.x, inside.y);
            await waitForPage(page, async () => {
                const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
                return getVertexDrag(window.bootstrap.pcbApp)?.pinSnapTarget?.componentId === 'pull-away-pin';
            });
            await page.mouse.move(outside.x, outside.y);
        }
        await waitForPage(page, async () => {
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            return getVertexDrag(window.bootstrap.pcbApp)?.pinSnappingDisabled;
        });
        assert.equal(await page.locator('#pcbStatusMessage').textContent(),
            'Tip: Pin snapping temporarily disabled after multiple pull-aways');
        await page.mouse.move(inside.x, inside.y);
        const preview = await page.evaluate(async () => {
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            const drag = getVertexDrag(window.bootstrap.pcbApp);
            return drag.track.nodes.get(drag.nodes[0].nodeId);
        });
        assert.ok(Math.hypot(preview.x - points.inside.x, preview.y - points.inside.y) < 0.05,
            'The dragged node can be placed inside the pin without snapping to its centre');
        await page.mouse.up();
        assert.notEqual(await page.locator('#pcbStatusMessage').textContent(),
            'Tip: Pin snapping temporarily disabled after multiple pull-aways');
        const placed = await page.evaluate(() => [...window.bootstrap.pcbApp.tracks
            .find(track => track.id === 'pull-away-track').nodes.values()].at(-1));
        assert.ok(Math.hypot(placed.x - points.inside.x, placed.y - points.inside.y) < 0.05,
            'The unsnapped position is committed on release');
        await page.mouse.move(inside.x, inside.y);
        await page.mouse.down();
        await page.mouse.move(outside.x, outside.y);
        await page.mouse.move(inside.x, inside.y);
        await waitForPage(page, async () => {
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            return getVertexDrag(window.bootstrap.pcbApp)?.pinSnapTarget?.componentId === 'pull-away-pin';
        });
        await page.mouse.up();
    },
}];
