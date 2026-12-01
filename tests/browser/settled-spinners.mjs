import assert from 'node:assert/strict';
import { clickWorld, openPcb, openSchematic, saveAndReopen, stepSpinner, stepSpinnerOneRun } from './helpers/editor-helpers.mjs';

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
                for (const axis of ['X', 'Y']) {
                    const selector = `#pcbProp${kind === 'component' ? 'Comp' : kind === 'pad' ? 'Pad' : 'Via'}${axis}`;
                    const coordinate = () => page.evaluate(([kind, axis]) => {
                        const app = window.bootstrap.pcbApp;
                        const object = kind === 'pad' ? app.pcbDocument.pads[0]
                            : kind === 'via' ? app.pcbDocument.vias[0] : app.placements.get('spinner-component');
                        return object[axis.toLowerCase()];
                    }, [kind, axis]);
                    await page.locator(selector).waitFor();
                    const before = Number(await page.locator(selector).inputValue());
                    const depth = await page.evaluate(() => window.bootstrap.pcbApp.history.undoStack.length);
                    await stepSpinnerOneRun(page, selector, 3, () => page.locator(selector).inputValue());
                    await page.waitForFunction(count => window.bootstrap.pcbApp.history.undoStack.length === count + 1, depth);
                    const after = Number(await page.locator(selector).inputValue());
                    assert.ok(after - before > 0.25, `${kind} ${axis} advances on every fractional grid step`);
                    await stepSpinner(page, selector);
                    await page.waitForFunction(count => window.bootstrap.pcbApp.history.undoStack.length === count + 1, depth + 1);
                    assert.ok(Number(await page.locator(selector).inputValue()) - after > 0.12,
                        `${kind} ${axis} continues advancing after the first run commits`);
                    const moved = await coordinate();
                    await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
                    assert.ok(Math.abs((await coordinate()) - (axis === 'Y' ? -after : after)) < 1e-8,
                        `${kind} ${axis} undo restores the first run`);
                    await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
                    assert.ok(Math.abs((await coordinate()) - moved) < 1e-8, `${kind} ${axis} redo restores the move`);
                }
            }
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
                app.viewport.setGridSize(0.0254);
                const { showBoardShapeProperties } = await import('/src/pcb/modules/board-shape-properties.js');
                showBoardShapeProperties(app, app.boardShapes.find(shape => shape.layer === 'board-outline'));
            });
            const y = await stepSpinnerOneRun(page, '#pcbPropShapeY', 3, read);
            assert.ok(y.start.point.y - y.during.preview.y > 0.06, 'each finer fractional Y step moves the outline preview');
            await page.waitForFunction(depth => window.bootstrap.pcbApp.history.undoStack.length === depth + 1, y.start.undo);
            assert.ok(Math.abs((await read()).point.y - y.during.preview.y) < 1e-8, 'the full Y preview is committed');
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
