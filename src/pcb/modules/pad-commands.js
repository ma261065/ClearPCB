import {
    AddPadCommand as ModelAddPadCommand, RemovePadCommand as ModelRemovePadCommand,
    ModifyPadCommand as ModelModifyPadCommand, MovePadCommand as ModelMovePadCommand,
} from '../../core/pcb-pad-commands.js';
import { renderPad, removePadElements, updatePadHighlightGeometry } from './pad.js';
import { clearPcbSelection, isPcbSelected } from './selection-registry.js';
import { schedulePictureCopperRefresh } from './picture-refresh.js';
import { Pad, roundedPadDimensions } from '../../shapes/pad.js';
import { pcbCoordinate } from '../../shared/pcb/position.js';
import { beginRotationHandleDrag, endRotationHandleDrag } from './rotation-handle.js';
import { getViaDrag } from './terminal-drag.js';
import { reconcileRatsnest } from './ratsnest.js';
/** @typedef {import('./pcb-editor-api.js').PcbEditor} PcbEditor */
/** @typedef {import('../../shapes/pad.js').Pad} PadShape */
/** @typedef {import('../../shapes/pad.js').PadState} PadState */
/** @typedef {{x: number, y: number}} Point */
/** @typedef {{before: Map<PadShape, PadState>, copies: Map<PadShape, PadShape>, originals: Map<PadShape, PadShape>, pads: PadShape[], tracks?: import('../../shapes/track.js').Track[]}} PadPropertyPreview */
/** @typedef {{original: PadShape, pad: PadShape, start: Point, rotation: number, pads?: PadShape[]}} PadRotationPreview */
/** @typedef {{pad: PadShape, before: PadState, after: PadState}} PadChange */

/** @type {WeakMap<PcbEditor, PadRotationPreview>} */
const padRotationPreviews = new WeakMap();
/** @type {WeakMap<PcbEditor, PadPropertyPreview>} */
const padPropertyPreviews = new WeakMap();

/** @param {PcbEditor} app @param {PadShape} pad */
function schedulePadPictureCopperRefresh(app, pad) {
    schedulePictureCopperRefresh(app, /** @type {null} */ (/** @type {unknown} */ (pad)));
}

/** @param {PcbEditor} app @returns {(id: string) => SVGGElement} */
function padLayerGroup(app) {
    return id => app.getLayerGroup(id);
}

/** @param {PcbEditor} app */
export function getPadPropertyPreview(app) {
    return padPropertyPreviews.get(app);
}

/** @param {PcbEditor} app @param {PadShape} pad */
export function canonicalPad(app, pad) {
    const viaDrag = getViaDrag(app);
    if (viaDrag?.kind === 'pad' && viaDrag.via === pad) return viaDrag.original;
    const rotation = padRotationPreviews.get(app);
    if (rotation?.pad === pad) return rotation.original;
    return padPropertyPreviews.get(app)?.originals.get(pad) || pad;
}

/** @param {PcbEditor} app @param {PadShape} pad */
export function displayedPad(app, pad) {
    pad = canonicalPad(app, pad);
    const viaDrag = getViaDrag(app);
    if (viaDrag?.kind === 'pad' && viaDrag.original === pad) return viaDrag.via;
    const rotation = padRotationPreviews.get(app);
    if (rotation?.original === pad) return rotation.pad;
    return padPropertyPreviews.get(app)?.copies.get(pad) || pad;
}

/**
 * Numeric fields share one stable projection for the panel's selected pads.
 * @param {PcbEditor} app
 * @param {PadShape[]} pads
 */
export function beginPadPropertyPreview(app, pads) {
    if (padPropertyPreviews.has(app) || padRotationPreviews.has(app) || getViaDrag(app)) {
        throw new Error('Finish the current pad preview before editing pad properties.');
    }
    const available = new Set(app.pcbDocument.pads);
    if (pads.some(pad => !available.has(pad))) throw new Error('Cannot edit a missing pad.');
    const before = new Map(pads.map(pad => [pad, pad.captureState()]));
    const copies = new Map(pads.map(pad => [pad, Object.assign(new Pad({ id: pad.id }), before.get(pad))]));
    /** @type {PadPropertyPreview} */
    const preview = {
        before, copies, originals: new Map([...copies].map(([pad, copy]) => [copy, pad])),
        pads: app.pcbDocument.pads.map(pad => copies.get(pad) || pad),
    };
    padPropertyPreviews.set(app, preview);
    for (const pad of pads) removePadElements(pad);
    return preview;
}

/**
 * Clear the projection before committing; restore untouched artwork on every exit.
 * @param {PcbEditor} app
 * @param {((changes: PadChange[]) => void)|null|undefined} commit
 * @param {'size'|'drill'|null} [dimension]
 */
export function finishPadPropertyPreview(app, commit = null, dimension = null) {
    const preview = padPropertyPreviews.get(app);
    if (!preview) return;
    padPropertyPreviews.delete(app);
    /** @type {PadChange[]} */
    const records = [];
    for (const [pad, copy] of preview.copies) {
        removePadElements(copy);
        const before = /** @type {PadState} */ (preview.before.get(pad)), after = copy.captureState();
        records.push({ pad, before, after });
    }
    /** @param {PadChange} change */
    const differs = ({ before, after }) => Object.keys(before).some(key => before[/** @type {keyof PadState} */ (key)] !== after[/** @type {keyof PadState} */ (key)]);
    /** @type {PadChange[]} */
    let changes = [];
    let committed = false;
    try {
        if (commit && dimension && records.some(differs)) {
            const minSize = dimension === 'drill' ? Math.min(...records.map(({ after }) => after.size)) : Infinity;
            const roundedSize = pcbCoordinate(minSize);
            const maxDrill = roundedSize <= minSize ? roundedSize : pcbCoordinate(roundedSize - 0.001);
            for (const { after } of records) {
                const rounded = /** @type {number} */ (roundedPadDimensions({ [dimension]: after[dimension] })[dimension]);
                if (dimension === 'drill' && rounded > maxDrill && maxDrill <= 0) {
                    throw new Error('Cannot apply PCB pad: drill rounds to zero.');
                }
                after[dimension] = Math.min(rounded, maxDrill);
            }
        }
        changes = records.filter(differs);
        if (commit && changes.length) {
            const available = new Set(app.pcbDocument.pads);
            if ([...preview.copies.keys()].some(pad => !available.has(pad))) {
                throw new Error('Cannot edit a missing pad.');
            }
            commit(changes);
            committed = true;
        }
    } finally {
        const changed = new Set(committed ? changes.map(change => change.pad) : []);
        const available = new Set(app.pcbDocument.pads);
        for (const pad of preview.copies.keys()) {
            if (!available.has(pad)) continue;
            if (!changed.has(pad)) renderPad(pad, padLayerGroup(app));
            schedulePadPictureCopperRefresh(app, pad);
        }
    }
}

/** @param {PcbEditor} app */
export function getPadRotationPreview(app) {
    return padRotationPreviews.get(app);
}

/** @param {PcbEditor} app @param {PadShape} original @param {Point} start */
export function beginPadRotationPreview(app, original, start) {
    if (padRotationPreviews.has(app)) {
        throw new Error('Finish the current pad rotation preview before starting another.');
    }
    padRotationPreviews.set(app, {
        original, pad: original, start: { ...start }, rotation: original.rotation, pads: undefined,
    });
    beginRotationHandleDrag(app);
}

/**
 * Allocate once, on the first changed rotation, without touching authored geometry.
 * @param {PcbEditor} app
 * @param {PadShape} original
 * @param {number} rotation
 */
export function previewPadRotation(app, original, rotation) {
    const preview = padRotationPreviews.get(app);
    if (!preview || preview.original !== original) {
        throw new Error('Begin the pad rotation preview before updating it.');
    }
    if (!preview.pads) {
        if (!app.pcbDocument.pads.includes(original)) throw new Error('Cannot rotate a missing pad.');
        const pad = Object.assign(new Pad({ id: original.id }), original.captureState());
        preview.pad = pad;
        preview.pads = app.pcbDocument.pads.map(item => item === original ? pad : item);
        removePadElements(original);
    }
    preview.pad.rotation = rotation;
    return preview.pad;
}

/**
 * Hand artwork and collection ownership back before invoking the model command.
 * @param {PcbEditor} app
 * @param {(() => void)|false|null|undefined} commit
 */
export function finishPadRotationPreview(app, commit = null) {
    const preview = padRotationPreviews.get(app);
    padRotationPreviews.delete(app);
    if (preview) {
        endRotationHandleDrag(app);
        if (preview.pads) removePadElements(preview.pad);
    }
    let committed = false;
    try {
        if (commit) {
            if (!preview || !app.pcbDocument.pads.includes(preview.original)) {
                throw new Error('Cannot rotate a missing pad.');
            }
            commit();
            committed = true;
        }
    } finally {
        if (preview?.pads && !committed && app.pcbDocument.pads.includes(preview.original)) {
            renderPad(preview.original, padLayerGroup(app));
        }
        if (preview) {
            updatePadHighlightGeometry(preview.original, app.getLayerGroup('selection-overlay'));
            const input = /** @type {HTMLInputElement|null} */ (document.getElementById('pcbPropPadRotation'));
            if (input) input.value = String(preview.original.rotation);
        }
    }
}

/** @param {PcbEditor} app @param {PadShape} pad */
function refresh(app, pad) {
    renderPad(pad, padLayerGroup(app));
    schedulePadPictureCopperRefresh(app, pad);
}

export class AddPadCommand extends ModelAddPadCommand {
    /** @param {PcbEditor} app @param {PadShape} pad */
    constructor(app, pad) { super(app.pcbDocument, pad); this.app = app; }
    execute() {
        super.execute();
        refresh(this.app, this.pad);
    }
    undo() {
        removePadElements(this.pad);
        super.undo();
        if (isPcbSelected(this.app, 'pad', this.pad)) clearPcbSelection(this.app);
        schedulePadPictureCopperRefresh(this.app, this.pad);
    }
}

export class RemovePadCommand extends ModelRemovePadCommand {
    /** @param {PcbEditor} app @param {PadShape} pad */
    constructor(app, pad) { super(app.pcbDocument, pad); this.app = app; }
    execute() {
        removePadElements(this.pad);
        super.execute();
        if (isPcbSelected(this.app, 'pad', this.pad)) clearPcbSelection(this.app);
        schedulePadPictureCopperRefresh(this.app, this.pad);
    }
    undo() {
        super.undo();
        refresh(this.app, this.pad);
    }
}

export class ModifyPadCommand extends ModelModifyPadCommand {
    /** @param {PcbEditor} app @param {PadShape} pad @param {PadState} before @param {PadState} after */
    constructor(app, pad, before, after) {
        super(pad, before, after); this.app = app;
    }
    /** @param {Partial<PadState>} state */
    _apply(state) {
        const moved = (state.x !== undefined && state.x !== this.pad.x)
            || (state.y !== undefined && state.y !== this.pad.y);
        super._apply(state);
        refresh(this.app, this.pad);
        if (moved) reconcileRatsnest(this.app);
    }
}

export class MovePadCommand extends ModelMovePadCommand {
    /** @param {PcbEditor} app @param {PadShape} pad @param {Point} from @param {Point} to */
    constructor(app, pad, from, to) {
        super(pad, from, to); this.app = app;
    }
    /** @param {Point} point */
    _apply(point) {
        super._apply(point);
        refresh(this.app, this.pad);
    }
}
