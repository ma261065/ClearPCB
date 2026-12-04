import assert from 'node:assert/strict';
import { openPcb, clickWorld, screenPoint, viewportSettled, waitForPage } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'track-segment-joins-show-yellow-targets-and-undo',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            const track = new Track({ net: 'SIGNAL', width: 0.4,
                points: [{ x: 20, y: -20 }, { x: 60, y: -20 }] });
            app.history.execute(new AddTrackCommand(app, track));
        });
        await viewportSettled(page);
        await page.locator('#pcbToolTrack').click();
        await clickWorld(page, 'pcb', 40, -40);
        const end = await screenPoint(page, 'pcb', 40, -20);
        await page.mouse.move(end.x, end.y, { steps: 6 });
        await page.waitForFunction(() => document.querySelector('.track-snap-highlight'));
        assert.equal(await page.locator('.track-snap-highlight').getAttribute('fill'), '#ffff00');
        await page.mouse.click(end.x, end.y);
        await page.waitForFunction(() => {
            const tracks = window.bootstrap.pcbApp.tracks;
            return tracks.length === 1 && [...tracks[0].nodes.keys()].some(id => tracks[0].degree(id) === 3);
        });
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.tracks[0].net), 'SIGNAL');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Control+z');
        await page.waitForFunction(() => window.bootstrap.pcbApp.tracks[0].nodes.size === 2);

        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            app.history.execute(new AddTrackCommand(app, new Track({
                points: [{ x: 40, y: -40 }, { x: 40, y: -50 }] })));
        });
        await page.locator('#pcbToolSelect').click();
        await clickWorld(page, 'pcb', 40, -45);
        const start = await screenPoint(page, 'pcb', 40, -40);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(end.x, end.y, { steps: 8 });
        await page.waitForFunction(() => document.querySelector('.track-snap-highlight'));
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.tracks.length), 2,
            'the target remains canonical until release');
        await page.mouse.up();
        await page.waitForFunction(() => window.bootstrap.pcbApp.tracks.length === 1);
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.tracks[0].net), 'SIGNAL');
        await page.keyboard.press('Control+z');
        await page.waitForFunction(() => window.bootstrap.pcbApp.tracks.length === 2);
        assert.deepEqual(await page.evaluate(() => window.bootstrap.pcbApp.tracks.map(track => track.nodes.size)), [2, 2]);
        await page.keyboard.press('Control+y');
        await page.waitForFunction(() => window.bootstrap.pcbApp.tracks.length === 1);
    },
}, ...[0, 1, 0.5].map(slope => ({
    name: `track-node-straight-continuation-keeps-grid-and-perpendicular-alignment-slope-${slope}`,
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(() => {
            const view = window.bootstrap.pcbApp.viewport;
            view.zoomToLevel(view.zoomScales.findIndex(scale => scale >= 100));
            view.gridSize = 0.127;
            view.gridVisible = true;
        });
        await viewportSettled(page);
        const points = await page.evaluate(async slope => {
            const app = window.bootstrap.pcbApp, view = app.viewport;
            const rect = view.svg.getBoundingClientRect();
            const center = view.screenToWorld({ x: rect.width / 2, y: rect.height / 2 });
            const origin = { x: Math.round(center.x / 0.127) * 0.127, y: Math.round(center.y / 0.127) * 0.127 };
            const point = (x, y) => ({ x: origin.x + x, y: origin.y + y + slope * x });
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            const start = point(1.756, 0), fixed = point(2.058, 3.264);
            app.history.execute(new AddTrackCommand(app, new Track({ id: 'grid-continuation',
                points: [fixed, start, point(2.668, 0), point(3.442, 0)] })));
            return { start, middle: point(2.212, 0), grid: point(1.79, 0.02),
                expectedGrid: point(1.778, 0), aligned: point(2.03, 0.02),
                expectedAligned: point(2.058, 0) };
        }, slope);
        await page.locator('#pcbToolSelect').click();
        await clickWorld(page, 'pcb', points.middle.x, points.middle.y);
        const start = await screenPoint(page, 'pcb', points.start.x, points.start.y);
        const grid = await screenPoint(page, 'pcb', points.grid.x, points.grid.y);
        const aligned = await screenPoint(page, 'pcb', points.aligned.x, points.aligned.y);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(grid.x, grid.y);
        const preview = () => page.evaluate(async () => {
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            const { getAxisGlowState } = await import('/src/shapes/axis-glow.js');
            const app = window.bootstrap.pcbApp, drag = getVertexDrag(app);
            if (!drag) return null;
            return { point: { ...drag.track.nodes.get(drag.nodes[0].nodeId) },
                axes: getAxisGlowState(app).resolved.map(({ segment }) => segment.axisKind) };
        });
        await waitForPage(page, async () => {
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            return !!getVertexDrag(window.bootstrap.pcbApp)?.preview;
        });
        const gridResult = await preview();
        assert.ok(Math.hypot(gridResult.point.x - points.expectedGrid.x, gridResult.point.y - points.expectedGrid.y) < 1e-6,
            `The grid remains effective along the straightened continuation: ${JSON.stringify(gridResult.point)} vs ${JSON.stringify(points.expectedGrid)}`);
        await page.mouse.move(aligned.x, aligned.y);
        const alignedResult = await preview();
        assert.ok(Math.hypot(alignedResult.point.x - points.expectedAligned.x, alignedResult.point.y - points.expectedAligned.y) < 1e-6);
        assert.ok(alignedResult.axes.includes('v'), 'The vertical segment highlights');
        if (slope !== 0.5) {
            assert.ok(alignedResult.axes.includes(slope === 0 ? 'h' : 'd'),
                'The aligned continuation also highlights');
        }
        await page.mouse.up();
    },
}))];
