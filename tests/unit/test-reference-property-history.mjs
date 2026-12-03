import assert from 'node:assert/strict';
import { beginRefTextDrag, endRefDrag } from '../../src/pcb/modules/ref-text-selection.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { capturePlacementOverride } from '../../src/core/PcbPlacementState.js';
import { setPcbSelection } from '../../src/pcb/modules/selection-registry.js';
import { PCB_LAYERS } from '../../src/pcb/modules/layers.js';
import { getPropertyEditor } from '../../src/pcb/modules/property-editors.js';
import { attachPropertyPanelHarness } from './helpers/property-panel-controls.mjs';
import { setBoardViewPanel } from '../../src/pcb/modules/refresh-state.js';
import { cancelPcbPosePreviews } from '../../src/pcb/modules/edit-lifecycle.js';
import { setRefTextGeometryCache } from '../../src/pcb/modules/ref-text-geometry.js';
import { installFakeDom } from './helpers/fake-dom.mjs';
import { pcbEditorStubs } from './helpers/pcb-editor-stubs.mjs';
import { pcbCoordinate } from '../../src/shared/pcb/position.js';
import { multiPropertyCapabilities } from '../../src/pcb/modules/multi-selection-properties.js';

const document = installFakeDom();
const { default: PCBApp } = await import('../../src/ui/PCBApp.js');

function fixture(saved, selected = false) {
    const refElement = { isConnected: true, attributes: new Map([
        ['data-ref-anchor-y', '0'], ['data-ref-cy', '0'],
    ]), setAttribute(name, value) { this.attributes.set(name, String(value)); },
    getAttribute(name) { return this.attributes.get(name) ?? null; } };
    const placement = { x: 3.142, y: -2.718, rotation: 37.12, side: 'bottom', mirror: true,
        reference: 'R12', refDx: 1.235, refDy: -2.346,
        refSize: 1.234567, refStrokeWidth: 0.1234567, refRot: 23.46,
        bounds: { x: -2, y: -1, width: 4, height: 2 },
    };
    setRefTextGeometryCache(placement, refElement, { bx: -1, by: -1, bw: 2, bh: 2, cx: 0, cy: 0 });
    const inputs = new Map();
    const pcbDocument = new PcbDocument();
    if (saved) Object.assign(placement, pcbDocument.placementState.record('part', placement));
    const renders = [], overlays = [];
    let dirty = 0, boardRefreshes = 0;
    const app = { ...pcbEditorStubs(),
        pcbDocument, placementState: pcbDocument.placementState, placements: new Map([['part', placement]]),
        history: new CommandHistory(),
        viewport: { addContent(node) {
            const append = node.appendChild.bind(node);
            node.appendChild = child => {
                if (child.getAttribute?.('class') === 'pcb-ref-component-outline') {
                    overlays.push({ id: 'part', tether: false, pose: capturePlacementOverride(placement) });
                }
                return append(child);
            };
        } },
        setPropertiesTitle() {}, layerLabel: layer => layer,
        _bindStrokeTextProps: PCBApp.prototype._bindStrokeTextProps,
        rerenderRef: () => renders.push(capturePlacementOverride(placement)),
        drawRefOverlay: (id, tether) => overlays.push({ id, tether, pose: capturePlacementOverride(placement) }),
        markDirty: () => dirty++,
    };
    setBoardViewPanel(app, { refresh: () => boardRefreshes++ });
    attachPropertyPanelHarness(app, { controls: inputs });
    if (selected) setPcbSelection(app, [{ kind: 'reftext', object: 'part' }]);
    overlays.length = 0;
    PCBApp.prototype.showRefProperties.call(app, 'part');
    assert.equal(inputs.get('pcbPropRefRot').field.step, 1,
        'Reference rotation spinner uses one-degree increments');
    assert.equal(PCBApp.prototype._pcbMultiPropertyCapabilities.call(app,
        { kind: 'reftext', object: 'part' }).rotation.step, 1,
    'Single and multi-selection reference rotation increments agree');
    return { app, placement, inputs, renders, overlays, dirty: () => dirty, boardRefreshes: () => boardRefreshes };
}

for (const saved of [false, true]) for (const selected of [false, true]) {
    for (const [id, field, intermediate, final] of [
        ['pcbPropRefSize', 'refSize', 2, 2.3456789],
        ['pcbPropRefLW', 'refStrokeWidth', 0.2, 0.2345678],
        ['pcbPropRefRot', 'refRot', 24, 25],
    ]) {
        const f = fixture(saved, selected);
        const original = capturePlacementOverride(f.placement);
        const savedBefore = structuredClone(f.app.placementState.overrides);
        const input = f.inputs.get(id);
        input.fire('input', intermediate);
        input.fire('input', final);
        assert.equal(f.placement[field], final);
        assert.deepEqual(f.app.placementState.overrides, savedBefore, 'Preview does not persist authored settings');
        assert.equal(f.app.history.canUndo(), false);
        assert.equal(f.dirty(), 0);
        assert.equal(f.boardRefreshes(), 0);
        const beforeCommit = f.renders.length;
        const beforeCommitOverlays = f.overlays.length;
        input.fire('change');
        const committed = capturePlacementOverride(f.placement);
        const canonical = field === 'refRot' ? final : pcbCoordinate(final);
        assert.ok(f.renders.slice(beforeCommit).every(pose => pose[field] === canonical),
            'Commit must never regenerate glyphs at the temporary rollback value');
        assert.equal(f.renders.length - beforeCommit, 1, 'Commit redraws once; an unchanged change event does not repeat the preview');
        assert.equal(f.overlays.length - beforeCommitOverlays, 1);
        assert.ok(f.overlays.slice(beforeCommitOverlays).every(overlay => overlay.pose[field] === canonical),
            'Overlay updates must not display the temporary rollback');
        assert.equal(f.app.history.undoStack.length, 1);
        assert.deepEqual(f.app.placementState.overrides.get('part'), committed);
        assert.equal(f.overlays.at(-1).tether, false);
        f.app.history.undo();
        assert.deepEqual(capturePlacementOverride(f.placement), original);
        assert.deepEqual(f.app.placementState.overrides.get('part'), original,
            'Automatic placements capture their baseline before preview values are reapplied');
        assert.deepEqual(f.renders.at(-1), original);
        f.app.history.redo();
        assert.deepEqual(capturePlacementOverride(f.placement), committed);
        assert.deepEqual(f.renders.at(-1), committed);
        assert.equal(f.dirty(), 3);
        assert.equal(f.boardRefreshes(), 3);
        assert.equal(f.overlays.length, selected ? 5 : 3, 'Only changed previews and commands refresh the overlay');
    }
}

{
    const f = fixture(false);
    const original = capturePlacementOverride(f.placement);
    const input = f.inputs.get('pcbPropRefSize');
    input.fire('input', 1.2346);
    input.fire('change');
    assert.deepEqual(capturePlacementOverride(f.placement), original, 'Equivalent rounded edit restores the exact preview baseline');
    assert.equal(f.app.history.undoStack.length, 0);
    assert.equal(f.app.placementState.overrides.size, 0);
    assert.equal(f.dirty(), 0);
    const capabilities = multiPropertyCapabilities(f.app, { kind: 'reftext', object: 'part' });
    assert.equal(capabilities.size.command(1.2346), null, 'Multi-selection skips normalized no-op sizes');
    assert.equal(capabilities.lineWidth.command(0.1234), null, 'Multi-selection skips normalized no-op strokes');
    assert.deepEqual(capturePlacementOverride(f.placement), original);
}

{
    const f = fixture(false);
    const original = capturePlacementOverride(f.placement);
    const input = f.inputs.get('pcbPropRefSize');
    input.fire('change', 2.25);
    assert.equal(f.placement.refSize, 2.25, 'Change-only spinner events still apply');
    f.app.history.undo();
    assert.deepEqual(capturePlacementOverride(f.placement), original);
    f.app.history.redo();
    let rendersBefore = f.renders.length;
    input.fire('input', '');
    input.fire('change', '');
    assert.equal(f.placement.refSize, 2.25);
    assert.equal(f.renders.length, rendersBefore, 'Blank edits need no glyph refresh');
    input.fire('input', 3);
    rendersBefore = f.renders.length;
    input.fire('change', 2.25);
    assert.equal(f.renders.length - rendersBefore, 1, 'Return-to-original needs only its preview refresh');
    assert.equal(f.app.history.undoStack.length, 1, 'No-op edits create no command');
    input.fire('change', 4);
    f.app.history.undo();
    assert.equal(f.placement.refSize, 2.25, 'Later edits start from a fresh snapshot');
    f.app.history.undo();
    assert.deepEqual(capturePlacementOverride(f.placement), original);
}

{
    const f = fixture(true);
    const input = f.inputs.get('pcbPropRefRot');
    const original = f.placement.refRot;
    const savedRotation = capturePlacementOverride(f.placement).refRot;
    input.fire('input', '-');
    assert.equal(f.placement.refRot, original, 'An incomplete number does not change rotation');
    input.fire('input', '-1');
    assert.equal(input.value, '-1', 'Do not rewrite a signed angle while the user is still typing');
    input.fire('input', '-15');
    assert.equal(input.value, '-15');
    assert.equal(f.placement.refRot, 345);
    input.fire('change');
    assert.equal(input.value, '345', 'Normalize the completed angle on commit');
    f.app.history.undo();
    assert.equal(f.placement.refRot, savedRotation);
    f.app.history.redo();
    assert.equal(f.placement.refRot, 345);
    input.fire('change', '12.345');
    assert.equal(f.placement.refRot, 12.35, 'Reference rotation retains hundredths');
    f.app.history.undo();
    assert.equal(f.placement.refRot, 345);
    f.app.history.redo();
    assert.equal(f.placement.refRot, 12.35);
}

Object.assign(document, { getElementById: () => null, querySelector: () => null });
for (const value of ['', '-', 'Infinity', '3']) for (const handoff of ['change', 'commit', 'field', 'move', 'rotate']) {
    const f = fixture(true), { app, placement, inputs } = f;
    const before = capturePlacementOverride(placement), valid = value === '3';
    app.viewport = { svg: { style: {} }, addContent() {} };
    inputs.get('pcbPropRefSize').fire('input', 3);
    inputs.get('pcbPropRefSize').fire('input', value);
    assert.equal(PCBApp.prototype.isSectionEditing.call(app), true);
    if (handoff === 'change') inputs.get('pcbPropRefSize').fire('change');
    else if (handoff === 'commit') getPropertyEditor(app, 'component').commit();
    else if (handoff === 'field') inputs.get('pcbPropRefLW').fire('change', 0.4);
    else if (handoff === 'move') {
        beginRefTextDrag(app, 'part', { x: 0, y: 0 });
        endRefDrag(app, false);
    } else PCBApp.prototype.rotateRefText.call(app, 'part');
    assert.equal(placement.refSize, valid ? 3 : before.refSize);
    assert.equal(getPropertyEditor(app, 'component').active, false);
    assert.equal(PCBApp.prototype.isSectionEditing.call(app), false);
    assert.equal(app.history.undoStack.length, Number(valid) + Number(['field', 'rotate'].includes(handoff)));
    while (app.history.canUndo()) app.history.undo();
    assert.deepEqual(capturePlacementOverride(placement), before);
}

for (const finish of ['cancel', 'escape', 'panel', 'deactivate', 'failure', 'replace', 'lock', 'hide']) {
    const f = fixture(true), { app, placement, inputs } = f;
    const owner = getPropertyEditor(app, 'component');
    const binding = owner.referenceBinding;
    const before = capturePlacementOverride(placement);
    const saved = structuredClone(app.placementState.overrides);
    const input = inputs.get('pcbPropRefSize');
    const layer = PCB_LAYERS.find(layer => layer.id === 'bottom-silk');
    const oldLocked = layer.locked, oldVisible = layer.visible;
    input.fire('input', 3);
    placement.x += 2;
    placement.refDx += 2;
    try {
        if (finish === 'cancel') cancelPcbPosePreviews(app);
        else if (finish === 'escape') input.fire('keydown', input.value, { key: 'Escape' });
        else if (finish === 'panel') PCBApp.prototype.setPropertiesTitle.call(app, 'Other');
        else if (finish === 'deactivate') {
            PCBApp.prototype.deactivate.call(app);
        } else if (finish === 'failure') {
            app.history.execute = () => { throw new Error('Reference commit failed'); };
            assert.throws(() => input.fire('change'), /Reference commit failed/);
        } else if (finish === 'replace') {
            const replacement = { ...placement, refSize: 7 };
            app.placements.set('part', replacement);
            input.fire('change', 4);
            assert.equal(replacement.refSize, 7, 'Obsolete controls cannot author a replacement placement');
        } else {
            if (finish === 'lock') layer.locked = true;
            else layer.visible = false;
            getPropertyEditor(app, 'component').commit();
        }
        assert.equal(placement.refSize, before.refSize, `${finish}: restores the reference style`);
        assert.equal(placement.x, before.x + 2, 'Rollback does not own component pose');
        assert.equal(placement.refDx, before.refDx + 2, 'Rollback does not own reference position');
        assert.deepEqual(app.placementState.overrides, saved);
        assert.equal(app.history.undoStack.length, 0);
        assert.equal(PCBApp.prototype.isSectionEditing.call(app), false);
        assert.equal(getPropertyEditor(app, 'component'), owner, 'Application lifecycle retains the cohesive Properties owner');
        if (finish === 'panel') {
            assert.equal(owner.referenceBinding, null, 'Panel replacement releases the owner-held binding');
            assert.equal(owner.panel, null, 'Panel replacement releases the owner-held controls');
        } else {
            assert.equal(owner.referenceBinding, binding, 'Cancellation retains the reusable field binding');
        }
        if (finish !== 'failure') {
            input.fire('change');
            assert.equal(app.history.undoStack.length, 0, 'Late native change cannot recommit a cancelled preview');
        }
        if (finish === 'panel' || finish === 'deactivate' || finish === 'replace') {
            input.fire('input', 9);
            input.fire('change');
            assert.equal(placement.refSize, before.refSize, 'Obsolete controls cannot restart previewing');
            assert.equal(app.history.undoStack.length, 0);
        }
    } finally {
        layer.locked = oldLocked;
        layer.visible = oldVisible;
    }
}
{
    const { app, placement, inputs } = fixture(false);
    delete placement.refSize;
    delete placement.refStrokeWidth;
    delete placement.refRot;
    inputs.get('pcbPropRefSize').fire('input', 3);
    getPropertyEditor(app, 'component').cancel();
    assert.equal(Object.hasOwn(placement, 'refSize'), false, 'Cancellation preserves absent default fields');
    assert.equal(inputs.get('pcbPropRefSize').value, '0.9');
    assert.equal(inputs.get('pcbPropRefLW').value, '0.15');
    assert.equal(inputs.get('pcbPropRefRot').value, '0');
    inputs.get('pcbPropRefSize').fire('change', 2);
    assert.equal(app.history.undoStack.length, 1, 'Cancellation leaves the retained controls reusable');
}

delete globalThis.document;
delete globalThis.window;
console.log('PASS reference property preview handoff, precise history, automatic placement baselines and no-op edits');
