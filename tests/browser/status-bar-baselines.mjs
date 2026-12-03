import assert from 'node:assert/strict';
import { openPcb } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'status-bar-labels-and-values-share-baselines-in-both-editors',
    async run(page, url) {
        await openPcb(page, url);
        for (const editor of ['pcb', 'schematic']) {
            await page.locator(`.mode-tab[data-mode="${editor}"]`).click();
            const bar = page.locator(editor === 'pcb' ? '#pcbStatusBar' : '#schematicStatusBar');
            await bar.waitFor();
            for (const theme of ['dark', 'light']) {
                await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), theme);
                for (const showTip of [false, true]) {
                    const measured = await bar.evaluate(async (bar, showTip) => {
                        await document.fonts.ready;
                        const tip = bar.querySelector('#pcbStatusMessage, .pcb-status-tip');
                        tip.textContent = showTip ? 'Tip: SPACE to rotate' : '';
                        tip.hidden = bar.id !== 'pcbStatusBar' && !showTip;
                        const spans = [...bar.querySelectorAll('.status-item .label, .status-item .value')]
                            .filter(span => !span.hidden);
                        const probes = spans.map(span => {
                            const marker = document.createElement('span');
                            marker.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;vertical-align:baseline';
                            span.appendChild(marker);
                            return { span, marker };
                        });
                        const rect = bar.getBoundingClientRect();
                        const values = probes.map(({ span, marker }) => ({
                            text: span.textContent, baseline: marker.getBoundingClientRect().bottom,
                            top: span.getBoundingClientRect().top, bottom: span.getBoundingClientRect().bottom,
                        }));
                        probes.forEach(({ marker }) => marker.remove());
                        tip.textContent = '';
                        tip.hidden = bar.id !== 'pcbStatusBar';
                        return { height: rect.height, top: rect.top, bottom: rect.bottom, values };
                    }, showTip);
                    assert.equal(measured.height, 24, 'Status bar retains its existing height');
                    const baseline = measured.values[0].baseline;
                    for (const value of measured.values) {
                        assert.ok(Math.abs(value.baseline - baseline) < 0.1,
                            `${editor}/${theme}/${showTip}: "${value.text}" baseline ${value.baseline} differs from ${baseline}`);
                        assert.ok(value.top >= measured.top && value.bottom <= measured.bottom,
                            'Aligned text stays inside the status bar');
                    }
                }
            }
        }
    },
}, {
    name: 'status-bar-keeps-repeated-BOM-export-feedback-visible',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            app.placements.set('part', { reference: 'R1', value: '10k', footprint: 'R0402' });
            window.bootstrap.project.fileManager.setFileName('SpertiloPi-metadata-repaired.cpcb');
            window.__bomWrites = 0;
            window.showSaveFilePicker = async () => ({
                createWritable: async () => ({
                    write() { window.__bomWrites++; },
                    close() {},
                }),
            });
        });
        await page.clock.install();
        for (let attempt = 0; attempt < 2; attempt++) {
            await page.evaluate(() => window.bootstrap.pcbApp.setStatus(''));
            const writes = await page.evaluate(() => window.__bomWrites);
            await page.locator('#pcbExportBOM').click();
            await page.waitForFunction(writes => window.__bomWrites === writes + 1
                && document.getElementById('pcbStatusMessage').textContent === 'BOM exported (1 parts)', writes);
            const measured = await page.locator('#pcbStatusMessage').evaluate(message => {
                const bar = document.getElementById('pcbStatusBar').getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(message);
                return [...range.getClientRects()].map(rect => ({
                    left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
                    barLeft: bar.left, barRight: bar.right, barTop: bar.top, barBottom: bar.bottom,
                }));
            });
            assert.ok(measured.length && measured.every(rect => rect.left >= rect.barLeft
                && rect.right <= rect.barRight && rect.top >= rect.barTop && rect.bottom <= rect.barBottom),
                `Export ${attempt + 1}: completion text remains fully visible: ${JSON.stringify(measured)}`);
        }
        await page.clock.fastForward(15000);
        assert.equal(await page.locator('#pcbStatusMessage').textContent(), '',
            'An idle export confirmation expires after 15 seconds');
        await page.locator('#pcbExportBOM').click();
        await page.waitForFunction(() => document.getElementById('pcbStatusMessage').textContent === 'BOM exported (1 parts)');
        await page.locator('#pcbToolTrack').click();
        assert.match(await page.locator('#pcbStatusMessage').textContent(), /SPACE to insert a via/,
            'Selecting a drawing tool replaces export feedback with its contextual tip');
        await page.clock.fastForward(15000);
        assert.match(await page.locator('#pcbStatusMessage').textContent(), /SPACE to insert a via/,
            'The expired export timer does not erase the new tip');
    },
}, {
    name: 'status-bar-success-and-dialog-errors-for-fabrication-exports',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            app.placements.set('part', { reference: 'R1', value: '10k', footprint: 'R0402', x: 10, y: 10,
                padOffsets: [{ number: '1', dx: 0, dy: 0, width: 1, height: 1, layer: 'top' }] });
            app.netlist = [{ net: 'N', pins: [{ componentId: 'part', pinNumber: '1' }] }];
            app.setStatus('Previous successful export');
            window.showSaveFilePicker = async () => { throw new Error('Permission denied while saving'); };
        });
        for (const [button, title] of [
            ['pcbExportBOM', 'BOM Export Failed'],
            ['pcbExportGerber', 'Gerber Export Failed'],
            ['pcbExportPnP', 'Pick-and-Place Export Failed'],
            ['pcbExportDSN', 'DSN Export Failed'],
        ]) {
            if (button === 'pcbExportDSN') await page.locator('#ribbonPCB [data-tab="pcb-design"]').click();
            await page.locator(`#${button}`).click();
            const dialog = page.locator('.app-modal-overlay').filter({ hasText: title });
            await dialog.waitFor();
            assert.ok(await dialog.getByText('Permission denied while saving', { exact: true }).isVisible(),
                'The error dialog shows the underlying failure');
            assert.equal(await page.locator('#pcbStatusMessage').textContent(), 'Previous successful export',
                'Failure feedback does not use or overwrite the success status');
            await dialog.getByRole('button', { name: 'OK', exact: true }).click();
            await dialog.waitFor({ state: 'detached' });
        }
    },
}, {
    name: 'file-save-errors-use-dialogs-in-both-editors',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(() => {
            const fm = window.bootstrap.project.fileManager;
            fm.save = fm.saveAs = async () => { throw new Error('Disk write failed'); };
        });
        for (const editor of ['pcb', 'schematic']) {
            await page.locator(`.mode-tab[data-mode="${editor}"]`).click();
            await page.locator(editor === 'pcb' ? '#ribbonPCB [data-tab="pcb-file"]'
                : '#ribbonSchematic [data-tab="file"]').click();
            for (const saveAs of [false, true]) {
                const button = editor === 'pcb' ? '#pcbRibbonSave' : '#ribbonSave';
                await page.locator(button + (saveAs ? 'As' : '')).click();
                const dialog = page.locator('.app-modal-overlay').filter({ hasText: 'Save Failed' });
                await dialog.waitFor();
                assert.ok(await dialog.getByText('Failed to save: Disk write failed', { exact: true }).isVisible());
                assert.equal(await page.locator('.app-modal-overlay').count(), 1, 'Save failure opens exactly one dialog');
                assert.equal(await page.locator('#ribbon-save-toast').count(), 0, 'Failed saves never show a success toast');
                await dialog.getByRole('button', { name: 'OK', exact: true }).click();
                await dialog.waitFor({ state: 'detached' });
            }
        }
    },
}];
