import assert from 'node:assert/strict';
import { clickWorld, openPcb, screenPoint, viewCentre, viewportSettled } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'PCB deleted track segment does not return on hover',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            const { selectTrackSegment } = await import('/src/pcb/modules/track-select.js');
            const track = new Track({ id: 'hover-deletion-track', net: 'HOVER_DELETE', width: 0.5,
                points: [{ x: centre.x - 8, y: centre.y }, { x: centre.x, y: centre.y },
                    { x: centre.x, y: centre.y + 8 }] });
            app.history.execute(new AddTrackCommand(app, track));
            selectTrackSegment(app, track, 'e0');
        }, centre);
        await page.keyboard.press('Delete');
        await viewportSettled(page, 'pcb');
        const hover = async () => {
            const blank = await screenPoint(page, 'pcb', centre.x + 5, centre.y + 5);
            const point = await screenPoint(page, 'pcb', centre.x, centre.y + 4);
            await page.mouse.move(blank.x, blank.y);
            await page.mouse.move(point.x, point.y);
            await page.waitForFunction(() => !!document.querySelector('polyline.pcb-track-hover'));
            return page.locator('polyline.pcb-track-hover').evaluateAll(elements =>
                elements.map(el => el.getAttribute('points')));
        };
        const deletedPoint = `${centre.x - 8},${centre.y}`;
        assert.ok(!(await hover()).some(points => points.includes(deletedPoint)),
            'Hover uses the remaining track, not the pre-deletion graph');
        await page.keyboard.press('Control+z');
        assert.ok((await hover()).some(points => points.includes(deletedPoint)), 'Undo restores the highlighted segment');
        await page.keyboard.press('Control+Shift+z');
        assert.ok(!(await hover()).some(points => points.includes(deletedPoint)), 'Redo removes it from the highlight again');

        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            app.history.execute(new AddTrackCommand(app, new Track({
                net: 'HOVER_DELETE', width: 0.5,
                points: [{ x: centre.x, y: centre.y + 8 }, { x: centre.x + 4, y: centre.y + 8 }],
            })));
        }, centre);
        assert.equal(await page.locator('polyline.pcb-track-hover').count(), 0, 'Copper edits clear the old net highlight');
        const point = await screenPoint(page, 'pcb', centre.x, centre.y + 4);
        await page.mouse.move(point.x + 1, point.y);
        await page.waitForFunction(() => document.querySelectorAll('polyline.pcb-track-hover').length === 2);
        assert.ok((await page.locator('polyline.pcb-track-hover').evaluateAll(elements =>
            elements.map(el => el.getAttribute('points')))).some(points => points.includes(`${centre.x + 4},${centre.y + 8}`)),
        'Hovering the same seed after an edit highlights its newly connected copper');
    },
}, {
    name: 'PCB component pins objects and body share hover and click priority',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { placeFootprints } = await import('/src/pcb/modules/schematic-sync.js');
            const { Via } = await import('/src/shapes/via.js');
            const { CopperFill } = await import('/src/shapes/copper-fill.js');
            const { AddViaCommand } = await import('/src/pcb/modules/track-commands.js');
            const { AddFillCommand } = await import('/src/pcb/modules/copper-fill-commands.js');
            const { pcbLayerHoverColor } = await import('/src/pcb/modules/layers.js');
            const { getHoveredComponent } = await import('/src/pcb/modules/component-selection.js');
            const { getPcbSelectionEntries, setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            const { REF_DEFAULT_SIZE, REF_DEFAULT_STROKE } = await import('/src/shared/pcb/footprint.js');
            const bounds = { x: -6, y: -4, width: 12, height: 8 };
            const pin = { number: '1', x: 3, y: 0, width: 2, height: 2, shape: 'rect',
                layer: 'top', drill: 0, slotLength: 0, slotAngle: 0, mask: true, paste: false };
            placeFootprints(app, new Map(['bottom', 'top'].map(side => [side, {
                ...centre, reference: side === 'top' ? 'U1' : 'U2', side, rotation: 0, mirror: false,
                refVisible: false, refSize: REF_DEFAULT_SIZE, refStrokeWidth: REF_DEFAULT_STROKE,
                pads: new Map(side === 'top' ? [['1', { x: centre.x + 3, y: centre.y }]] : []),
                padOffsets: side === 'top' ? [{ padId: '1', number: '1', x: 3, y: 0, width: 2, height: 2, layer: 'top' }] : [],
                geometry: { pads: side === 'top' ? [pin] : [], outline: bounds, courtyard: bounds,
                    silks: [{ type: 'line', layer: 'top-silk', x1: -5, y1: 3, x2: 5, y2: 3, strokeWidth: 0.2 }] },
            }])));
            for (const [id, dx] of [['body-via', 0], ['pin-via', 3]]) {
                app.history.execute(new AddViaCommand(app, new Via({
                    id, x: centre.x + dx, y: centre.y, diameter: 1, drill: 0.4,
                })));
            }
            app.history.execute(new AddFillCommand(app, new CopperFill({
                id: 'body-fill', kind: 'circle', layer: 'bottom-copper',
                x: centre.x - 3, y: centre.y + 1, radius: 0.8,
            })));
            app.activeLayer = 'top-copper';
            app.viewport.snapToGrid = false;
            setPcbSelection(app, []);
            window.__componentHitProbe = () => ({
                hover: getHoveredComponent(app),
                fillHoverColor: pcbLayerHoverColor('bottom-copper'),
                fillStroke: app.getLayerGroup('bottom-fill').querySelector('.pcb-fill-outline')?.getAttribute('stroke'),
                selected: getPcbSelectionEntries(app).map(entry => ({
                    kind: entry.kind, id: typeof entry.object === 'string' ? entry.object : entry.object.id,
                })),
            });
        }, centre);
        for (const [dx, dy, hover, kind, id] of [
            [-3, -1, 'top', 'component', 'top'],
            [-2.2, 1, null, 'fill', 'body-fill'],
            [0, 0, null, 'via', 'body-via'],
            [3, 0, 'top', 'component', 'top'],
        ]) {
            await viewportSettled(page, 'pcb');
            const point = await screenPoint(page, 'pcb', centre.x + dx, centre.y + dy);
            await page.mouse.move(point.x, point.y);
            await page.evaluate(() => new Promise(resolve =>
                requestAnimationFrame(() => requestAnimationFrame(resolve))));
            assert.equal(await page.evaluate(() => window.__componentHitProbe().hover), hover,
                `${id}: the component outline matches the normal click target`);
            if (hover) assert.equal(await page.locator('rect.pcb-hover-highlight').count(), 1);
            else {
                assert.equal(await page.locator('rect.pcb-hover-highlight').count(), 0);
                if (kind === 'via') {
                    assert.ok(await page.locator('.pcb-track-hover').count() > 0, 'The via is hover-highlighted instead');
                } else {
                    const probe = await page.evaluate(() => window.__componentHitProbe());
                    assert.equal(probe.fillStroke, probe.fillHoverColor, 'The fill boundary is hover-highlighted instead');
                }
            }
            await page.mouse.click(point.x, point.y);
            assert.deepEqual(await page.evaluate(() => window.__componentHitProbe().selected), [{ kind, id }]);
        }
        await page.keyboard.down('Shift');
        try {
            for (const [kind, id] of [['component', 'bottom'], ['via', 'pin-via']]) {
                await viewportSettled(page, 'pcb');
                await clickWorld(page, 'pcb', centre.x + 3, centre.y);
                assert.deepEqual(await page.evaluate(() => window.__componentHitProbe().selected), [{ kind, id }],
                    'Shift+Click still reaches the opposite-side component and the via beneath the pin');
            }
        } finally {
            await page.keyboard.up('Shift');
        }
        const reference = await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { applyPlacementRefVisible } = await import('/src/pcb/modules/track-commands.js');
            const { refBox, refCenterWorld } = await import('/src/pcb/modules/ref-text-geometry.js');
            const { syncPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            const placement = app.placements.get('top');
            applyPlacementRefVisible(app, 'top', true);
            const box = refBox(placement);
            if (!box) throw new Error('Expected rendered component reference geometry');
            const current = refCenterWorld(placement, box);
            placement.refDx = (placement.refDx || 0) + centre.x - 3 - current.x;
            placement.refDy = (placement.refDy || 0) + centre.y - 2 - current.y;
            app.rerenderRef('top');
            syncPcbSelection(app);
            return refCenterWorld(placement, box);
        }, centre);
        await viewportSettled(page, 'pcb');
        const referencePoint = await screenPoint(page, 'pcb', reference.x, reference.y);
        await page.mouse.move(referencePoint.x, referencePoint.y);
        await page.locator('.pcb-ref-hover').waitFor({ state: 'visible' });
        assert.equal(await page.evaluate(() => window.__componentHitProbe().hover), null,
            'Hovering reference text highlights the reference, not the component body');
        await page.mouse.click(referencePoint.x, referencePoint.y);
        assert.deepEqual(await page.evaluate(() => window.__componentHitProbe().selected), [{ kind: 'reftext', id: 'top' }]);
    },
}, {
    name: 'PCB track actions over a component pad retain selection priority',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { AddTrackCommand } = await import('/src/pcb/modules/track-commands.js');
            const { placeFootprints } = await import('/src/pcb/modules/schematic-sync.js');
            const { setPcbSelection, getPcbSelectionEntries } = await import('/src/pcb/modules/selection-registry.js');
            const { getSelectionInteraction } = await import('/src/pcb/modules/selection-interaction.js');
            const { getHoveredComponent } = await import('/src/pcb/modules/component-selection.js');
            const { getVertexDrag } = await import('/src/pcb/modules/track-drag.js');
            const { getTrackEdit } = await import('/src/pcb/modules/track-select.js');
            const pin = { number: '1', x: 0, y: 0, width: 30, height: 4, shape: 'rect',
                layer: 'top', drill: 0, mask: true, paste: false };
            const bounds = { x: -16, y: -3, width: 32, height: 6 };
            placeFootprints(app, new Map([['handle-pad', {
                ...centre, reference: 'U1', side: 'top', rotation: 0, mirror: false, refVisible: false,
                pads: new Map([['1', { ...centre }]]), padOffsets: [{ ...pin, padId: '1' }],
                geometry: { pads: [pin], outline: bounds, courtyard: bounds, silks: [] },
            }]]));
            const track = new Track({ id: 'handle-track', layer: 'top-copper', width: 0.4,
                points: [{ x: centre.x - 12, y: centre.y }, { x: centre.x + 12, y: centre.y }] });
            app.history.execute(new AddTrackCommand(app, track));
            app.viewport.snapToGrid = false;
            setPcbSelection(app, [{ kind: 'track', object: track }]);
            window.__trackHandleProbe = () => ({
                selected: getPcbSelectionEntries(app).map(entry => entry.kind),
                hover: getHoveredComponent(app),
                mode: getSelectionInteraction(app)?.mode ?? null,
                previewNodes: getVertexDrag(app)?.track.nodes.size ?? null,
                nodes: track.nodes.size,
                points: [...track.nodes.values()].map(point => ({ ...point })),
                edgeId: getTrackEdit(app)?.edgeId ?? null,
                nodeId: getTrackEdit(app)?.nodeId ?? null,
                dragMode: getVertexDrag(app)?.mode ?? null,
                history: app.history.undoStack.length,
                placement: { x: app.placements.get('handle-pad').x, y: app.placements.get('handle-pad').y },
            });
        }, centre);
        await viewportSettled(page, 'pcb');
        const body = await screenPoint(page, 'pcb', centre.x + 4, centre.y);
        const moved = await screenPoint(page, 'pcb', centre.x + 4, centre.y + 4);
        await page.mouse.move(body.x, body.y);
        await page.evaluate(() => new Promise(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await page.evaluate(() => window.__trackHandleProbe().hover), null,
            'Hovering selected track copper over a pad does not highlight the component');
        await page.mouse.down();
        assert.equal(await page.evaluate(() => window.__trackHandleProbe().dragMode), 'move');
        await page.mouse.move(moved.x, moved.y, { steps: 4 });
        await page.mouse.up();
        const translated = await page.evaluate(() => window.__trackHandleProbe());
        assert.deepEqual(translated.selected, ['track']);
        const dy = translated.points[0].y - centre.y;
        assert.ok(dy > 0, 'Dragging moves the track in the pointer direction');
        assert.deepEqual(translated.points, [
            { x: centre.x - 12, y: centre.y + dy }, { x: centre.x + 12, y: centre.y + dy },
        ], 'Dragging over the pad translates the whole selected track');
        assert.deepEqual(translated.placement, centre);
        await page.keyboard.press('Control+z');
        await viewportSettled(page, 'pcb');
        await clickWorld(page, 'pcb', centre.x + 4, centre.y);
        assert.ok(await page.evaluate(() => window.__trackHandleProbe().edgeId),
            'Click-release over the pad selects the track segment');
        await viewportSettled(page, 'pcb');
        await clickWorld(page, 'pcb', centre.x - 12, centre.y);
        const focused = await page.evaluate(() => window.__trackHandleProbe());
        assert.deepEqual(focused.selected, ['track']);
        assert.ok(focused.nodeId, 'Click-release selects the track node over the pad');
        await viewportSettled(page, 'pcb');
        const start = await page.evaluate(() => window.__trackHandleProbe());
        const point = await screenPoint(page, 'pcb', centre.x, centre.y);
        await page.mouse.move(point.x, point.y);
        await page.evaluate(() => new Promise(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const cursor = await page.evaluate(({ x, y }) => ({
            handle: getComputedStyle(document.elementFromPoint(x, y)).cursor,
            canvas: window.bootstrap.pcbApp.viewport.svg.style.cursor,
        }), point);
        assert.deepEqual(cursor, { handle: 'copy', canvas: 'copy' });
        assert.equal(await page.evaluate(() => window.__trackHandleProbe().hover), null);
        for (const cancel of [true, false]) {
            await page.mouse.click(point.x, point.y);
            const pickup = await page.evaluate(() => window.__trackHandleProbe());
            assert.deepEqual(pickup.selected, ['track']);
            assert.equal(pickup.mode, 'floating-anchor');
            assert.equal(pickup.previewNodes, 3);
            assert.equal(pickup.nodes, 2, 'The split remains a preview until placed');
            if (cancel) {
                await page.keyboard.press('Escape');
                const cancelled = await page.evaluate(() => window.__trackHandleProbe());
                assert.equal(cancelled.nodes, 2);
                assert.equal(cancelled.mode, null);
                assert.equal(cancelled.history, start.history);
            } else {
                const drop = await screenPoint(page, 'pcb', centre.x + 1, centre.y + 3);
                await page.mouse.move(drop.x, drop.y);
                await page.mouse.click(drop.x, drop.y);
            }
        }
        const placed = await page.evaluate(() => window.__trackHandleProbe());
        assert.equal(placed.nodes, 3, 'Placing the midpoint splits the track');
        assert.equal(placed.history, start.history + 1);
        assert.deepEqual(placed.placement, centre, 'The underlying component does not move');
        await page.keyboard.press('Control+z');
        assert.equal(await page.evaluate(() => window.__trackHandleProbe().nodes), 2);
        await page.keyboard.press('Control+y');
        assert.equal(await page.evaluate(() => window.__trackHandleProbe().nodes), 3);
    },
}, {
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
    name: 'PCB net hover highlights every physical thermal pad sharing pin 41',
    async run(page, url) {
        await openPcb(page, url);
        const centre = await viewCentre(page, 'pcb');
        const expected = await page.evaluate(async centre => {
            const app = window.bootstrap.pcbApp;
            const { placeFootprints } = await import('/src/pcb/modules/schematic-sync.js');
            const { AddTrackCommand, AddViaCommand } = await import('/src/pcb/modules/track-commands.js');
            const { Track } = await import('/src/shapes/track.js');
            const { Via } = await import('/src/shapes/via.js');
            const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            const pads = Array.from({ length: 9 }, (_, i) => ({
                number: '41', padId: i ? `41#${i + 1}` : '41',
                x: (i % 3 - 1) * 2, y: (Math.floor(i / 3) - 1) * 2,
                width: 0.8, height: 0.8, shape: 'rect', layer: 'top', drill: 0, mask: true, paste: false,
            }));
            pads.push({ ...pads[0], number: '42', padId: '42', x: 0, y: 5 });
            const bounds = { x: -4, y: -4, width: 8, height: 10 };
            placeFootprints(app, new Map([['ESP32', {
                ...centre, reference: 'U1', side: 'top', rotation: 0, mirror: false, refVisible: false,
                pads: new Map(pads.map(pad => [pad.padId, { x: centre.x + pad.x, y: centre.y + pad.y }])),
                padOffsets: pads.map(pad => ({ ...pad, dx: pad.x, dy: pad.y })),
                geometry: { pads, outline: bounds, courtyard: bounds, silks: [] },
            }]]));
            app.history.execute(new AddTrackCommand(app, new Track({
                net: 'GND', layer: 'top-copper', width: 0.5,
                points: [{ x: centre.x + 6, y: centre.y }, { x: centre.x + 8, y: centre.y }],
                padConnections: { n0: { componentId: 'ESP32', pinNumber: '41#5' } },
            })));
            app.history.execute(new AddViaCommand(app, new Via({
                x: centre.x + 10, y: centre.y, diameter: 1, drill: 0.4, net: 'GND',
            })));
            app.netlist = [
                { net: 'GND', pins: [{ componentId: 'ESP32', pinNumber: '41' }] },
                { net: 'OTHER', pins: [{ componentId: 'ESP32', pinNumber: '42' }] },
            ];
            setPcbSelection(app, []);
            return pads.slice(0, 9).map(pad => [centre.x + pad.x - 0.4, centre.y + pad.y - 0.4]);
        }, centre);
        await viewportSettled(page, 'pcb');
        for (const [label, dx, dy] of [['track', 7, 0], ['via', 10, 0], ['thermal pad', 2, 2]]) {
            const point = await screenPoint(page, 'pcb', centre.x + dx, centre.y + dy);
            await page.mouse.move(point.x, point.y);
            await page.waitForFunction(() => window.bootstrap.pcbApp.getLayerGroup('top-copper')
                .querySelectorAll('rect.pcb-track-hover').length === 9);
            const highlights = await page.locator('.pcb-layer-top-copper rect.pcb-track-hover')
                .evaluateAll(elements => elements.map(el => [Number(el.getAttribute('x')), Number(el.getAttribute('y'))]));
            assert.deepEqual(highlights, expected, `${label}: every thermal cell highlights once, excluding pin 42`);
            const blank = await screenPoint(page, 'pcb', centre.x + 15, centre.y + 10);
            await page.mouse.move(blank.x, blank.y);
            await page.waitForFunction(() => !window.bootstrap.pcbApp.viewport.svg.querySelector('.pcb-track-hover'));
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
