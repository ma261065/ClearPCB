import { REF_DEFAULT_SIZE, REF_DEFAULT_STROKE } from '../../shared/pcb/footprint.js';
import { isLayerVisible } from './layers.js';
import { isRefTextLocked } from './ref-text-selection.js';
import { hasAny3DModel } from '../../components/model3d-source.js';
import { textSymbolPickerField } from '../../shared/ui/text-symbol-autoreplace.js';
import { formatPositionInputValue } from '../../core/number-inputs.js';
import { pcbCoordinate } from '../../shared/pcb/position.js';
import { pcbAngle } from '../../shared/pcb/angle.js';

/**
 * @typedef {import('../../core/pcb-placement-geometry.js').Placement} Placement
 * @typedef {import('../../shared/ui/property-fields.js').PropertyPanel} PropertyPanel
 * @typedef {import('../../shared/ui/property-fields.js').PropertyActionGroup} PropertyActionGroup
 * @typedef {ReturnType<import('./text-properties.js').bindStrokeTextProps>} StrokeTextBinding
 * @typedef {Parameters<import('./text-properties.js').bindStrokeTextProps>[2]} StrokeTextSpec
 * @typedef {{kind: 'component'|'reftext', id: string, placement: Placement, describe: (() => PropertyPanel)|null}} ComponentPanelState
 * @typedef {import('../../core/pcb-placement-commands.js').RefStylePatch} RefStylePatch
 */

/** @param {number} value */
const wrapDegrees = value => {
    const wrapped = value % 360;
    return wrapped < 0 ? wrapped + 360 : wrapped;
};
/** @param {number} value */
const roundDegrees = pcbAngle;
/**
 * @param {number|undefined} min
 * @param {(value: number) => number} [normalize]
 * @returns {(text: string) => number|null}
 */
const numberParse = (min, normalize = value => value) => text => {
    const value = Number.parseFloat(text);
    if (!Number.isFinite(value)) return null;
    return normalize(min === undefined ? value : Math.max(min, value));
};

/**
 * @typedef {object} ComponentPropertiesCapabilities
 * @property {(id: string) => Placement|undefined} getPlacement
 * @property {() => boolean} isActive
 * @property {(kind: string, id: string) => boolean} isSelected
 * @property {(panel: PropertyPanel, owner?: object|null) => boolean} openPanel
 * @property {(panel: PropertyPanel) => void} refreshPanel
 * @property {(kind: 'component'|'reftext', id: string) => PropertyActionGroup[]} deleteActions
 * @property {(layer: string) => string} layerLabel
 * @property {(model: Placement, spec: StrokeTextSpec) => StrokeTextBinding} bindStrokeText Existing field-binding helper.
 * @property {(id: string, before: number, after: number) => void} rotate
 * @property {() => number} gridStep Spinner step for the X/Y fields (the PCB grid, mm).
 * @property {(id: string, x: number, y: number) => boolean} previewMove Show the component at (x, y) without a history entry.
 * @property {(id: string, rotation: number) => boolean} previewRotation Show the component at an angle without a history entry.
 * @property {(id: string, commit: boolean) => boolean} finishMove Commit the previewed pose as one command, or restore the start pose; false when none was in progress.
 * @property {(id: string, locked: boolean) => void} setLocked Finish selection interaction, then execute the lock command.
 * @property {(id: string, visible: boolean) => void} setReferenceVisible
 * @property {(id: string, side: 'top'|'bottom') => void} setSide
 * @property {(id: string, axis: 'H'|'V') => void} flip
 * @property {(id: string) => void} open3D
 * @property {(id: string) => void} renderReference
 * @property {(id: string, tether: boolean) => void} drawReferenceOverlay
 * @property {(id: string, before: RefStylePatch, after: RefStylePatch) => void} setReferenceStyle
 * @property {() => any} activeTextEdit
 * @property {(textId:string, symbol:string) => boolean} insertInlineSymbol
 */
export class ComponentProperties {
    /** @param {ComponentPropertiesCapabilities} capabilities */
    constructor(capabilities) {
        this.capabilities = capabilities;
        /** @type {StrokeTextBinding|null} */
        this.referenceBinding = null;
        /** @type {ComponentPanelState|null} */
        this.panel = null;
        /** Component with an uncommitted X/Y/rotation preview. @type {string|null} */
        this.moving = null;
    }

    get active() { return this.moving !== null || !!this.referenceBinding?.active; }

    commit() {
        this._finishMove(true);
        this.referenceBinding?.commit();
    }

    cancel() {
        this._finishMove(false);
        this.referenceBinding?.cancel();
    }

    /** @param {string} layer */
    affectsLayer(layer) { return !!this.referenceBinding?.affectsLayer(layer); }

    dispose() {
        this._finishMove(false);
        this.panel = null;
        const binding = this.referenceBinding;
        this.referenceBinding = null;
        binding?.dispose();
    }

    /** @param {boolean} commit */
    _finishMove(commit) {
        const id = this.moving;
        if (id === null) return false;
        this.moving = null;
        return this.capabilities.finishMove(id, commit);
    }

    /** Commit a pending X/Y move before a canvas gesture (the field's blur only follows the press). */
    settleMove() { return this._finishMove(true); }

    /** @param {ComponentPanelState} panel */
    _isCurrent(panel) {
        return this.panel === panel && this.capabilities.isActive()
            && this.capabilities.getPlacement(panel.id) === panel.placement;
    }

    /** Re-show the pose fields (X, Y, rotation) after the component moved or turned. @param {string} compId */
    syncPoseInputs(compId) {
        if (!this.capabilities.isSelected('component', compId)) return;
        if (this.panel?.kind !== 'component' || this.panel.id !== compId) return;
        const placement = this.capabilities.getPlacement(compId);
        if (placement && placement === this.panel.placement && this.panel.describe) this._refresh(this.panel.describe());
    }

    /** @param {PropertyPanel} panel */
    _refresh(panel) {
        if (this.panel) this.capabilities.refreshPanel(panel);
    }

    /** @param {string} compId */
    showComponent(compId) {
        this.dispose();
        const placement = this.capabilities.getPlacement(compId);
        if (!placement) return false;
        const retained = /** @type {ComponentPanelState} */ ({ kind: 'component', id: compId, placement, describe: null });
        this.panel = retained;
        const current = () => !!placement && this._isCurrent(retained);
        const editable = () => current() && !placement.locked;
        const refresh = () => { if (this._isCurrent(retained)) this._refresh(describe()); };
        const curRot = () => wrapDegrees(this.capabilities.getPlacement(compId)?.rotation || 0);
        /** @param {number} degrees */
        const rotateTo = degrees => {
            const live = this.capabilities.getPlacement(compId);
            if (!editable() || !live) return;
            this._finishMove(true);
            const normalized = roundDegrees(degrees);
            if ((live.rotation || 0) === normalized) { refresh(); return; }
            this.capabilities.rotate(compId, live.rotation || 0, normalized);
            refresh();
        };
        /** @param {'x'|'y'} axis @param {number} value */
        const previewAxis = (axis, value) => {
            const live = this.capabilities.getPlacement(compId);
            if (!editable() || !live || !Number.isFinite(value)) return false;
            if (live[axis] === value && this.moving !== compId) return false;
            if (live[axis] === value) return true;
            const pose = { x: live.x, y: live.y, [axis]: value };
            if (!this.capabilities.previewMove(compId, pose.x, pose.y)) return false;
            this.moving = compId;
            return true;
        };
        /** @param {'x'|'y'} axis @param {number} value */
        const commitAxis = (axis, value) => {
            this._finishMove(previewAxis(axis, value));
            refresh();
        };
        /** @param {number} value */
        const previewRotation = value => {
            const live = this.capabilities.getPlacement(compId);
            if (!editable() || !live || !Number.isFinite(value)) return false;
            const rotation = roundDegrees(value);
            if ((live.rotation || 0) === rotation && this.moving !== compId) return false;
            if ((live.rotation || 0) === rotation) return true;
            if (!this.capabilities.previewRotation(compId, rotation)) return false;
            this.moving = compId;
            return true;
        };
        /** @param {number} value */
        const commitRotation = value => {
            this._finishMove(previewRotation(value));
            refresh();
        };
        const cancelMove = () => {
            this._finishMove(false);
            refresh();
            return true;
        };
        /** @returns {PropertyPanel} */
        const describe = () => {
            const live = this.capabilities.getPlacement(compId) || placement;
            const locked = !!live.locked;
            const side = live.side === 'bottom' ? 'bottom' : 'top';
            const name = live.name || live.reference || compId;
            /** @type {PropertyActionGroup[]} */
            const actions = [{
                title: 'Transform',
                actions: [
                    { id: 'pcbPropRotateLeft', label: '\u21B6 Rotate L', title: 'Rotate Left 90\u00B0',
                        disabled: locked, run: () => rotateTo(curRot() - 90) },
                    { id: 'pcbPropRotateRight', label: '\u21B7 Rotate R', title: 'Rotate Right 90\u00B0',
                        disabled: locked, run: () => rotateTo(curRot() + 90) },
                    { id: 'pcbPropFlipH', label: '\u21D4 Flip H', title: 'Flip Horizontal (X)',
                        disabled: locked, run: () => {
                            if (!editable()) return;
                            this.capabilities.flip(compId, 'H');
                            this.showComponent(compId);
                        } },
                    { id: 'pcbPropFlipV', label: '\u21D5 Flip V', title: 'Flip Vertical (Y)',
                        disabled: locked, run: () => {
                            if (!editable()) return;
                            this.capabilities.flip(compId, 'V');
                            this.showComponent(compId);
                        } },
                ],
            }];
            // Viewing the model edits nothing, so it stays available on a locked part.
            if (hasAny3DModel(live)) actions.push({ title: '3D', actions: [
                { id: 'pcbPropShow3D', label: '\uD83E\uDDCA Show 3D', title: 'Show 3D model',
                    run: () => { if (current()) this.capabilities.open3D(compId); } },
            ] });
            actions.push(...this.capabilities.deleteActions('component', compId));
            /** @type {PropertyPanel} */
            const panel = {
                title: 'Component',
                fields: [
                    { key: 'locked', id: 'pcbPropCompLocked', type: 'checkbox', label: 'Locked',
                        value: locked, commit: value => {
                            if (!current() || !!placement.locked === value) return;
                            this.capabilities.setLocked(compId, value);
                            refresh();
                        } },
                    { key: 'reference', type: 'readout', label: 'Reference', value: name },
                    { key: 'showReference', id: 'pcbPropCompRefVis', type: 'checkbox', label: 'Show Reference',
                        value: live.refVisible !== false, disabled: locked, commit: value => {
                            if (!editable()) return;
                            this.capabilities.setReferenceVisible(compId, value);
                            refresh();
                        } },
                    { key: 'layer', id: 'pcbPropCompSide', type: 'select', label: 'Layer', value: side,
                        disabled: locked, options: [{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }],
                        commit: value => {
                            if (!editable()) return;
                            this.capabilities.setSide(compId, value === 'bottom' ? 'bottom' : 'top');
                            refresh();
                        } },
                    { key: 'x', id: 'pcbPropCompX', type: 'number', label: 'X (mm)', value: live.x,
                        step: this.capabilities.gridStep() || 0.1, disabled: locked, numberFormat: 'position', format: formatPositionInputValue,
                        preview: value => { previewAxis('x', value); },
                        commit: value => commitAxis('x', value), cancel: cancelMove },
                    // Board Y grows downward; the field shows Y-up like the status bar.
                    { key: 'y', id: 'pcbPropCompY', type: 'number', label: 'Y (mm)', value: -live.y || 0,
                        step: this.capabilities.gridStep() || 0.1, disabled: locked, numberFormat: 'position', format: formatPositionInputValue,
                        preview: value => { previewAxis('y', -value); },
                        commit: value => commitAxis('y', -value), cancel: cancelMove },
                    { key: 'rotation', id: 'pcbPropCompRot', type: 'number', label: 'Rotation (\u00B0)',
                        value: roundDegrees(live.rotation || 0), step: 1, numberFormat: 'rotation',
                        disabled: locked, normalize: roundDegrees,
                        preview: value => { previewRotation(value); },
                        commit: commitRotation, cancel: cancelMove },
                ],
                actions,
            };
            return panel;
        };
        retained.describe = describe;
        return this.capabilities.openPanel(describe(), this);
    }

    /** @param {string} compId */
    showReference(compId) {
        this.dispose();
        const placement = this.capabilities.getPlacement(compId);
        if (!placement) return false;
        const retained = /** @type {ComponentPanelState} */ ({ kind: 'reftext', id: compId, placement, describe: null });
        this.panel = retained;
        const silkLayer = () => placement.side === 'bottom' ? 'bottom-silk' : 'top-silk';
        /** @type {Array<keyof RefStylePatch>} */
        const styleFields = ['refSize', 'refStrokeWidth', 'refRot'];
        /** @param {RefStylePatch} snapshot */
        const restoreStyle = snapshot => {
            for (const key of styleFields) {
                if (Object.hasOwn(snapshot, key)) placement[key] = snapshot[key];
                else delete placement[key];
            }
        };
        const refresh = () => { if (this._isCurrent(retained)) this._refresh(describe()); };
        const binding = this.referenceBinding = this.capabilities.bindStrokeText(placement, {
            refresh,
            editable: () => this._isCurrent(retained)
                && !isRefTextLocked(placement) && placement.refVisible !== false
                && isLayerVisible(silkLayer()),
            fields: [
                { key: 'fontSize', id: 'pcbPropRefSize', type: 'number', label: 'Text Size (mm)', field: 'refSize',
                    min: 0.2, step: 0.1, parse: numberParse(0.1), value: model => model.refSize || REF_DEFAULT_SIZE },
                { key: 'rotation', id: 'pcbPropRefRot', type: 'number', label: 'Rotation (\u00B0)', field: 'refRot',
                    step: 1, numberFormat: 'rotation', parse: numberParse(undefined, pcbAngle), wrap: true,
                    value: model => pcbAngle(model.refRot || 0) },
                { key: 'lineWidth', id: 'pcbPropRefLW', type: 'number', label: 'Line Width (mm)', field: 'refStrokeWidth',
                    min: 0.05, step: 0.05, parse: numberParse(0.01), value: model => model.refStrokeWidth || REF_DEFAULT_STROKE },
            ],
            preview: () => {
                this.capabilities.renderReference(compId);
                if (this.capabilities.isSelected('reftext', compId)) this.capabilities.drawReferenceOverlay(compId, true);
            },
            cancel: snapshot => {
                restoreStyle(/** @type {RefStylePatch} */ (snapshot));
                if (this.capabilities.getPlacement(compId) !== placement) return;
                this.capabilities.renderReference(compId);
                if (this.capabilities.isSelected('reftext', compId)) this.capabilities.drawReferenceOverlay(compId, false);
            },
            commit: (model, snapshot) => {
                const before = { refSize: snapshot.refSize, refStrokeWidth: snapshot.refStrokeWidth, refRot: snapshot.refRot };
                const after = { refSize: model.refSize, refStrokeWidth: model.refStrokeWidth, refRot: model.refRot };
                const changed = pcbCoordinate(before.refSize ?? REF_DEFAULT_SIZE) !== pcbCoordinate(after.refSize ?? REF_DEFAULT_SIZE)
                    || pcbCoordinate(before.refStrokeWidth ?? REF_DEFAULT_STROKE) !== pcbCoordinate(after.refStrokeWidth ?? REF_DEFAULT_STROKE)
                    || before.refRot !== after.refRot;
                if (!changed) {
                    if (before.refSize !== after.refSize || before.refStrokeWidth !== after.refStrokeWidth || before.refRot !== after.refRot) {
                        restoreStyle(/** @type {RefStylePatch} */ (snapshot));
                        this.capabilities.renderReference(compId);
                        if (this.capabilities.isSelected('reftext', compId)) this.capabilities.drawReferenceOverlay(compId, false);
                    }
                    return;
                }
                Object.assign(model, before);
                this.capabilities.setReferenceStyle(compId, before, after);
            },
        });
        binding.affectsLayer = /** @param {string} layer */ (layer => silkLayer() === layer);
        /** @returns {PropertyPanel} */
        const describe = () => {
            const disabled = isRefTextLocked(placement);
            /** @type {PropertyPanel} */
            const panel = {
                title: 'Reference',
                actions: this.capabilities.deleteActions('reftext', compId),
                fields: [
                    { key: 'reference', id: 'pcbPropRefName', type: 'readout', label: 'Reference', value: placement.reference ?? '' },
                    ...(this.capabilities.activeTextEdit()?.text?.id === compId
                        ? /** @type {import('../../shared/ui/property-fields.js').PropertyField[]} */ ([textSymbolPickerField({
                            id: 'pcbPropRefInsert',
                            disabled,
                            insert: symbol => {
                                if (!this._isCurrent(retained)) return;
                                this.capabilities.insertInlineSymbol(compId, symbol);
                                refresh();
                            },
                        })]) : []),
                    { key: 'layer', id: 'pcbPropRefLayer', type: 'readout', label: 'Layer',
                        value: this.capabilities.layerLabel(silkLayer()) },
                    ...binding.fields(disabled),
                ],
            };
            return panel;
        };
        retained.describe = describe;
        if (!this.capabilities.openPanel(describe(), this)) {
            this.dispose();
            return false;
        }
        return true;
    }
}
