import assert from 'node:assert/strict';
import { openPcb, openSchematic } from './helpers/editor-helpers.mjs';

async function seedProject(page) {
    await page.evaluate(async () => {
        const project = window.bootstrap.project;
        const app = window.bootstrap.schematicApp;
        const { createRect } = await import('/src/shapes/polyline.js');
        const { Track } = await import('/src/shapes/track.js');
        app.shapes.push(createRect({ x: 10, y: 10, width: 10, height: 10 }));
        app.updateSelectableItems();
        app.renderShapes(true);
        project.pcbDocument.tracks.push(new Track({ net: 'CLOSE', layer: 'top-copper',
            points: [{ x: 1, y: 1 }, { x: 5, y: 1 }] }));
        const manager = project.fileManager;
        manager.setFileName('current.cpcb');
        manager.setDirty(true);
        const snapshot = project.serialize();
        for (const fileName of ['current.cpcb', 'other.cpcb', 'untitled.cpcb']) {
            manager.autoSaveToStorage(snapshot, { revision: manager.revision, fileName });
        }
        window.showOpenFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
        window.showSaveFilePicker = async () => { throw new DOMException('Cancelled', 'AbortError'); };
    });
}

async function state(page) {
    return page.evaluate(() => {
        const project = window.bootstrap.project;
        const manager = project.fileManager;
        const recovery = name => !!localStorage.getItem(manager.autoSavePrefix + encodeURIComponent(name));
        return {
            name: manager.fileName,
            dirty: project.isDirty,
            shapes: project.schematicDocument.shapes.length,
            tracks: project.pcbDocument.tracks.length,
            current: recovery('current.cpcb'),
            other: recovery('other.cpcb'),
            untitled: recovery('untitled.cpcb'),
        };
    });
}

export const scenarios = ['schematic', 'pcb'].map(editor => ({
    name: `close file from ${editor} menu preserves cancellation and discards recovery`,
    async run(page, url) {
        if (editor === 'pcb') await openPcb(page, url);
        else await openSchematic(page, url);
        await seedProject(page);
        await page.evaluate(() => {
            window.bootstrap.project.fileManager.getRecentFiles = async () => [{ name: 'first.cpcb' }];
        });
        const before = await state(page);
        const ribbon = editor === 'pcb' ? '#ribbonPCB' : '#ribbonSchematic';
        await page.locator(`${ribbon} [data-tab="${editor === 'pcb' ? 'pcb-file' : 'file'}"]`).click();
        const close = page.locator(editor === 'pcb' ? '#pcbRibbonClose' : '#ribbonClose');
        const dialog = page.locator('.app-modal-overlay');
        await close.click();
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert.deepEqual(await state(page), before, 'Cancel keeps both editor models and recovery data');

        await close.click();
        await dialog.getByRole('button', { name: 'Save', exact: true }).click();
        await page.waitForFunction(() => !document.querySelector('.app-modal-overlay'));
        assert.deepEqual(await state(page), before, 'Cancelling the save picker keeps the project open');

        await page.evaluate(() => {
            window.showSaveFilePicker = async () => { throw new Error('Write failed'); };
        });
        await close.click();
        await dialog.getByRole('button', { name: 'Save', exact: true }).click();
        await dialog.getByText('Failed to save:', { exact: false }).waitFor();
        await dialog.getByRole('button', { name: 'OK', exact: true }).click();
        assert.deepEqual(await state(page), before, 'A failed save keeps the project open');

        await close.click();
        await dialog.getByRole('button', { name: "Don't Save", exact: true }).click();
        await page.waitForFunction(() => window.bootstrap.project.fileManager.fileName === 'untitled.cpcb');
        assert.deepEqual(await state(page), { name: 'untitled.cpcb', dirty: false, shapes: 0, tracks: 0,
            current: false, other: true, untitled: true }, 'Closing clears both models and only current recovery');
        const splash = page.locator('#startupSplash');
        await splash.waitFor({ state: 'visible' });
        assert.equal(await splash.getByText('first.cpcb').count(), 1, 'Splash refreshes the recent files');
        await page.locator('#startupContinue').click();
        assert.equal(await splash.isVisible(), false, 'New Blank Design dismisses the splash');
        if (editor === 'pcb') {
            const dimensions = page.locator('.app-modal-overlay').filter({ hasText: 'Board Dimensions' });
            await dimensions.waitFor({ state: 'visible' });
            await dimensions.getByRole('button', { name: 'OK', exact: true }).click();
            await page.waitForFunction(() => window.bootstrap.pcbApp.isBoardOutlineDrawn());
        }

        await seedProject(page);
        await page.evaluate(() => {
            window.bootstrap.project.fileManager.getRecentFiles = async () => [{ name: 'second.cpcb' }];
        });
        await page.locator(`${ribbon} [data-tab="${editor === 'pcb' ? 'pcb-file' : 'file'}"]`).click();
        await close.click();
        await dialog.getByRole('button', { name: "Don't Save", exact: true }).click();
        await splash.waitFor({ state: 'visible' });
        assert.equal(await splash.getByText('second.cpcb').count(), 1, 'Repeated Close refreshes recents');
        assert.equal(await splash.getByText('first.cpcb').count(), 0);
        await page.keyboard.press('Escape');
        assert.equal(await splash.isVisible(), false, 'Escape dismisses the splash on a repeated Close');
        if (editor === 'pcb') {
            const dimensions = page.locator('.app-modal-overlay').filter({ hasText: 'Board Dimensions' });
            await dimensions.waitFor({ state: 'visible' });
            await dimensions.getByRole('button', { name: 'OK', exact: true }).click();
        }
    },
}));

scenarios.push({
    name: 'close file without changes does not prompt',
    async run(page, url) {
        await openSchematic(page, url);
        await seedProject(page);
        await page.evaluate(() => window.bootstrap.project.fileManager.setDirty(false));
        await page.locator('#ribbonSchematic [data-tab="file"]').click();
        await page.locator('#ribbonClose').click();
        await page.waitForFunction(() => window.bootstrap.project.fileManager.fileName === 'untitled.cpcb');
        assert.equal(await page.locator('.app-modal-overlay').count(), 0);
        assert.equal(await page.locator('#startupSplash').isVisible(), false, 'Clean Close does not show the splash');
        assert.deepEqual(await state(page), { name: 'untitled.cpcb', dirty: false, shapes: 0, tracks: 0,
            current: false, other: true, untitled: true });
    },
});

scenarios.push({
    name: 'close file saves the complete project before clearing it',
    async run(page, url) {
        await openPcb(page, url);
        await seedProject(page);
        const before = await state(page);
        await page.evaluate(() => {
            const manager = window.bootstrap.project.fileManager;
            manager._recordRecent = async () => {};
            window.__mutateOnSave = true;
            window.showSaveFilePicker = async () => ({
                name: 'current.cpcb',
                createWritable: async () => ({
                    write: async blob => {
                        window.__closedProjectBlob = blob;
                        if (window.__mutateOnSave) {
                            window.__mutateOnSave = false;
                            manager.setDirty(true);
                        }
                    },
                    close: async () => {},
                }),
            });

        });
        await page.locator('#ribbonPCB [data-tab="pcb-file"]').click();
        await page.locator('#pcbRibbonClose').click();
        await page.locator('.app-modal-overlay').getByRole('button', { name: 'Save', exact: true }).click();
        await page.locator('.app-modal-overlay').getByText('The file changed while saving.', { exact: false }).waitFor();
        await page.locator('.app-modal-overlay').getByRole('button', { name: 'OK', exact: true }).click();
        assert.deepEqual(await state(page), before, 'Changes made during saving prevent Close');
        await page.locator('#pcbRibbonClose').click();
        await page.locator('.app-modal-overlay').getByRole('button', { name: 'Save', exact: true }).click();
        await page.waitForFunction(() => window.bootstrap.project.fileManager.fileName === 'untitled.cpcb');
        const saved = await page.evaluate(async () => {
            const { readProjectFile } = await import('/src/core/FileManager.js');
            return readProjectFile(window.__closedProjectBlob);
        });
        assert.equal(saved.schematic.shapes.length, 1, 'Save includes the schematic');
        assert.equal(saved.pcb.tracks.length, 1, 'Save includes the PCB');
        assert.equal(await page.locator('#startupSplash').isVisible(), false, 'Save and Close does not show the splash');
        assert.deepEqual(await state(page), { name: 'untitled.cpcb', dirty: false, shapes: 0, tracks: 0,
            current: false, other: true, untitled: true });
    },
});

scenarios.push({
    name: 'welcome screen opens an empty project after discarding',
    async run(page, url) {
        await openSchematic(page, url);
        await seedProject(page);
        await page.locator('#ribbonSchematic [data-tab="file"]').click();
        await page.locator('#ribbonClose').click();
        await page.locator('.app-modal-overlay').getByRole('button', { name: "Don't Save", exact: true }).click();
        const splash = page.locator('#startupSplash');
        await splash.waitFor({ state: 'visible' });
        await page.locator('#startupOpen').click();
        assert.equal(await splash.isVisible(), true, 'Cancelling Open leaves the splash visible');
        await page.evaluate(() => {
            const project = window.bootstrap.project;
            const manager = project.fileManager;
            const data = project.serialize();
            manager._recordRecent = async () => {};
            manager.open = async () => ({ success: true, data, fileName: 'blank.cpcb' });
        });
        await page.locator('#startupOpen').click();
        await splash.waitFor({ state: 'hidden' });
        assert.equal((await state(page)).name, 'blank.cpcb', 'A successfully opened blank project dismisses the splash');
    },
});

scenarios.push({
    name: 'welcome screen opens an empty recent project after discarding',
    async run(page, url) {
        await openSchematic(page, url);
        await seedProject(page);
        await page.evaluate(() => {
            window.bootstrap.project.fileManager.getRecentFiles = async () => [{ name: 'blank.cpcb' }];
        });
        await page.locator('#ribbonSchematic [data-tab="file"]').click();
        await page.locator('#ribbonClose').click();
        await page.locator('.app-modal-overlay').getByRole('button', { name: "Don't Save", exact: true }).click();
        const splash = page.locator('#startupSplash');
        await splash.waitFor({ state: 'visible' });
        await page.evaluate(() => {
            const project = window.bootstrap.project;
            const manager = project.fileManager;
            const data = project.serialize();
            manager._recordRecent = async () => {};
            manager.openRecent = async () => ({ success: true, data, fileName: 'blank.cpcb' });
        });
        await splash.getByRole('button', { name: 'blank.cpcb', exact: true }).click();
        await splash.waitFor({ state: 'hidden' });
        assert.equal((await state(page)).name, 'blank.cpcb');
    },
});

scenarios.push({
    name: 'close file after Save As clears the original recovery',
    async run(page, url) {
        await openSchematic(page, url);
        await seedProject(page);
        await page.evaluate(() => {
            window.bootstrap.project.fileManager._recordRecent = async () => {};
            window.showSaveFilePicker = async () => ({
                name: 'copy.cpcb',
                createWritable: async () => ({ write: async () => {}, close: async () => {} }),
            });
        });
        await page.locator('#ribbonSchematic [data-tab="file"]').click();
        await page.locator('#ribbonClose').click();
        await page.locator('.app-modal-overlay').getByRole('button', { name: 'Save', exact: true }).click();
        await page.waitForFunction(() => window.bootstrap.project.fileManager.fileName === 'untitled.cpcb');
        assert.deepEqual(await state(page), { name: 'untitled.cpcb', dirty: false, shapes: 0, tracks: 0,
            current: false, other: true, untitled: true }, 'Save As closes the original file and clears its recovery');
    },
});
