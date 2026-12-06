import assert from 'node:assert/strict';
import { openPcb, waitForPage } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'release-update-startup-banner-protects-unsaved-work',
    async run(page, url) {
        let checks = 0;
        await page.route('**/index.html', async route => {
            const response = await route.fetch();
            const html = (await response.text()).replace(
                '<meta name="clearpcb-release" content="">',
                '<meta name="clearpcb-release" content="1.1.0">',
            );
            await route.fulfill({ response, body: html });
        });
        await page.route('**/assets/version.json*', async route => {
            if (!new URL(route.request().url()).searchParams.has('updateCheck')) return route.continue();
            checks++;
            await route.fulfill({ json: { version: '1.2.0', publishedAt: new Date(Date.now() - 21 * 60 * 1000).toISOString() } });
        });
        await openPcb(page, url);
        const banner = page.locator('#updateBanner');
        await banner.waitFor({ state: 'visible' });
        assert.match(await banner.innerText(), /1\.2\.0/);
        for (const theme of ['dark', 'light']) {
            await page.evaluate(async theme => {
                const { applyTheme } = await import('/src/shared/ui/theme.js');
                applyTheme(theme);
            }, theme);
            const colors = await banner.evaluate(element => {
                const style = getComputedStyle(element);
                const luminance = color => {
                    const channels = color.match(/\d+/g).slice(0, 3).map(channel => Number(channel) / 255)
                        .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
                    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
                };
                const background = luminance(style.backgroundColor);
                const text = luminance(style.color);
                return { background, contrast: (background + 0.05) / (text + 0.05) };
            });
            assert.ok(colors.background > 0.6, `${theme}: update banner is bright`);
            assert.ok(colors.contrast >= 4.5, `${theme}: update banner text is readable`);
        }
        assert.equal(checks, 1, 'An update check runs at startup');
        await page.evaluate(() => window.bootstrap.project.fileManager.setDirty(true));
        await page.locator('#updateNow').click();
        const dialog = page.locator('.app-modal-overlay').filter({ hasText: 'Save your changes before updating.' });
        await dialog.waitFor();
        await dialog.getByRole('button', { name: 'OK' }).click();
        assert.equal(await page.evaluate(() => window.bootstrap.project.isDirty), true);
        assert.equal(checks, 1, 'The blocked update does not reload');
        await page.evaluate(() => {
            window.bootstrap.project.fileManager.setDirty(false);
            window.bootstrap.project.markAllSectionsClean();
        });
        await Promise.all([
            page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
            page.locator('#updateNow').click(),
        ]);
        await page.waitForFunction(() => window.bootstrap?.ready);
        await page.evaluate(() => window.bootstrap.ready);
        await banner.waitFor({ state: 'visible' });
        assert.equal(checks, 2, 'Update now reloads and checks again on startup');
    },
}, {
    name: 'release-update-checks-while-open',
    async run(page, url) {
        await page.clock.install();
        await page.route('**/index.html', async route => {
            const response = await route.fetch();
            const html = (await response.text()).replace(
                '<meta name="clearpcb-release" content="">',
                '<meta name="clearpcb-release" content="1.1.0">',
            );
            await route.fulfill({ response, body: html });
        });
        let checks = 0;
        let metadata = { version: '1.1.0', publishedAt: new Date().toISOString() };
        let failNext = false;
        await page.route('**/assets/version.json*', async route => {
            if (!new URL(route.request().url()).searchParams.has('updateCheck')) return route.continue();
            checks++;
            if (failNext) {
                failNext = false;
                await route.fulfill({ status: 503 });
            } else {
                await route.fulfill({ json: metadata });
            }
        });
        await openPcb(page, url);
        const banner = page.locator('#updateBanner');
        assert.equal(checks, 1);
        assert.equal(await banner.isVisible(), false);
        metadata = { version: '1.2.0', publishedAt: new Date(await page.evaluate(() => Date.now()) + 10000).toISOString() };
        const advanceCheck = async () => {
            const response = page.waitForResponse(response => new URL(response.url()).searchParams.has('updateCheck'));
            await page.clock.fastForward(5 * 60 * 1000);
            await response;
        };
        failNext = true;
        await advanceCheck();
        for (let i = 0; i < 3; i++) {
            await advanceCheck();
            assert.equal(await banner.isVisible(), false, 'A recent release stays hidden during the delay');
        }
        await advanceCheck();
        await banner.waitFor({ state: 'visible' });
        assert.match(await banner.innerText(), /1\.2\.0/);
        await page.locator('#updateDismiss').click();
        await advanceCheck();
        assert.equal(await banner.isVisible(), false, 'Dismissed releases do not reappear on later checks');
        metadata = { version: '1.3.0', publishedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() };
        await advanceCheck();
        await waitForPage(page, () => document.querySelector('#updateMessage').textContent.includes('1.3.0'));
        assert.equal(await banner.isVisible(), true, 'A newer release appears without restarting');
        await advanceCheck();
        await page.evaluate(() => {
            window.__updateAlerts = 0;
            window.bootstrap.project.fileManager.setDirty(true);
            window.bootstrap.schematicApp.alert = async () => { window.__updateAlerts++; };
        });
        await page.locator('#updateNow').click();
        assert.equal(await page.evaluate(() => window.__updateAlerts), 1, 'Repeated checks do not duplicate update handlers');
        assert.equal(await page.evaluate(() => window.bootstrap.project.isDirty), true);
    },
}];
