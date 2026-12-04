import assert from 'node:assert/strict';
import { openPcb, waitForPage, viewportSettled } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'drc-leader-follows-wrapper-pan-and-zoom',
    async run(page, url) {
        await openPcb(page, url);
        await page.locator('#ribbonPCB [data-tab="pcb-design"]').click();
        await waitForPage(page, async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            return !getDrcPresentation(window.bootstrap.pcbApp).pending;
        });
        await page.locator('#pcbDrcStatus').click();
        await page.evaluate(async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const app = window.bootstrap.pcbApp;
            const vb = app.viewport.viewBox;
            getDrcPresentation(app).adoptResult({
                ok: false, counts: { errors: 1, warnings: 0 },
                violations: [{ id: 'pan-probe', rule: 'track-width', severity: 'error',
                    message: 'Pan marker', x: vb.x + vb.width * 0.6, y: vb.y + vb.height * 0.4,
                    marker: { type: 'ring', r: 0.3 } }],
            });
        });
        await page.locator('.drc-item[data-drc-id="pan-probe"]').click();
        await viewportSettled(page, 'pcb');
        const measure = () => page.evaluate(async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const app = window.bootstrap.pcbApp;
            const ring = app.getLayerGroup('drc-overlay').querySelector('circle').getBoundingClientRect();
            const svg = document.querySelector('.drc-connector-svg');
            const rect = svg.getBoundingClientRect();
            const points = [...svg.querySelector('polyline').points].map(p => ({
                x: p.x + rect.left, y: p.y + rect.top,
            }));
            const row = document.querySelector('.drc-item[data-drc-id="pan-probe"]').getBoundingClientRect();
            return { points, row: { x: row.right - 16, y: row.top + row.height / 2 },
                ring: { x: ring.left + ring.width / 2, y: ring.top + ring.height / 2, r: ring.width / 2 },
                parent: svg.parentElement === app.viewport.container.parentElement };
        });
        const assertAttached = state => {
            assert.ok(state.parent, 'leader overlay is outside the translated canvas');
            const [start, end] = state.points;
            assert.ok(Math.hypot(start.x - state.row.x, start.y - state.row.y) < 1,
                'leader remains anchored to its issue row');
            const dx = state.ring.x - start.x, dy = state.ring.y - start.y;
            const distance = Math.hypot(dx, dy);
            assert.ok(Math.hypot(end.x - (state.ring.x - dx / distance * state.ring.r),
                end.y - (state.ring.y - dy / distance * state.ring.r)) < 1,
            'leader ends at the rendered marker ring');
        };
        assertAttached(await measure());
        const start = await page.evaluate(() => {
            const rect = window.bootstrap.pcbApp.viewport.container.getBoundingClientRect();
            return { x: rect.left + rect.width * 0.7, y: rect.top + rect.height * 0.7 };
        });
        await page.mouse.move(start.x, start.y);
        await page.mouse.down({ button: 'right' });
        for (const [dx, dy] of [[80, 40], [280, 140]]) {
            await page.mouse.move(start.x + dx, start.y + dy, { steps: 5 });
            assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.viewport.isPanning), true);
            assertAttached(await measure());
        }
        await page.mouse.up({ button: 'right' });
        await viewportSettled(page, 'pcb');
        assertAttached(await measure());
        await page.mouse.wheel(0, -100);
        await viewportSettled(page, 'pcb');
        assertAttached(await measure());
    },
}, {
    name: 'drc-result-survives-ribbon-refresh',
    async run(page, url) {
        await openPcb(page, url);
        await page.locator('#ribbonPCB [data-tab="pcb-design"]').click();
        await page.waitForFunction(() => {
            const label = document.getElementById('pcbDrcLabel');
            return label && !label.textContent.includes('Checking');
        });
        const completed = await page.locator('#pcbDrcLabel').textContent();
        await page.evaluate(() => window.bootstrap.pcbApp.refreshPcbRibbon());
        assert.equal(await page.locator('#pcbDrcLabel').textContent(), completed,
            'refreshing unrelated ribbon controls must not restore the initial Checking label');
        await page.locator('#pcbDrcStatus').click();
        await page.waitForFunction(() => document.getElementById('pcbDrcStatus').getAttribute('aria-expanded') === 'true');
        await page.evaluate(() => window.bootstrap.pcbApp.refreshPcbRibbon());
        assert.equal(await page.locator('#pcbDrcStatus').getAttribute('aria-expanded'), 'true',
            'ribbon refresh preserves the panel owner accessibility state');
        await page.waitForFunction(() => !document.getElementById('pcbDrcLabel').textContent.includes('Checking'));
        const result = await page.locator('#pcbDrcLabel').textContent();
        for (let i = 0; i < 3; i++) await page.evaluate(() => window.bootstrap.pcbApp.refreshPcbRibbon());
        assert.equal(await page.locator('#pcbDrcLabel').textContent(), result);
    },
}, {
    name: 'drc-status-button-keeps-fixed-width',
    async run(page, url) {
        await openPcb(page, url);
        await page.locator('#ribbonPCB [data-tab="pcb-design"]').click();
        await waitForPage(page, async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            return !getDrcPresentation(window.bootstrap.pcbApp).pending;
        });
        const measurements = await page.evaluate(async () => {
            await document.fonts.ready;
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const drc = getDrcPresentation(window.bootstrap.pcbApp);
            const button = document.getElementById('pcbDrcStatus');
            const label = document.getElementById('pcbDrcLabel');
            const icon = document.getElementById('pcbDrcIcon');
            const measure = () => {
                const rect = button.getBoundingClientRect();
                return { width: rect.width, height: rect.height, label: label.textContent,
                    iconWidth: icon.getBoundingClientRect().width,
                    icon: icon.textContent, iconColor: getComputedStyle(icon).backgroundColor,
                    fits: button.scrollWidth <= button.clientWidth,
                    labelClipped: label.scrollWidth > label.clientWidth };
            };
            const measurements = [];
            for (const state of [
                { pending: false, errors: 0, warnings: 0 },
                { pending: true, errors: 0, warnings: 0 },
                { pending: false, errors: 1, warnings: 0 },
                { pending: false, errors: 0, warnings: 1 },
                { pending: false, errors: 999999999999, warnings: 999999999999 },
                { pending: true, errors: 0, warnings: 0, error: new Error('Test failure') },
            ]) {
                drc.error = state.error || null;
                drc.updateStatus({ ok: !state.errors && !state.warnings, violations: [],
                    counts: { errors: state.errors, warnings: state.warnings } }, state.pending);
                measurements.push(measure());
            }
            drc.error = null;
            drc.updateStatus({ ok: true, violations: [], counts: { errors: 0, warnings: 0 } });
            window.bootstrap.pcbApp.refreshPcbRibbon();
            measurements.push(measure());
            return measurements;
        });
        assert.deepEqual(measurements.map(item => item.label), [
            '0 problems', 'Checking…', '1 problem', '1 problem',
            '1999999999998 problems', 'DRC check failed', '0 problems',
        ]);
        assert.equal(measurements[2].icon, '✕');
        assert.equal(measurements[3].icon, '✕', 'All findings use the same problem indicator');
        assert.equal(measurements[3].iconColor, 'rgb(209, 36, 47)');
        for (const item of measurements) {
            assert.equal(item.width, 160, `Fixed rendered width for ${item.label}`);
            assert.equal(item.height, measurements[0].height, `Stable height for ${item.label}`);
            assert.equal(item.iconWidth, 16, `Status icon does not shrink for ${item.label}`);
            assert.ok(item.fits, `Status stays inside button for ${item.label}`);
        }
        assert.equal(measurements[0].labelClipped, false, 'Clear-state label fits in full');
        assert.equal(measurements[1].labelClipped, false, 'Checking label fits in full');
        assert.equal(measurements[4].labelClipped, true, 'Long counts ellipsize inside the fixed width');
        assert.equal(measurements[5].labelClipped, false, 'Failure label fits in full');
    },
}, {
    name: 'drc-results-panel-shows-checking-and-failure',
    async run(page, url) {
        await openPcb(page, url);
        await page.locator('#ribbonPCB [data-tab="pcb-design"]').click();
        await page.locator('#pcbDrcStatus').click();
        const waitForCompletion = () => waitForPage(page, async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            return !getDrcPresentation(window.bootstrap.pcbApp).pending;
        });
        await waitForCompletion();
        const progress = page.locator('#pcbDrcProgress');
        const spinner = page.locator('#pcbDrcProgressSpinner');
        const summary = page.locator('#pcbDrcSummary');
        const summaryIcon = page.locator('#pcbDrcSummaryIcon');
        const firstHeading = page.locator('.drc-group-heading').first();
        const headingTop = () => firstHeading.evaluate(element => element.getBoundingClientRect().top);
        const initialTop = await headingTop();
        assert.deepEqual(await page.locator('.drc-group-label').allTextContents(), [
            'Shorted Nets (0)', 'Clearance (0)', 'Minimum Sizes (0)', 'Incomplete Connections (0)', 'Angles (0)',
        ], 'All categories are visible with no findings');
        assert.equal(await progress.isVisible(), false);
        assert.equal(await summary.textContent(), '0 problems found.');
        assert.equal(await summaryIcon.textContent(), '✓');
        assert.deepEqual(await summaryIcon.evaluate(element => {
            const style = getComputedStyle(element);
            return { color: style.backgroundColor, radius: style.borderRadius,
                width: element.getBoundingClientRect().width };
        }), { color: 'rgb(46, 160, 67)', radius: '50%', width: 16 });
        await page.evaluate(async () => {
            const app = window.bootstrap.pcbApp;
            const { setFillRefreshSuspended } = await import('/src/pcb/modules/refresh-state.js');
            const { scheduleDrc } = await import('/src/pcb/modules/drc-state.js');
            setFillRefreshSuspended(app, true);
            scheduleDrc(app);
        });
        assert.equal(await progress.isVisible(), true);
        assert.equal(await spinner.isVisible(), true);
        assert.equal(await page.locator('#pcbDrcProgressText').textContent(), 'Checking…');
        assert.equal(await spinner.evaluate(element => getComputedStyle(element).animationName), 'spin');
        assert.equal(await summary.textContent(), 'Previous: 0 problems found.',
            'Pending results are clearly identified as previous');
        assert.equal(await headingTop(), initialTop, 'Checking does not move the category headers');
        assert.equal(await page.locator('#pcbDrcList').getAttribute('aria-busy'), 'true');
        await page.evaluate(async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const drc = getDrcPresentation(window.bootstrap.pcbApp);
            drc.adoptResult({ ok: false, counts: { errors: 1, warnings: 0 }, violations: [
                { id: 'existing', rule: 'short', severity: 'error', message: 'Previous issue',
                    x: 0, y: 0, marker: { type: 'short' } },
            ] });
        });
        assert.equal(await page.locator('.drc-item[data-drc-id="existing"]').count(), 1);
        assert.equal(await summary.textContent(), 'Previous: 1 problem found.');
        assert.equal(await summaryIcon.textContent(), '✕');
        assert.equal(await summaryIcon.evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(209, 36, 47)');
        assert.equal(await headingTop(), initialTop, 'Changing the result count does not move the headers');
        assert.equal(await progress.isVisible(), true, 'Existing findings remain accessible during a check');
        await page.evaluate(async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const drc = getDrcPresentation(window.bootstrap.pcbApp);
            drc.error = new Error('Test failure');
            drc.updateStatus(null, true);
        });
        assert.equal(await page.locator('#pcbDrcProgressText').textContent(), 'DRC check failed');
        assert.equal(await spinner.isVisible(), false);
        assert.equal(await summary.textContent(), 'Previous: 1 problem found.');
        assert.equal(await headingTop(), initialTop, 'Failure does not move the headers');
        assert.equal(await page.locator('#pcbDrcList').getAttribute('aria-busy'), 'false');
        await page.evaluate(async () => {
            const { getDrcPresentation } = await import('/src/pcb/modules/drc-state.js');
            const { setFillRefreshSuspended } = await import('/src/pcb/modules/refresh-state.js');
            const app = window.bootstrap.pcbApp, drc = getDrcPresentation(app);
            drc.error = null;
            drc.updateStatus(null, true);
            setFillRefreshSuspended(app, false);
        });
        await waitForCompletion();
        assert.equal(await progress.isVisible(), false);
        assert.equal(await summary.textContent(), '0 problems found.');
        assert.equal(await headingTop(), initialTop, 'Finishing the check does not move the headers');
        assert.equal(await page.locator('#pcbDrcList').getAttribute('aria-busy'), 'false');
    },
}];
