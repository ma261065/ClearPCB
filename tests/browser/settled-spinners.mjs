import assert from 'node:assert/strict';
import { clickWorld, openPcb, openSchematic, saveAndReopen, stepSpinner, stepSpinnerOneRun } from './helpers/editor-helpers.mjs';
import { pcbCoordinate } from '../../src/shared/pcb/position.js';

// Properties number fields commit once a run of spinner clicks settles: one undo
// step, with the live preview showing each step meanwhile. Pressing Undo during a run
// commits the run first (leaving the field flushes it), so it undoes the whole run.
// (Keyboard shortcuts belong to the focused field, so Ctrl+Z there is text undo.)

async function screenPoint(page, x, y) {
    return page.evaluate(([x, y]) => {
        const viewport = window.bootstrap.pcbApp.viewport;
        const screen = viewport.worldToScreen({ x, y });
        const rect = viewport.svg.getBoundingClientRect();
        return { x: rect.left + screen.x, y: rect.top + screen.y };
    }, [x, y]);
}

async function clickAt(page, x, y) {
    const point = await screenPoint(page, x, y);
    await page.mouse.move(point.x, point.y);
    await page.mouse.click(point.x, point.y);
}

async function drawSilkLine(page) {
    await page.locator('[data-tab="pcb-home"]').click();
    await page.locator('#pcbToolShapesArrow').click();
    await page.locator('#pcbToolShapesMenu [data-shape="line"]').click();
    await page.selectOption('#pcbToolShapeLayer', 'top-silk');
    await clickAt(page, 20, -20);
    await clickAt(page, 30, -20);
    const end = await screenPoint(page, 30, -20);
    await page.mouse.dblclick(end.x, end.y);
    await page.keyboard.press('Escape');
    await page.locator('[data-tab="pcb-home"]').click();
    await page.locator('#pcbToolSelect').click();
}

const state = page => page.evaluate(() => {
    const app = window.bootstrap.pcbApp;
    const shape = app.boardShapes.find(item => item.layer === 'top-silk');
    return { width: shape.lineWidth, undo: app.history.undoStack.length, redo: app.history.redoStack.length };
});

export const scenarios = [
    {
        name: 'pcb-rotation-precision-properties',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const [{ Pad }, { AddPadCommand }, { setPcbSelection }, { showPcbSelectionProperties }] = await Promise.all([
                    import('/src/shapes/pad.js'), import('/src/pcb/modules/pad-commands.js'),
                    import('/src/pcb/modules/selection-registry.js'), import('/src/pcb/modules/selection-interaction.js'),
                ]);
                const pad = new Pad({ id: 'angle-test-pad', x: 20, y: -25, shape: 'rectangle', rotation: 12.345 });
                app.history.execute(new AddPadCommand(app, pad));
                setPcbSelection(app, [{ kind: 'pad', object: pad }]);
                showPcbSelectionProperties(app);
            });
            const field = page.locator('#pcbPropPadRotation');
            const read = () => page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.pads
                .find(pad => pad.id === 'angle-test-pad').rotation);
            assert.equal(await read(), 12.35);
            assert.equal(await field.inputValue(), '12.35');
            await field.focus();
            await field.press('ArrowUp');
            await field.blur();
            assert.equal(await read(), 13.35, 'One-degree spinner steps preserve fractional rotations');
            await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
            assert.equal(await read(), 12.35);
            await field.fill('23.456');
            await field.press('Enter');
            await field.blur();
            assert.equal(await read(), 23.46);
            assert.equal(Number(await field.inputValue()), 23.46);
            await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
            assert.equal(await read(), 12.35);
            await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
            assert.equal(await read(), 23.46);
            await field.fill('359.35');
            await field.press('Enter');
            await field.press('ArrowUp');
            await field.blur();
            assert.equal(await read(), 0.35, 'Up step wraps while preserving hundredths');
            const box = await field.boundingBox();
            await page.mouse.click(box.x + box.width - 6, box.y + box.height * 0.75);
            await field.blur();
            assert.equal(await read(), 359.35, 'Pointer down step wraps while preserving hundredths');
        },
    },
    ...['shape', 'track'].map(kind => ({
        name: `pcb-arc-bulge-spinner-follows-drag-${kind}`,
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async kind => {
                const app = window.bootstrap.pcbApp;
                if (kind === 'shape') {
                    const { AddBoardShapeCommand } = await import('/src/pcb/modules/shape-commands.js');
                    const { selectBoardShape } = await import('/src/pcb/modules/board-shapes.js');
                    const { showBoardShapeProperties } = await import('/src/pcb/modules/board-shape-properties.js');
                    const shape = { id: 'bulge-spinner-arc', kind: 'arc', layer: 'top-silk', lineWidth: 0.2,
                        start: { x: 20, y: -30 }, end: { x: 40, y: -30 }, bulge: { x: 30, y: -35 } };
                    app.history.execute(new AddBoardShapeCommand(app, shape));
                    selectBoardShape(app, shape);
                    showBoardShapeProperties(app, shape);
                } else {
                    const [{ Track }, { AddTrackCommand }, { selectTrackOrVia, selectTrackSegment }] = await Promise.all([
                        import('/src/shapes/track.js'), import('/src/pcb/modules/track-commands.js'),
                        import('/src/pcb/modules/track-select.js'),
                    ]);
                    const track = new Track({ id: 'bulge-spinner-track', points: [{ x: 20, y: -30 }, { x: 40, y: -30 }] });
                    track.setEdgeAttr('e0', 'bulge', -0.5);
                    app.history.execute(new AddTrackCommand(app, track));
                    selectTrackOrVia(app, { type: 'track', track });
                    selectTrackSegment(app, track, 'e0');
                }
            }, kind);
            const field = page.locator(kind === 'shape' ? '#pcbPropShapeBulge' : '#pcbPropTrackBulge');
            const read = () => page.evaluate(async kind => {
                const app = window.bootstrap.pcbApp;
                if (kind === 'shape') {
                    const { editableShapeBulge } = await import('/src/pcb/modules/board-shapes.js');
                    const { roundedShapeGeometry } = await import('/src/core/pcb-shape-positions.js');
                    const original = app.pcbDocument.boardShapes.find(shape => shape.id === 'bulge-spinner-arc');
                    const displayed = app.boardShapes.find(shape => shape.id === original.id);
                    return { originalRatio: editableShapeBulge(original), ratio: editableShapeBulge(displayed),
                        committedRatio: editableShapeBulge({ ...displayed, ...roundedShapeGeometry('arc', displayed) }),
                        handle: { ...displayed.bulge }, undo: app.history.undoStack.length };
                }
                const { arcFromBulge } = await import('/src/shapes/arc-edge.js');
                const original = app.pcbDocument.tracks.find(track => track.id === 'bulge-spinner-track');
                const displayed = app.tracks.find(track => track.id === original.id);
                const edge = displayed.edges.get('e0'), ratio = edge.bulge;
                return { originalRatio: original.edges.get('e0').bulge, ratio, committedRatio: ratio,
                    handle: arcFromBulge(displayed.nodes.get(edge.from), displayed.nodes.get(edge.to), ratio).bulgePoint,
                    undo: app.history.undoStack.length };
            }, kind);
            for (const finish of ['cancel', 'commit']) {
                const before = await read();
                await field.focus();
                const from = await screenPoint(page, before.handle.x, before.handle.y);
                const to = await screenPoint(page, before.handle.x, before.handle.y + 1.3);
                await page.mouse.move(from.x, from.y);
                await page.keyboard.down('Shift');
                await page.mouse.down();
                await page.mouse.move(to.x, to.y, { steps: 8 });
                const during = await read();
                assert.equal(during.originalRatio, before.originalRatio, 'Dragging leaves the authored arc unchanged');
                assert.ok(Math.abs(during.ratio - before.ratio) > 0.1);
                assert.equal(await field.inputValue(), during.ratio.toFixed(2), 'The spinner follows the dragged bulge before release');
                if (finish === 'cancel') {
                    await page.keyboard.press('Escape');
                    await page.mouse.up();
                    assert.equal((await read()).originalRatio, before.originalRatio);
                    assert.equal(await field.inputValue(), before.ratio.toFixed(2), 'Cancel restores the spinner');
                    assert.equal((await read()).undo, before.undo);
                } else {
                    await page.mouse.up();
                    const after = await read();
                    assert.ok(Math.abs(after.originalRatio - during.committedRatio) < 1e-9,
                        'Commit preserves the preview after PCB position rounding');
                    assert.equal(after.undo, before.undo + 1);
                    await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
                    assert.equal(await field.inputValue(), before.ratio.toFixed(2), 'Undo restores the spinner');
                    await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
                    assert.equal(await field.inputValue(), after.ratio.toFixed(2), 'Redo restores the spinner');
                    assert.equal((await read()).undo, after.undo, 'Synchronization adds no extra history');
                }
                await page.keyboard.up('Shift');
            }
        },
    })),
    {
        name: 'pcb-track-node-position-spinners-follow-drag',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const [{ Track }, { AddTrackCommand }, { selectTrackOrVia, selectTrackNode }] = await Promise.all([
                    import('/src/shapes/track.js'), import('/src/pcb/modules/track-commands.js'),
                    import('/src/pcb/modules/track-select.js'),
                ]);
                const track = new Track({ id: 'position-spinner-track',
                    points: [{ x: 25.2, y: -30 }, { x: 40.2, y: -30 }, { x: 40.2, y: -45 }] });
                app.history.execute(new AddTrackCommand(app, track));
                app.viewport.setGridSize(0.127);
                selectTrackOrVia(app, { type: 'track', track });
                selectTrackNode(app, track, 'n1');
            });
            const xField = page.locator('#pcbPropTrackNodeX');
            const yField = page.locator('#pcbPropTrackNodeY');
            const read = () => page.evaluate(() => {
                const app = window.bootstrap.pcbApp;
                const original = app.pcbDocument.tracks.find(track => track.id === 'position-spinner-track');
                const displayed = app.tracks.find(track => track.id === original.id);
                return { point: { ...original.nodes.get('n1') }, preview: { ...displayed.nodes.get('n1') },
                    undo: app.history.undoStack.length };
            });
            const assertFields = async point => {
                assert.equal(await xField.inputValue(), point.x.toFixed(3));
                assert.equal(await yField.inputValue(), (-point.y).toFixed(3));
            };
            assert.equal(await xField.inputValue(), '40.200');
            assert.equal(await yField.inputValue(), '30.000');
            for (const axis of ['X', 'Y']) {
                const { start, during } = await stepSpinnerOneRun(page, `#pcbPropTrackNode${axis}`, 3, read);
                assert.deepEqual(during.point, start.point, 'Spinner previews leave the authored nodes unchanged');
                const distance = axis === 'X' ? during.preview.x - start.point.x : start.point.y - during.preview.y;
                assert.ok(distance > 0.25, `${axis} advances through every fractional grid step`);
                await assertFields(during.preview);
                await page.waitForFunction(depth => window.bootstrap.pcbApp.history.undoStack.length === depth + 1, start.undo);
                assert.deepEqual((await read()).point, during.preview, 'Settling commits the exact preview');
            }
            await xField.fill('42.2');
            await xField.press('Enter');
            assert.equal(await xField.inputValue(), '42.200');
            const beforeCancel = await read();
            await xField.fill('55.1234');
            assert.deepEqual((await read()).point, beforeCancel.point);
            await xField.press('Escape');
            await assertFields(beforeCancel.point);
            await xField.blur();
            await page.evaluate(() => { window.bootstrap.pcbApp.viewport.snapToGrid = false; });

            for (const finish of ['cancel', 'commit']) {
                const before = await read();
                const from = await screenPoint(page, before.point.x, before.point.y);
                const to = await screenPoint(page, before.point.x + 2.3, before.point.y + 1.7);
                await page.mouse.move(from.x, from.y);
                await page.keyboard.down('Shift');
                await page.mouse.down();
                await page.mouse.move(to.x, to.y, { steps: 8 });
                const during = await read();
                assert.deepEqual(during.point, before.point, 'Dragging leaves the authored node unchanged until release');
                assert.ok(during.preview.x - before.point.x > 2);
                assert.ok(during.preview.y - before.point.y > 1.4);
                await assertFields(during.preview);
                if (finish === 'cancel') {
                    await page.keyboard.press('Escape');
                    await page.mouse.up();
                    assert.deepEqual((await read()).point, before.point);
                    await assertFields(before.point);
                } else {
                    await page.mouse.up();
                    const after = await read();
                    assert.deepEqual(after.point, {
                        x: pcbCoordinate(during.preview.x), y: pcbCoordinate(during.preview.y),
                    }, 'Drop commits the rounded preview position');
                    await assertFields(after.point);
                    assert.equal(after.undo, before.undo + 1);
                    await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
                    assert.deepEqual((await read()).point, before.point);
                    await assertFields(before.point);
                    await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
                    assert.deepEqual((await read()).point, after.point);
                    await assertFields(after.point);
                }
                await page.keyboard.up('Shift');
            }
        },
    },
    {
        name: 'pcb-position-three-decimals-held-spinner',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const [{ Pad }, { AddPadCommand }, { setPcbSelection }, { showPcbSelectionProperties }] = await Promise.all([
                    import('/src/shapes/pad.js'), import('/src/pcb/modules/pad-commands.js'),
                    import('/src/pcb/modules/selection-registry.js'), import('/src/pcb/modules/selection-interaction.js'),
                ]);
                const pad = new Pad({ x: 17.399, y: -25 });
                app.history.execute(new AddPadCommand(app, pad));
                app.viewport.setGridSize(0.127);
                setPcbSelection(app, [{ kind: 'pad', object: pad }]);
                showPcbSelectionProperties(app);
            });
            const field = page.locator('#pcbPropPadX');
            await field.focus();
            let previous = Number(await field.inputValue());
            for (let index = 0; index < 8; index++) {
                await page.keyboard.down('ArrowUp');
                const value = await field.inputValue();
                assert.match(value, /^\d+\.\d{3}$/);
                assert.ok(Number(value) - previous > 0.12, 'held keyboard stepping always advances on the fractional grid');
                previous = Number(value);
            }
            await page.keyboard.up('ArrowUp');
            for (let index = 0; index < 8; index++) {
                await page.keyboard.down('ArrowDown');
                const value = await field.inputValue();
                assert.match(value, /^\d+\.\d{3}$/);
                assert.ok(previous - Number(value) > 0.12, 'held downward stepping also advances');
                previous = Number(value);
            }
            await page.keyboard.up('ArrowDown');
            await field.blur();
            await field.fill('12.2');
            await field.press('Enter');
            await field.blur();
            assert.equal(await field.inputValue(), '12.200', 'typed values are zero-padded after committing');
            assert.equal(await page.locator('#pcbPropPadY').inputValue(), '25.000');
            const box = await field.boundingBox();
            await page.mouse.move(box.x + box.width - 6, box.y + box.height / 4);
            await page.mouse.down();
            await page.waitForTimeout(1100);
            await page.mouse.up();
            await field.blur();
            assert.ok(Number(await field.inputValue()) > 12.7, 'holding the native arrow keeps stepping');
            assert.match(await field.inputValue(), /^\d+\.\d{3}$/);
        },
    },
    {
        name: 'pcb-position-spinner-pointer-uses-committed-coordinate',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const [{ Pad }, { AddPadCommand }, { setPcbSelection }, { showPcbSelectionProperties }] = await Promise.all([
                    import('/src/shapes/pad.js'), import('/src/pcb/modules/pad-commands.js'),
                    import('/src/pcb/modules/selection-registry.js'), import('/src/pcb/modules/selection-interaction.js'),
                ]);
                const pad = new Pad({ x: 12.19249, y: -25 });
                app.history.execute(new AddPadCommand(app, pad));
                app.viewport.setGridSize(0.127);
                setPcbSelection(app, [{ kind: 'pad', object: pad }]);
                showPcbSelectionProperties(app);
            });
            const field = page.locator('#pcbPropPadX');
            assert.equal(await field.inputValue(), '12.192');
            const box = await field.boundingBox();
            await page.mouse.click(box.x + box.width - 6, box.y + box.height * 0.75);
            await page.waitForTimeout(700);
            assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.pads[0].x), 12.065,
                'Down arrow steps from the committed three-decimal coordinate');
            assert.equal(await field.inputValue(), '12.065');
            await page.mouse.click(box.x + box.width - 6, box.y + box.height * 0.25);
            await page.waitForFunction(() => window.bootstrap.pcbApp.pcbDocument.pads[0].x === 12.192);
            assert.equal(await field.inputValue(), '12.192');
            await field.fill('12.34567');
            await field.click({ position: { x: 8, y: 8 } });
            assert.equal(await field.inputValue(), '12.34567', 'Clicking preserves an in-progress typed edit');
            await page.mouse.click(box.x + box.width - 6, box.y + box.height * 0.25);
            await page.waitForFunction(() => window.bootstrap.pcbApp.pcbDocument.pads[0].x === 12.446);
            assert.equal(await field.inputValue(), '12.446', 'The arrow steps from the typed value');
        },
    },
    {
        name: 'pcb-shape-position-fields-follow-drag',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const { AddBoardShapeCommand } = await import('/src/pcb/modules/shape-commands.js');
                const shapes = [
                    { id: 'drag-circle', kind: 'circle', layer: 'top-silk', x: 25.23456789, y: -30.12345678, radius: 3, lineWidth: 0.2 },
                    { id: 'drag-image', kind: 'image', layer: 'top-silk', name: 'Test', filled: true, lineWidth: 0.05,
                        points: [{ x: 45, y: -35 }, { x: 51, y: -35 }, { x: 51, y: -29 }, { x: 45, y: -29 }],
                        artwork: { width: 1, height: 1, rectangles: [{ x: 0, y: 0, width: 1, height: 1 }] } },
                ];
                for (const shape of shapes) app.history.execute(new AddBoardShapeCommand(app, shape));
                app.viewport.snapToGrid = false;
            });
            for (const test of [
                { x: 27.32, y: -27.88, grabX: 25.23456789, grabY: -30.12345678, field: '#pcbPropShapeX' },
                { x: 48, y: -32, field: '#pcbPropImageX' },
                { x: 0, y: -50, field: '#pcbPropShapeX' },
            ]) {
                await clickWorld(page, 'pcb', test.x, test.y);
                await page.locator(test.field).waitFor();
                const before = Number(await page.locator(test.field).inputValue());
                const yField = test.field.replace(/X$/, 'Y');
                const beforeY = Number(await page.locator(yField).inputValue());
                const grabX = test.grabX ?? test.x, grabY = test.grabY ?? test.y;
                const from = await screenPoint(page, grabX, grabY);
                const to = await screenPoint(page, grabX + 3.2, grabY + 2.1);
                await page.mouse.move(from.x, from.y);
                if (test.x === 27.32) await page.keyboard.down('Shift');
                await page.mouse.down();
                await page.mouse.move(to.x, to.y, { steps: 8 });
                const during = await page.locator(test.field).inputValue();
                const duringY = await page.locator(yField).inputValue();
                assert.match(during, /^-?\d+\.\d{3}$/);
                assert.match(duringY, /^-?\d+\.\d{3}$/);
                assert.ok(Number(during) - before > 2, `${test.field} at ${test.x},${test.y} follows the shape drag before release: ${before} -> ${during}`);
                assert.ok(beforeY - Number(duringY) > 1.5, `${yField} follows the shape drag before release`);
                await page.mouse.up();
                if (test.x === 27.32) await page.keyboard.up('Shift');
                if (test.x === 27.32) {
                    const beforeClick = await page.evaluate(() => {
                        const app = window.bootstrap.pcbApp;
                        const circle = app.pcbDocument.boardShapes.find(shape => shape.id === 'drag-circle');
                        return { x: circle.x, y: circle.y, undo: app.history.undoStack.length };
                    });
                    assert.equal(beforeClick.x, pcbCoordinate(beforeClick.x), 'The dragged circle uses committed PCB precision');
                    assert.equal(beforeClick.y, pcbCoordinate(beforeClick.y), 'The dragged circle uses committed PCB precision');
                    for (const selector of [test.field, yField]) {
                        const field = page.locator(selector);
                        const displayed = await field.inputValue();
                        await field.click({ position: { x: 8, y: 8 } });
                        assert.equal(await field.inputValue(), displayed, `${selector} keeps three decimals when clicked`);
                    }
                    assert.deepEqual(await page.evaluate(() => {
                        const app = window.bootstrap.pcbApp;
                        const circle = app.pcbDocument.boardShapes.find(shape => shape.id === 'drag-circle');
                        return { x: circle.x, y: circle.y, undo: app.history.undoStack.length };
                    }), beforeClick, 'Focusing position fields does not change geometry or history');
                }
            }
        },
    },
    {
        name: 'pcb-position-fractional-grid-spinners',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const [{ Pad }, { Via }, { AddPadCommand }, { AddViaCommand }, { Component },
                    { BuiltInComponents }, { syncFromSchematic }] = await Promise.all([
                    import('/src/shapes/pad.js'), import('/src/shapes/via.js'),
                    import('/src/pcb/modules/pad-commands.js'), import('/src/pcb/modules/track-commands.js'),
                    import('/src/components/Component.js'), import('/src/components/BuiltInComponents.js'),
                    import('/src/pcb/modules/schematic-sync.js'),
                ]);
                const component = new Component(BuiltInComponents.find(item => item.footprintShapes?.length),
                    { id: 'spinner-component', reference: 'R1' });
                app.project.schematicDocument.components.push(component);
                syncFromSchematic(app);
                const placement = app.placements.get(component.id);
                app.pcbDocument.placementState.record(component.id, { ...placement, x: 17.399, y: -25.1234 });
                syncFromSchematic(app);
                app.history.execute(new AddPadCommand(app, new Pad({ x: 17.399, y: -35.1234, size: 1.5, drill: 0.5 })));
                app.history.execute(new AddViaCommand(app, new Via({ x: 18.415, y: -48.895, diameter: 0.61, drill: 0.305 })));
                app.viewport.setGridSize(0.127);
                app.viewport.fitToBounds(0, -65, 45, -10);
            });
            for (const kind of ['pad', 'via', 'component']) {
                await page.evaluate(async kind => {
                    const app = window.bootstrap.pcbApp;
                    const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
                    const { showPcbSelectionProperties } = await import('/src/pcb/modules/selection-interaction.js');
                    const object = kind === 'pad' ? app.pcbDocument.pads[0]
                        : kind === 'via' ? app.pcbDocument.vias[0] : 'spinner-component';
                    setPcbSelection(app, [{ kind, object }]);
                    showPcbSelectionProperties(app);
                }, kind);
                const origin = await page.evaluate(kind => {
                    const app = window.bootstrap.pcbApp;
                    const object = kind === 'pad' ? app.pcbDocument.pads[0]
                        : kind === 'via' ? app.pcbDocument.vias[0] : app.placements.get('spinner-component');
                    app.viewport.snapToGrid = false;
                    return { x: object.x, y: object.y };
                }, kind);
                const from = await screenPoint(page, origin.x, origin.y);
                const to = await screenPoint(page, origin.x + 3.2, origin.y + 2.1);
                await page.mouse.move(from.x, from.y);
                await page.mouse.down();
                await page.mouse.move(to.x, to.y, { steps: 8 });
                const prefix = kind === 'component' ? 'Comp' : kind === 'pad' ? 'Pad' : 'Via';
                const dragFields = await page.evaluate(([kind, prefix]) => {
                    const app = window.bootstrap.pcbApp;
                    const object = kind === 'pad' ? app.pads[0] : kind === 'via' ? app.vias[0] : app.placements.get('spinner-component');
                    return {
                        actual: [object.x, -object.y],
                        shown: ['X', 'Y'].map(axis => document.querySelector(`#pcbProp${prefix}${axis}`).value),
                    };
                }, [kind, prefix]);
                assert.ok(dragFields.actual[0] - origin.x > 2, `${kind} really moves during the drag: ${JSON.stringify(dragFields)}`);
                assert.deepEqual(dragFields.shown, dragFields.actual.map(value => value.toFixed(3)),
                    `${kind} X/Y fields follow the live drag with three padded decimals`);
                await page.mouse.up();
                for (const axis of ['X', 'Y']) {
                    const selector = `#pcbProp${kind === 'component' ? 'Comp' : kind === 'pad' ? 'Pad' : 'Via'}${axis}`;
                    const coordinate = () => page.evaluate(([kind, axis]) => {
                        const app = window.bootstrap.pcbApp;
                        const object = kind === 'pad' ? app.pcbDocument.pads[0]
                            : kind === 'via' ? app.pcbDocument.vias[0] : app.placements.get('spinner-component');
                        return object[axis.toLowerCase()];
                    }, [kind, axis]);
                    await page.locator(selector).waitFor();
                    assert.match(await page.locator(selector).inputValue(), /^-?\d+\.\d{3}$/, 'positions have three padded decimals');
                    const before = Number(await page.locator(selector).inputValue());
                    const depth = await page.evaluate(() => window.bootstrap.pcbApp.history.undoStack.length);
                    await stepSpinnerOneRun(page, selector, 3, () => page.locator(selector).inputValue());
                    await page.waitForFunction(count => window.bootstrap.pcbApp.history.undoStack.length === count + 1, depth);
                    const after = Number(await page.locator(selector).inputValue());
                    const firstRunCoordinate = await coordinate();
                    assert.ok(after - before > 0.25, `${kind} ${axis} advances on every fractional grid step`);
                    await stepSpinner(page, selector);
                    await page.waitForFunction(count => window.bootstrap.pcbApp.history.undoStack.length === count + 1, depth + 1);
                    assert.ok(Number(await page.locator(selector).inputValue()) - after > 0.12,
                        `${kind} ${axis} continues advancing after the first run commits`);
                    const moved = await coordinate();
                    await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
                    assert.ok(Math.abs((await coordinate()) - firstRunCoordinate) < 1e-8,
                        `${kind} ${axis} undo restores the first run`);
                    await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
                    assert.ok(Math.abs((await coordinate()) - moved) < 1e-8, `${kind} ${axis} redo restores the move`);
                }
            }
            await page.evaluate(async () => {
                const { readProjectFile } = await import('/src/core/FileManager.js');
                const app = window.bootstrap.pcbApp;
                let savedBlob;
                const handle = {
                    name: 'spinner.cpcb',
                    createWritable: async () => ({ write: async blob => { savedBlob = blob; }, close: async () => {} }),
                };
                const saved = await app.project.fileManager.saveToHandle(window.bootstrap.project.serialize(), handle);
                if (!saved.success) throw new Error(saved.error || 'Save failed');
                const reopened = await readProjectFile(savedBlob);
                const { normalizePcbSection } = await import('/src/core/project-field-aliases.js');
                const pcb = normalizePcbSection(reopened.pcb);
                for (const object of [...pcb.pads, ...pcb.vias, ...Object.values(pcb.placements)]) {
                    for (const axis of ['x', 'y']) {
                        if (Math.abs(object[axis] * 1000 - Math.round(object[axis] * 1000)) > 1e-7) {
                            throw new Error(`Saved ${axis} exceeds three decimals`);
                        }
                    }
                }
            });
            await saveAndReopen(page, 'pcb');
        },
    },
    {
        name: 'via-diameter-fractional-minimum-spinner',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const [{ Via }, { AddViaCommand }, { setPcbSelection }, { showPcbSelectionProperties }] = await Promise.all([
                    import('/src/shapes/via.js'), import('/src/pcb/modules/track-commands.js'),
                    import('/src/pcb/modules/selection-registry.js'), import('/src/pcb/modules/selection-interaction.js'),
                ]);
                const vias = [20, 30].map(x => new Via({ x, y: -30, diameter: 0.61, drill: 0.305 }));
                for (const via of vias) app.history.execute(new AddViaCommand(app, via));
                setPcbSelection(app, [{ kind: 'via', object: vias[0] }]);
                showPcbSelectionProperties(app);
            });
            const selector = '#pcbPropViaDia';
            const depth = await page.evaluate(() => window.bootstrap.pcbApp.history.undoStack.length);
            await stepSpinnerOneRun(page, selector, 3, () => page.locator(selector).inputValue());
            await page.waitForFunction(count => window.bootstrap.pcbApp.history.undoStack.length === count + 1, depth);
            const after = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.vias[0].diameter);
            assert.ok(after > 0.75, 'diameter advances through three steps with a 0.305 mm minimum');
            await stepSpinner(page, selector);
            await page.waitForFunction(count => window.bootstrap.pcbApp.history.undoStack.length === count + 1, depth + 1);
            assert.ok((await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.vias[0].diameter)) - after > 0.049,
                'diameter continues advancing after the first run commits');
            await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
            assert.ok(Math.abs((await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.vias[0].diameter)) - after) < 1e-8);
            await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
            assert.ok((await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.vias[0].diameter)) > after);

            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const vias = app.pcbDocument.vias;
                vias[1].locked = true;
                const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
                const { showPcbSelectionProperties } = await import('/src/pcb/modules/selection-interaction.js');
                setPcbSelection(app, vias.map(via => ({ kind: 'via', object: via })));
                showPcbSelectionProperties(app);
            });
            const multi = '#pcbPropIntersection_diameter';
            await page.locator(multi).waitFor();
            await page.locator(multi).fill('0.61');
            await page.locator(multi).press('Enter');
            await stepSpinner(page, multi, 3);
            await page.waitForTimeout(700);
            const diameters = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.vias.map(via => via.diameter));
            assert.ok(diameters[0] > 0.75, 'mixed-selection via diameter advances across fractional steps');
            assert.equal(diameters[1], 0.61, 'locked via remains unchanged');
        },
    },
    {
        name: 'board-outline-position-fractional-grid-spinner',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const outline = app.pcbDocument.boardShapes.find(shape => shape.layer === 'board-outline');
                outline.points = [
                    { x: 9.53, y: -88.9892 }, { x: 85.73, y: -88.9892 },
                    { x: 85.73, y: -9.6 }, { x: 9.53, y: -9.6 },
                ];
                app.viewport.setGridSize(0.127);
                const { renderBoardShape } = await import('/src/pcb/modules/board-shape-render.js');
                renderBoardShape(app, outline);
            });
            await clickWorld(page, 'pcb', 9.53, -49.2946);
            await page.locator('#pcbPropShapeX').waitFor();
            const read = () => page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const outline = app.pcbDocument.boardShapes.find(shape => shape.layer === 'board-outline');
                const { displayedBoardShape } = await import('/src/pcb/modules/board-shapes.js');
                return {
                    point: { ...outline.points[0] },
                    preview: { ...displayedBoardShape(app, outline).points[0] },
                    undo: app.history.undoStack.length,
                };
            });
            const { start, during } = await stepSpinnerOneRun(page, '#pcbPropShapeX', 3, read);
            assert.deepEqual(during.point, start.point, 'spinner preview leaves the model unchanged');
            assert.ok(during.preview.x - start.point.x > 0.3, 'each fractional X step moves the outline preview');
            await page.waitForFunction(depth => window.bootstrap.pcbApp.history.undoStack.length === depth + 1, start.undo);
            const committed = await read();
            assert.ok(Math.abs(committed.point.x - during.preview.x) < 1e-8, 'the full X preview is committed');
            await stepSpinner(page, '#pcbPropShapeX');
            await page.waitForFunction(depth => window.bootstrap.pcbApp.history.undoStack.length === depth + 1, committed.undo);
            const next = await read();
            assert.ok(next.point.x - committed.point.x > 0.12, 'a new spinner run continues moving X');
            await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
            assert.ok(Math.abs((await read()).point.x - committed.point.x) < 1e-8, 'undo restores the previous X');
            await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
            assert.ok(Math.abs((await read()).point.x - next.point.x) < 1e-8, 'redo restores the moved X');

            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                app.viewport.setGridSize(0.127);
                const { showBoardShapeProperties } = await import('/src/pcb/modules/board-shape-properties.js');
                showBoardShapeProperties(app, app.boardShapes.find(shape => shape.layer === 'board-outline'));
            });
            const y = await stepSpinnerOneRun(page, '#pcbPropShapeY', 3, read);
            assert.ok(y.start.point.y - y.during.preview.y > 0.3, 'each fractional Y step moves the outline preview');
            await page.waitForFunction(depth => window.bootstrap.pcbApp.history.undoStack.length === depth + 1, y.start.undo);
            assert.equal((await read()).point.y, pcbCoordinate(y.during.preview.y), 'the rounded Y preview is committed');
        },
    },
    {
        name: 'schematic-multi-text-size-spinner-persists',
        async run(page, url) {
            await openSchematic(page, url);
            await page.evaluate(async () => {
                const { Text } = await import('/src/shapes/text.js');
                const { Wire } = await import('/src/shapes/wire.js');
                const { Net } = await import('/src/shapes/net.js');
                const { attachLabelToTarget } = await import('/src/schematic/modules/label-attachment.js');
                const app = window.bootstrap.schematicApp;
                const wire = new Wire({ points: [{ x: 10, y: 8 }, { x: 30, y: 8 }] });
                const texts = Array.from({ length: 9 }, (_, i) => new Text({
                    x: 10 + i * 10, y: 10, text: `Text ${i}`, fontSize: 2,
                }));
                const net = new Net({ x: 30, y: 20, net: 'VCC' });
                texts[1] = net.ensureLabelText(2.5);
                attachLabelToTarget(texts[0], wire, { x: 10, y: 8 });
                app.shapes.push(wire, net, ...texts);
                app.updateSelectableItems();
                for (const text of texts) app.selection.select(text, true);
                app.renderShapes(true);
                app.updatePropertiesPanel(app.selection.getSelection());
            });
            const field = page.locator('#prop_fontSize');
            await field.waitFor({ state: 'visible' });
            const box = await field.boundingBox();
            await page.mouse.click(box.x + box.width - 8, box.y + box.height * 0.25);
            const shown = Number(await field.inputValue());
            assert.ok(shown > 0);
            await page.waitForTimeout(800);
            const sizes = await page.evaluate(() => window.bootstrap.schematicApp.selection.getSelection().map(s => s.fontSize));
            assert.deepEqual(sizes, Array(9).fill(shown), 'all nine text sizes survive the settled commit with an attached label first');
            await saveAndReopen(page, 'schematic');
            const reopened = await page.evaluate(() => {
                const app = window.bootstrap.schematicApp;
                return {
                    sizes: app.shapes.filter(s => s.type === 'text').map(s => s.fontSize),
                    linked: app.shapes.find(s => s.type === 'net').labelText?.parentComponent?.type,
                };
            });
            assert.deepEqual(reopened.sizes, Array(9).fill(shown), 'wire and Net Text sizes survive the editor reload');
            assert.equal(reopened.linked, 'net');
        },
    },
    {
        name: 'schematic-net-text-copy-keeps-size',
        async run(page, url) {
            await openSchematic(page, url);
            const result = await page.evaluate(async () => {
                const { Net } = await import('/src/shapes/net.js');
                const { copySelection, beginPastePreview, confirmPaste } = await import('/src/schematic/modules/clipboard.js');
                const app = window.bootstrap.schematicApp;
                const net = new Net({ x: 10, y: 10, net: 'VCC' });
                net.ensureLabelText(3.5);
                app.addShape(net);
                app.selection.select(net);
                app.selection.select(net.labelText, true);
                copySelection(app);
                beginPastePreview(app);
                confirmPaste(app, { x: 40, y: 40 });
                const pasted = app.shapes.find(s => s.type === 'net' && s !== net);
                const result = {
                    size: pasted.labelText.fontSize,
                    linked: pasted.labelText.parentComponent === pasted,
                    labels: app.shapes.filter(s => s.type === 'text').length,
                };
                app.history.undo();
                result.undoLabels = app.shapes.filter(s => s.type === 'text').length;
                app.history.redo();
                result.redoSize = pasted.labelText.fontSize;
                return result;
            });
            assert.deepEqual(result, { size: 3.5, linked: true, labels: 2, undoLabels: 1, redoSize: 3.5 });
            await saveAndReopen(page, 'schematic');
        },
    },
    {
        name: 'spinner-runs-commit-once-settled',
        async run(page, url) {
            await openPcb(page, url);
            await drawSilkLine(page);
            await clickAt(page, 25, -20);
            const field = '#pcbPropShapeLineWidth';
            await page.locator(field).waitFor();

            const { start, during } = await stepSpinnerOneRun(page, field, 3, () => state(page));
            assert.equal(during.undo, start.undo, 'no undo step while the run is settling');
            const shown = Number(await page.locator(field).inputValue());
            assert.ok(shown > start.width, 'the field shows the stepped value');
            await page.waitForTimeout(700);
            const settled = await state(page);
            assert.equal(settled.undo, start.undo + 1, 'the run commits as one undo step');
            assert.ok(Math.abs(settled.width - shown) < 1e-9, 'the committed width is the last step');

            const { start: beforeRun } = await stepSpinnerOneRun(page, field, 2, () => state(page));
            await page.locator('[data-tab="pcb-home"]').click();
            await page.locator('#pcbUndoBtn').click();
            await page.waitForTimeout(100);
            const undone = await state(page);
            assert.ok(Math.abs(undone.width - beforeRun.width) < 1e-9, 'undo during a run undoes the whole run');
            assert.equal(undone.undo, beforeRun.undo, 'the flushed run was its own undo step');
            assert.equal(undone.redo, 1, 'and it can be redone');
            await page.waitForTimeout(600);
            assert.deepEqual(await state(page), undone, 'nothing commits after the flushed run');
        },
    },
];
