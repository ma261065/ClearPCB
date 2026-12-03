import assert from 'node:assert/strict';
import { openPcb, screenPoint, viewCentre, waitForPage } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'pcb-track-click-over-fill-adds-waypoint',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { CopperFill } = await import('/src/shapes/copper-fill.js');
            const { setComputedFill } = await import('/src/pcb/modules/computed-fill-cache.js');
            const fill = new CopperFill({ id: 'click-track-fill', layer: 'top-copper', net: '' });
            setComputedFill(fill, [{
                outer: [
                    { x: centre.x - 20, y: centre.y - 20 },
                    { x: centre.x + 20, y: centre.y - 20 },
                    { x: centre.x + 20, y: centre.y + 20 },
                    { x: centre.x - 20, y: centre.y + 20 },
                ],
                holes: [],
            }]);
            app.boardShapes.push(fill);
        }, centre);
        await page.locator('#pcbToolTrack').click();
        for (const point of [
            { x: centre.x - 5, y: centre.y },
            { x: centre.x + 5, y: centre.y },
        ]) {
            const screen = await screenPoint(page, 'pcb', point.x, point.y);
            await page.mouse.move(screen.x, screen.y);
            await page.mouse.click(screen.x, screen.y);
        }
        const active = await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
            const draw = getTrackDraw(app);
            return { active: !!draw, points: draw?.points.length, tracks: app.tracks.length };
        });
        assert.deepEqual(active, { active: true, points: 2, tracks: 0 },
            'A single click over fill adds a waypoint and keeps click-to-draw active');
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.tracks.length), 1);
    },
}, {
    name: 'pcb-track-orientation-snaps-over-pours-on-both-layers',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { CopperFill } = await import('/src/shapes/copper-fill.js');
            const { setComputedFill } = await import('/src/pcb/modules/computed-fill-cache.js');
            app.viewport.gridVisible = false;
            for (const layer of ['top-copper', 'bottom-copper']) {
                const fill = new CopperFill({ layer, net: '' });
                setComputedFill(fill, [{ outer: [
                    { x: centre.x - 100, y: centre.y - 100 },
                    { x: centre.x + 100, y: centre.y - 100 },
                    { x: centre.x + 100, y: centre.y + 100 },
                    { x: centre.x - 100, y: centre.y + 100 },
                ], holes: [] }]);
                app.boardShapes.push(fill);
            }
        }, centre);
        for (const layer of ['top-copper', 'bottom-copper']) {
            await page.locator('#ribbonPCB [data-tab="pcb-home"]').click();
            await page.locator('#pcbToolTrack').click();
            await page.locator('#pcbPropTrackToolLayer').selectOption(layer);
            const start = await screenPoint(page, 'pcb', centre.x, centre.y);
            await page.mouse.click(start.x, start.y);
            const anchor = await page.evaluate(async () => {
                const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
                const app = window.bootstrap.pcbApp;
                return { ...getTrackDraw(app).points[0], scale: app.viewport.scale };
            });
            for (const kind of ['h', 'v', 'd']) {
                for (const pixels of [6, 10]) {
                    const offset = pixels / anchor.scale;
                    const length = 80 / anchor.scale;
                    const point = kind === 'h' ? { x: anchor.x + length, y: anchor.y + offset }
                        : kind === 'v' ? { x: anchor.x + offset, y: anchor.y + length }
                        : { x: anchor.x + length, y: anchor.y + length + offset * Math.SQRT2 };
                    const target = await screenPoint(page, 'pcb', point.x, point.y);
                    await page.mouse.move(target.x, target.y);
                    const feedback = await page.evaluate(async layer => {
                        const { getTrackDraw, _axisAlignment } = await import('/src/pcb/modules/track-draw.js');
                        const app = window.bootstrap.pcbApp;
                        const draw = getTrackDraw(app);
                        return {
                            alignment: _axisAlignment(draw.points[0], draw.snap),
                            glowLines: app.getLayerGroup(layer).querySelectorAll('line.pcb-track-preview').length,
                        };
                    }, layer);
                    assert.deepEqual(feedback, {
                        alignment: pixels < 8 ? kind : null,
                        glowLines: pixels < 8 ? 2 : 0,
                    }, `${layer}: ${kind} snap and glow at ${pixels}px from the axis`);
                }
            }
            await page.keyboard.press('Escape');
        }
    },
}, {
    name: 'pcb-track-cross-layer-join-clears-foreign-pour',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { renderTrack } = await import('/src/pcb/modules/track-render.js');
            const { CopperFill } = await import('/src/shapes/copper-fill.js');
            const { loadClipper } = await import('/src/pcb/modules/copper-fill-geom.js');
            const { recomputeFillsNow } = await import('/src/pcb/modules/fill-refresh.js');
            app.tracks.push(
                new Track({ points: [{ x: 20, y: -20 }, { x: 20, y: -25 }], net: '+5V', layer: 'top-copper' }),
                new Track({ points: [{ x: 20, y: -26 }, { x: 30, y: -26 }], net: '+5V', layer: 'bottom-copper' }),
            );
            app.boardShapes.push(new CopperFill({ layer: 'top-copper', net: 'GND', outline: [
                { x: 10, y: -10 }, { x: 40, y: -10 }, { x: 40, y: -40 }, { x: 10, y: -40 },
            ] }));
            for (const track of app.tracks) renderTrack(track, id => app.getLayerGroup(id));
            await loadClipper();
            recomputeFillsNow(app);
        });
        await page.locator('#pcbToolTrack').click();
        await page.locator('#pcbPropTrackToolLayer').selectOption('top-copper');
        for (const point of [{ x: 20, y: -25 }, { x: 20, y: -26 }]) {
            const screen = await screenPoint(page, 'pcb', point.x, point.y);
            await page.mouse.click(screen.x, screen.y);
        }
        await waitForPage(page, async () => {
            const app = window.bootstrap.pcbApp;
            const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
            const { isFillRefreshPending } = await import('/src/pcb/modules/refresh-state.js');
            return app.vias.length === 1 && !getTrackDraw(app) && !isFillRefreshPending(app);
        });
        const result = await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { getComputedFill } = await import('/src/pcb/modules/computed-fill-cache.js');
            const { pointInPolygon } = await import('/src/core/geometry.js');
            const { runDRC } = await import('/src/pcb/modules/drc.js');
            const via = app.vias[0], fill = app.boardShapes.find(s => s.type === 'fill');
            return {
                viaNet: via.net,
                fillNet: fill.net,
                groundCoversVia: (getComputedFill(fill) || []).some(p => pointInPolygon(via, p.outer)
                    && !p.holes.some(h => pointInPolygon(via, h))),
                shorts: runDRC(app, app.getRoutingParams()).violations.filter(v => v.rule === 'short').length,
            };
        });
        assert.deepEqual(result, { viaNet: '+5V', fillNet: 'GND', groundCoversVia: false, shorts: 0 },
            'The same-net join adds a Via, retains GND, and repours without a short');
    },
}];
