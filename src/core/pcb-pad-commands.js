import { editTargets } from './edit-guard.js';
import { pcbPosition, pcbPositionFields } from '../shared/pcb/position.js';
import { roundedPadDimensions } from '../shapes/pad.js';
import { pcbAngle } from '../shared/pcb/angle.js';
/** @typedef {import('./PcbDocument.js').PcbDocument} PcbDocument */
/** @typedef {import('../shapes/pad.js').Pad} Pad */
/** @typedef {Partial<import('../shapes/pad.js').PadState>} PadState */
/** @typedef {{x:number, y:number}} Point */

export class AddPadCommand {
    /** @param {PcbDocument} document @param {Pad} pad */
    constructor(document, pad) { this.document = document; this.pad = pad; }
    lockTargets() { return []; }
    execute() {
        const dimensions = roundedPadDimensions({ size: this.pad.size, drill: this.pad.drill });
        Object.assign(this.pad, pcbPosition(this.pad));
        Object.assign(this.pad, dimensions);
        this.pad.rotation = pcbAngle(this.pad.rotation);
        if (!this.document.pads.includes(this.pad)) this.document.pads.push(this.pad);
    }
    undo() {
        const index = this.document.pads.indexOf(this.pad);
        if (index >= 0) this.document.pads.splice(index, 1);
    }
}

export class RemovePadCommand {
    /** @param {PcbDocument} document @param {Pad} pad */
    constructor(document, pad) { this.document = document; this.pad = pad; }
    lockTargets() { return [{ kind: 'pad', object: this.pad }]; }
    execute() {
        const index = this.document.pads.indexOf(this.pad);
        if (index >= 0) this.document.pads.splice(index, 1);
    }
    undo() {
        if (!this.document.pads.includes(this.pad)) this.document.pads.push(this.pad);
    }
}

export class ModifyPadCommand {
    /** @param {Pad} pad @param {PadState} before @param {PadState} after */
    constructor(pad, before, after) {
        const position = pcbPositionFields(after);
        if (typeof after.x === 'number' && after.x === before.x) position.x = after.x;
        if (typeof after.y === 'number' && after.y === before.y) position.y = after.y;
        this.pad = pad; this.before = { ...before }; this.after = roundedPadDimensions(position, before);
        if (typeof this.after.rotation === 'number' && this.after.rotation !== before.rotation) {
            this.after.rotation = pcbAngle(this.after.rotation);
        }
    }
    /** @param {PadState} state */
    _apply(state) { this.pad.applyState(state); }
    lockTargets() { return editTargets('pad', this.pad, this.before, this.after); }
    execute() { this._apply(this.after); }
    undo() { this._apply(this.before); }
}

export class MovePadCommand {
    /** @param {Pad} pad @param {Point} from @param {Point} to */
    constructor(pad, from, to) {
        this.pad = pad;
        this.from = { x: from.x, y: from.y };
        this.to = pcbPosition(to);
    }
    /** @param {Point} point */
    _apply(point) {
        this.pad.x = point.x;
        this.pad.y = point.y;
    }
    lockTargets() { return [{ kind: 'pad', object: this.pad }]; }
    execute() { this._apply(this.to); }
    undo() { this._apply(this.from); }
}
