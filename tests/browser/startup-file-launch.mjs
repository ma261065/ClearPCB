import assert from 'node:assert/strict';

async function prepareLaunch(page) {
    await page.addInitScript(() => {
        Object.defineProperty(window, 'launchQueue', { configurable: true, value: {
            setConsumer(consumer) { window.__launchConsumer = consumer; },
        } });
        document.addEventListener('DOMContentLoaded', () => {
            const splash = document.getElementById('startupSplash');
            window.__splashWasShown = !splash.hidden;
            new MutationObserver(records => {
                if (!splash.hidden || records.some(record => record.oldValue === null)) window.__splashWasShown = true;
            }).observe(splash, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
        });
    });
}

async function startupReady(page) {
    await page.waitForFunction(() => window.bootstrap?.ready && window.__launchConsumer);
    await page.evaluate(() => window.bootstrap.ready);
}

export const scenarios = [{
    name: 'startup-file-launch-never-flashes-splash-while-reading',
    async run(page, url) {
        await prepareLaunch(page);
        const manifest = await (await page.request.get(`${url}manifest.json`)).json();
        await page.goto(new URL(manifest.file_handlers[0].action, url).href);
        await startupReady(page);
        assert.equal(await page.evaluate(() => window.__splashWasShown), false);
        assert.equal(new URL(page.url()).searchParams.has('launch'), false, 'The launch marker is one-shot');
        await page.evaluate(() => {
            window.bootstrap.project.fileManager._recordRecent = async () => {};
            window.__launchPromise = window.__launchConsumer({ files: [{
                name: 'launch.cpcb',
                getFile: () => new Promise(resolve => {
                    window.__releaseLaunch = async () => {
                        const { zipSync, strToU8 } = await import('/assets/vendor/fflate.module.js');
                        resolve(new File([zipSync({
                            'manifest.json': strToU8(JSON.stringify({ format: 'clearpcb-zip', version: 1 })),
                            'options.json': strToU8(JSON.stringify({ type: 'clearpcb-project', version: '1.0' })),
                            'schematic.json': strToU8(JSON.stringify({ components: [], shapes: [
                                { type: 'circle', id: 'launch-circle', x: 10, y: 10, r: 2 },
                            ] })),
                        })], 'launch.cpcb'));
                    };
                }),
            }] });
        });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await page.locator('#startupSplash').isVisible(), false, 'Pending file reads do not show welcome UI');
        await page.evaluate(async () => { await window.__releaseLaunch(); await window.__launchPromise; });
        assert.equal(await page.evaluate(() => window.bootstrap.project.fileManager.fileName), 'launch.cpcb');
        assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.shapes[0].id), 'launch-circle');
        assert.equal(await page.evaluate(() => window.__splashWasShown), false, 'No transient splash appeared during opening');
        await page.evaluate(() => window.bootstrap.project.onCloseWithoutSaving());
        assert.equal(await page.locator('#startupSplash').isVisible(), true, 'Later closes still show the welcome screen');
    },
}, {
    name: 'startup-file-launch-failure-restores-welcome-after-error',
    async run(page, url) {
        await prepareLaunch(page);
        const manifest = await (await page.request.get(`${url}manifest.json`)).json();
        await page.goto(new URL(manifest.file_handlers[0].action, url).href);
        await startupReady(page);
        await page.evaluate(() => {
            window.__launchPromise = window.__launchConsumer({ files: [{
                name: 'unreadable.cpcb', async getFile() { throw new Error('File is unreadable'); },
            }] });
        });
        const dialog = page.locator('.app-modal-overlay').filter({ hasText: 'Open Failed' });
        await dialog.waitFor();
        assert.ok(await dialog.getByText('Failed to open file: File is unreadable', { exact: true }).isVisible());
        assert.equal(await page.evaluate(() => window.__splashWasShown), false);
        await dialog.getByRole('button', { name: 'OK', exact: true }).click();
        await page.evaluate(() => window.__launchPromise);
        assert.equal(await page.locator('#startupSplash').isVisible(), true);
    },
}, {
    name: 'startup-file-launch-capability-does-not-suppress-normal-welcome',
    async run(page, url) {
        await prepareLaunch(page);
        await page.goto(`${url}index.html`);
        await startupReady(page);
        assert.equal(await page.locator('#startupSplash').isVisible(), true,
            'LaunchQueue support alone does not mean a file is being opened');
    },
}];
