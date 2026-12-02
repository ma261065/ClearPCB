import assert from 'node:assert/strict';
import { clickWorld, openSchematic, openPcb, viewCentre, viewportSettled } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'pcb context menu survives properties layout changes but closes on navigation',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Pad } = await import('/src/shapes/pad.js');
            const { AddPadCommand } = await import('/src/pcb/modules/pad-commands.js');
            app.history.execute(new AddPadCommand(app, new Pad({ x: 20, y: -20, size: 2, drill: 0.5 })));
        });
        const menu = page.locator('#pcbTrackContextMenu');
        await clickWorld(page, 'pcb', 20, -20, { button: 'right' });
        await menu.waitFor({ state: 'visible' });
        await page.evaluate(() => {
            const ribbon = document.getElementById('ribbonPCB');
            ribbon.style.height = `${ribbon.getBoundingClientRect().height + 24}px`;
        });
        await viewportSettled(page, 'pcb');
        assert.equal(await menu.count(), 1, 'a deferred Properties layout refresh does not dismiss the menu');
        await menu.getByText('Delete pad', { exact: true }).click();
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.pads.length), 0,
            'the menu action still deletes the selected pad');
        await page.evaluate(() => window.bootstrap.pcbApp.history.undo());

        for (const key of ['+', '-', 'Home']) {
            await viewportSettled(page, 'pcb');
            await clickWorld(page, 'pcb', 20, -20, { button: 'right' });
            await menu.waitFor({ state: 'visible' });
            await page.keyboard.press(key);
            assert.equal(await menu.count(), 0, `${key} navigation dismisses the menu`);
        }
        await viewportSettled(page, 'pcb');
        await clickWorld(page, 'pcb', 20, -20, { button: 'right' });
        await menu.waitFor({ state: 'visible' });
        await page.mouse.move(900, 400);
        await page.mouse.wheel(0, -100);
        await menu.waitFor({ state: 'hidden' });
    },
}, {
    name: 'schematic-properties-offer-context-node-segment-and-text-actions',
    async run(page, url) {
        await openSchematic(page, url);
        const results = await page.evaluate(async () => {
            const app = window.bootstrap.schematicApp;
            const { createLine } = await import('/src/shapes/polyline.js');
            const { Text } = await import('/src/shapes/text.js');
            const { Wire } = await import('/src/shapes/wire.js');
            const { describePropertiesPanel } = await import('/src/schematic/modules/properties.js');
            const { setShapeNodeFocus, setShapeSegmentFocus } = await import('/src/schematic/modules/shape-focus.js');
            const shape = createLine({ points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] });
            app.shapes.push(shape);
            app.updateSelectableItems();
            app.selection.select(shape);
            const actions = () => describePropertiesPanel(app, app.selection.getSelection()).actions
                .flatMap(group => group.actions);
            const labels = () => actions().map(action => action.label);
            setShapeNodeFocus(app, { shapeId: shape.id, nodeId: 'n1' });
            const node = labels();
            setShapeNodeFocus(app, null);
            setShapeSegmentFocus(app, { shapeId: shape.id, edgeId: 'e0' });
            const segment = labels();
            actions().find(action => action.label === 'Convert to Arc Segment').run();
            const curved = !!shape.edges.get('e0').bulge;
            app.history.undo();
            const undo = !shape.edges.get('e0').bulge;
            shape.locked = true;
            const lockedActions = labels().filter(label => label.startsWith('Delete') || label.startsWith('Convert'));
            shape.locked = false;
            const text = new Text({ x: 0, y: 0, text: 'annotation' });
            app.shapes.push(text);
            app.updateSelectableItems();
            app.selection.select(text);
            const textActions = labels();
            const wire = new Wire();
            const a = wire.addNode(30, 0), b = wire.addNode(40, 0), c = wire.addNode(50, 0);
            const edge = wire.addEdge(a, b);
            wire.addEdge(b, c);
            wire.pinConnections.set(b, { componentId: 'parity-pin', pinNumber: '1' });
            app.shapes.push(wire);
            app.updateSelectableItems();
            app.selection.select(wire);
            setShapeNodeFocus(app, { shapeId: wire.id, nodeId: b });
            setShapeSegmentFocus(app, null);
            const wireNode = labels();
            setShapeNodeFocus(app, null);
            setShapeSegmentFocus(app, { shapeId: wire.id, edgeId: edge });
            const wireSegment = labels();
            return { node, segment, textActions, wireNode, wireSegment, lockedActions, curved, undo };
        });
        for (const label of ['Split', 'Delete node']) assert.ok(results.node.includes(label), label);
        for (const label of ['Convert to Arc Segment', 'Delete Segment', '🗑 Delete']) {
            assert.ok(results.segment.includes(label), label);
        }
        assert.ok(results.textActions.includes('🗑 Delete'));
        for (const label of ['Split', 'Delete point', 'Disconnect pin']) assert.ok(results.wireNode.includes(label), label);
        for (const label of ['Delete Segment', '🗑 Delete']) assert.ok(results.wireSegment.includes(label), label);
        assert.equal(results.curved, true, 'Properties conversion executes the shared command');
        assert.equal(results.undo, true, 'Properties conversion remains undoable');
        assert.deepEqual(results.lockedActions, [], 'Locked shapes do not offer context mutations in Properties');
    },
}, {
    name: 'pcb-properties-offer-context-path-fill-and-via-actions',
    async run(page, url) {
        await openPcb(page, url);
        const results = await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { Track } = await import('/src/shapes/track.js');
            const { Via } = await import('/src/shapes/via.js');
            const { CopperFill } = await import('/src/shapes/copper-fill.js');
            const { selectBoardShape } = await import('/src/pcb/modules/board-shapes.js');
            const { showBoardShapeProperties } = await import('/src/pcb/modules/board-shape-properties.js');
            const { setBoardShapeNodeFocus, setBoardShapeSegmentFocus } = await import('/src/pcb/modules/board-shape-state.js');
            const { selectTrackOrVia, selectTrackNode, selectTrackSegment } = await import('/src/pcb/modules/track-select.js');
            const { showFillProperties } = await import('/src/pcb/modules/copper-fill-edit.js');
            const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            let panel;
            const original = app.refreshPropertyPanel.bind(app);
            app.refreshPropertyPanel = description => { panel = description; original(description); };
            const actions = () => panel.actions?.flatMap(group => group.actions) || [];
            const labels = () => actions().map(action => action.label);
            const shape = { id: 'parity-shape', kind: 'line', layer: 'top-silk', lineWidth: 0.2,
                points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] };
            app.boardShapes.push(shape);
            selectBoardShape(app, shape);
            setBoardShapeNodeFocus(app, { shapeId: shape.id, index: 1 });
            showBoardShapeProperties(app, shape);
            const shapeNode = labels();
            setBoardShapeNodeFocus(app, null);
            setBoardShapeSegmentFocus(app, { shapeId: shape.id, segment: 0 });
            showBoardShapeProperties(app, shape);
            const shapeSegment = labels();
            actions().find(action => action.label === 'Convert to Arc Segment').run();
            const curved = !!shape.segmentBulges?.[0];
            app.history.undo();
            const undo = !shape.segmentBulges?.[0];
            shape.locked = true;
            showBoardShapeProperties(app, shape);
            const lockedActions = labels();
            shape.locked = false;
            const track = new Track({ layer: 'top-copper', width: 0.2, net: 'SIGNAL' });
            const a = track.addNode(20, 0), b = track.addNode(30, 0), c = track.addNode(30, 10);
            const edge = track.addEdge(a, b);
            track.addEdge(b, c);
            app.tracks.push(track);
            selectTrackOrVia(app, { type: 'track', track });
            selectTrackNode(app, track, b);
            const trackNode = labels();
            selectTrackSegment(app, track, edge);
            const trackSegment = labels();
            const fill = new CopperFill({ id: 'parity-fill', layer: 'top-copper',
                outline: [{ x: 0, y: -10 }, { x: 10, y: -10 }, { x: 10, y: -20 }, { x: 0, y: -20 }] });
            app.boardShapes.push(fill);
            setPcbSelection(app, [{ kind: 'fill', object: fill }]);
            setBoardShapeNodeFocus(app, { shapeId: fill.id, index: 0 });
            setBoardShapeSegmentFocus(app, null);
            showFillProperties(app, fill);
            const fillNode = labels();
            setBoardShapeNodeFocus(app, null);
            setBoardShapeSegmentFocus(app, { shapeId: fill.id, segment: 0 });
            showFillProperties(app, fill);
            const fillSegment = labels();
            const via = new Via({ x: 20, y: -10, diameter: 0.6, drill: 0.3 });
            app.vias.push(via);
            selectTrackOrVia(app, { type: 'via', via });
            const viaActions = labels();
            actions().find(action => action.label === '🗑 Delete').run();
            const viaDeleted = !app.vias.includes(via);
            app.history.undo();
            const viaRestored = app.vias.includes(via);
            return { shapeNode, shapeSegment, trackNode, trackSegment, fillNode, fillSegment, viaActions,
                lockedActions, curved, undo, viaDeleted, viaRestored };
        });
        for (const key of ['shapeNode', 'trackNode']) {
            for (const label of ['Split', 'Delete node']) assert.ok(results[key].includes(label), `${key}: ${label}`);
        }
        for (const key of ['shapeSegment', 'trackSegment', 'fillSegment']) {
            for (const label of ['Convert to Arc Segment', 'Delete segment']) {
                assert.ok(results[key].includes(label), `${key}: ${label}`);
            }
        }
        assert.ok(results.shapeSegment.includes('🗑 Delete'));
        assert.ok(results.trackSegment.includes('🗑 Delete'));
        assert.ok(results.fillSegment.includes('🗑 Delete'));
        assert.ok(results.fillNode.includes('Delete node'));
        assert.ok(results.viaActions.includes('🗑 Delete'));
        assert.equal(results.curved, true);
        assert.equal(results.undo, true);
        assert.deepEqual(results.lockedActions, []);
        assert.equal(results.viaDeleted, true, 'Properties via deletion uses the real delete command');
        assert.equal(results.viaRestored, true, 'Properties via deletion remains undoable');
    },
}];

scenarios.push({
    name: 'pcb properties delete selected objects and preserve deletion rules',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const [{ Pad }, { Via }, { Track }, { CopperFill }, { createPcbText }, { AddPadCommand },
                trackCommands, { AddTextCommand }, { AddBoardShapeCommand }, { AddFillCommand },
                { setPcbSelection }, { showPcbSelectionProperties }] = await Promise.all([
                import('/src/shapes/pad.js'), import('/src/shapes/via.js'), import('/src/shapes/track.js'),
                import('/src/shapes/copper-fill.js'), import('/src/core/pcb-text.js'), import('/src/pcb/modules/pad-commands.js'),
                import('/src/pcb/modules/track-commands.js'), import('/src/pcb/modules/text-commands.js'),
                import('/src/pcb/modules/shape-commands.js'), import('/src/pcb/modules/copper-fill-commands.js'),
                import('/src/pcb/modules/selection-registry.js'),
                import('/src/pcb/modules/selection-interaction.js'),
            ]);
            const pads = [10, 15].map(x => new Pad({ x, y: -10, size: 1.5, drill: 0.5 }));
            const vias = [20, 25].map(x => new Via({ x, y: -10 }));
            const track = new Track({ layer: 'top-copper', points: [{ x: 30, y: -10 }, { x: 35, y: -10 }, { x: 40, y: -10 }] });
            const text = createPcbText({ text: 'Delete me', x: 10, y: -20, layer: 'top-silk' });
            const rect = (id, x = 0) => ({ id, kind: 'rect', layer: 'top-silk', lineWidth: 0.2, filled: false,
                points: [{ x, y: -15 }, { x: x + 4, y: -15 }, { x: x + 4, y: -12 }, { x, y: -12 }] });
            const shapes = [rect('delete-rect-1'), rect('delete-rect-2', -10)];
            const circle = { id: 'delete-circle', kind: 'circle', layer: 'top-silk', lineWidth: 0.2,
                x: 10, y: -30, radius: 2, filled: false };
            const hole = { ...circle, id: 'delete-hole', layer: 'hole', x: 15 };
            const line = { id: 'delete-line', kind: 'line', layer: 'top-silk', lineWidth: 0.2,
                points: [{ x: 0, y: -30 }, { x: 5, y: -30 }] };
            const polygon = { ...rect('delete-polygon'), kind: 'polygon',
                points: [{ x: 0, y: -35 }, { x: 4, y: -35 }, { x: 2, y: -32 }] };
            const arc = { id: 'delete-arc', kind: 'arc', layer: 'top-silk', lineWidth: 0.2,
                start: { x: 0, y: -25 }, end: { x: 10, y: -25 }, bulge: { x: 5, y: -27 } };
            const fill = new CopperFill({ kind: 'circle', x: 40, y: -30, radius: 3, net: 'N1' });
            const image = { id: 'delete-image', kind: 'image', name: 'Logo', layer: 'top-silk',
                filled: true, lineWidth: 0.05, copperMode: 'add', net: '',
                artwork: { width: 2, height: 2, rectangles: [{ x: 0, y: 0, width: 1, height: 1 }] },
                points: [{ x: 20, y: -22 }, { x: 22, y: -22 }, { x: 22, y: -20 }, { x: 20, y: -20 }] };
            for (const pad of pads) app.history.execute(new AddPadCommand(app, pad));
            for (const via of vias) app.history.execute(new trackCommands.AddViaCommand(app, via));
            app.history.execute(new trackCommands.AddTrackCommand(app, track));
            app.history.execute(new AddTextCommand(app, text));
            for (const shape of [...shapes, circle, hole, line, polygon, arc, image]) {
                app.history.execute(new AddBoardShapeCommand(app, shape));
            }
            app.history.execute(new AddFillCommand(app, fill));
            app.placements.set('delete-component', { x: 30, y: -40, pads: new Map(), elements: [],
                bounds: { x: 0, y: 0, width: 4, height: 4 }, side: 'top', reference: 'U1' });
            window.__deleteObjects = { pads, vias, track, textId: text.id, shapes, circle, hole, line, polygon, arc, image, fill };
            window.__selectDelete = entries => {
                setPcbSelection(app, entries);
                showPcbSelectionProperties(app);
            };
        });
        const select = entries => page.evaluate(entries => {
            const o = window.__deleteObjects, app = window.bootstrap.pcbApp;
            window.__selectDelete(entries.map(([kind, key, index]) => ({
                kind, object: key === 'component' ? 'delete-component'
                    : key === 'text' ? app.texts.get(o.textId) : index === null ? o[key] : o[key][index],
            })));
        }, entries);
        const exists = (kind, key, index) => page.evaluate(([kind, key, index]) => {
            const app = window.bootstrap.pcbApp, objects = window.__deleteObjects;
            if (kind === 'text') return app.texts.has(objects.textId);
            const object = index === null ? objects[key] : objects[key][index];
            return (kind === 'shape' || kind === 'fill' ? app.boardShapes : app[`${kind}s`]).includes(object);
        }, [kind, key, index]);
        const undo = () => page.evaluate(() => window.bootstrap.pcbApp.history.undo());
        const remove = page.locator('#pcbPropDelete');
        const deleteButton = page.locator('#pcbPropertiesPanel').getByRole('button', { name: '🗑 Delete', exact: true });

        await clickWorld(page, 'pcb', 12, -30);
        assert.equal(await page.locator('#pcbPropsContent .ribbon-group-title').textContent(), 'Circle',
            'clicking a circle opens its Properties');
        assert.equal(await deleteButton.count(), 1, 'a clicked circle offers Delete');

        for (const [kind, key, index, x, y, label] of [
            ['pad', 'pads', 0, 10, -10, 'Delete pad'],
            ['via', 'vias', 0, 20, -10, 'Delete via'],
            ['track', 'track', null, 35, -10, 'Delete track'],
            ['shape', 'circle', null, 12, -30, 'Delete circle'],
            ['shape', 'hole', null, 17, -30, 'Delete hole'],
            ['shape', 'line', null, 2.5, -30, 'Delete line'],
            ['shape', 'shapes', 0, 2, -15, 'Delete rectangle'],
            ['shape', 'polygon', null, 2, -35, 'Delete polygon'],
            ['shape', 'arc', null, 5, -27, 'Delete arc'],
            ['shape', 'image', null, 21, -21, 'Delete image'],
            ['fill', 'fill', null, 43, -30, 'Delete copper fill'],
        ]) {
            await viewportSettled(page, 'pcb');
            await clickWorld(page, 'pcb', x, y, { button: 'right' });
            const menu = page.locator('#pcbBoardShapeContextMenu, #pcbTrackContextMenu');
            const details = await page.evaluate(async ({ x, y }) => {
                const app = window.bootstrap.pcbApp;
                const { getPcbSelectionHits } = await import('/src/pcb/modules/selection-registry.js');
                const screen = app.viewport.worldToScreen({ x, y }), rect = app.viewport.svg.getBoundingClientRect();
                return { hits: getPcbSelectionHits(app, { x, y }).map(hit => hit.kind),
                    at: document.elementFromPoint(rect.left + screen.x, rect.top + screen.y)?.id,
                    screen: [rect.left + screen.x, rect.top + screen.y] };
            }, { x, y });
            assert.equal(await menu.count(), 1, `${key} opens a context context menu: ${JSON.stringify(details)}`);
            assert.equal(await menu.locator('[role="menuitem"]').last().textContent(), label, `${key} context menu ends with ${label}`);
            await menu.getByText(label, { exact: true }).click();
            assert.equal(await exists(kind, key, index), false, `${key} context deletion removes the target`);
            await undo();
            assert.equal(await exists(kind, key, index), true, `${key} context deletion is undoable`);
        }
        const textPoint = await page.evaluate(async () => {
            const { pcbTextBounds } = await import('/src/pcb/modules/pcb-text.js');
            const bounds = pcbTextBounds(window.bootstrap.pcbApp.texts.get(window.__deleteObjects.textId));
            return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
        });
        await clickWorld(page, 'pcb', textPoint.x, textPoint.y, { button: 'right' });
        const textMenu = page.locator('#pcbTrackContextMenu');
        assert.equal(await textMenu.locator('[role="menuitem"]').last().textContent(), 'Delete text');
        await textMenu.getByText('Delete text', { exact: true }).click();
        assert.equal(await exists('text', 'text', null), false);
        await undo();
        assert.equal(await exists('text', 'text', null), true);
        await clickWorld(page, 'pcb', 0, -30, { button: 'right' });
        const nodeMenu = page.locator('#pcbBoardShapeContextMenu');
        assert.equal(await nodeMenu.locator('[role="menuitem"]').last().textContent(), 'Delete line');
        await nodeMenu.getByText('Delete line', { exact: true }).click();
        assert.equal(await exists('shape', 'line', null), false, 'node menu deletes the whole line');
        await undo();

        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { CopperFill } = await import('/src/shapes/copper-fill.js');
            const { AddFillCommand } = await import('/src/pcb/modules/copper-fill-commands.js');
            const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            const { showPcbSelectionProperties } = await import('/src/pcb/modules/selection-interaction.js');
            const fill = new CopperFill({ id: 'menu-polygon-fill', layer: 'top-copper',
                outline: [{ x: 23, y: -33 }, { x: 27, y: -33 }, { x: 27, y: -30 }, { x: 23, y: -30 }] });
            app.history.execute(new AddFillCommand(app, fill));
            setPcbSelection(app, [{ kind: 'fill', object: fill }]);
            showPcbSelectionProperties(app);
            window.__menuFill = fill;
        });
        await clickWorld(page, 'pcb', 23, -33, { button: 'right' });
        const fillMenu = page.locator('#pcbBoardShapeContextMenu');
        assert.equal(await fillMenu.locator('[role="menuitem"]').last().textContent(), 'Delete copper fill');
        await fillMenu.getByText('Delete copper fill', { exact: true }).click();
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.boardShapes.includes(window.__menuFill)), false);
        await undo();
        await undo();

        await clickWorld(page, 'pcb', 32, -38, { button: 'right' });
        const componentMenu = page.locator('#pcbTrackContextMenu');
        assert.equal(await componentMenu.locator('[role="menuitem"]').last().textContent(), 'Delete component');
        await componentMenu.getByText('Delete component', { exact: true }).click();
        await page.locator('.pcb-component-popup').getByText('Delete components from the schematic editor').waitFor();
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.placements.has('delete-component')), true);
        await page.evaluate(() => { window.bootstrap.pcbApp.placements.get('delete-component').model3dObj = 'v 0 0 0'; });
        await clickWorld(page, 'pcb', 32, -38, { button: 'right' });
        assert.equal(await componentMenu.getByText('🧊 Show 3D', { exact: true }).count(), 1);
        assert.equal(await componentMenu.locator('[role="menuitem"]').last().textContent(), 'Delete component');
        await page.keyboard.press('Escape');
        await page.evaluate(() => { window.bootstrap.pcbApp.placements.get('delete-component').locked = true; });
        await clickWorld(page, 'pcb', 32, -38, { button: 'right' });
        assert.equal(await componentMenu.getByText('🧊 Show 3D', { exact: true }).count(), 1);
        assert.equal(await componentMenu.getByText('Delete component', { exact: true }).getAttribute('aria-disabled'), 'true');
        await page.keyboard.press('Escape');
        await page.evaluate(() => { window.bootstrap.pcbApp.placements.get('delete-component').locked = false; });
        await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            const ref = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            for (const [name, value] of Object.entries({
                'data-fp-ref': '', 'data-ref-bx': '4', 'data-ref-by': '1',
                'data-ref-bw': '2', 'data-ref-bh': '2', 'data-mx-center': '5', 'data-ref-cy': '2',
            })) ref.setAttribute(name, value);
            group.appendChild(ref);
            app.viewport.svg.appendChild(group);
            app.placements.get('delete-component').elements.push(group);
        });
        await clickWorld(page, 'pcb', 35, -38, { button: 'right' });
        assert.equal(await componentMenu.locator('[role="menuitem"]').last().textContent(), 'Delete reference');
        await componentMenu.getByText('Delete reference', { exact: true }).click();
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.placements.has('delete-component')), true,
            'a PCB reference cannot be deleted independently');

        for (const [kind, key, index] of [
            ['pad', 'pads', 0], ['via', 'vias', 0], ['track', 'track', null], ['text', 'text', null],
            ['shape', 'shapes', 0], ['shape', 'circle', null], ['shape', 'hole', null], ['shape', 'line', null],
            ['shape', 'polygon', null], ['shape', 'arc', null], ['shape', 'image', null], ['fill', 'fill', null],
        ]) {
            await select([[kind, key, index]]);
            assert.equal(await deleteButton.count(), 1, `${key} has exactly one Delete action`);
            await deleteButton.click();
            assert.equal(await exists(kind, key, index), false, `${key} is removed`);
            await undo();
            assert.equal(await exists(kind, key, index), true, `${key} deletion is undoable`);
        }

        for (const [kind, key] of [['via', 'vias'], ['shape', 'shapes'], ['pad', 'pads']]) {
            await select([[kind, key, 0], [kind, key, 1]]);
            await remove.click();
            assert.equal(await exists(kind, key, 0), false);
            assert.equal(await exists(kind, key, 1), false, `both selected ${kind} objects are removed`);
            await undo();
            assert.equal(await exists(kind, key, 0), true);
            assert.equal(await exists(kind, key, 1), true, 'one undo restores the group');
        }

        await select([['pad', 'pads', 1]]);
        await page.locator('#pcbPropPadSize').fill('2');
        await remove.click();
        assert.equal(await exists('pad', 'pads', 1), false, 'Delete works while a property edit is pending');
        await undo();
        assert.equal(await page.evaluate(() => window.__deleteObjects.pads[1].size), 2,
            'a pending property edit is settled before deletion');
        await undo();
        assert.equal(await page.evaluate(() => window.__deleteObjects.pads[1].size), 1.5,
            'the property edit remains a separate undo step');

        await page.evaluate(() => { window.__deleteObjects.pads[0].locked = true; });
        await clickWorld(page, 'pcb', 10, -10, { button: 'right' });
        const lockedPad = page.locator('#pcbTrackContextMenu').getByText('Delete pad', { exact: true });
        assert.equal(await lockedPad.getAttribute('aria-disabled'), 'true');
        await page.keyboard.press('Escape');
        await select([['pad', 'pads', 0]]);
        assert.equal(await remove.isDisabled(), true, 'a locked object cannot be deleted');
        await select([['pad', 'pads', 0], ['track', 'track', null]]);
        await remove.click();
        assert.equal(await exists('pad', 'pads', 0), true, 'a locked member is retained');
        assert.equal(await exists('track', 'track', null), false, 'an unlocked member is deleted');
        await undo();
        assert.equal(await exists('track', 'track', null), true);

        await page.evaluate(() => { window.__deleteObjects.circle.locked = true; });
        await clickWorld(page, 'pcb', 12, -30, { button: 'right' });
        const lockedMenu = page.locator('#pcbTrackContextMenu');
        assert.equal(await lockedMenu.getByText('Delete circle', { exact: true }).getAttribute('aria-disabled'), 'true');
        await lockedMenu.getByText('Delete circle', { exact: true }).dispatchEvent('click');
        assert.equal(await exists('shape', 'circle', null), true, 'disabled context deletion retains the locked circle');
        await page.keyboard.press('Escape');
        await select([['shape', 'circle', null]]);
        assert.equal(await remove.isDisabled(), true, 'a locked circle cannot be deleted');
        await page.evaluate(() => { window.__deleteObjects.circle.locked = false; });
        await page.evaluate(async () => {
            const { setPcbLayerLocked } = await import('/src/pcb/modules/layers.js');
            setPcbLayerLocked(window.bootstrap.pcbApp, 'top-copper', true);
        });
        await clickWorld(page, 'pcb', 35, -10, { button: 'right' });
        const lockedTrack = page.locator('#pcbTrackContextMenu').getByText('Delete track', { exact: true });
        assert.equal(await lockedTrack.getAttribute('aria-disabled'), 'true');
        await page.keyboard.press('Escape');
        await page.evaluate(async () => {
            const { setPcbLayerLocked } = await import('/src/pcb/modules/layers.js');
            setPcbLayerLocked(window.bootstrap.pcbApp, 'top-copper', false);
        });

        await select([['pad', 'pads', 1]]);
        await page.evaluate(() => { window.__oldDeleteButton = document.getElementById('pcbPropDelete'); });
        await select([['via', 'vias', 0]]);
        await page.evaluate(() => window.__oldDeleteButton.click());
        assert.equal(await exists('via', 'vias', 0), true, 'a stale Properties button cannot delete a new selection');

        await select([['component', 'component', null]]);
        await remove.click();
        await page.locator('.pcb-component-popup').getByText('Delete components from the schematic editor').waitFor();
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.placements.has('delete-component')), true,
            'component deletion remains owned by the schematic');
        await select([['reftext', 'component', null]]);
        await remove.click();
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.placements.has('delete-component')), true,
            'component references cannot be deleted independently');
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            const { showPcbSelectionProperties } = await import('/src/pcb/modules/selection-interaction.js');
            const { showBoardShapeContextMenu } = await import('/src/pcb/modules/board-shapes.js');
            const outline = app.boardShapes.find(shape => shape.layer === 'board-outline');
            setPcbSelection(app, [{ kind: 'shape', object: app.boardShapes.find(shape => shape.layer === 'board-outline') }]);
            showPcbSelectionProperties(app);
            const [a, b] = outline.points;
            showBoardShapeContextMenu(app, outline, 300, 300, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        });
        assert.equal(await remove.count(), 0, 'the board outline cannot be deleted');
        assert.equal(await page.locator('#pcbBoardShapeContextMenu').getByText('Delete rectangle', { exact: true }).count(), 0,
            'the board outline has no whole-object Delete entry');
    },
});

scenarios.push({
    name: 'schematic object context menus delete their target and respect locks',
    async run(page, url) {
        await openSchematic(page, url);
        const centre = await viewCentre(page);
        await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const [{ Circle }, { Arc }, { Text }, { NoConnect }, { Net }, { createLine, createRect }, { Wire }] = await Promise.all([
                import('/src/shapes/circle.js'), import('/src/shapes/arc.js'), import('/src/shapes/text.js'),
                import('/src/shapes/noconnect.js'), import('/src/shapes/net.js'), import('/src/shapes/polyline.js'), import('/src/shapes/wire.js'),
            ]);
            window.__addMenuShape = kind => {
                const { x, y } = centre;
                const shape = kind === 'circle' ? new Circle({ x, y, radius: 3 })
                    : kind === 'arc' ? new Arc({ startPoint: { x: x - 4, y }, endPoint: { x: x + 4, y }, bulgePoint: { x, y: y + 2 } })
                    : kind === 'text' ? new Text({ x, y, text: 'Menu test', fontSize: 2 })
                    : kind === 'no connect' ? new NoConnect({ x, y })
                    : kind === 'net' ? new Net({ x, y, net: 'MENU' })
                    : kind === 'rectangle' ? createRect({ x: x - 4, y: y - 3, width: 8, height: 6 })
                    : kind === 'wire' ? new Wire({ points: [{ x: x - 4, y }, { x: x + 4, y }] })
                    : createLine({ points: [{ x: x - 4, y }, { x: x + 4, y }] });
                app.addShape(shape);
                window.__menuShape = shape;
                if (kind === 'circle') return { x: x + 3, y };
                if (kind === 'arc') return { x, y: y + 2 };
                if (kind === 'rectangle') return { x, y: y - 3 };
                if (kind === 'text') {
                    const bounds = shape.getBounds();
                    return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
                }
                return { x, y };
            };
        }, centre);
        for (const kind of ['circle', 'arc', 'text', 'no connect', 'net', 'rectangle', 'line', 'wire']) {
            const point = await page.evaluate(kind => window.__addMenuShape(kind), kind);
            await clickWorld(page, 'schematic', point.x, point.y, { button: 'right' });
            const menu = page.locator('#schematicContextMenu');
            await menu.waitFor();
            const item = menu.locator('[role="menuitem"]').last();
            assert.equal((await item.textContent()).toLowerCase(), `delete ${kind}`, `${kind} ends with whole-object deletion`);
            await item.click();
            assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.shapes.includes(window.__menuShape)), false,
                `${kind} context deletion removes the target`);
            await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
            assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.shapes.includes(window.__menuShape)), true,
                `${kind} context deletion is undoable`);
            await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
        }
        const point = await page.evaluate(() => {
            const point = window.__addMenuShape('circle');
            window.__menuShape.locked = true;
            return point;
        });
        await clickWorld(page, 'schematic', point.x, point.y, { button: 'right' });
        const item = page.locator('#schematicContextMenu').getByText('Delete circle', { exact: true });
        assert.equal(await item.getAttribute('aria-disabled'), 'true');
        await item.dispatchEvent('click');
        assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.shapes.includes(window.__menuShape)), true);
        await page.keyboard.press('Escape');
        await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            app.history.undo();
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const component = new Component(BuiltInComponents[0], { ...centre, reference: 'R1' });
            app.components.push(component);
            mountComponent(app, component);
            app.updateSelectableItems();
            app.renderShapes(true);
            window.__menuComponent = component;
        }, centre);
        await clickWorld(page, 'schematic', centre.x, centre.y, { button: 'right' });
        const componentMenu = page.locator('#schematicContextMenu');
        assert.equal(await componentMenu.locator('[role="menuitem"]').last().textContent(), 'Delete component');
        await page.keyboard.press('Escape');
        await page.evaluate(() => { window.__menuComponent.definition = { ...window.__menuComponent.definition, model3dObj: 'v 0 0 0' }; });
        await clickWorld(page, 'schematic', centre.x, centre.y, { button: 'right' });
        assert.equal(await componentMenu.getByText('🧊 Show 3D', { exact: true }).count(), 1);
        assert.equal(await componentMenu.locator('[role="menuitem"]').last().textContent(), 'Delete component');
        await page.keyboard.press('Escape');
        await page.evaluate(() => { window.__menuComponent.locked = true; });
        await clickWorld(page, 'schematic', centre.x, centre.y, { button: 'right' });
        assert.equal(await componentMenu.getByText('🧊 Show 3D', { exact: true }).count(), 1);
        assert.equal(await componentMenu.getByText('Delete component', { exact: true }).getAttribute('aria-disabled'), 'true');
        await page.keyboard.press('Escape');
        await page.evaluate(() => { window.__menuComponent.locked = false; });
        await clickWorld(page, 'schematic', centre.x, centre.y, { button: 'right' });
        await componentMenu.getByText('Delete component', { exact: true }).click();
        assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.components.includes(window.__menuComponent)), false);
        await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
        assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.components.includes(window.__menuComponent)), true);
    },
});
