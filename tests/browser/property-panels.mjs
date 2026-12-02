import assert from 'node:assert/strict';
import { openPcb, openSchematic, stepSpinnerOneRun, waitForPage } from './helpers/editor-helpers.mjs';

// Properties panels are descriptions rendered by shared/ui/property-fields.js. These
// scenarios drive real panels: rows, mixed/locked states, live preview and settled commit.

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

const rows = page => page.locator('#pcbPropsItems > .prop-row').evaluateAll(list => list.map(row => row.dataset.prop));
const title = page => page.locator('#pcbPropsContent .ribbon-group-title').textContent();
const activeTab = page => page.locator('#ribbonPCB .ribbon-tab.active').getAttribute('data-tab');
const pads = page => page.evaluate(() => {
    const app = window.bootstrap.pcbApp;
    return { sizes: app.pads.map(pad => pad.size), undo: app.history.undoStack.length };
});

export const scenarios = [
    {
        name: 'empty-properties-panels-share-message-and-muted-colour',
        async run(page, url) {
            const readPlaceholder = locator => locator.evaluate(node => ({
                text: node.textContent, colour: getComputedStyle(node).color,
            }));
            await openSchematic(page, url);
            await page.locator('[data-tab="properties"]').click();
            const schematic = page.locator('#propertiesPanel .props-placeholder');
            await schematic.waitFor({ state: 'visible' });
            const shown = await readPlaceholder(schematic);
            assert.equal(shown.text, 'Click an object to see its properties');
            assert.equal(await page.locator('#propertiesPanel .prop-summary').count(), 0);
            await openPcb(page, url);
            await page.locator('[data-tab="pcb-properties"]').click();
            const pcb = page.locator('#pcbPropsItems .props-placeholder');
            await pcb.waitFor({ state: 'visible' });
            assert.deepEqual(shown, await readPlaceholder(pcb), 'The empty panels use the same message and grey text');
        },
    },
    {
        name: 'pad-properties-panel-from-a-description',
        async run(page, url) {
            await openPcb(page, url);
            await page.locator('[data-tab="pcb-home"]').click();
            await page.locator('#pcbToolPad').click();
            assert.equal(await title(page), 'New Pad');
            assert.deepEqual(await rows(page), ['padShape', 'layer', 'net', 'size', 'drill'], 'tool defaults: round pads have no ratio or rotation');
            await clickAt(page, 20, -20);
            await clickAt(page, 30, -20);
            await page.keyboard.press('Escape');
            await page.locator('[data-tab="pcb-home"]').click();
            await page.locator('#pcbToolSelect').click();
            await clickAt(page, 20, -20);
            assert.equal(await title(page), 'Pad');
            assert.deepEqual(await rows(page), ['locked', 'padShape', 'layer', 'net', 'x', 'y', 'size', 'drill']);
            const size = Number(await page.locator('#pcbPropPadSize').inputValue());

            const { start, during } = await stepSpinnerOneRun(page, '#pcbPropPadSize', 3, () => pads(page));
            assert.equal(during.undo, start.undo, 'no undo step while the run settles');
            assert.equal(await page.locator('#pcbPropPadSize').evaluate(input => input === document.activeElement), true,
                'the stepped field keeps focus through the live preview');
            await page.waitForTimeout(700);
            const after = await pads(page);
            assert.equal(after.undo, start.undo + 1, 'one undo step');
            assert.ok(after.sizes[0] > size, 'the pad grew');
            assert.equal(after.sizes[1], start.sizes[1], 'the other pad is untouched');
            assert.equal(await page.locator('#pcbPropPadDrill').getAttribute('max'), String(after.sizes[0]),
                'the drill limit follows the size');

            await page.selectOption('#pcbPropPadShape', 'rectangle');
            assert.deepEqual(await rows(page), ['locked', 'padShape', 'layer', 'net', 'x', 'y', 'size', 'ratio', 'drill', 'rotation'],
                'an elongated pad shows ratio and rotation');
            await page.locator('#pcbPropObjectLocked').check();
            assert.equal(await page.locator('#pcbPropPadSize').isDisabled(), true, 'a locked pad is read-only');
            assert.equal(await page.locator('#pcbPropPadNet + details').count(), 0, 'and offers no net menu');
            await page.locator('#pcbPropObjectLocked').uncheck();
            assert.equal(await page.locator('#pcbPropPadSize').isDisabled(), false);

            await clickAt(page, 25, -10);
            await page.keyboard.press('Control+a');
            assert.match(await title(page), /^(?:Mixed|[A-Za-z ]+) \(\d+ selected\)$/, 'Select All shows the multi-selection panel');
            assert.equal((await rows(page))[0], 'locked', 'whose shared Locked row comes first');
            assert.equal(await page.locator('#pcbPropIntersection_locked').isChecked(), false);
        },
    },
    {
        name: 'fill-tool-properties-like-the-other-drawing-tools',
        async run(page, url) {
            await openPcb(page, url);
            await page.locator('[data-tab="pcb-home"]').click();
            await page.locator('#pcbToolFill').click();
            assert.equal(await title(page), 'New Fill', 'the Fill tool shows its Properties');
            assert.deepEqual(await rows(page), ['layer', 'net', 'cornerRadius']);
            await page.locator('#pcbPropFillToolNet').fill('GND');
            await page.locator('#pcbPropFillToolNet').press('Enter');
            await page.locator('#pcbPropFillToolCornerRadius').fill('1.5');
            await page.locator('#pcbPropFillToolCornerRadius').press('Enter');
            for (const [x, y] of [[10, -10], [30, -10], [30, -30], [10, -30]]) {
                await clickAt(page, x, y);
                assert.equal(await activeTab(page), 'pcb-properties', `placing corner (${x}, ${y}) keeps the Properties tab`);
            }
            await clickAt(page, 10, -10);
            const fill = await page.evaluate(() => {
                const [item] = window.bootstrap.pcbApp.pcbDocument.copperFills;
                return item && { net: item.net, cornerRadius: item.cornerRadius, layer: item.layer };
            });
            assert.deepEqual(fill, { net: 'GND', cornerRadius: 1.5, layer: 'top-copper' }, 'the pour takes the tool settings');
            assert.equal(await title(page), 'Copper Fill', 'a finished pour shows its own Properties');
            await clickAt(page, 40, -10);
            assert.equal(await title(page), 'New Fill', 'starting the next pour shows the tool Properties again');
            assert.equal(await page.locator('#pcbPropFillToolCornerRadius').inputValue(), '1.50', 'the corner radius shows two decimals');
            await page.keyboard.press('Escape');
        },
    },
    {
        name: 'right-click finishes a fill at the cursor like a polygon',
        async run(page, url) {
            await openPcb(page, url);
            const corners = [[10, -10], [30, -10], [30, -30]], cursor = [10, -30];
            for (const tool of ['fill', 'polygon']) {
                await page.evaluate(async tool => {
                    const { selectPcbTool } = await import('/src/pcb/modules/tool-lifecycle.js');
                    selectPcbTool(window.bootstrap.pcbApp, tool);
                }, tool);
                for (const [x, y] of corners) await clickAt(page, x, y);
                const at = await screenPoint(page, ...cursor);
                await page.mouse.move(at.x, at.y);
                await page.mouse.click(at.x, at.y, { button: 'right' });
                const outline = await page.evaluate(tool => {
                    const app = window.bootstrap.pcbApp;
                    const made = tool === 'fill' ? app.copperFills.at(-1)
                        : app.boardShapes.filter(shape => shape.kind === 'polygon').at(-1);
                    return (made?.outline || made?.points || []).map(({ x, y }) => [Math.round(x), Math.round(y)]);
                }, tool);
                assert.deepEqual(outline, [...corners, cursor], `${tool}: a right-click adds the cursor as the last corner`);
            }
        },
    },
    {
        name: 'pour-outline-follows-number-fields-live',
        async run(page, url) {
            await openPcb(page, url);
            await page.locator('[data-tab="pcb-home"]').click();
            await page.locator('#pcbToolFill').click();
            for (const [x, y] of [[10, -10], [40, -10], [40, -30], [10, -30], [10, -10]]) await clickAt(page, x, y);
            assert.equal(await title(page), 'Copper Fill');
            const pour = () => page.evaluate(() => {
                const app = window.bootstrap.pcbApp, fill = app.copperFills[0];
                const group = app.getLayerGroup(fill.layer === 'bottom-copper' ? 'bottom-fill' : 'top-fill');
                return { radius: fill.cornerRadius, undo: app.history.undoStack.length,
                    outline: group.querySelector('.pcb-fill-outline')?.getAttribute('points').split(' ').length,
                    copper: group.querySelectorAll('.pcb-fill-copper').length };
            });
            await page.waitForTimeout(500);
            assert.equal((await pour()).outline, 4);
            const { start, during } = await stepSpinnerOneRun(page, '#pcbPropFillCornerRadius', 4, pour);
            assert.equal(during.radius, start.radius, 'the pour itself waits for the run to settle');
            assert.ok(during.outline > 4, 'its dashed outline already shows the rounded corners');
            assert.equal(during.copper, 0, 'and its copper waits too');
            await page.waitForTimeout(1200);
            const after = await pour();
            assert.ok(after.radius > 0, 'the settled run commits');
            assert.equal(after.undo, start.undo + 1, 'as one undo step');
            assert.ok(after.copper > 0, 'and the copper is poured again');
            await page.selectOption('#pcbPropFillKind', 'circle');
            assert.match(await page.locator('#pcbPropFillDiameter').inputValue(), /^\d+\.\d{2}$/,
                'a circle diameter shows two decimals when first shown');
            const selectedPath = () => page.evaluate(() => {
                const overlay = window.bootstrap.pcbApp.getLayerGroup('selection-overlay');
                return overlay.querySelector('[data-selection-id] path')?.getAttribute('d') || '';
            });
            const { start: pathBefore, during: pathDuring } = await stepSpinnerOneRun(page, '#pcbPropFillDiameter', 3, selectedPath);
            assert.notEqual(pathDuring, pathBefore, 'the selected path follows the live circle outline');
            await page.waitForTimeout(1200);
            assert.equal(await selectedPath(), pathDuring, 'and stays with the committed pour');
        },
    },
    {
        name: 'dragging-a-pour-keeps-its-own-panel-live',
        async run(page, url) {
            await openPcb(page, url);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const { CopperFill } = await import('/src/shapes/copper-fill.js');
                const { AddFillCommand } = await import('/src/pcb/modules/copper-fill-commands.js');
                app.history.execute(new AddFillCommand(app, new CopperFill({ kind: 'circle', x: 30, y: -30, radius: 8, net: 'GND' })));
                window.__panelsOpened = 0;
                const open = app.openPropertyPanel.bind(app);
                app.openPropertyPanel = (...args) => { window.__panelsOpened++; return open(...args); };
            });
            await clickAt(page, 38, -30);
            await page.waitForFunction(() => document.querySelector('#pcbPropsContent .ribbon-group-title')?.textContent === 'Copper Fill',
                null, { timeout: 5000 }).catch(() => {});
            assert.equal(await title(page), 'Copper Fill', 'clicking the pour edge selects it');
            const start = await screenPoint(page, 38, -30), end = await screenPoint(page, 44, -30);
            await page.evaluate(() => { window.__panelsOpened = 0; });
            await page.mouse.move(start.x, start.y);
            await page.mouse.down();
            await page.mouse.move(end.x, end.y, { steps: 10 });
            assert.equal(await title(page), 'Copper Fill', 'the pour keeps its own panel during a drag');
            const live = Number(await page.locator('#pcbPropFillDiameter').inputValue());
            assert.ok(live > 16.5, 'and its Diameter follows the drag');
            assert.ok(await page.evaluate(() => window.__panelsOpened) <= 1, 'updated in place, not reopened on every move');
            await page.mouse.up();
            const radius = await page.evaluate(() => window.bootstrap.pcbApp.pcbDocument.copperFills[0].radius);
            assert.ok(Math.abs(radius * 2 - live) < 0.6, 'the committed pour matches what the panel showed');
        },
    },
    {
        name: 'the first pour drop after opening a board never shows copper at the old spot',
        async run(page, url) {
            await openPcb(page, url);
            // Load the board as a file would, so its pours are computed in the worker and
            // the main thread has not loaded the geometry library yet: the first drop is the
            // one that used to redraw the old copper while that library loaded.
            await page.evaluate(async () => {
                const [{ PcbDocument }, { CopperFill }, { rectangleBoardOutline }] = await Promise.all([
                    import('/src/core/PcbDocument.js'), import('/src/shapes/copper-fill.js'), import('/src/shared/pcb/board-outline.js')]);
                const model = new PcbDocument();
                model.setBoardOutline(rectangleBoardOutline(100, 80));
                model.boardShapes.push(new CopperFill({ kind: 'circle', x: 25, y: -20, radius: 10, net: 'GND' }));
                const project = window.bootstrap.project;
                const data = project.serialize();
                data.pcb = model.serializeSection();
                await project.load(data);
            });
            await waitForPage(page, () => import('/src/pcb/modules/refresh-state.js')
                .then(state => !state.isFillRefreshPending(window.bootstrap.pcbApp)));
            assert.equal(await page.evaluate(async () => (await import('/src/pcb/modules/copper-fill-geom.js')).isClipperReady()), false,
                'a freshly loaded board has not loaded the main-thread geometry library');
            await clickAt(page, 35, -20);
            const from = await screenPoint(page, 25, -20), to = await screenPoint(page, 55, -25);
            await page.mouse.move(from.x, from.y);
            await page.mouse.down();
            for (let index = 1; index <= 15; index++) {
                await page.mouse.move(from.x + (to.x - from.x) * index / 15, from.y + (to.y - from.y) * index / 15);
            }
            // Record where the pour's copper is drawn on every frame after the drop.
            await page.evaluate(() => {
                window.__pourFrames = [];
                const app = window.bootstrap.pcbApp, started = performance.now();
                const sample = () => {
                    for (const element of app.getLayerGroup('top-fill').querySelectorAll('.pcb-fill-copper')) {
                        const box = element.getBBox();
                        if (box.width) window.__pourFrames.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
                    }
                    if (performance.now() - started < 1500) requestAnimationFrame(sample);
                };
                requestAnimationFrame(sample);
            });
            await page.mouse.up();
            await page.waitForTimeout(1700);
            const frames = await page.evaluate(() => window.__pourFrames);
            assert.ok(frames.length, 'the pour is poured again after the drop');
            assert.deepEqual(frames.filter(centre => Math.hypot(centre.x - 25, centre.y + 20) < 5), [],
                'no frame draws the pour\'s copper at its old position');
            const last = frames.at(-1);
            assert.ok(Math.hypot(last.x - 55, last.y + 25) < 1, 'the copper settles at the new position');
        },
    },
];

scenarios.push({
    name: 'schematic multi-selection properties titles name the selection',
    async run(page, url) {
        await openSchematic(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.schematicApp;
            const { createRect } = await import('/src/shapes/polyline.js');
            const { Circle } = await import('/src/shapes/circle.js');
            const rects = [0, 20].map(x => createRect({ x, y: 0, width: 10, height: 5 }));
            const circle = new Circle({ x: 40, y: 0, radius: 5 });
            app.shapes.push(...rects, circle);
            app.updateSelectableItems();
            app.selection.selectMultiple(rects);
            window.__selectionTitleShapes = { rects, circle };
        });
        const heading = page.locator('#propertiesPanel .schematic-property-group .ribbon-group-title');
        const summary = page.locator('#propertiesPanel .prop-summary');
        assert.equal(await heading.textContent(), 'Rectangle (2 selected)');
        assert.equal(await summary.count(), 0, 'selected objects do not repeat the count before the fields');
        await page.locator('#prop_lineWidth').fill('0.5');
        await page.locator('#prop_lineWidth').press('Enter');
        assert.deepEqual(await page.evaluate(() => window.__selectionTitleShapes.rects.map(shape => shape.lineWidth)), [0.5, 0.5],
            'shared properties remain editable');
        await page.evaluate(() => {
            const { rects, circle } = window.__selectionTitleShapes;
            window.bootstrap.schematicApp.selection.selectMultiple([rects[0], circle]);
        });
        assert.equal(await heading.textContent(), 'Mixed (2 selected)');
        assert.equal(await summary.count(), 0, 'mixed selections do not repeat the count');
        assert.equal(await page.locator('#prop_lineWidth').count(), 1, 'mixed selections keep shared properties');
        await page.evaluate(() => {
            const { rects, circle } = window.__selectionTitleShapes;
            window.bootstrap.schematicApp.selection.selectMultiple([...rects, circle]);
        });
        assert.equal(await heading.textContent(), 'Mixed (3 selected)');
        await page.evaluate(() => {
            window.bootstrap.schematicApp.selection.select(window.__selectionTitleShapes.circle);
        });
        assert.equal(await heading.textContent(), 'Circle', 'single selection title is unchanged');
        assert.equal(await summary.count(), 0, 'single selections do not show a count row');
        await page.evaluate(() => window.bootstrap.schematicApp.selection.clearSelection());
        assert.equal(await summary.count(), 0, 'empty selection does not restore the old summary');
        assert.equal(await page.locator('#propertiesPanel .props-placeholder').textContent(),
            'Click an object to see its properties', 'empty selection feedback is preserved');
    },
});

scenarios.push({
    name: 'pcb multi-selection properties titles name the selection',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const [{ Track }, { Via }, { Pad }, trackCommands, { AddPadCommand },
                { AddBoardShapeCommand }, { setPcbSelection }, { showPcbSelectionProperties }] = await Promise.all([
                import('/src/shapes/track.js'), import('/src/shapes/via.js'), import('/src/shapes/pad.js'),
                import('/src/pcb/modules/track-commands.js'), import('/src/pcb/modules/pad-commands.js'),
                import('/src/pcb/modules/shape-commands.js'), import('/src/pcb/modules/selection-registry.js'),
                import('/src/pcb/modules/selection-interaction.js'),
            ]);
            const tracks = [0, 5].map(y => new Track({ net: 'N1', layer: 'top-copper',
                points: [{ x: 5, y }, { x: 15, y }] }));
            const vias = [20, 25].map(x => new Via({ x, y: -5, net: 'N1' }));
            const pads = [30, 35].map(x => new Pad({ x, y: -5, net: 'N1', size: 1.5, drill: 0.5 }));
            const rect = id => ({ id, kind: 'rect', layer: 'top-silk', lineWidth: 0.2, filled: false,
                points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }] });
            const rectangles = [rect('title-rect-1'), rect('title-rect-2')];
            const circle = { id: 'title-circle', kind: 'circle', layer: 'top-silk', x: 10, y: -10,
                radius: 2, lineWidth: 0.2, filled: false };
            for (const track of tracks) app.history.execute(new trackCommands.AddTrackCommand(app, track));
            for (const via of vias) app.history.execute(new trackCommands.AddViaCommand(app, via));
            for (const pad of pads) app.history.execute(new AddPadCommand(app, pad));
            for (const shape of [...rectangles, circle]) app.history.execute(new AddBoardShapeCommand(app, shape));
            window.__pcbTitleObjects = { tracks, vias, pads, rectangles, circle };
            window.__selectPcbTitleObjects = entries => {
                setPcbSelection(app, entries);
                showPcbSelectionProperties(app);
            };
        });
        const select = entries => page.evaluate(entries => {
            const objects = window.__pcbTitleObjects;
            window.__selectPcbTitleObjects(entries.map(([kind, collection, index]) => ({
                kind, object: index === null ? objects[collection] : objects[collection][index],
            })));
        }, entries);
        for (const [kind, collection, expected] of [
            ['track', 'tracks', 'Track'], ['via', 'vias', 'Via'], ['pad', 'pads', 'Pad'],
            ['shape', 'rectangles', 'Rectangle'],
        ]) {
            await select([[kind, collection, 0], [kind, collection, 1]]);
            assert.equal(await title(page), `${expected} (2 selected)`);
        }
        await select([['shape', 'rectangles', 0], ['shape', 'circle', null]]);
        assert.equal(await title(page), 'Mixed (2 selected)', 'different board shape kinds are mixed');
        await select([['track', 'tracks', 0], ['via', 'vias', 0]]);
        assert.equal(await title(page), 'Mixed (2 selected)');
        assert.equal(await page.locator('#pcbPropMultiNet').count(), 1, 'mixed selections keep shared properties');
        await select([['track', 'tracks', 0], ['track', 'tracks', 1], ['via', 'vias', 0]]);
        assert.equal(await title(page), 'Mixed (3 selected)');
        await select([['pad', 'pads', 0], ['pad', 'pads', 1]]);
        await page.locator('#pcbPropPadSize').fill('2');
        await page.locator('#pcbPropPadSize').press('Enter');
        assert.deepEqual(await page.evaluate(() => window.__pcbTitleObjects.pads.map(pad => pad.size)), [2, 2],
            'specialized batch edits still apply');
        await page.evaluate(() => { window.__pcbTitleObjects.pads[0].locked = true; });
        await select([['pad', 'pads', 0], ['pad', 'pads', 1]]);
        assert.equal(await title(page), 'Pad (2 selected)', 'locked selections use the same label');
        await select([['track', 'tracks', 0]]);
        assert.equal(await title(page), 'Track', 'single selection title is unchanged');
    },
});
