import assert from 'node:assert/strict';
import { openPcb } from './helpers/editor-helpers.mjs';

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
        assert.equal(checks, 1, 'Only one update check runs at startup');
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
}];
