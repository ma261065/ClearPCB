import assert from 'node:assert/strict';
import { installFakeDom } from './helpers/fake-dom.mjs';

const stored = new Map();
let pickerShown = 0;
globalThis.window = {
    addEventListener() {}, setTimeout(callback) { callback(); },
    showSaveFilePicker: async () => { pickerShown++; return { name: 'picked.cpcb' }; },
    showOpenFilePicker: async () => [],
};
globalThis.requestAnimationFrame = callback => callback();
globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    removeItem: key => stored.delete(key),
    setItem: (key, value) => stored.set(key, value),
};
installFakeDom();
const { FileManager, readProjectFile } = await import('../../src/core/FileManager.js');
const { ProjectDocument } = await import('../../src/core/ProjectDocument.js');
const { MoveVertexCommand } = await import('../../src/core/pcb-track-commands.js');
const { ProjectIntegrityError, assertSupportedPcb, defaultPcbStackup, storableProject, validateEditableProject } =
    await import('../../src/core/project-format.js');
const { compactProjectAliases } = await import('../../src/core/project-field-aliases.js');
const { SCHEMATIC_CONNECTION_TOLERANCE } = await import('../../src/core/component-pin-connectivity.js');
const { default: SchematicApp } = await import('../../src/ui/SchematicApp.js');

const design = () => ({ trackWidth: 0.2, clearance: 0.2, viaDiameter: 0.6, viaDrill: 0.3, units: 'mm', router: 'maze' });
const track = (id, x) => ({ type: 'track', id, nd: { a: [x, 0], b: [x + 1, 0] }, ed: { e: ['a', 'b'] } });
const valid = () => ({
    type: 'clearpcb-project', version: '1.0', schematic: { shapes: [], components: [] },
    pcb: { stackup: defaultPcbStackup(), design: design(), tracks: [track('t1', 0), track('t2', 2)] },
});
// A graph edge to a missing node: the loader rejects it and nothing repairs it.
const corrupt = () => {
    const project = valid();
    project.pcb.tracks[1].ed.e = ['a', 'missing'];
    return project;
};

{
    const input = valid();
    const before = JSON.stringify(input);
    assert.deepEqual(storableProject(input), compactProjectAliases(input), 'Storage form is the compact project form');
    assert.equal(JSON.stringify(input), before, 'Checking a project for storage leaves the live data alone');
    const blank = new ProjectDocument().serialize();
    assert.doesNotThrow(() => storableProject(blank), 'A real serialized project is storable');
    assert.throws(() => storableProject(corrupt()),
        error => error instanceof ProjectIntegrityError && /references a missing node/.test(error.message));
    const multiLayer = valid();
    multiLayer.pcb.stackup = { copperLayers: ['top-copper', 'inner-copper-1', 'bottom-copper'] };
    assert.throws(() => validateEditableProject(multiLayer), /only two-layer boards/);
    assert.throws(() => assertSupportedPcb(multiLayer.pcb), /only two-layer boards/);
    assert.throws(() => storableProject(multiLayer),
        error => error instanceof ProjectIntegrityError && /only two-layer boards/.test(error.message));

    const bonded = valid();
    bonded.schematic.components.push({
        type: 'component', id: 'resistor-1', dn: 'Resistor', x: 40, y: 25, rot: 0, ref: 'R1', val: '10k',
    });
    bonded.schematic.shapes.push({
        id: 'wire-1', type: 'wire',
        nd: { pin: [36.19, 25], end: [30, 25] },
        ed: { edge: ['pin', 'end'] },
        pc: { pin: { cid: 'resistor-1', pn: '1' } },
    });
    assert.doesNotThrow(() => validateEditableProject(bonded), 'A bond at the physical pin is valid');
    bonded.schematic.shapes[0].nd.pin = [30, 30];
    assert.throws(() => validateEditableProject(bonded),
        error => /physical pin position/.test(error.message),
        'A wire cannot claim a pin while its node is elsewhere');
    console.log('PASS storage form, live-data isolation and integrity errors');
}

{
    for (const target of ['component', 'net']) {
        const bonded = valid();
        if (target === 'component') bonded.schematic.components.push({
            type: 'component', id: 'bond-target', dn: 'Resistor', x: 3.81, y: 0, ref: 'R1', val: '10k',
        });
        else bonded.schematic.shapes.push({ id: 'bond-target', type: 'net', x: 0, y: 0, n: 'GND' });
        const wire = { id: 'offset-wire', type: 'wire',
            nd: { pin: [0, 0], end: [-5, 0] }, ed: { edge: ['pin', 'end'] },
            pc: { pin: { cid: 'bond-target', pn: target === 'component' ? '1' : 'conn' } } };
        bonded.schematic.shapes.push(wire);
        for (const offset of [0.02, 0.0414, 0.10, SCHEMATIC_CONNECTION_TOLERANCE - 0.0001]) {
            wire.nd.pin = [offset, 0];
            const before = JSON.stringify(bonded);
            assert.doesNotThrow(() => validateEditableProject(bonded), `${target}: editor-valid offset ${offset} loads`);
            assert.doesNotThrow(() => storableProject(bonded), `${target}: editor-valid offset ${offset} saves`);
            assert.equal(JSON.stringify(bonded), before, 'Validation preserves saved geometry');
        }
        for (const offset of [SCHEMATIC_CONNECTION_TOLERANCE, SCHEMATIC_CONNECTION_TOLERANCE + 0.0001]) {
            wire.nd.pin = [offset, 0];
            assert.throws(() => validateEditableProject(bonded), /position/,
                `${target}: bonds at or beyond the editor tolerance are rejected`);
        }
    }
    console.log('PASS saved schematic bonds use the editor connection tolerance without moving geometry');
}

{
    const bonded = valid();
    bonded.schematic.shapes.push(
        { id: 'eda_s166', type: 'net', x: 57.15, y: -158.75, n: 'VCC', nst: 'arrow', no: 'E' },
        { id: 'label-wire', type: 'wire',
            nd: { n0: [50, -158.75], n1: [57.15, -158.75] }, ed: { e0: ['n0', 'n1'] },
            pc: { n1: { cid: 'eda_s166', pn: 'conn' } }, n: 'VCC' });
    assert.doesNotThrow(() => validateEditableProject(bonded), 'Net labels expose a valid virtual conn pin');
    assert.doesNotThrow(() => storableProject(bonded), 'Net-label bonds can be saved');
    const project = new ProjectDocument();
    await project.load(bonded);
    const saved = project.serialize();
    assert.deepEqual(saved.schematic.shapes.find(shape => shape.id === 'label-wire').pc.n1,
        { cid: 'eda_s166', pn: 'conn' }, 'Opening and saving preserves the net-label bond');
    await new ProjectDocument().load(saved);

    const wire = bonded.schematic.shapes[1];
    wire.pc.n1.pn = '1';
    assert.throws(() => validateEditableProject(bonded), /missing net-label pin/);
    wire.pc.n1.pn = 'conn';
    wire.nd.n1 = [57.15, -150];
    assert.throws(() => validateEditableProject(bonded), /net-label connection position/);
    wire.nd.n1 = [57.15, -158.75];
    wire.pc.n1.cid = 'missing-label';
    assert.throws(() => validateEditableProject(bonded), /missing component/);
    console.log('PASS net-label virtual pin bonds, roundtrip and invalid-target checks');
}

{
    const bonded = valid();
    bonded.schematic.components.push({
        type: 'component', id: 'resistor-1', dn: 'Resistor', x: 40, y: 25, rot: 0, ref: 'R1', val: '10k',
    });
    bonded.pcb.placements = { 'resistor-1': { x: 10, y: -10, rotation: 0 } };
    bonded.pcb.tracks = [{
        id: 'bonded-track', type: 'track',
        nd: { pad: [6.19, -10], end: [15, -10] },
        ed: { edge: ['pad', 'end'] },
        pdc: { pad: { cid: 'resistor-1', pn: '1' } },
    }];
    const project = new ProjectDocument();
    await project.load(bonded);
    const badPadBond = structuredClone(bonded);
    badPadBond.pcb.tracks[0].nd.pad = [30, 30];
    await assert.rejects(project.load(badPadBond), /physical pad position/,
        'A track cannot claim a pad while its node is elsewhere');
    const displacedPadBond = structuredClone(bonded);
    displacedPadBond.pcb.tracks[0].nd.pad[1] -= 0.159;
    const beforeCheck = JSON.stringify(displacedPadBond);
    assert.throws(() => storableProject(displacedPadBond),
        error => error instanceof ProjectIntegrityError && /physical pad position/.test(error.message),
        'Saving and autosaving must reject the same displaced pad bond that opening rejects');
    assert.equal(JSON.stringify(displacedPadBond), beforeCheck, 'The integrity check never repairs or moves authored geometry');
    const { manager, events } = managerWithHandle();
    for (const save of ['save', 'saveAs']) {
        const result = await manager[save](displacedPadBond);
        assert.equal(result.success, false);
        assert.match(result.error, /physical pad position/);
    }
    assert.deepEqual(events, [], 'A displaced pad bond is caught before opening the existing file for writing');
    assert.equal(pickerShown, 0, 'Invalid pad bonds do not open a Save As picker');
    const recoveryManager = new FileManager();
    recoveryManager.setFileName('pad-bond.cpcb');
    recoveryManager.autoSaveToStorage(bonded);
    const recoveryKey = recoveryManager.autoSavePrefix + 'pad-bond.cpcb';
    const goodRecovery = stored.get(recoveryKey);
    let autoSaveError;
    recoveryManager.onAutoSaveError = error => { autoSaveError = error; };
    const originalError = console.error;
    console.error = () => {};
    try {
        recoveryManager.autoSaveToStorage(displacedPadBond);
    } finally {
        console.error = originalError;
    }
    await Promise.resolve();
    assert.ok(goodRecovery);
    assert.equal(stored.get(recoveryKey), goodRecovery, 'A stale physical bond cannot replace the last good autosave');
    assert.ok(autoSaveError instanceof ProjectIntegrityError);
    const nodeMove = new MoveVertexCommand(project.pcbDocument.tracks[0], 'pad', 6.19, -10, 6.19, -10.159);
    for (const action of ['execute', 'undo', 'execute']) {
        nodeMove[action]();
        const saved = storableProject(project.serialize());
        await new ProjectDocument().load(saved);
        assert.equal(project.pcbDocument.tracks[0].padConnections.has('pad'), action === 'undo',
            'Moving a pad-anchored node and undoing/redoing it always leaves a reopenable project');
    }

    const removed = project.serialize();
    removed.schematic.components = [];
    removed.pcb.tracks = [];
    assert.ok(removed.pcb.placements['resistor-1']);
    await project.load(removed);
    assert.equal(project.serialize().pcb.placements?.['resistor-1'], undefined,
        'Removing a component also removes its saved PCB placement');
    console.log('PASS physical schematic/PCB bonds and orphan placement cleanup');
}

{
    const base = valid();
    base.schematic.components.push({
        type: 'component', id: 'opamp-1', dn: 'OpAmp', x: 20, y: 20, rot: 0, ref: 'U1', val: 'LM358',
    });
    base.pcb.placements = { 'opamp-1': { x: 10, y: -10, rotation: 0 } };
    const geometry = new ProjectDocument();
    await geometry.load(base);
    const legacyPad = geometry.resolvePcbLayout().placements.get('opamp-1').pads.get('1');
    const migratedPad = geometry.resolvePcbLayout().placements.get('opamp-1').pads.get('3');

    const legacy = structuredClone(base);
    legacy.schematic.shapes.push({
        id: 'legacy-opamp-wire', type: 'wire',
        nd: { pin: [16.19, 21.27], end: [10, 21.27] },
        ed: { edge: ['pin', 'end'] },
        pc: { pin: { cid: 'opamp-1', pn: '+' } },
    });
    legacy.pcb.tracks = [{
        id: 'legacy-opamp-track', type: 'track',
        nd: { pad: [legacyPad.x, legacyPad.y], end: [legacyPad.x - 5, legacyPad.y] },
        ed: { edge: ['pad', 'end'] },
        pdc: { pad: { cid: 'opamp-1', pn: '+' } },
    }];
    const migrated = new ProjectDocument();
    await migrated.load(legacy);
    const saved = migrated.serialize();
    assert.equal(saved.schematic.shapes[0].pc.pin.pn, '3');
    assert.equal(saved.pcb.tracks[0].pdc.pad.pn, '3');
    assert.deepEqual(saved.pcb.tracks[0].nd.pad,
        [Math.round(migratedPad.x * 10000) / 10000, Math.round(migratedPad.y * 10000) / 10000]);
    console.log('PASS legacy OpAmp schematic and PCB bonds migrate to the LM741 pinout');
}

function managerWithHandle() {
    const manager = new FileManager();
    const events = [];
    const written = [];
    manager.fileHandle = {
        name: 'board.cpcb',
        async queryPermission() { events.push('permission'); return 'granted'; },
        async requestPermission() { events.push('permission'); return 'granted'; },
        async createWritable() {
            events.push('open');
            return { async write(blob) { written.push(blob); }, async close() { events.push('close'); } };
        },
    };
    manager.setFileName('board.cpcb');
    manager.setDirty(true);
    manager.hasFileSystemAccess = () => true;
    return { manager, events, written };
}

{
    const { manager, events, written } = managerWithHandle();
    let clearedRecovery = 0;
    manager.clearAutoSave = () => { clearedRecovery++; };
    const result = await manager.save(corrupt());
    assert.equal(result.success, false);
    assert.match(result.error, /failed its integrity check, so it was not saved and the file on disk is unchanged/);
    assert.match(result.error, /references a missing node/, 'The reason reaches the user');
    assert.deepEqual(events, [], 'Nothing is asked of the file before the check passes');
    assert.equal(written.length, 0);
    assert.equal(manager.isDirty, true, 'The unsaved changes stay unsaved');
    assert.equal(clearedRecovery, 0, 'Recovery data is kept');
    assert.equal(manager.saving, false, 'A later save can run');

    assert.equal((await manager.saveAs(corrupt())).success, false);
    assert.equal(pickerShown, 0, 'Save As does not ask for a name it would not use');

    const saved = await manager.save(valid());
    assert.equal(saved.success, true);
    assert.deepEqual(events, ['permission', 'open', 'close']);
    const reopened = await readProjectFile(written[0]);
    assert.deepEqual(validateEditableProject(reopened), validateEditableProject(valid()), 'What was written reopens as the same project');
    console.log('PASS saves refuse a project that would not reopen, before touching the file');
}

{
    const manager = new FileManager();
    manager.setFileName('recover.cpcb');
    const key = manager.autoSavePrefix + 'recover.cpcb';
    const errors = [];
    manager.onAutoSaveError = error => errors.push(error);
    manager.autoSaveToStorage(valid());
    const good = stored.get(key);
    assert.ok(good, 'A valid project is autosaved');
    const originalError = console.error;
    console.error = () => {};
    try {
        manager.autoSaveToStorage(corrupt());
        manager.autoSaveToStorage(corrupt());
    } finally {
        console.error = originalError;
    }
    await Promise.resolve();
    assert.equal(stored.get(key), good, 'The last good autosave is kept');
    assert.equal(errors.length, 1, 'The user is told once per failure streak');
    assert.ok(errors[0] instanceof ProjectIntegrityError);
    const recovered = manager.loadAutoSave('recover.cpcb');
    assert.doesNotThrow(() => validateEditableProject(recovered.data), 'Recovery still finds a project that loads');
    console.log('PASS autosave keeps the last good snapshot instead of an unloadable one');
}

{
    const messages = [];
    const host = { async alert(message, options) { messages.push([message, options.title]); } };
    await SchematicApp.prototype.onAutoSaveError.call(host, new ProjectIntegrityError('Dangling graph edge in tracks'));
    await SchematicApp.prototype.onAutoSaveError.call(host, new Error('QuotaExceededError'));
    assert.match(messages[0][0], /failed its integrity check, so the last good autosave is kept/);
    assert.match(messages[0][0], /Dangling graph edge in tracks/);
    assert.match(messages[1][0], /storage full or unavailable/);
    assert.deepEqual(messages.map(([, title]) => title), ['Auto-save Failed', 'Auto-save Failed']);
    console.log('PASS autosave warnings say why the snapshot was not written');
}
