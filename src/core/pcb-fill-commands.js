import { editTargets } from './edit-guard.js';
import { applyRoundedShapeDimensions, commitFillState, committedShapeGeometry, convertRotatedRectangleToPolygon, normalizeFillPositions, roundedShapeDimensions, roundedShapeGeometry } from './pcb-shape-positions.js';
import { pcbPosition } from '../shared/pcb/position.js';
/** @typedef {import('./PcbDocument.js').PcbDocument} PcbDocument */
/** @typedef {import('../shapes/copper-fill.js').CopperFill} CopperFill */
/** @typedef {ReturnType<CopperFill['captureState']>} FillState */

/** @param {PcbDocument} document @returns {Array<import('./pcb-board-shapes.js').BoardShape|CopperFill>} */
const fillShapeList = document => /** @type {Array<import('./pcb-board-shapes.js').BoardShape|CopperFill>} */ (/** @type {unknown} */ (document.boardShapes));

export class AddFillCommand {
    /** @param {PcbDocument} document @param {CopperFill} fill */
    constructor(document, fill) { this.document = document; this.fill = fill; }
    lockTargets() { return []; }
    execute() {
        applyRoundedShapeDimensions(this.fill);
        if (this.fill.kind === 'rect') convertRotatedRectangleToPolygon(this.fill);
        normalizeFillPositions(this.fill);
        const shapes = fillShapeList(this.document);
        if (!shapes.includes(this.fill)) shapes.push(this.fill);
    }
    undo() {
        const shapes = fillShapeList(this.document);
        const index = shapes.indexOf(this.fill);
        if (index >= 0) shapes.splice(index, 1);
    }
}

export class RemoveFillCommand {
    /** @param {PcbDocument} document @param {CopperFill} fill */
    constructor(document, fill) { this.document = document; this.fill = fill; }
    lockTargets() { return [{ kind: 'fill', object: this.fill }]; }
    execute() {
        const shapes = fillShapeList(this.document);
        const index = shapes.indexOf(this.fill);
        if (index >= 0) shapes.splice(index, 1);
    }
    undo() {
        const shapes = fillShapeList(this.document);
        if (!shapes.includes(this.fill)) shapes.push(this.fill);
    }
}

export class ModifyFillCommand {
    /** @param {CopperFill} fill @param {FillState} before @param {FillState} after */
    constructor(fill, before, after) {
        this.fill = fill;
        this.before = structuredClone(before);
        this.after = roundedShapeDimensions(structuredClone(after));
        if (before.kind !== after.kind || JSON.stringify(before.outline) !== JSON.stringify(after.outline)) {
            const geometry = before.kind === after.kind
                ? committedShapeGeometry(after.kind, { points: before.outline, frame: before.frame },
                    { points: after.outline, frame: after.frame })
                : roundedShapeGeometry(after.kind, { points: after.outline });
            this.after.outline = geometry.points || [];
            this.after.frame = geometry.frame;
        }
        if (before.x !== after.x || before.y !== after.y) Object.assign(this.after, pcbPosition(this.after));
    }
    /** @param {FillState} state */
    _apply(state) { commitFillState(this.fill, state); }
    lockTargets() { return editTargets('fill', this.fill, this.before, this.after); }
    execute() { this._apply(this.after); }
    undo() { this._apply(this.before); }
}
