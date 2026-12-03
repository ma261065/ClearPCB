import { editTargets } from './edit-guard.js';
import { pcbPosition } from '../shared/pcb/position.js';
import { normalizeTrackPositions, normalizeTrackDimensions, roundedTrackDimensions, roundedTrackNodes } from './pcb-track-positions.js';
import { roundedViaDimensions } from '../shapes/via.js';
/** @typedef {import('./PcbDocument.js').PcbDocument} PcbDocument */
/** @typedef {import('../shapes/track.js').Track} Track */
/** @typedef {import('../shapes/via.js').Via} Via */
/** @typedef {Partial<ReturnType<Track['captureState']>> & object} TrackState */
/** @typedef {{tracks: Track[], vias: Via[]}} RouteState */

export class AddTrackCommand {
    /** @param {PcbDocument} document @param {Track} track @param {Via[]} [vias] */
    constructor(document, track, vias = []) {
        this.document = document;
        this.track = track;
        this.vias = Array.isArray(vias) ? vias.slice() : [];
    }
    lockTargets() { return []; }
    execute() {
        roundedTrackDimensions(this.track.captureState());
        for (const via of this.vias) roundedViaDimensions({ diameter: via.diameter, drill: via.drill });
        normalizeTrackPositions(this.track);
        normalizeTrackDimensions(this.track);
        if (!this.document.tracks.includes(this.track)) this.document.tracks.push(this.track);
        for (const via of this.vias) {
            Object.assign(via, pcbPosition(via));
            Object.assign(via, roundedViaDimensions({ diameter: via.diameter, drill: via.drill }));
            if (!this.document.vias.includes(via)) this.document.vias.push(via);
        }
    }
    undo() {
        for (const via of this.vias) {
            const index = this.document.vias.indexOf(via);
            if (index >= 0) this.document.vias.splice(index, 1);
        }
        const index = this.document.tracks.indexOf(this.track);
        if (index >= 0) this.document.tracks.splice(index, 1);
    }
}

export class RemoveTrackCommand {
    /** @param {PcbDocument} document @param {Track} track */
    constructor(document, track) { this.document = document; this.track = track; }
    lockTargets() { return [{ kind: 'track', object: this.track }]; }
    execute() {
        const index = this.document.tracks.indexOf(this.track);
        if (index >= 0) this.document.tracks.splice(index, 1);
    }
    undo() {
        if (!this.document.tracks.includes(this.track)) this.document.tracks.push(this.track);
    }
}

export class ModifyTrackCommand {
    /** @param {Track} track @param {TrackState} before @param {TrackState} after */
    constructor(track, before, after) {
        this.track = track;
        this.before = { ...before };
        this.after = roundedTrackDimensions(after, before);
    }
    /** @param {TrackState} state */
    _apply(state) {
        Object.assign(this.track, state);
        this.track.invalidate();
    }
    lockTargets() { return editTargets('track', this.track, this.before, this.after); }
    execute() { this._apply(this.after); }
    undo() { this._apply(this.before); }
}

export class MoveVertexCommand {
    /** @param {Track} track @param {string} nodeId @param {number} fromX @param {number} fromY @param {number} toX @param {number} toY */
    constructor(track, nodeId, fromX, fromY, toX, toY) {
        this.track = track;
        this.nodeId = nodeId;
        this.from = { x: fromX, y: fromY };
        const state = track.captureState();
        const nodes = roundedTrackNodes({ ...state.nodes, [nodeId]: { x: toX, y: toY } },
            state.edges, state.nodes);
        this.to = nodes[nodeId];
        const connection = track.padConnections.get(nodeId);
        this.padConnection = connection ? { ...connection } : null;
    }
    /** @param {{x:number,y:number}} point */
    _set(point) {
        const node = this.track.nodes.get(this.nodeId);
        if (!node) throw new Error(`PCB track node is no longer available: ${this.track.id}/${this.nodeId}`);
        node.x = point.x;
        node.y = point.y;
        if (this.padConnection && point.x === this.from.x && point.y === this.from.y) {
            this.track.padConnections.set(this.nodeId, { ...this.padConnection });
        } else {
            this.track.padConnections.delete(this.nodeId);
        }
        this.track.invalidate();
    }
    lockTargets() { return [{ kind: 'track', object: this.track }]; }
    execute() { this._set(this.to); }
    undo() { this._set(this.from); }
}

export class ModifyTrackGraphCommand {
    /** @param {Track} track @param {TrackState} before @param {TrackState} after */
    constructor(track, before, after) {
        this.track = track;
        const current = track.captureState();
        this.before = { ...structuredClone(current), ...structuredClone(before) };
        this.after = roundedTrackDimensions({ ...this.before, ...after }, this.before);
        if (this.after.nodes) {
            this.after.nodes = roundedTrackNodes(this.after.nodes, this.after.edges || current.edges,
                this.before.nodes || current.nodes);
        }
    }
    /** @param {TrackState} state */
    _apply(state) { this.track.applyState(state); }
    lockTargets() { return editTargets('track', this.track, this.before, this.after); }
    execute() { this._apply(this.after); }
    undo() { this._apply(this.before); }
}

/** Replace routed copper as one reversible edit, preserving entity identities. */
export class ReplaceRoutesCommand {
    /** @param {PcbDocument} document @param {Track[]} tracks @param {Via[]} vias */
    constructor(document, tracks, vias) {
        this.document = document;
        this.before = { tracks: [...document.tracks], vias: [...document.vias] };
        this.after = { tracks: [...tracks], vias: [...vias] };
    }
    /** @param {RouteState} state */
    _apply(state) {
        this.document.tracks.splice(0, this.document.tracks.length, ...state.tracks);
        this.document.vias.splice(0, this.document.vias.length, ...state.vias);
    }
    /** Routing keeps locked copper; anything it would remove is a target. */
    lockTargets() {
        /** @param {Array<Track|Via>} before @param {Array<Track|Via>} after */
        const removed = (before, after) => before.filter(item => !after.includes(item));
        return [
            ...removed(this.before.tracks, this.after.tracks).map(object => ({ kind: 'track', object })),
            ...removed(this.before.vias, this.after.vias).map(object => ({ kind: 'via', object })),
        ];
    }
    execute() {
        for (const track of this.after.tracks) {
            if (!this.before.tracks.includes(track)) {
                const state = track.captureState();
                roundedTrackNodes(state.nodes, state.edges);
                roundedTrackDimensions(state);
            }
        }
        for (const via of this.after.vias) {
            if (!this.before.vias.includes(via)) roundedViaDimensions({ diameter: via.diameter, drill: via.drill });
        }
        for (const track of this.after.tracks) {
            if (!this.before.tracks.includes(track)) {
                normalizeTrackPositions(track);
                normalizeTrackDimensions(track);
            }
        }
        for (const via of this.after.vias) {
            if (!this.before.vias.includes(via)) {
                Object.assign(via, pcbPosition(via), roundedViaDimensions({ diameter: via.diameter, drill: via.drill }));
            }
        }
        this._apply(this.after);
    }
    undo() { this._apply(this.before); }
}
