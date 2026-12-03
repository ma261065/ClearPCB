/**
 * Assembly export for ClearPCB: Bill of Materials (BOM) and
 * Pick-and-Place (centroid) files.
 *
 * Both outputs are plain CSV so they import cleanly into spreadsheets and
 * the assembly tools used by board houses (JLCPCB, PCBWay, etc.).
 *
 * Coordinate system: ClearPCB stores placement geometry in SVG-Y-down
 * millimetres (positive Y points down on screen). Pick-and-place files use
 * the conventional Y-up board space, so the centroid exporter negates every
 * Y value and clockwise rotation at emission time — matching the Gerber
 * exporter's coordinate convention and the assembly format's CCW angles.
 */

/**
 * Quote a CSV field if it contains a comma, quote, or newline. Embedded
 * quotes are doubled per RFC 4180.
 * @param {string|number} value
 * @returns {string}
 */
function csvField(value) {
    const s = String(value ?? '');
    if (/[",\r\n]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}

/**
 * Join a row of fields into a CSV line.
 * @param {Array<string|number>} fields
 * @returns {string}
 */
function csvRow(fields) {
    return fields.map(csvField).join(',');
}

/**
 * Natural-order comparison for reference designators so that "R2" sorts
 * before "R10" (numeric suffixes compared as numbers, not strings).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareRefs(a, b) {
    const ma = /^([^\d]*)(\d*)$/.exec(a) || [a, a, ''];
    const mb = /^([^\d]*)(\d*)$/.exec(b) || [b, b, ''];
    if (ma[1] !== mb[1]) return ma[1] < mb[1] ? -1 : 1;
    const na = ma[2] === '' ? -1 : parseInt(ma[2], 10);
    const nb = mb[2] === '' ? -1 : parseInt(mb[2], 10);
    if (na !== nb) return na - nb;
    return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Build a Bill of Materials CSV from the current placements.
 *
 * Identical parts (same value, footprint and purchasing metadata) share a line
 * with an aggregate quantity and a comma-separated designator list.
 *
 * @param {Map<string, {reference?: string, value?: string, footprint?: string}>} placements
 * @param {Array<Pick<import('../../components/Component.js').Component, 'id'|'definition'>>} [components]
 * @returns {string} CSV text (with header row)
 */
export function generateBOM(placements, components = []) {
    const definitions = new Map(components.map(component => [component.id, component.definition]));
    /** @type {Map<string, {fields: string[], refs: string[], quantity: number}>} */
    const groups = new Map();

    for (const [id, pl] of placements) {
        const definition = definitions.get(id);
        const supplierPart = definition?.supplier_part_numbers?.LCSC || definition?.lcscPartNumber || '';
        const partClass = supplierPart && typeof definition?.isBasic === 'boolean'
            ? definition.isBasic ? 'Basic Part' : 'Extended Part' : '';
        const fields = [
            pl.value || '', pl.footprint || '', definition?.mpn || '', definition?.manufacturer || '',
            supplierPart ? 'LCSC' : '', supplierPart, partClass,
        ];
        const reference = pl.reference || '';
        const key = JSON.stringify(fields);
        let g = groups.get(key);
        if (!g) {
            g = { fields, refs: [], quantity: 0 };
            groups.set(key, g);
        }
        g.quantity++;
        if (reference) g.refs.push(reference);
    }

    const lines = ['ID,Name,Designator,Footprint,Quantity,Manufacturer Part,Manufacturer,Supplier,Supplier Part,JLCPCB Part Class'];
    const sorted = [...groups.values()].sort((a, b) => {
        if (a.fields[0] !== b.fields[0]) return a.fields[0] < b.fields[0] ? -1 : 1;
        return a.fields[1] < b.fields[1] ? -1 : a.fields[1] > b.fields[1] ? 1 : 0;
    });

    let item = 1;
    for (const g of sorted) {
        const refs = g.refs.sort(compareRefs);
        const [name, footprint, ...metadata] = g.fields;
        lines.push(csvRow([item, name, refs.join(','), footprint, g.quantity, ...metadata]));
        item++;
    }

    return lines.join('\r\n') + '\r\n';
}

/**
 * Build a Pick-and-Place (centroid) CSV from the current placements.
 *
 * Coordinates are the component centre (placement origin), emitted in Y-up
 * millimetres. Rotation is counter-clockwise in degrees, rounded to two
 * decimals in [0, 360). Layer is reported as Top/Bottom.
 *
 * @param {Map<string, {reference?: string, value?: string, footprint?: string, x?: number, y?: number, rotation?: number, side?: string, mirror?: boolean}>} placements
 * @returns {string} CSV text (with header row)
 */
export function generatePickAndPlace(placements) {
    const lines = ['Designator,Val,Package,Mid X,Mid Y,Rotation,Layer'];

    const rows = [...placements.values()].sort((a, b) =>
        compareRefs(a.reference || '', b.reference || ''));

    for (const pl of rows) {
        if (pl.mirror) {
            throw new Error(`Cannot export pick-and-place: ${pl.reference || 'a component'} is mirrored. `
                + 'Remove its mirror (Flip) transform; use Top/Bottom side to place a component on the other face.');
        }
        const layer = pl.side === 'bottom' ? 'Bottom' : 'Top';
        const x = (pl.x || 0).toFixed(4);
        // App stores Y-down; pick-and-place files are Y-up.
        const y = (-(pl.y || 0)).toFixed(4);
        const rotation = ((-(pl.rotation || 0) % 360) + 360) % 360;
        const rot = (Math.round(rotation * 100) / 100 % 360).toFixed(2);
        lines.push(csvRow([
            pl.reference || '',
            pl.value || '',
            pl.footprint || '',
            x, y, rot, layer,
        ]));
    }

    return lines.join('\r\n') + '\r\n';
}
