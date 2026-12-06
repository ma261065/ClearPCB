import { flushSettledChanges } from '../shared/ui/settled-input.js';

const RELEASE_DELAY_MS = 20 * 60 * 1000;
const RELEASE_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const RELEASE_CHECK_TIMEOUT_MS = 30 * 1000;

/** @param {string} version */
function releaseParts(version) {
    return /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ? version.split('.') : null;
}

/** @param {string} current @param {string} candidate */
function isNewerRelease(current, candidate) {
    const oldParts = releaseParts(current), newParts = releaseParts(candidate);
    if (!oldParts || !newParts) throw new Error('Invalid release version.');
    for (let index = 0; index < oldParts.length; index++) {
        const oldPart = oldParts[index], newPart = newParts[index];
        if (oldPart.length !== newPart.length) return newPart.length > oldPart.length;
        if (oldPart !== newPart) return newPart > oldPart;
    }
    return false;
}

/** @param {string} current @param {unknown} metadata @param {number} now */
export function availableRelease(current, metadata, now) {
    if (!metadata || typeof metadata !== 'object'
        || !('version' in metadata) || typeof metadata.version !== 'string'
        || !('publishedAt' in metadata) || typeof metadata.publishedAt !== 'string'
        || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(metadata.publishedAt)) {
        throw new Error('Invalid release metadata.');
    }
    const published = Date.parse(metadata.publishedAt);
    if (!Number.isFinite(published) || !Number.isFinite(now)) throw new Error('Invalid release timestamp.');
    const canonical = metadata.publishedAt.includes('.') ? metadata.publishedAt : metadata.publishedAt.replace('Z', '.000Z');
    if (new Date(published).toISOString() !== canonical) throw new Error('Invalid release timestamp.');
    if (!isNewerRelease(current, metadata.version)) return null;
    const age = now - published;
    return age < 0 || age > RELEASE_DELAY_MS ? metadata.version : null;
}

/**
 * Check at startup and periodically while a packaged app remains open.
 * @param {import('../core/ProjectDocument.js').ProjectDocument} project
 * @param {import('./SchematicApp.js').default} app
 */
export function startReleaseUpdateChecks(project, app) {
    const current = document.querySelector('meta[name="clearpcb-release"]')?.getAttribute('content');
    if (!current) return;
    let shownVersion = '';
    const check = async () => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), RELEASE_CHECK_TIMEOUT_MS);
        try {
            const url = new URL('./assets/version.json', document.baseURI);
            url.searchParams.set('updateCheck', String(Date.now()));
            const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
            if (!response.ok) throw new Error(`Version check returned HTTP ${response.status}.`);
            const version = availableRelease(current, await response.json(), Date.now());
            if (!version || (shownVersion && !isNewerRelease(shownVersion, version))) return;
            const banner = document.getElementById('updateBanner');
            const message = document.getElementById('updateMessage');
            const update = document.getElementById('updateNow');
            const dismiss = document.getElementById('updateDismiss');
            if (!banner || !message || !update || !dismiss) throw new Error('Update banner is missing.');
            message.textContent = `ClearPCB ${version} is available.`;
            if (!shownVersion) {
                update.addEventListener('click', async () => {
                    flushSettledChanges();
                    if (project.fileManager.loading || project.fileManager.saving || !project.canSerialize()) {
                        await app.alert('Finish the current edit or file operation before updating.', { title: 'Update ClearPCB' });
                        return;
                    }
                    if (project.isDirty) {
                        await app.alert('Save your changes before updating.', { title: 'Update ClearPCB' });
                        return;
                    }
                    window.location.reload();
                });
                dismiss.addEventListener('click', () => { banner.hidden = true; });
            }
            shownVersion = version;
            banner.hidden = false;
        } catch (error) {
            console.warn('Could not check for a ClearPCB update:', error);
        } finally {
            window.clearTimeout(timeout);
            window.setTimeout(check, RELEASE_CHECK_INTERVAL_MS);
        }
    };
    void check();
}
