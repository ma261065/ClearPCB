import { Track } from '../../shapes/track.js';
import { padLayers } from '../../shapes/pad-geometry.js';
import { collectTerminalTrackNodes } from './terminal-drag.js';
import { renderTrack, removeTrackElements } from './track-render.js';
import { MoveVertexCommand } from './track-commands.js';

/** @typedef {import('./pcb-editor-api.js').PcbEditor} PcbEditor */
/** @typedef {import('../../shapes/pad.js').Pad} Pad */
/** @typedef {import('../../shapes/via.js').Via} Via */
/** @typedef {{track:Track,nodeId:string,startX:number,startY:number}} AttachedNode */
/** @typedef {{tracks:Track[], copies:Map<Track,Track>, nodes:AttachedNode[]}} PositionTracks */
/** @type {WeakMap<PcbEditor, PositionTracks>} */
const positionPreviews = new WeakMap();

/** @param {PcbEditor} app */
export function getPositionTracks(app) {
    return positionPreviews.get(app);
}

/** @param {Array<Pad|Via>} terminals */
export function terminalCentre(terminals) {
    if (terminals.length === 1) return { x: terminals[0].x, y: terminals[0].y };
    const bounds = terminals.map(terminal => terminal.getBounds());
    return {
        x: (Math.min(...bounds.map(bound => bound.minX)) + Math.max(...bounds.map(bound => bound.maxX))) / 2,
        y: (Math.min(...bounds.map(bound => bound.minY)) + Math.max(...bounds.map(bound => bound.maxY))) / 2,
    };
}

/** @param {PcbEditor} app @param {Array<Pad|Via>} terminals @param {'pad'|'via'} kind */
export function beginPositionTracks(app, terminals, kind) {
    /** @type {AttachedNode[]} */
    const nodes = [];
    for (const terminal of terminals) {
        const layers = kind === 'pad' ? padLayers(/** @type {Pad} */ (terminal)) : ['top-copper', 'bottom-copper'];
        for (const node of collectTerminalTrackNodes(app, terminal, layers)) {
            if (!nodes.some(item => item.track === node.track && item.nodeId === node.nodeId)) nodes.push(node);
        }
    }
    /** @type {Map<Track, Track>} */
    const copies = new Map();
    for (const { track } of nodes) {
        if (copies.has(track)) continue;
        const copy = new Track({ id: track.id });
        copy.applyState(track.captureState());
        copies.set(track, copy);
        removeTrackElements(track);
    }
    const preview = { tracks: app.pcbDocument.tracks.map(track => copies.get(track) || track), copies, nodes };
    positionPreviews.set(app, preview);
    return preview;
}

/** @param {PositionTracks} preview @param {number} dx @param {number} dy */
export function updatePositionTracks(preview, dx, dy) {
    for (const { track, nodeId, startX, startY } of preview.nodes) {
        const copy = /** @type {Track} */ (preview.copies.get(track));
        const node = copy.nodes.get(nodeId);
        if (!node) throw new Error(`PCB track node is no longer available: ${track.id}/${nodeId}`);
        node.x = startX + dx;
        node.y = startY + dy;
        copy.invalidate();
    }
}

/** @param {PcbEditor} app @param {PositionTracks} preview */
export function renderPositionTracks(app, preview) {
    for (const track of preview.copies.values()) renderTrack(track, id => app.getLayerGroup(id));
}

/** @param {PcbEditor} app @param {PositionTracks} preview @param {number} dx @param {number} dy */
export function positionTrackCommands(app, preview, dx, dy) {
    if (!dx && !dy) return [];
    for (const { track, nodeId } of preview.nodes) {
        if (!app.pcbDocument.tracks.includes(track) || !track.nodes.has(nodeId)) {
            throw new Error('Cannot move a missing attached track node.');
        }
    }
    return preview.nodes.map(({ track, nodeId, startX, startY }) =>
        new MoveVertexCommand(app, track, nodeId, startX, startY, startX + dx, startY + dy));
}

/** @param {PcbEditor} app @param {PositionTracks} preview */
export function restorePositionTracks(app, preview) {
    if (positionPreviews.get(app) === preview) positionPreviews.delete(app);
    for (const [original, copy] of preview.copies) {
        removeTrackElements(copy);
        if (app.pcbDocument.tracks.includes(original)) renderTrack(original, id => app.getLayerGroup(id));
    }
}
