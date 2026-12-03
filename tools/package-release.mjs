import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const tag = process.argv[2];
if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag || '')) {
    throw new Error('Expected a stable release tag such as v1.0.0.');
}
const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
if (process.env.GITHUB_ACTIONS === 'true' && !process.env.RELEASE_PUBLISHED_AT) {
    throw new Error('Release publication timestamp is required in GitHub Actions.');
}
const published = new Date(process.env.RELEASE_PUBLISHED_AT || Date.now());
if (!Number.isFinite(published.getTime())) throw new Error('Invalid release publication timestamp.');
await mkdir(output);
for (const name of ['index.html', 'manifest.json', 'sw.js', 'CNAME', 'assets', 'src', 'workers']) {
    await cp(new URL(name, root), new URL(name, output), { recursive: true, errorOnExist: true, force: false });
}
const index = new URL('index.html', output);
const html = await readFile(index, 'utf8');
const marker = '<meta name="clearpcb-release" content="">';
if (html.split(marker).length !== 2) throw new Error('Expected exactly one release marker in index.html.');
await writeFile(index, html.replace(marker, `<meta name="clearpcb-release" content="${tag.slice(1)}">`));
await writeFile(new URL('assets/version.json', output), `${JSON.stringify({
    version: tag.slice(1), publishedAt: published.toISOString(),
}, null, 2)}\n`);
await writeFile(new URL('.nojekyll', output), '');
console.log(`Packaged ${tag} at ${fileURLToPath(output)}`);