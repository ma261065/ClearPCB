import { editTargets } from './edit-guard.js';
import { applyShapeGeometry, applyShapeSnapshot, cloneShapeGeometry, commitShapeGeometry } from './pcb-board-shapes.js';
import { validBoardOutline } from '../shared/pcb/board-outline.js';
import { applyRoundedShapeDimensions, committedShapeGeometry, convertRotatedRectangleToPolygon, roundedShapeDimensions, roundedShapeGeometry } from './pcb-shape-positions.js';

/** @typedef {import('./PcbDocument.js').PcbDocument} PcbDocument */
/** @typedef {import('./pcb-board-shapes.js').BoardShape} BoardShape */
/** @typedef {import('./pcb-board-shapes.js').BoardShapeSnapshot|import('./pcb-board-shapes.js').BoardShapeGeometry} BoardShapeState */

/**
 * @template {BoardShapeState} T
 * @param {PcbDocument} document
 * @param {BoardShape} shape
 * @param {T} state
 * @param {(shape: BoardShape, state: T) => void} apply
 */
function applyEdit(document, shape, state, apply) {
    if (shape.layer === 'board-outline') {
        const candidate = { ...shape };
        apply(candidate, state);
        if (!validBoardOutline(candidate)) return false;
    }
    apply(shape, state);
    commitShapeGeometry(shape, 'geom' in state ? state.geom : state);
    if (shape.layer === 'board-outline') document.syncBoardOutlineDimensions();
    return true;
}

/** @param {BoardShapeState} state */
function copySnapshot(state) {
    // Artwork is shared read-only; history owns the editable frame and properties.
    const { artwork, ...snapshot } = /** @type {import('./pcb-board-shapes.js').BoardShapeSnapshot} */ (state);
    return { ...structuredClone(snapshot), ...(artwork ? { artwork } : {}) };
}

export class AddBoardShapeCommand {
    /** @param {PcbDocument} document @param {import('./pcb-board-shapes.js').BoardShape} shape */
    constructor(document, shape) {
        this.document = document;
        this.shape = shape;
    }

    lockTargets() { return []; }
    execute() {
        if (this.shape.layer === 'board-outline') return;
        applyRoundedShapeDimensions(this.shape);
        if (this.shape.kind === 'rect') convertRotatedRectangleToPolygon(this.shape);
        commitShapeGeometry(this.shape, roundedShapeGeometry(this.shape.kind, cloneShapeGeometry(this.shape)));
        if (!this.document.boardShapes.includes(this.shape)) this.document.boardShapes.push(this.shape);
        const number = /pshape_(\d+)/.exec(this.shape.id);
        if (number) this.document.shapeIdCounter = Math.max(this.document.shapeIdCounter, Number(number[1]) + 1);
    }

    undo() {
        if (this.shape.layer === 'board-outline') return;
        const index = this.document.boardShapes.indexOf(this.shape);
        if (index >= 0) this.document.boardShapes.splice(index, 1);
    }
}

export class RemoveBoardShapeCommand {
    /** @param {PcbDocument} document @param {import('./pcb-board-shapes.js').BoardShape} shape */
    constructor(document, shape) {
        this.document = document;
        this.shape = shape;
    }

    lockTargets() { return [{ kind: 'shape', object: this.shape }]; }
    execute() {
        if (this.shape.layer === 'board-outline') return;
        const index = this.document.boardShapes.indexOf(this.shape);
        if (index >= 0) this.document.boardShapes.splice(index, 1);
    }

    undo() {
        if (this.shape.layer === 'board-outline') return;
        if (!this.document.boardShapes.includes(this.shape)) this.document.boardShapes.push(this.shape);
    }
}

export class MoveBoardShapeCommand {
    /** @param {PcbDocument} document @param {import('./pcb-board-shapes.js').BoardShape} shape @param {import('./pcb-board-shapes.js').BoardShapeGeometry} before @param {import('./pcb-board-shapes.js').BoardShapeGeometry} after */
    constructor(document, shape, before, after) {
        this.document = document;
        this.shape = shape;
        this.before = structuredClone(before);
        this.after = JSON.stringify(before) === JSON.stringify(after)
            || (shape.layer === 'board-outline' && !validBoardOutline({ ...shape, ...after }))
            ? structuredClone(after)
            : committedShapeGeometry(shape.kind, this.before, structuredClone(after));
    }

    /** @param {import('./pcb-board-shapes.js').BoardShapeGeometry} geometry */
    _apply(geometry) { return applyEdit(this.document, this.shape, geometry, applyShapeGeometry); }
    lockTargets() { return [{ kind: 'shape', object: this.shape }]; }
    execute() { return this._apply(this.after); }
    undo() { return this._apply(this.before); }
}

export class ModifyBoardShapeCommand {
    /** @param {PcbDocument} document @param {import('./pcb-board-shapes.js').BoardShape} shape @param {import('./pcb-board-shapes.js').BoardShapeSnapshot} before @param {import('./pcb-board-shapes.js').BoardShapeSnapshot} after */
    constructor(document, shape, before, after) {
        this.document = document;
        this.shape = shape;
        this.before = copySnapshot(before);
        this.after = roundedShapeDimensions(copySnapshot(after));
        if (this.before.kind !== this.after.kind || JSON.stringify(this.before.geom) !== JSON.stringify(this.after.geom)) {
            this.after.geom = this.before.kind === this.after.kind
                ? committedShapeGeometry(this.after.kind, this.before.geom, this.after.geom)
                : roundedShapeGeometry(this.after.kind, this.after.geom);
        }
    }

    /** @param {import('./pcb-board-shapes.js').BoardShapeSnapshot} state */
    _apply(state) { return applyEdit(this.document, this.shape, state, applyShapeSnapshot); }
    lockTargets() { return editTargets('shape', this.shape, this.before, this.after); }
    execute() { return this._apply(this.after); }
    undo() { return this._apply(this.before); }
}
