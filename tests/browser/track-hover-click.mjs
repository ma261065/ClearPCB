import assert from 'node:assert/strict';
import { openPcb, viewportSettled } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'PCB track click selects the hovered net beside a parallel track',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { PcbDocument } = await import('/src/core/PcbDocument.js');
            const { Track } = await import('/src/shapes/track.js');
            const { rectangleBoardOutline } = await import('/src/shared/pcb/board-outline.js');
            const model = new PcbDocument();
            model.setBoardOutline(rectangleBoardOutline(20, 20));
            for (const [net, y] of [['TARGET', -10], ['NEIGHBOUR', -9.6]]) {
                model.tracks.push(new Track({ net, width: 0.1, layer: 'top-copper',
                    points: [{ x: 2, y }, { x: 18, y }] }));
            }
            const project = window.bootstrap.project;
            const data = project.serialize();
            data.pcb = model.serializeSection();
            await project.load(data);
            const { syncFromSchematic } = await import('/src/pcb/modules/schematic-sync.js');
            syncFromSchematic(window.bootstrap.pcbApp);
            const v = window.bootstrap.pcbApp.viewport;
            v.zoomToLevel(v.zoomPercents.indexOf(1000));
            v.viewBox.x = 8 - v.viewBox.width / 2;
            v.viewBox.y = -10 - v.viewBox.height / 2;
            v._updateViewBox();
            v._notifyViewChanged();
        });
        await viewportSettled(page, 'pcb');
        for (const [net, y] of [['TARGET', -10], ['NEIGHBOUR', -9.6], ['TARGET', -10]]) {
            const point = await page.evaluate(y => {
                const v = window.bootstrap.pcbApp.viewport;
                const p = v.worldToScreen({ x: 8, y });
                const rect = v._getCachedRect();
                return { x: rect.left + p.x, y: rect.top + p.y };
            }, y);
            await page.mouse.move(point.x, point.y);
            await page.waitForFunction(y => {
                const halos = [...window.bootstrap.pcbApp.viewport.svg.querySelectorAll('.pcb-track-hover')];
                return halos.some(element => (element.getAttribute('points') || '').includes(`,${y}`));
            }, y);
            await page.mouse.click(point.x, point.y);
            const selected = await page.evaluate(async () => {
                const { getPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
                return getPcbSelection(window.bootstrap.pcbApp, 'track').map(track => track.net);
            });
            assert.deepEqual(selected, [net], 'Click selects the highlighted net, not the adjacent track');
        }
    },
}, {
    name: 'PCB tooltip clears on viewer entry and editor switch',
    async run(page, url) {
        await openPcb(page, url);
        await page.locator('#ribbonPCB [data-tab="pcb-help"]').click();
        assert.equal(await page.locator('#pcbDebugTooltip').count(), 0, 'Help no longer offers footprint shape data');
        assert.equal(await page.getByText('Footprint Shapes', { exact: true }).count(), 0,
            'The footprint debug tooltip is not created');
        assert.equal(await page.locator('#pcbTestDense, #pcbTestSpread').count(), 0, 'Test-board buttons are absent');
        await page.evaluate(async () => {
            const { PcbDocument } = await import('/src/core/PcbDocument.js');
            const { Track } = await import('/src/shapes/track.js');
            const { rectangleBoardOutline } = await import('/src/shared/pcb/board-outline.js');
            const model = new PcbDocument();
            model.setBoardOutline(rectangleBoardOutline(20, 20));
            model.tracks.push(new Track({ net: 'TOOLTIP', width: 0.1, layer: 'top-copper',
                points: [{ x: 2, y: -10 }, { x: 18, y: -10 }] }));
            const project = window.bootstrap.project;
            const data = project.serialize();
            data.pcb = model.serializeSection();
            await project.load(data);
            const { syncFromSchematic } = await import('/src/pcb/modules/schematic-sync.js');
            syncFromSchematic(window.bootstrap.pcbApp);
            const v = window.bootstrap.pcbApp.viewport;
            v.zoomToLevel(v.zoomPercents.indexOf(1000));
            v.viewBox.x = 8 - v.viewBox.width / 2;
            v.viewBox.y = -10 - v.viewBox.height / 2;
            v._updateViewBox();
            v._notifyViewChanged();
            const { openBoard3DViewer } = await import('/src/pcb/modules/board3d.js');
            await openBoard3DViewer(window.bootstrap.pcbApp, { view: 'top' });
            const { getNetTooltipElement } = await import('/src/pcb/modules/net-tooltip.js');
            window.__pcbTooltip = () => getNetTooltipElement(window.bootstrap.pcbApp);
        });
        await viewportSettled(page, 'pcb');
        const tooltipVisible = () => page.evaluate(async () => {
            const { getNetTooltipElement } = await import('/src/pcb/modules/net-tooltip.js');
            return getNetTooltipElement(window.bootstrap.pcbApp)?.style.display === 'block';
        });
        const hoverTrack = async () => {
            const point = await page.evaluate(() => {
                const v = window.bootstrap.pcbApp.viewport;
                const p = v.worldToScreen({ x: 4, y: -10 });
                const rect = v.svg.getBoundingClientRect();
                return { x: rect.left + p.x, y: rect.top + p.y };
            });
            await page.mouse.move(point.x, point.y);
            await page.waitForFunction(() => window.__pcbTooltip()?.style.display === 'block');
            assert.equal(await tooltipVisible(), true);
        };
        for (const [view, canvas] of [['top', '.cpcb3d-cv2d'], ['3d', '.cpcb3d-cv']]) {
            await page.evaluate(async view => {
                const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
                await getBoardViewPanel(window.bootstrap.pcbApp).setView(view);
            }, view);
            await hoverTrack();
            await page.locator(canvas).hover();
            assert.equal(await tooltipVisible(), false, `${view} viewer entry hides the tooltip`);
            await page.waitForTimeout(500);
            assert.equal(await tooltipVisible(), false, `${view} viewer does not resurrect it`);
        }
        await hoverTrack();
        await page.keyboard.press('Control+Tab');
        assert.equal(await tooltipVisible(), false, 'Switching editors hides the tooltip without pointer movement');
        assert.equal(await page.locator('#ribbonToggleComponentTooltip, #ribbonClearComponentCache, .component-code-tooltip').count(), 0,
            'Schematic debug controls and component tooltip are absent');
        await page.waitForTimeout(500);
        assert.equal(await tooltipVisible(), false);
        await page.keyboard.press('Control+Tab');
        await viewportSettled(page, 'pcb');
        await page.mouse.move(10, 10);
        await hoverTrack();

        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { scheduleHoverUpdate } = await import('/src/pcb/modules/pcb-hover.js');
            const { updateNetTooltip } = await import('/src/pcb/modules/net-tooltip.js');
            const rect = app.viewport.svg.getBoundingClientRect();
            const point = app.viewport.worldToScreen({ x: 4, y: -10 });
            const event = new MouseEvent('mousemove', { clientX: rect.left + point.x, clientY: rect.top + point.y });
            scheduleHoverUpdate(app, event);
            updateNetTooltip(app, event, { type: 'track', track: app.pcbDocument.tracks[0] });
            app.viewport.svg.dispatchEvent(new MouseEvent('mouseleave'));
        });
        await page.waitForTimeout(500);
        assert.equal(await tooltipVisible(), false, 'Leaving cancels both queued hover and pending tooltip timer');

        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { scheduleHoverUpdate } = await import('/src/pcb/modules/pcb-hover.js');
            const { updateNetTooltip } = await import('/src/pcb/modules/net-tooltip.js');
            const rect = app.viewport.svg.getBoundingClientRect();
            const point = app.viewport.worldToScreen({ x: 4, y: -10 });
            const event = new MouseEvent('mousemove', { clientX: rect.left + point.x, clientY: rect.top + point.y });
            scheduleHoverUpdate(app, event);
            updateNetTooltip(app, event, { type: 'track', track: app.pcbDocument.tracks[0] });
            await window.bootstrap.switchMode('schematic');
        });
        await page.waitForTimeout(500);
        assert.equal(await tooltipVisible(), false, 'Switching editors cancels pending hover and tooltip timer');
    },
}];
