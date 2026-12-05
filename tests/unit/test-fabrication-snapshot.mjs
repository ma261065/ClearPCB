import assert from 'node:assert/strict';
import { installFakeDom } from './helpers/fake-dom.mjs';
import { getComputedFill } from '../../src/pcb/modules/computed-fill-cache.js';
import { Worker as NodeWorker } from 'node:worker_threads';
import { inflateRawSync } from 'node:zlib';
import { unzipSync, strFromU8 } from '../../assets/vendor/fflate.module.js';
import { CopperFill } from '../../src/shapes/copper-fill.js';
import { Track } from '../../src/shapes/track.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { createPcbText, serializePcbText, TEXT_LAYERS } from '../../src/core/pcb-text.js';
import { setPcbInteraction } from '../../src/pcb/modules/pcb-interactions.js';
const document = installFakeDom();
const { exportGerbers, buildZip } = await import('../../src/pcb/modules/gerber.js');
const { prepareFabricationSnapshot, prepareSnapshotFills, hasFabricationContent } = await import('../../src/pcb/modules/fabrication-snapshot.js');
const { setDragOverlaysDeferred, setFillRefreshScheduled, setFillRefreshSuspended } = await import('../../src/pcb/modules/refresh-state.js');
const { generateGerberArchive } = await import('../../src/pcb/modules/gerber-export.js');
const outline = [{ x: 1, y: -1 }, { x: 19, y: -1 }, { x: 19, y: -19 }, { x: 1, y: -19 }];
const fill = new CopperFill({ net: 'GND', outline });
const pcbDocument = new PcbDocument();
Object.assign(pcbDocument.board, { width: 20, height: 20, radius: 0 });
pcbDocument.boardShapes.push(fill);
const app = { placements: new Map(), tracks: pcbDocument.tracks, vias: pcbDocument.vias,
    pads: pcbDocument.pads, texts: pcbDocument.texts, netlist: [],
    pcbDocument, boardShapes: pcbDocument.boardShapes, get copperFills() { return this.pcbDocument.copperFills; },
    board: pcbDocument.board,
    getRoutingParams: () => ({ clearance: 0.2 }) };
setFillRefreshScheduled(app, true);
assert.equal(hasFabricationContent(app), true);
const pending = prepareFabricationSnapshot(app);
fill.outline[0].x = 5;
const snapshot = await pending;
assert.equal(snapshot.fills[0].outline[0].x, 1, 'Snapshot captured before asynchronous loading');
assert.ok(snapshot.fills[0]._computed.length > 0, 'Uncomputed pours are prepared for export');
assert.equal(getComputedFill(fill), null, 'Export does not mutate the preview cache');
assert.equal('_computed' in fill, false, 'Live authored fills do not own export or preview results');
assert.equal(snapshot.boardShapes.length, 0);
const deferred = await prepareFabricationSnapshot(app, { computeFills: false });
assert.equal(deferred.fills[0]._computed, null, 'Worker snapshots defer expensive pour calculations');
const fillProgress = [];
await prepareSnapshotFills(deferred, (done, total) => fillProgress.push([done, total]));
assert.ok(deferred.fills[0]._computed.length > 0);
assert.deepEqual(fillProgress, [[0, 1], [1, 1]]);
const suspensionSetters = { _deferDragOverlays: setDragOverlaysDeferred, _suspendFillRefresh: setFillRefreshSuspended };
for (const state of ['_deferDragOverlays', '_suspendFillRefresh', '_rotationHandleDrag', '_shapeDrag',
    '_vertexDrag', '_viaDrag', '_textEdit', '_boardOutlineResize']) {
    const target = { ...app };
    suspensionSetters[state]?.(target, true);
    if (!suspensionSetters[state]) setPcbInteraction(target, state, {});
    await assert.rejects(prepareFabricationSnapshot(target),
        /Finish the current edit before exporting/, `${state} must not leak preview state into manufacturing output`);
}
assert.equal(hasFabricationContent({ placements: new Map(), tracks: [], vias: [], texts: new Map(),
    boardShapes: [{ kind: 'image', layer: 'top-silk' }], get pcbDocument() { return this; } }), true);
const track = new Track({ points: [{ x: 2, y: -2 }, { x: 18, y: -2 }], width: 0.6 });
const connectedNode = [...track.nodes.keys()][0];
track.padConnections.set(connectedNode, { componentId: 'pad', pinNumber: '1' });
app.tracks.push(track);
app.placements.set('pad', { x: 5, y: -5, padOffsets: [{ dx: 0, dy: 0, width: 2, height: 1, layer: 'top' }],
    element: { uncloneable() {} }, model3d: { uncloneable() {} } });
app.vias.push({ id: 'via', x: 10, y: -10, diameter: 1, drill: 0.3, net: '' });
app.boardShapes.push({ id: 'image', kind: 'image', layer: 'top-copper', filled: true,
    points: [{ x: 6, y: -6 }, { x: 7, y: -6 }, { x: 7, y: -7 }, { x: 6, y: -7 }],
    artwork: { width: 1, height: 1, rectangles: [{ x: 0, y: 0, width: 1, height: 1 }] } });
const pendingGeometry = prepareFabricationSnapshot(app);
track.padConnections.get(connectedNode).componentId = 'changed-after-capture';
track.width = 2;
app.placements.get('pad').padOffsets[0].width = 5;
app.vias[0].diameter = 3;
app.boardShapes[1].points[0].x = 15;
const geometry = await pendingGeometry;
assert.deepEqual(geometry.tracks[0].padConnections.get(connectedNode), { componentId: 'pad', pinNumber: '1' },
    'Connection records are detached before asynchronous fill preparation');
geometry.tracks[0].padConnections.get(connectedNode).pinNumber = '2';
assert.equal(track.padConnections.get(connectedNode).pinNumber, '1', 'Snapshot edits cannot change live connections');
assert.equal(geometry.tracks[0].getEdgeWidth([...track.edges.keys()][0]), 0.6);
assert.equal(geometry.placements.get('pad').padOffsets[0].width, 2);
assert.equal(geometry.vias[0].diameter, 1);
assert.equal(geometry.boardShapes[0].points[0].x, 6);
assert.equal(geometry.placements.get('pad').element, undefined);
assert.ok(exportGerbers(geometry).get('board.gtl').includes('G36*'));
const zipFiles = new Map([...exportGerbers(geometry),
    ['repeated.gbr', 'X1000000Y2000000D01*\n'.repeat(10000)], ['empty.txt', '']]);
const zipBlob = buildZip(zipFiles);
assert.equal(zipBlob.type, 'application/zip');
const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
const zipView = new DataView(zipBytes.buffer);
const extracted = unzipSync(zipBytes);
assert.deepEqual(Object.keys(extracted), [...zipFiles.keys()]);
let zipOffset = 0;
for (const [name, content] of zipFiles) {
    assert.equal(strFromU8(extracted[name]), content, 'ZIP extraction preserves file contents');
    assert.equal(zipView.getUint32(zipOffset, true), 0x04034b50);
    assert.equal(zipView.getUint16(zipOffset + 8, true), 8, 'ZIP entries use DEFLATE');
    const compressedSize = zipView.getUint32(zipOffset + 18, true);
    assert.equal(zipView.getUint32(zipOffset + 22, true), Buffer.byteLength(content));
    const dataOffset = zipOffset + 30 + zipView.getUint16(zipOffset + 26, true)
        + zipView.getUint16(zipOffset + 28, true);
    assert.equal(inflateRawSync(zipBytes.subarray(dataOffset, dataOffset + compressedSize)).toString('utf8'), content,
        'Independent zlib decoder accepts the raw DEFLATE payload');
    zipOffset = dataOffset + compressedSize;
}
assert.equal(zipView.getUint32(zipOffset, true), 0x02014b50, 'Central directory follows compressed payloads');
assert.ok(zipBytes.length < [...zipFiles.values()].reduce((total, content) => total + Buffer.byteLength(content), 0) / 2,
    'Repetitive Gerber text compresses substantially');
assert.deepEqual(Object.keys(unzipSync(new Uint8Array(await buildZip(new Map()).arrayBuffer()))), []);
const priorGetEdgeWidth = track.getEdgeWidth;
track.getEdgeWidth = () => { throw new Error('Invalid track'); };
await assert.rejects(prepareFabricationSnapshot(app), /Invalid track/);
track.getEdgeWidth = priorGetEdgeWidth;

const priorWorker = globalThis.Worker;
for (const layer of TEXT_LAYERS) for (const border of [false, true]) {
    const text = createPcbText({ id: 'snapshot-label', content: 'R1', x: Math.PI, y: -Math.E,
        size: 1.23456789, rotation: 37.12345678, strokeWidth: 0.12345678, layer, border });
    const authored = serializePcbText(text);
    const textDocument = new PcbDocument();
    Object.assign(textDocument.board, { width: 20, height: 20, radius: 0 });
    textDocument.texts.set(text.id, text);
    const textApp = { placements: new Map(), tracks: textDocument.tracks, vias: textDocument.vias,
        pads: textDocument.pads, texts: textDocument.texts,
        pcbDocument: textDocument, boardShapes: textDocument.boardShapes,
        get copperFills() { return this.pcbDocument.copperFills; }, board: textDocument.board,
        getRoutingParams: () => ({ clearance: 0.2 }) };
    const clean = await prepareFabricationSnapshot(textApp, { computeFills: false });
    const expectedGerbers = exportGerbers(clean);
    text.element = { uncloneable() {} };
    text.selected = true;
    text.viewState = { cachedBounds: { minX: 999 } };
    const pendingText = prepareFabricationSnapshot(textApp, { computeFills: false });
    text.content = 'changed-after-capture';
    text.x = 100;
    text.rotation = 90;
    const captured = await pendingText;
    assert.deepEqual(captured.texts, [authored], 'Fabrication uses the full-precision authored text snapshot');
    assert.deepEqual(structuredClone(captured.texts), [authored], 'No editor state enters the worker payload');
    assert.deepEqual(exportGerbers(captured), expectedGerbers,
        'Authored-only text capture preserves Gerber output on every text layer and border mode');
    captured.texts[0].content = 'snapshot-only';
    captured.texts[0].x = 200;
    assert.equal(text.content, 'changed-after-capture');
    assert.equal(text.x, 100);
    assert.equal(typeof text.element.uncloneable, 'function', 'Capture leaves view-owned metadata alone');
    assert.equal(text.viewState.cachedBounds.minX, 999);
    Object.defineProperty(text, 'content', { get() { throw new Error('Invalid authored text'); } });
    await assert.rejects(prepareFabricationSnapshot(textApp), /Invalid authored text/,
        'Authored-field errors must still reach the export caller');
}
const workerProgress = [];
let workerFailure = false;
let workerTerminated = false;
globalThis.Worker = class {
    constructor(url, options) {
        assert.ok(url.pathname.endsWith('/gerber-worker.js'));
        assert.equal(options.type, 'module');
    }
    postMessage(data) {
        const detached = structuredClone(data);
        assert.equal(detached.tracks[0].getEdgeWidth, undefined, 'Worker payload contains no methods');
        assert.equal(detached.fills[0]._computed, null);
        this.onmessage({ data: { type: 'progress', label: 'board.gtl', value: 25 } });
        this.onmessage({ data: workerFailure ? { type: 'error', message: 'Generation failed' }
            : { type: 'complete', blob: new Blob(['zip']), fileCount: 10 } });
    }
    terminate() { workerTerminated = true; }
};
try {
    for (const state of ['_textEdit', '_boardOutlineResize']) {
        const target = { ...app };
        setPcbInteraction(target, state, {});
        await assert.rejects(generateGerberArchive(target, () => {}),
            /Finish the current edit before exporting/, 'Worker exports enforce the same edit guard');
    }
    const archive = await generateGerberArchive(app, (...progress) => workerProgress.push(progress));
    assert.equal(archive.fileCount, 10);
    assert.ok(archive.blob instanceof Blob);
    assert.ok(workerProgress.some(([label, value]) => label === 'board.gtl' && value === 25));
    assert.equal(workerTerminated, true, 'Completed worker is released');
    workerFailure = true;
    workerTerminated = false;
    await assert.rejects(generateGerberArchive(app, () => {}), /Generation failed/);
    assert.equal(workerTerminated, true, 'Failed worker is released');
} finally {
    globalThis.Worker = priorWorker;
}

const workerInput = { ...geometry,
    tracks: geometry.tracks.map(({ getEdgeWidth, getEdgeLayer, ...data }) => data) };
const actualWorker = new NodeWorker(`
    const { parentPort, workerData } = require('node:worker_threads');
    globalThis.postMessage = message => parentPort.postMessage(message);
    import(workerData.url).then(() => globalThis.onmessage({ data: workerData.snapshot }));
`, { eval: true, workerData: {
    url: new URL('../../src/pcb/modules/gerber-worker.js', import.meta.url).href, snapshot: workerInput,
} });
const actualProgress = [];
try {
    const generated = await new Promise((resolve, reject) => {
        actualWorker.on('error', reject);
        actualWorker.on('exit', code => reject(new Error(`Worker exited without an archive (${code})`)));
        actualWorker.on('message', message => {
            if (message.type === 'progress') actualProgress.push(message);
            else if (message.type === 'error') reject(new Error(message.message));
            else if (message.type === 'complete') resolve(message);
        });
    });
    assert.ok(generated.blob instanceof Blob);
    assert.ok(generated.blob.size > 0);
    assert.equal(generated.fileCount, exportGerbers(geometry).size);
    assert.ok(actualProgress.some(message => message.label === 'board.gtl'));
    assert.equal(actualProgress.at(-1).label, 'Packaging ZIP');
} finally {
    await actualWorker.terminate();
}

const { default: PCBApp } = await import('../../src/ui/PCBApp.js');
for (const name of ['app', 'bootstrap']) Object.defineProperty(window, name, {
    get() { assert.fail('Export naming must not consult global project owners'); },
});
const manufacturer = '\u539a\u58f0 / M\u00fcller';
const ownedProject = { fileManager: { fileName: 'owned.rev2.cpcb' },
    schematicDocument: { components: [{ id: 'U1', definition: { name: 'Part', manufacturer } }] } };
const { projectBaseName, savePcbBlob } = await import('../../src/pcb/modules/pcb-export.js');
const { exportBOM, exportDSN, exportGerber, exportPickAndPlace, isGerberExportPending } = await import('../../src/pcb/modules/fabrication-actions.js');
assert.equal(projectBaseName({ project: ownedProject }, 'untitled'), 'owned.rev2');
assert.equal(projectBaseName({}, 'untitled'), 'untitled');
for (const [fileName, expected] of [['owned.rev2.cpcb', 'owned.rev2'], ['board', 'board']]) {
    assert.equal(projectBaseName({ project: { fileManager: { fileName } } }), expected);
}
assert.equal(projectBaseName({}), 'pcb', 'PDF keeps its existing unnamed-project fallback');
assert.equal(projectBaseName({ project: { fileManager: { fileName: '.cpcb' } } }), 'pcb');
assert.equal(projectBaseName({
    project: { fileManager: { fileName: '.cpcb' } },
}, 'untitled'), 'untitled');

const csvNames = [];
const csvWrites = new Map();
const unicodeValue = '10k\u03a9 / 10\u00b5F / 10\u03bcF';
const csvApp = {
    project: { ...ownedProject, resolvePcbLayout: () => ({ placements: csvApp.placements }) },
    placements: new Map([['U1', { reference: 'U1', value: unicodeValue, footprint: 'Package', x: 0, y: 0,
        geometry: { assembly: { origin: { x: 0, y: 0 } } },
        padOffsets: [{ number: '1', dx: 0, dy: 0 }] }]]),
    setStatus() {},
};
window.showSaveFilePicker = async ({ suggestedName }) => {
    csvNames.push(suggestedName);
    return { createWritable: async () => ({
        write(blob) { assert.ok(blob instanceof Blob); csvWrites.set(suggestedName, blob); }, close() {},
    }) };
};
exportBOM(csvApp);
exportPickAndPlace(csvApp);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(csvNames, ['owned.rev2-bom.csv', 'owned.rev2-pick-and-place.csv']);
for (const name of csvNames) {
    const blob = csvWrites.get(name);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf],
        `${name}: saved CSV identifies UTF-8 to spreadsheet applications`);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    assert.ok(text.includes(unicodeValue), `${name}: ohm and both micro characters survive export`);
    if (name.endsWith('-bom.csv')) {
        assert.ok(text.startsWith('ID,Name,'), 'Encoding marker does not become part of the BOM header');
        assert.ok(text.includes(manufacturer), 'Accented and Chinese manufacturer names survive BOM export');
    }
}
delete window.showSaveFilePicker;

// The real export methods, observed through browser APIs the test supplies: the save
// picker on `window`, the Gerber progress element, and the worker that builds the ZIP.
const events = [];
let finishWrite;
const writing = new Promise(resolve => { finishWrite = resolve; });
const progressLabels = [];
const progressHost = {
    hidden: true, title: '',
    label: { textContent: '' },
    bar: { current: null, get value() { return this.current; },
        set value(next) { this.current = next; recordProgress(); }, removeAttribute() { this.current = null; recordProgress(); } },
    querySelector(selector) { return selector === 'progress' ? this.bar : this.label; },
};
document.getElementById = id => id === 'pcbGerberProgress' ? progressHost : null;
const recordProgress = () => progressLabels.push(progressHost.hidden ? null : [progressHost.label.textContent, progressHost.bar.value]);
const workerSnapshots = [];
globalThis.Worker = class {
    postMessage(snapshot) {
        events.push('prepare');
        workerSnapshots.push(snapshot);
        setTimeout(() => this.onmessage({ data: { type: 'complete', blob: new Blob(['zip']), fileCount: 1 } }), 0);
    }
    terminate() {}
};
window.showSaveFilePicker = options => {
    events.push('picker');
    assert.equal(options.suggestedName, 'owned.rev2-gerber.zip');
    return Promise.resolve({
        async createWritable() {
            events.push('createWritable');
            return {
                async write(blob) {
                    assert.ok(blob instanceof Blob);
                    events.push('write');
                    await writing;
                },
                async close() { events.push('close'); },
            };
        },
    });
};
const exportPcbDocument = new PcbDocument();
exportPcbDocument.tracks.push(new Track({ net: 'N', layer: 'top-copper', width: 0.25,
    points: [{ x: 2, y: -2 }, { x: 8, y: -2 }] }));
const exportApp = Object.assign(Object.create(PCBApp.prototype), {
    pcbDocument: exportPcbDocument, placements: new Map(), project: ownedProject,
    setStatus(message) { events.push(message); },
});
const saving = exportGerber(exportApp);
assert.deepEqual(events, ['picker'], 'Picker opens synchronously before fabrication preparation');
assert.equal(isGerberExportPending(exportApp), true);
await exportGerber(exportApp);
assert.equal(events.filter(event => event === 'picker').length, 1, 'Duplicate export is blocked');
finishWrite();
await saving;
assert.deepEqual(events, ['picker', 'prepare', 'createWritable', 'write', 'close', 'Gerbers exported (1 files)']);
assert.equal(isGerberExportPending(exportApp), false);
assert.equal(workerSnapshots.length, 1, 'One fabrication snapshot is sent to the worker');
assert.equal(workerSnapshots[0].tracks.length, 1, 'The snapshot carries the board copper');
assert.equal(typeof workerSnapshots[0].tracks[0].getEdgeWidth, 'undefined', 'Snapshot tracks are plain data');
assert.deepEqual(progressLabels.filter(Boolean).map(([label]) => label),
    ['Gerber: Capturing board', 'Gerber: Starting export', 'Gerber: Saving ZIP'],
    'Progress shows capture, export and saving');
assert.equal(progressHost.bar.value, null);
assert.equal(progressHost.hidden, true, 'Progress clears after saving');

events.length = 0;
progressLabels.length = 0;
window.showSaveFilePicker = async () => {
    events.push('cancel');
    throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
};
await exportGerber(exportApp);
assert.deepEqual(events, ['cancel'], 'Cancelling does not prepare or save fabrication data');
assert.equal(isGerberExportPending(exportApp), false);
assert.equal(workerSnapshots.length, 1, 'Cancelling sends nothing to the worker');
assert.equal(progressHost.hidden, true, 'Cancellation leaves no progress indicator');
assert.ok(progressLabels.every(entry => entry === null), 'Cancellation never shows progress');

window.showSaveFilePicker = async () => {
    throw new Error('Picker failed');
};
await assert.rejects(savePcbBlob(async () => new Blob(), 'board.zip'), /Picker failed/);

const dsnStatuses = [];
const dsnApp = {
    ...csvApp,
    placements: new Map([['U1', { reference: 'U1', x: 10, y: 10,
        padOffsets: [{ number: '1', dx: 0, dy: 0, width: 1, height: 1, layer: 'top' }] }]]),
    netlist: [{ net: 'N', pins: [{ componentId: 'U1', pinNumber: '1' }] }],
    getRoutingParams: () => ({ trackWidth: 0.25, clearance: 0.2, viaDiameter: 0.6 }),
    setStatus(message) { dsnStatuses.push(message); },
};
let finishDsnWrite;
window.showSaveFilePicker = async ({ suggestedName }) => {
    assert.equal(suggestedName, 'board.dsn');
    return { createWritable: async () => ({
        async write(blob) {
            assert.match(await blob.text(), /\(place U1 /);
            await new Promise(resolve => { finishDsnWrite = resolve; });
        },
        close() {},
    }) };
};
const dsnSave = exportDSN(dsnApp);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(dsnStatuses, [], 'DSN success waits for saving to complete');
finishDsnWrite();
await dsnSave;
assert.match(dsnStatuses[0], /^DSN exported/);

const formats = [
    { run: exportBOM, base: csvApp, title: 'BOM Export Failed' },
    { run: exportPickAndPlace, base: csvApp, title: 'Pick-and-Place Export Failed' },
    { run: exportGerber, base: exportApp, title: 'Gerber Export Failed' },
    { run: exportDSN, base: dsnApp, title: 'DSN Export Failed' },
];
const originalConsoleError = console.error;
const originalWorker = globalThis.Worker;
const exportErrors = [];
console.error = (...args) => exportErrors.push(args);
try {
    for (const { run, base, title } of formats) {
        const alerts = [], statuses = [];
        const app = Object.assign(Object.create(Object.getPrototypeOf(base)), base, {
            alert(message, options) { alerts.push({ message, title: options.title }); return Promise.resolve(); },
            setStatus(message) { statuses.push(message); },
        });
        const invoke = async () => {
            await run(app);
            await new Promise(resolve => setImmediate(resolve));
        };
        for (const stage of ['picker', 'write', 'close']) {
            alerts.length = 0;
            window.showSaveFilePicker = async () => {
                if (stage === 'picker') throw new Error('Permission denied at picker');
                return { createWritable: async () => ({
                    write() { if (stage === 'write') throw new Error('Permission denied at write'); },
                    close() { if (stage === 'close') throw new Error('Permission denied at close'); },
                }) };
            };
            await invoke();
            assert.deepEqual(alerts, [{ message: `Permission denied at ${stage}`, title }],
                `${title}/${stage}: the real save failure opens an error dialog`);
            assert.deepEqual(statuses, [], 'Failures never produce a success status');
        }

        alerts.length = 0;
        if (run === exportBOM) {
            app.placements = new Map([['bad', {
                get value() { throw new Error('Invalid BOM value'); },
            }]]);
        } else if (run === exportPickAndPlace) {
            app.placements = new Map([['bad', { reference: 'U1', mirror: true }]]);
            app.project = { ...ownedProject, resolvePcbLayout: () => ({ placements: app.placements }) };
        } else if (run === exportDSN) {
            app.getRoutingParams = () => ({ trackWidth: 0, clearance: 0.2, viaDiameter: 0.6 });
        } else {
            globalThis.Worker = class {
                postMessage() { this.onmessage({ data: { type: 'error', message: 'Gerber generation failed' } }); }
                terminate() {}
            };
        }
        window.showSaveFilePicker = async () => ({
            createWritable() { assert.fail('Generation failures must not write a file'); },
        });
        await invoke();
        assert.equal(alerts.length, 1, `${title}: generation failures also open a dialog`);
        assert.equal(alerts[0].title, title);
        assert.match(alerts[0].message, /Invalid BOM value|U1 is mirrored|Gerber generation failed|trackWidth must be a positive number/);
        assert.deepEqual(statuses, []);
        globalThis.Worker = originalWorker;

        alerts.length = 0;
        app.placements = new Map();
        app.pcbDocument = new PcbDocument();
        await invoke();
        assert.deepEqual(alerts, [{ message: run === exportGerber || run === exportDSN ? 'Nothing to export' : 'No components to export', title }],
            'Empty exports explain the problem in a dialog');
        assert.deepEqual(statuses, []);

        alerts.length = 0;
        app.placements = base.placements;
        app.pcbDocument = base.pcbDocument;
        app.getRoutingParams = base.getRoutingParams;
        window.showSaveFilePicker = async () => {
            throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
        };
        await invoke();
        assert.deepEqual(alerts, [], 'Save cancellation is not an export failure');
        assert.deepEqual(statuses, [], 'Cancelled exports never claim success');
        if (run === exportGerber) {
            assert.equal(isGerberExportPending(app), false, 'Gerber failure releases the export guard');
            assert.equal(progressHost.hidden, true, 'Gerber failure clears progress');
        }
    }
    assert.equal(exportErrors.length, 16, 'Generation and save failures retain explicit console logging');
} finally {
    console.error = originalConsoleError;
    globalThis.Worker = originalWorker;
}
delete window.showSaveFilePicker;

const downloadEvents = [];
const downloadWindow = { document: {
    body: { appendChild() { downloadEvents.push('append'); } },
    createElement() {
        return { click() { downloadEvents.push('download'); }, remove() { downloadEvents.push('remove'); } };
    },
} };
assert.equal(await savePcbBlob(async () => {
    downloadEvents.push('prepare');
    return new Blob(['zip']);
}, 'board.zip', { win: downloadWindow }), true);
assert.deepEqual(downloadEvents, ['prepare', 'append', 'download', 'remove']);
assert.equal(await savePcbBlob(new Blob(['existing caller']), 'board.zip', { win: downloadWindow }), true);
console.log('PASS fresh detached fabrication snapshot, asynchronous isolation and artwork-only export');
