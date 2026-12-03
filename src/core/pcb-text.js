import { pcbCoordinate } from '../shared/pcb/position.js';
import { pcbAngle } from '../shared/pcb/angle.js';

/** Layers on which free-standing PCB text may be placed. */
export const TEXT_LAYERS = ['top-silk', 'bottom-silk', 'top-copper', 'bottom-copper', 'top-document', 'bottom-document'];

/** @typedef {{id: string, content: string, x: number, y: number, size: number, rotation: number, layer: string, strokeWidth: number, border?: boolean, locked?: boolean}} PcbText */

/**
 * @param {Partial<{id:string, content:string, x:number, y:number,
 *   size:number, rotation:number, layer:string, strokeWidth:number, border:boolean,
 *   locked:boolean}>} opts
 * @returns {PcbText}
 */
export function createPcbText(opts = {}) {
    const layer = opts.layer === 'top-silkscreen' ? 'top-silk'
        : opts.layer === 'bottom-silkscreen' ? 'bottom-silk'
            : opts.layer;
    return {
        id: opts.id || `text-${Math.random().toString(36).slice(2, 10)}`,
        content: opts.content ?? 'Text',
        x: opts.x ?? 0,
        y: opts.y ?? 0,
        size: opts.size ?? 1.0,
        rotation: opts.rotation ?? 0,
        layer: typeof layer === 'string' && TEXT_LAYERS.includes(layer) ? layer : 'top-silk',
        strokeWidth: opts.strokeWidth ?? 0.15,
        border: !!opts.border,
        ...(opts.locked ? { locked: true } : {}),
    };
}

/**
 * Normalize only supplied dimensional fields; callers may use this at commit/load boundaries.
 * @template {Partial<Pick<PcbText, 'size'|'strokeWidth'>>} T
 * @param {T} value
 * @returns {T}
 */
export function pcbTextDimensions(value) {
    const result = { ...value };
    for (const key of /** @type {const} */ (['size', 'strokeWidth'])) {
        if (value[key] === undefined) continue;
        const dimension = value[key];
        if (typeof dimension !== 'number' || !Number.isFinite(dimension) || dimension <= 0) {
            throw new Error(`PCB text ${key} must be a positive finite value.`);
        }
        const rounded = pcbCoordinate(dimension);
        if (rounded <= 0) throw new Error(`PCB text ${key} must be a positive finite value after rounding.`);
        result[key] = rounded;
    }
    return result;
}

/** Full-precision snapshot for undo, geometry and clipboard. */
/** @param {PcbText} text @returns {Partial<PcbText> & {id: string, content: string, x: number, y: number, size: number, rotation: number, layer: string, strokeWidth: number}} */
export function serializePcbText(text) {
    const saved = /** @type {Partial<PcbText> & {id: string, content: string, x: number, y: number, size: number, rotation: number, layer: string, strokeWidth: number}} */ ({
        id: text.id,
        content: text.content,
        x: text.x,
        y: text.y,
        size: text.size,
        rotation: text.rotation,
        layer: text.layer,
        strokeWidth: text.strokeWidth,
    });
    if (text.border) saved.border = true;
    if (text.locked) saved.locked = true;
    return saved;
}

/** @param {PcbText} text */
export function serializeCanonicalPcbText(text) {
    return { ...pcbTextDimensions(serializePcbText(text)), rotation: pcbAngle(text.rotation) };
}
