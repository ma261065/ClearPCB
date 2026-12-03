import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { availableRelease, checkForReleaseUpdate } from '../../src/ui/release-update.js';
import { installFakeDom } from './helpers/fake-dom.mjs';

const now = Date.parse('2026-12-03T10:00:00.000Z');
const release = age => ({ version: '1.2.0', publishedAt: new Date(now - age).toISOString() });
assert.equal(availableRelease('1.1.0', release(20 * 60 * 1000), now), null);
assert.equal(availableRelease('1.1.0', release(20 * 60 * 1000 + 1), now), '1.2.0');
assert.equal(availableRelease('1.1.0', release(-1), now), '1.2.0');
assert.equal(availableRelease('1.2.0', release(30 * 60 * 1000), now), null);
assert.equal(availableRelease('2.0.0', release(30 * 60 * 1000), now), null);
assert.equal(availableRelease('1.9.9', { ...release(30 * 60 * 1000), version: '1.10.0' }, now), '1.10.0');
assert.throws(() => availableRelease('1.1.0', { version: '1.2.0', publishedAt: 'bad' }, now), /metadata/);
assert.throws(() => availableRelease('1.1.0', { version: '1.2.0', publishedAt: '2026-02-30T00:00:00Z' }, now),
    /timestamp/);

const previousFetch = globalThis.fetch;
try {
    installFakeDom();
    globalThis.fetch = () => { throw new Error('Development must not fetch release metadata'); };
    await checkForReleaseUpdate({}, {});
} finally {
    globalThis.fetch = previousFetch;
}

const fixture = mkdtempSync(join(tmpdir(), 'clearpcb-release-test-'));
try {
    for (const dir of ['tools', 'assets', 'src', 'workers']) mkdirSync(join(fixture, dir));
    copyFileSync(new URL('../../tools/package-release.mjs', import.meta.url), join(fixture, 'tools', 'package-release.mjs'));
    for (const file of ['manifest.json', 'sw.js', 'CNAME']) writeFileSync(join(fixture, file), '');
    writeFileSync(join(fixture, 'index.html'), '<meta name="clearpcb-release" content="">');
    writeFileSync(join(fixture, 'assets', 'version.json'), '{"version":"development","publishedAt":null}');
    const result = spawnSync(process.execPath, [join(fixture, 'tools', 'package-release.mjs'), 'v1.2.3'], {
        encoding: 'utf8', env: { ...process.env, RELEASE_PUBLISHED_AT: '2026-12-03T01:02:03Z' },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(fixture, 'dist', 'assets', 'version.json'), 'utf8')),
        { version: '1.2.3', publishedAt: '2026-12-03T01:02:03.000Z' });
    assert.equal(readFileSync(join(fixture, 'dist', 'index.html'), 'utf8'),
        '<meta name="clearpcb-release" content="1.2.3">');
    assert.match(readFileSync(join(fixture, 'assets', 'version.json'), 'utf8'), /development/);
    const missingTimestamp = spawnSync(process.execPath, [join(fixture, 'tools', 'package-release.mjs'), 'v1.2.3'], {
        encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true', RELEASE_PUBLISHED_AT: '' },
    });
    assert.notEqual(missingTimestamp.status, 0);
    assert.match(missingTimestamp.stderr, /publication timestamp is required/);
} finally {
    rmSync(fixture, { recursive: true, force: true });
}
console.log('PASS release update age, clock skew, development and packaging');
