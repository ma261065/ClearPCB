import { pcbCoordinate, pcbPosition } from '../shared/pcb/position.js';

/** @typedef {Partial<ReturnType<import('../shapes/track.js').Track['captureState']>>} TrackState */

/** @param {number} value @param {string} field */
function roundedDimension(value, field) {
    const rounded = pcbCoordinate(value);
    if (value > 0 && rounded === 0) throw new Error(`Cannot apply PCB track: ${field} rounds to zero.`);
    return rounded;
}

/**
 * Return a detached state with changed PCB dimensional fields rounded.
 * Omit the baseline when normalizing a newly created or loaded track.
 * @param {TrackState} state
 * @param {TrackState} [before]
 * @returns {TrackState}
 */
export function roundedTrackDimensions(state, before) {
    const result = structuredClone(state);
    if (typeof state.width === 'number' && (!before || state.width !== before.width))
        result.width = roundedDimension(state.width, 'width');
    if (typeof state.cornerRadius === 'number' && (!before || state.cornerRadius !== before.cornerRadius))
        result.cornerRadius = pcbCoordinate(state.cornerRadius);
    if (state.edges && result.edges) {
        for (const [id, edge] of Object.entries(state.edges)) {
            if (typeof edge.width === 'number' && (!before || edge.width !== before.edges?.[id]?.width))
                result.edges[id].width = roundedDimension(edge.width, 'edge width');
        }
    }
    if (state.nodeCornerRadii && result.nodeCornerRadii) {
        for (const [id, radius] of Object.entries(state.nodeCornerRadii)) {
            if (!before || radius !== before.nodeCornerRadii?.[id])
                result.nodeCornerRadii[id] = pcbCoordinate(radius);
        }
    }
    return result;
}

/** @param {import('../shapes/track.js').Track} track */
export function normalizeTrackDimensions(track) {
    const state = roundedTrackDimensions(track.captureState());
    track.width = /** @type {number} */ (state.width);
    track.cornerRadius = /** @type {number} */ (state.cornerRadius);
    track.nodeCornerRadii = /** @type {Record<string,number>} */ (state.nodeCornerRadii);
    for (const [id, edge] of track.edges) {
        if (state.edges?.[id] && 'width' in state.edges[id]) edge.width = state.edges[id].width;
    }
    track.invalidate();
}

/** @typedef {import('./geometry.js').Point} Point */
/**
 * @param {Record<string, Point>} nodes
 * @param {Record<string, {from:string,to:string}>} edges
 * @param {Record<string, Point>} [beforeNodes]
 */
export function roundedTrackNodes(nodes, edges, beforeNodes) {
    const rounded = Object.fromEntries(Object.entries(nodes).map(([id, point]) => {
        const previous = beforeNodes?.[id], result = pcbPosition(point);
        if (previous && point.x === previous.x) result.x = point.x;
        if (previous && point.y === previous.y) result.y = point.y;
        return [id, result];
    }));
    for (const edge of Object.values(edges)) {
        const a = nodes[edge.from], b = nodes[edge.to];
        const ra = rounded[edge.from], rb = rounded[edge.to];
        if (a && b && ra && rb && (a.x !== b.x || a.y !== b.y) && ra.x === rb.x && ra.y === rb.y) {
            throw new Error('Cannot apply PCB track: rounding collapses an edge.');
        }
    }
    return rounded;
}

/** @param {import('../shapes/track.js').Track} track */
export function normalizeTrackPositions(track) {
    const state = track.captureState();
    const nodes = roundedTrackNodes(state.nodes, state.edges);
    for (const [id, point] of track.nodes) Object.assign(point, nodes[id]);
    track.invalidate();
}
