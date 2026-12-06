import assert from 'node:assert/strict';
import { openPcb, waitForPage } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'drc-same-footprint-exclusion-is-explicit-and-keeps-shorts',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            app.designSettings.update({ clearance: 0.3 });
            app.placements.set('drc-footprint', { x: 30, y: -20, reference: 'U1', side: 'top', padOffsets: [
                { padId: '1', number: '1', dx: 0, dy: 0, width: 1, height: 1, shape: 'rect', layer: 'top' },
                { padId: '2', number: '2', dx: 1.2, dy: 0, width: 1, height: 1, shape: 'rect', layer: 'top' },
            ] });
            app.netlist = [
                { net: 'A', pins: [{ componentId: 'drc-footprint', pinNumber: '1' }] },
                { net: 'B', pins: [{ componentId: 'drc-footprint', pinNumber: '2' }] },
            ];
            app.setActiveRibbonTab('pcb-design');
        });
        const waitForRule = async rule => waitForPage(page, async rule => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const drc = getDrcPresentation(window.bootstrap.pcbApp);
            return !drc.pending && (rule === null ? drc.violations.length === 0
                : drc.violations.length === 1 && drc.violations[0].rule === rule);
        }, rule);
        const panel = page.locator('#pcbDrcSlidePanel');
        const checkbox = panel.getByLabel('Exclude clearance between pads in the same footprint', { exact: true });
        const notice = page.locator('#pcbDrcExclusionNotice');
        assert.equal(await checkbox.isChecked(), false);
        await waitForRule('clearance');
        await page.locator('#pcbDrcStatus').click();
        await waitForRule('clearance');
        await panel.locator('.drc-item').waitFor();
        assert.equal(await page.locator('#ribbonPCB #pcbExcludeSameFootprintPadClearance').count(), 0);
        const position = await checkbox.evaluate(input => {
            const row = input.closest('li');
            return { previousHeading: row.previousElementSibling.querySelector('.drc-group-label').textContent,
                nextIsIssue: row.nextElementSibling.classList.contains('drc-item') };
        });
        assert.deepEqual(position, { previousHeading: 'Clearance (1)', nextIsIssue: true },
            'Checkbox is under the Clearance heading and before its results');
        assert.equal(await notice.isVisible(), false);
        assert.match(await panel.locator('.drc-item-text').textContent(), /Clearance 0.200 mm/);
        await panel.locator('.drc-item').click();
        await waitForPage(page, () => window.bootstrap.pcbApp.getLayerGroup('drc-overlay')?.childElementCount > 0);
        await checkbox.check();
        await waitForRule(null);
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'pcbExcludeSameFootprintPadClearance',
            'Refreshing the results preserves checkbox focus');
        assert.equal(await notice.textContent(), 'Same-footprint pad clearance excluded');
        assert.equal(await notice.isVisible(), true, 'Exclusion is disclosed even when DRC is clear');
        assert.equal(await panel.locator('.drc-item').count(), 0);
        assert.equal(await page.locator('#pcbDrcLabel').textContent(), '0 problems');
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.getLayerGroup('drc-overlay').childElementCount), 0);
        await page.evaluate(() => window.bootstrap.pcbApp.refreshPcbRibbon());
        assert.equal(await checkbox.isChecked(), true, 'Ribbon refresh retains the model preference');
        const persisted = await page.evaluate(async () => {
            const { normalizePcbSection } = await import('/src/core/project-field-aliases.js');
            const app = window.bootstrap.pcbApp;
            return {
                saved: normalizePcbSection(app.pcbDocument.serialize()).design.excludeSameFootprintPadClearance,
                defaults: JSON.parse(localStorage.getItem('clearpcb_pcb_design_params')).excludeSameFootprintPadClearance,
            };
        });
        assert.deepEqual(persisted, { saved: true, defaults: true });
        await checkbox.uncheck();
        await waitForRule('clearance');
        assert.equal(await notice.isVisible(), false);
        await checkbox.check();
        await waitForRule(null);
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            app.placements.get('drc-footprint').padOffsets[1].dx = 0.8;
            const { scheduleDrc } = await import('/src/pcb/modules/drc-state.js');
            scheduleDrc(app);
        });
        await waitForRule('short');
        assert.equal(await notice.isVisible(), true);
        assert.match(await panel.locator('.drc-item-text').textContent(), /Shorted nets: A and B/);
    },
}, {
    name: 'drc-track-angle-checkbox-persists-and-controls-warnings',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { Track } = await import('/src/shapes/track.js');
            const app = window.bootstrap.pcbApp;
            app.pcbDocument.tracks.push(new Track({ id: 'angle-test', points: [
                { x: 20, y: -20 }, { x: 30, y: -19.8 },
            ] }));
            app.setActiveRibbonTab('pcb-design');
        });
        const waitForWarnings = count => waitForPage(page, async count => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const drc = getDrcPresentation(window.bootstrap.pcbApp);
            return !drc.pending && drc.violations.filter(item => item.rule === 'track-angle').length === count;
        }, count);
        await waitForWarnings(1);
        await page.locator('#pcbDrcStatus').click();
        await waitForWarnings(1);
        const panel = page.locator('#pcbDrcSlidePanel');
        const checkbox = panel.getByLabel('Check Angles', { exact: true });
        assert.equal(await checkbox.isChecked(), true);
        assert.equal(await panel.locator('.drc-group-label').filter({ hasText: 'Angles' }).textContent(), 'Angles (1)');
        assert.match(await panel.locator('.drc-item-text').textContent(), /^Track \(Top\): /);
        assert.equal(await checkbox.evaluate(input => input.closest('li').nextElementSibling.classList.contains('drc-item')), true,
            'The checkbox is at the top of the Angles section, before its warnings');
        assert.equal(await page.locator('#pcbDrcLabel').textContent(), '1 problem');
        await panel.locator('.drc-item').click();
        await waitForPage(page, () => window.bootstrap.pcbApp.getLayerGroup('drc-overlay')?.childElementCount === 1);
        await waitForWarnings(1);
        await page.evaluate(async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const app = window.bootstrap.pcbApp;
            document.getElementById('pcbDrcCheckAngles').addEventListener('change', () => {
                const drc = getDrcPresentation(app);
                window.__angleDisableSnapshot = {
                    pending: drc.pending, warnings: drc.violations.filter(item => item.rule === 'track-angle').length,
                    selected: drc.selectedId, markers: app.getLayerGroup('drc-overlay').childElementCount,
                    label: document.getElementById('pcbDrcLabel').textContent,
                    focused: document.activeElement?.id,
                };
            }, { once: true });
        });
        await checkbox.uncheck();
        assert.deepEqual(await page.evaluate(() => window.__angleDisableSnapshot), {
            pending: false, warnings: 0, selected: null, markers: 0,
            label: '0 problems', focused: 'pcbDrcCheckAngles',
        }, 'Disabling clears warnings and markers synchronously without starting a check or losing focus');
        await waitForWarnings(0);
        assert.equal(await checkbox.isChecked(), false, 'Control remains available without warnings');
        assert.equal(await panel.locator('.drc-group-label').filter({ hasText: 'Angles' }).textContent(), 'Angles (0)');
        assert.equal(await page.locator('#pcbDrcLabel').textContent(), '0 problems');
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.getLayerGroup('drc-overlay').childElementCount), 0);
        const persisted = await page.evaluate(async () => {
            const { PcbDocument } = await import('/src/core/PcbDocument.js');
            const { normalizePcbSection } = await import('/src/core/project-field-aliases.js');
            const app = window.bootstrap.pcbApp, saved = app.pcbDocument.serialize();
            const restored = new PcbDocument();
            restored.load(saved);
            app.refreshPcbRibbon();
            return {
                saved: normalizePcbSection(saved).design.checkAngles,
                restored: restored.designSettings.values.checkAngles,
                defaults: JSON.parse(localStorage.getItem('clearpcb_pcb_design_params')).checkAngles,
            };
        });
        assert.deepEqual(persisted, { saved: false, restored: false, defaults: false });
        assert.equal(await checkbox.isChecked(), false, 'Ribbon refresh retains the model setting');
        await checkbox.check();
        await waitForWarnings(1);
        assert.equal(await page.locator('#pcbDrcLabel').textContent(), '1 problem');
    },
}];
