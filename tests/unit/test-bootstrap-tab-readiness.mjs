import assert from 'node:assert/strict';
import { isEditorActive, setEditorActive, setEditorStale } from '../../src/pcb/modules/pcb-editor-api.js';
import { fakeElement, installFakeDom } from './helpers/fake-dom.mjs';

const document = installFakeDom();
globalThis.MutationObserver = class { observe() {} };
const { AppBootstrap } = await import('../../src/ui/AppBootstrap.js');
const { ModalManager } = await import('../../src/core/ModalManager.js');

function fixture({ fileLaunch = false } = {}) {
    let keydown = null;
    let finishRecovery, failRecovery;
    const recovery = new Promise((resolve, reject) => { finishRecovery = resolve; failRecovery = reject; });
    const events = [];
    const frames = [];
    const idleCallbacks = new Map();
    let idleId = 0;
    const tabs = ['schematic', 'pcb'].map(mode => ({
        dataset: { mode }, listeners: [], classes: new Map(), attributes: new Map(),
        classList: { toggle(name, value) { this.owner.classes.set(name, value); },
            contains(name) { return this.owner.classes.get(name) === true; } },
        addEventListener(type, handler) { this.listeners.push({ type, handler }); },
        setAttribute(name, value) { this.attributes.set(name, value); },
        removeAttribute(name) { this.attributes.delete(name); },
        blur() {},
    })).map(tab => { tab.classList.owner = tab; return tab; });
    const window = {
        location: { search: fileLaunch ? '?launch=file' : '', href: 'https://clearpcb.test/index.html?launch=file' },
        history: { replaceState() { events.push('launch-url-cleared'); } },
        addEventListener(type, handler) { if (type === 'keydown') keydown = handler; },
        requestAnimationFrame(callback) { frames.push(callback); },
        cancelAnimationFrame() {},
        requestIdleCallback(callback) { idleCallbacks.set(++idleId, callback); return idleId; },
        cancelIdleCallback(id) { idleCallbacks.delete(id); },
    };
    if (fileLaunch) window.launchQueue = { setConsumer() {} };
    Object.defineProperty(window, 'app', {
        get() { assert.fail('Startup must not read the legacy schematic alias'); },
        set() { assert.fail('Startup must not publish the legacy schematic alias'); },
    });
    globalThis.window = window;
    document.querySelectorAll = selector => (selector === '.mode-tab' ? tabs : []);
    for (let entry = ModalManager.top(); entry; entry = ModalManager.top()) ModalManager.pop(entry.id);
    const services = {
        ProjectDocument: class {
            fileManager = { loading: false };
            registerView() {}
            startAutoSave() { events.push('autosave'); }
        },
        McpBridge: class {},
        createMcpSessionUi() {},
        PCBApp: class {
            constructor(project) {
                assert.ok(project instanceof services.ProjectDocument, 'PCB receives its model owner at construction');
                this.project = project;
                setEditorActive(this, false);
                setEditorStale(this, true);
            }
            initialize() { events.push('pcb-ready'); }
            activate() { events.push('activate'); }
            deactivate() { setEditorActive(this, false); events.push('deactivate'); }
            preload() { setEditorStale(this, false); events.push('preload'); }
        },
        SchematicApp: class {
            constructor() { events.push('schematic-ready'); this._skipAutoSaveRecovery = !!window._launchFile; }
            _recoverAutoSave() { events.push('recover'); return this._skipAutoSaveRecovery ? Promise.resolve(true) : recovery; }
        },
    };
    const bootstrap = new AppBootstrap(services);
    bootstrap._registerServiceWorker = () => {};
    bootstrap._bindKeyboardDispatcher = () => {};
    bootstrap._setupLaunchQueue = () => events.push('launch');
    const click = () => tabs[1].listeners.find(listener => listener.type === 'click')?.handler();
    const flushFrame = () => frames.shift()?.();
    const flushIdle = () => idleCallbacks.values().next().value?.();
    return { bootstrap, tabs, events, click, flushFrame, flushIdle, finishRecovery, failRecovery,
        bindKeyboard: () => AppBootstrap.prototype._bindKeyboardDispatcher.call(bootstrap),
        key: event => keydown(event), setModal: id => ModalManager.push(id, () => {}) };
}

{
    const test = fixture();
    test.bootstrap.pcbApp = { deactivate() { test.events.push('deactivate'); } };
    test.bootstrap.schematicApp = {
        retainRibbonHeight() {
            assert.equal(test.tabs[0].classes.get('active'), true);
            test.events.push('schematic-height');
        },
    };
    await test.bootstrap.switchMode('schematic');
    assert.deepEqual(test.events, ['deactivate', 'schematic-height'],
        'Returning to the schematic rechecks height after a hidden resize or font change');
}

{
    const test = fixture();
    const modes = [];
    let pcbKeys = 0;
    test.tabs[0].classList.toggle('active', true);
    test.bootstrap.pcbApp = { handleKeyDown() { pcbKeys++; return true; } };
    setEditorActive(test.bootstrap.pcbApp, false);
    test.bootstrap.switchMode = mode => {
        modes.push(mode);
        test.tabs.forEach(tab => tab.classList.toggle('active', tab.dataset.mode === mode));
        setEditorActive(test.bootstrap.pcbApp, mode === 'pcb');
    };
    test.bindKeyboard();
    const event = overrides => ({ key: 'Tab', ctrlKey: true, defaultPrevented: false, stopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.stopped = true; }, ...overrides });
    for (const overrides of [{}, {}, { shiftKey: true }, { ctrlKey: false, metaKey: true }]) {
        const press = event(overrides);
        test.key(press);
        assert.ok(press.defaultPrevented && press.stopped, 'mode cycling consumes the shortcut');
    }
    assert.deepEqual(modes, ['pcb', 'schematic', 'pcb', 'schematic'], 'Ctrl+Tab cycles repeatedly in both directions');
    assert.equal(pcbKeys, 0, 'mode cycling precedes PCB shortcut dispatch');
    test.key(event({ ctrlKey: false }));
    test.key(event({ defaultPrevented: true }));
    test.setModal('settings');
    test.key(event({}));
    assert.equal(modes.length, 4, 'plain Tab, consumed keys, and blocking modals do not switch mode');
    ModalManager.pop('settings');
    test.setModal('text-edit');
    test.key(event({ target: { tagName: 'INPUT', type: 'text' } }));
    assert.equal(modes.at(-1), 'pcb', 'mode cycling remains available while editing text');
}

{
    const test = fixture();
    const initialization = test.bootstrap.initialize();
    assert.equal(test.tabs[1].listeners.length, 1, 'PCB tab is wired while recovery is still pending');
    assert.deepEqual(test.events, ['pcb-ready', 'schematic-ready', 'recover']);
    test.bootstrap.project.fileManager.loading = true;
    test.click();
    assert.equal(test.events.includes('activate'), false, 'mode switching cannot race a document load');
    test.bootstrap.project.fileManager.loading = false;
    test.click();
    test.flushFrame();
    await Promise.resolve();
    test.flushFrame();
    await Promise.resolve();
    assert.equal(test.events.at(-1), 'activate', 'PCB is available before recovery bookkeeping finishes');
    assert.equal(test.events.includes('autosave'), false, 'autosave still waits for recovery');
    test.finishRecovery(true);
    await initialization;
    assert.deepEqual(test.events.slice(-2), ['autosave', 'launch']);
    assert.equal(test.tabs[1].listeners.length, 1, 'recovery completion does not duplicate tab listeners');
    test.flushIdle();
    assert.equal(test.tabs[1].classes.get('loading'), true, 'idle PCB preload exposes its spinner before rendering');
    test.flushFrame();
    test.flushFrame();
    assert.equal(test.events.at(-1), 'preload', 'PCB rendering starts during idle after recovery');
    assert.equal(test.tabs[1].classes.get('loading'), false, 'idle PCB rendering clears its spinner');
}

{
    const test = fixture();
    test.bootstrap._initializeStartupSplash = async () => test.events.push('splash');
    const initialization = test.bootstrap.initialize();
    assert.equal(test.events.includes('splash'), false, 'startup splash waits for autosave recovery');
    test.finishRecovery(false);
    await initialization;
    assert.ok(test.events.indexOf('recover') < test.events.indexOf('splash'));
    assert.ok(test.events.indexOf('splash') < test.events.indexOf('autosave'));
}

{
    const test = fixture({ fileLaunch: true });
    test.bootstrap.startupSplash = fakeElement();
    test.bootstrap.startupSplash.hidden = true;
    test.bootstrap._isProjectBlank = () => true;
    test.bootstrap._showStartupSplash = async () => test.events.push('show-splash');
    await test.bootstrap.initialize();
    assert.equal(window._launchFile, true, 'File launch is known before autosave recovery');
    assert.equal(test.events.includes('show-splash'), false, 'A pending launch file never shows the splash');
    assert.equal(test.bootstrap.startupSplash.hidden, true);
    assert.ok(test.events.indexOf('launch-url-cleared') < test.events.indexOf('schematic-ready'),
        'The one-shot launch URL is cleared so a later normal reload can show the splash');
}

for (const stage of ['read', 'load', 'success']) {
    const test = fixture({ fileLaunch: true });
    let consume;
    const events = [];
    window.launchQueue = { setConsumer(callback) { consume = callback; } };
    test.bootstrap.schematicApp = {
        fileManager: {},
        async alert(message, options) { events.push([options.title, message]); },
    };
    test.bootstrap._isProjectBlank = () => true;
    test.bootstrap._showStartupSplash = async () => events.push('splash');
    test.bootstrap._hideStartupSplash = () => events.push('hide');
    const { zipSync, strToU8 } = await import('../../assets/vendor/fflate.module.js');
    test.bootstrap._loadLaunchDocument = async () => {
        if (stage === 'load') throw new Error('Load failed');
        return true;
    };
    AppBootstrap.prototype._setupLaunchQueue.call(test.bootstrap);
    await consume({ files: [{ name: 'failed.cpcb', async getFile() {
        if (stage === 'read') throw new Error('Read failed');
        return new Blob([zipSync({
            'manifest.json': strToU8(JSON.stringify({ format: 'clearpcb-zip', version: 1 })),
            'options.json': strToU8(JSON.stringify({ type: 'clearpcb-project', version: '1.0' })),
            'schematic.json': strToU8(JSON.stringify({ shapes: [], components: [] })),
        })]);
    } }] });
    assert.deepEqual(events, stage === 'success' ? ['hide']
        : ['hide', ['Open Failed', `Failed to open file: ${stage === 'read' ? 'Read' : 'Load'} failed`], 'splash'],
    'Only failed launch files restore the splash, even when the opened project is blank');
    assert.equal(test.bootstrap._openingLaunchFile, false);
}

{
    const test = fixture();
    test.bootstrap.startupSplash = fakeElement();
    test.bootstrap.startupSplash.hidden = true;
    test.bootstrap.startupRecents = fakeElement();
    let finishRecents;
    test.bootstrap.project.fileManager.getRecentFiles = () => new Promise(resolve => { finishRecents = resolve; });
    const showing = test.bootstrap._showStartupSplash();
    test.bootstrap._openingLaunchFile = true;
    finishRecents([]);
    await showing;
    assert.equal(test.bootstrap.startupSplash.hidden, true, 'Delayed recents cannot show the splash during a file launch');
}

{
    const test = fixture();
    test.bootstrap.schematicApp = { shapes: [], components: [] };
    test.bootstrap.pcbApp = {
        tracks: [], vias: [], boardShapes: [], texts: new Map(),
        _placementOverrides: new Map(), isBoardOutlineDrawn: () => false,
    };
    assert.equal(test.bootstrap._isProjectBlank(), true);
    test.bootstrap.pcbApp.tracks.push({});
    assert.equal(test.bootstrap._isProjectBlank(), false, 'PCB content suppresses the splash');
    test.bootstrap.pcbApp.tracks.length = 0;
    test.bootstrap.schematicApp.components.push({});
    assert.equal(test.bootstrap._isProjectBlank(), false, 'schematic content suppresses the splash');
}

{
    const test = fixture();
    test.bootstrap.startupSplash = fakeElement();
    test.bootstrap.startupSplash.hidden = true;
    test.bootstrap.startupContinue = fakeElement('button');
    test.bootstrap.startupOpen = fakeElement('button');
    test.bootstrap._isProjectBlank = () => false;
    await test.bootstrap._initializeStartupSplash();
    assert.equal(test.bootstrap.startupSplash.hidden, true, 'A nonblank startup skips the splash');
    for (let i = 0; i < 2; i++) {
        await test.bootstrap.project.onCloseWithoutSaving();
        assert.equal(test.bootstrap.startupSplash.hidden, false);
        assert.equal(ModalManager.top().id, 'startup-splash');
        test.bootstrap.startupContinue.click();
        assert.equal(test.bootstrap.startupSplash.hidden, true, 'New Blank Design remains bound after nonblank startup');
        assert.equal(ModalManager.top(), null);
    }
}

{
    const test = fixture();
    const loadingPaint = test.bootstrap.project.onLoadingChange(true);
    for (const tab of test.tabs) {
        assert.equal(tab.classes.get('loading'), true);
        assert.equal(tab.attributes.get('aria-busy'), 'true');
    }
    await loadingPaint;
    await test.bootstrap.project.onLoadingChange(false);
    for (const tab of test.tabs) {
        assert.equal(tab.classes.get('loading'), false);
        assert.equal(tab.attributes.has('aria-busy'), false);
    }
}

{
    const test = fixture();
    test.bootstrap.pcbApp = { activate() { setEditorStale(this, false); test.events.push('activate'); } };
    setEditorStale(test.bootstrap.pcbApp, true);
    const switching = test.bootstrap.switchMode('pcb');
    assert.equal(test.tabs[1].classes.get('loading'), true, 'PCB spinner appears before deferred rendering');
    assert.equal(test.events.includes('activate'), false, 'PCB rendering waits until the spinner can paint');
    test.flushFrame();
    await Promise.resolve();
    assert.equal(test.events.includes('activate'), false, 'one frame is reserved to paint the spinner');
    test.flushFrame();
    await switching;
    assert.equal(test.events.at(-1), 'activate');
    assert.equal(test.tabs[1].classes.get('loading'), false, 'PCB spinner clears after activation finishes');
    assert.equal(test.tabs[1].attributes.has('aria-busy'), false);
}

{
    const test = fixture();
    const initialization = test.bootstrap.initialize();
    test.failRecovery(new Error('Recovery failed'));
    await assert.rejects(initialization, /Recovery failed/);
    test.click();
    test.flushFrame();
    await Promise.resolve();
    test.flushFrame();
    await Promise.resolve();
    assert.equal(test.events.at(-1), 'activate', 'recovery failure does not leave the PCB tab unwired');
}

for (const [label, interrupt] of [
    ['the PCB was rendered meanwhile', bootstrap => { setEditorStale(bootstrap.pcbApp, false); }],
    ['the PCB became active meanwhile', bootstrap => { setEditorActive(bootstrap.pcbApp, true); }],
    ['a file operation started meanwhile', bootstrap => { bootstrap.project.fileManager.loading = true; }],
]) {
    const test = fixture();
    const initialization = test.bootstrap.initialize();
    test.finishRecovery(true);
    await initialization;
    test.flushIdle();
    assert.equal(test.tabs[1].classes.get('loading'), true);
    interrupt(test.bootstrap);
    test.flushFrame();
    test.flushFrame();
    assert.equal(test.events.includes('preload'), false);
    assert.equal(test.tabs[1].classes.get('loading'), false, `idle preload clears its spinner when ${label}`);
    assert.equal(test.tabs[1].attributes.has('aria-busy'), false);
}

{
    const test = fixture();
    test.bootstrap._setTabsLoading(true, 'pcb');
    test.bootstrap._cancelPcbPreload();
    assert.equal(test.tabs[1].classes.get('loading'), false, 'cancelling clears a PCB spinner even without a pending handle');
}
console.log('PASS: PCB tabs are wired before recovery completes and remain guarded during document loading');