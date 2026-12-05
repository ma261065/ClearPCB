import assert from 'node:assert/strict';
import { openSchematic, openPcb, viewCentre, viewportSettled } from './helpers/editor-helpers.mjs';

const TIP = 'Tip: SPACE to rotate, X for horizontal flip, Y for vertical flip';

async function assertSearchWidth(search) {
    const buffer = await search.evaluate(input => {
        const style = getComputedStyle(input);
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        return input.getBoundingClientRect().width - ctx.measureText(input.placeholder).width
            - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
            - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
    });
    assert.ok(buffer >= 3 && buffer <= 6, `Search placeholder buffer is ${buffer}px`);
}

export const scenarios = [{
    name: 'component-selection-shortcut-tips-match-in-both-editors',
    async run(page, url) {
        await openSchematic(page, url);
        await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const component = new Component(BuiltInComponents[0], { ...centre });
            app.components.push(component);
            mountComponent(app, component);
            app.updateSelectableItems();
            app.selection.select(component);
            app.renderShapes(true);
        }, await viewCentre(page));
        assert.equal(await page.locator('#schematicStatusTip').textContent(), TIP);
        assert.equal(await page.locator('#schematicStatusTip').isVisible(), true);
        await page.evaluate(() => window.bootstrap.schematicApp.selection.clearSelection());
        assert.notEqual(await page.locator('#schematicStatusTip').textContent(), TIP);
        await openPcb(page, url);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            app.placements.set('tip-probe', { x: 0, y: 0, pads: new Map(), elements: [],
                bounds: { x: 0, y: 0, width: 1, height: 1 } });
            setPcbSelection(app, [{ kind: 'component', object: 'tip-probe' }]);
            app.setPcbStatus();
        });
        assert.equal(await page.locator('#pcbStatusMessage').textContent(), TIP);
        assert.equal(await page.locator('#pcbStatusMessage').isVisible(), true);
        await page.evaluate(() => window.bootstrap.pcbApp.selectComponent(null));
        assert.notEqual(await page.locator('#pcbStatusMessage').textContent(), TIP);
    },
}, {
    name: 'component search finds and selects components in both editors',
    async run(page, url) {
        await openSchematic(page, url);
        const ids = await page.evaluate(async () => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const { scheduleSchematicPcbSync } = await import('/src/pcb/modules/schematic-sync.js');
            const components = [
                new Component(BuiltInComponents[0], { x: 120, y: -70, reference: 'R10', value: '47k', locked: true }),
                new Component(BuiltInComponents[0], { x: -40, y: 30, reference: 'R2', value: '10k' }),
            ];
            for (const component of components) {
                app.components.push(component);
                mountComponent(app, component);
            }
            app.updateSelectableItems();
            app.renderShapes(true);
            scheduleSchematicPcbSync(window.bootstrap.pcbApp);
            return components.map(component => component.id);
        });
        const search = page.locator('#schematicComponentSearchInput');
        const results = page.locator('#schematicComponentSearchResults');
        assert.equal(await search.isVisible(), true);
        assert.equal(await search.evaluate(input => input.closest('.ribbon-group')
            .querySelector('.ribbon-group-title').textContent), 'Search');
        assert.equal(await search.getAttribute('aria-label'), 'Search components');
        await assertSearchWidth(search);
        assert.ok((await search.boundingBox()).height <= (await page.locator('#undoBtn').boundingBox()).height + 1);
        await page.locator('#ribbonSchematic [data-tab="file"]').click();
        assert.equal(await search.isVisible(), false);
        await page.locator('#ribbonSchematic [data-tab="home"]').click();
        assert.equal(await search.isVisible(), true);
        await search.fill('resistor');
        assert.deepEqual(await results.locator('button').allTextContents(), [
            'R2 — 10k — Resistor', 'R10 — 47k — Resistor',
        ]);
        await page.locator('#canvasContainer').click({ position: { x: 60, y: 60 } });
        assert.equal(await search.evaluate(input => document.activeElement === input), false);
        assert.equal(await results.isVisible(), false);
        await search.focus();
        await search.press('ArrowDown');
        assert.equal(await results.locator('button').first().evaluate(button => document.activeElement === button), true);
        await page.keyboard.press('Escape');
        assert.equal(await results.isVisible(), false);
        assert.equal(await search.evaluate(input => document.activeElement === input), true);
        await search.fill('47K');
        await search.press('Enter');
        assert.equal(await search.inputValue(), '');
        assert.equal(await results.isVisible(), false);
        const schematic = await page.evaluate(() => {
            const app = window.bootstrap.schematicApp;
            const bounds = app.components.find(component => component.reference === 'R10').getBounds();
            const view = app.viewport.viewBox;
            return { selected: app.selection.getSelection().map(item => item.id),
                x: view.x + view.width / 2, y: view.y + view.height / 2,
                expectedX: (bounds.minX + bounds.maxX) / 2, expectedY: (bounds.minY + bounds.maxY) / 2 };
        });
        assert.deepEqual(schematic.selected, [ids[0]]);
        assert.ok(Math.abs(schematic.x - schematic.expectedX) < 1e-6);
        assert.ok(Math.abs(schematic.y - schematic.expectedY) < 1e-6);
        await page.locator('#ribbonSchematic [data-tab="home"]').click();
        await search.fill('r2');
        await search.press('Enter');
        assert.equal(await search.inputValue(), '');
        const schematicAgain = await page.evaluate(async () => {
            const app = window.bootstrap.schematicApp;
            const { componentViewOf } = await import('/src/schematic/render/shape-view-state.js');
            return {
                selected: app.selection.getSelection().map(item => item.id),
                highlights: app.components.map(component => !!componentViewOf(component)?.highlightEl?.isConnected),
            };
        });
        assert.deepEqual(schematicAgain.selected, [ids[1]]);
        assert.deepEqual(schematicAgain.highlights, [false, true]);

        await page.locator('.mode-tab[data-mode="pcb"]').click();
        await page.waitForFunction(() => window.bootstrap.pcbApp.isBoardOutlineDrawn()
            || !!document.querySelector('.app-modal-overlay'));
        const ok = page.locator('.app-modal-overlay button', { hasText: 'OK' });
        if (await ok.count()) await ok.first().click();
        await page.waitForFunction(() => window.bootstrap.pcbApp.isActive()
            && window.bootstrap.pcbApp.placements.size === 2);
        await viewportSettled(page, 'pcb');
        const pcbSearch = page.locator('#pcbComponentSearchInput');
        const pcbResults = page.locator('#pcbComponentSearchResults');
        assert.equal(await pcbSearch.isVisible(), true);
        assert.equal(await pcbSearch.evaluate(input => input.closest('.ribbon-group')
            .querySelector('.ribbon-group-title').textContent), 'Search');
        await assertSearchWidth(pcbSearch);
        await page.setViewportSize({ width: 1000, height: 900 });
        await assertSearchWidth(pcbSearch);
        await pcbSearch.click();
        await page.setViewportSize({ width: 1400, height: 900 });
        assert.ok((await pcbSearch.boundingBox()).height <= (await page.locator('#pcbUndoBtn').boundingBox()).height + 1);
        await page.locator('#ribbonPCB [data-tab="pcb-file"]').click();
        assert.equal(await pcbSearch.isVisible(), false);
        await page.locator('#ribbonPCB [data-tab="pcb-home"]').click();
        await pcbSearch.fill('r10');
        await pcbResults.locator('button').click();
        assert.equal(await pcbSearch.inputValue(), '');
        const pcb = await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { getPcbSelectionEntries } = await import('/src/pcb/modules/selection-registry.js');
            const entry = getPcbSelectionEntries(app)[0];
            if (!entry) return { selected: null, active: app.isActive(),
                schematicSelection: window.bootstrap.schematicApp.selection.getSelection().map(item => item.id),
                placementIds: [...app.placements.keys()] };
            const bounds = entry.getBounds();
            const view = app.viewport.viewBox;
            return { selected: entry.object, x: view.x + view.width / 2, y: view.y + view.height / 2,
                expectedX: (bounds.minX + bounds.maxX) / 2, expectedY: (bounds.minY + bounds.maxY) / 2,
                highlight: app.viewport.svg.querySelectorAll('.pcb-selection-highlight').length };
        });
        assert.equal(pcb.selected, ids[0], JSON.stringify(pcb));
        assert.ok(Math.abs(pcb.x - pcb.expectedX) < 1e-6);
        assert.ok(Math.abs(pcb.y - pcb.expectedY) < 1e-6);
        assert.ok(pcb.highlight > 0);
        await viewportSettled(page, 'pcb');
        await page.locator('#ribbonPCB [data-tab="pcb-home"]').click();
        await pcbSearch.fill('r2');
        await pcbResults.locator('button').click();
        assert.equal(await pcbSearch.inputValue(), '');
        await viewportSettled(page, 'pcb');
        const pcbAgain = await page.evaluate(async ids => {
            const app = window.bootstrap.pcbApp;
            const { getPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
            return {
                selected: getPcbSelection(app, 'component'),
                highlights: ids.map(id => app.placements.get(id).elements.flatMap(element =>
                    [...element.querySelectorAll('.pcb-selection-highlight, .pcb-box-comp-sel')]
                        .map(highlight => highlight.getAttribute('class')))),
            };
        }, ids);
        assert.deepEqual(pcbAgain.selected, [ids[1]]);
        assert.deepEqual(pcbAgain.highlights[0], [], 'Previous PCB search result has no selection highlight');
        assert.ok(pcbAgain.highlights[1].length > 0, 'Current PCB search result is highlighted');
        await page.locator('#ribbonPCB [data-tab="pcb-home"]').click();
        await pcbSearch.fill('does-not-exist');
        assert.equal(await pcbResults.textContent(), 'No matching components');
        await pcbSearch.press('Escape');
        assert.equal(await pcbResults.isVisible(), false);
        await page.locator('#pcbCanvasContainer').click({ position: { x: 60, y: 60 } });
        assert.equal(await pcbSearch.evaluate(input => document.activeElement === input), false);
    },
}];
