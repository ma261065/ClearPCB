import assert from 'node:assert/strict';
import { Component } from '../../src/components/Component.js';
import { LCSCFetcher } from '../../src/components/LCSCFetcher.js';
import { ComponentLibrary } from '../../src/components/ComponentLibrary.js';
import { ProjectDocument } from '../../src/core/ProjectDocument.js';
import { generateFootprint } from '../../src/shared/pcb/footprint.js';
import { generatePickAndPlace } from '../../src/pcb/modules/assembly.js';

const header = 'Designator,Footprint,Mid X,Mid Y,Ref X,Ref Y,Pad X,Pad Y,Layer,Rotation,Comment\r\n';
// Synthetic source data: the first record is numbered 2, and all three anchors differ.
const shapes = [
    'PAD~RECT~100~200~2~2~1~~2~0~~0~pad-a~0~~Y',
    'PAD~RECT~120~200~2~2~1~~1~0~~0~pad-b~0~~Y',
];
const bbox = { x: 95, y: 190, width: 40, height: 30 };
const origin = { x: 100, y: 190 };
const fetcher = new LCSCFetcher();
const metadata = {};
await fetcher._applyEasyEDADetailToMetadata(metadata, {
    packageDetail: { title: 'ASYM', dataStr: { head: { x: '100', y: '190' }, shape: shapes, BBox: bbox } },
});
assert.deepEqual(metadata.footprintOrigin, origin, 'EasyEDA header origin is retained in source units');
fetcher.metadataCache.set('C1', { hasFootprint: true });
assert.equal(fetcher._getCachedMetadataIfComplete('C1'), null, 'Old origin-less footprint cache must be refreshed');

const project = new ProjectDocument();
const library = new ComponentLibrary();
library.lcscFetcher.fetchComponentMetadata = async () => metadata;
library._createGenericSymbol = () => ({ pins: [], graphics: [] });
library.addDefinition({ name: 'LCSC_C1', hasFootprint: true, symbol: { _source: 'EasyEDA' },
    _easyedaParserVersion: library._easyedaSymbolParserVersion }, 'LCSC');
const definition = await library.fetchFromLCSC('C1');
assert.deepEqual(definition.footprintOrigin, origin, 'Component-library refresh replaces an origin-less cached definition');
for (const [id, side] of [['U10', 'bottom'], ['U2', 'top']]) {
    project.schematicDocument.components.push(new Component(definition, { id, reference: id, value: 'Device, "A"' }));
    project.pcbDocument.placementState.record(id, { x: 20, y: -30, rotation: 90, side });
}
const layout = project.resolvePcbLayout();
const expected = header
    + 'U2,ASYM,17.46mm,27.46mm,20mm,30mm,17.46mm,24.92mm,T,270,"Device, ""A"""\r\n'
    + 'U10,ASYM,17.46mm,32.54mm,20mm,30mm,17.46mm,35.08mm,B,270,"Device, ""A"""\r\n';
const before = structuredClone([...layout.placements]);
assert.equal(generatePickAndPlace(layout.placements), expected,
    'EasyEDA columns use pad-centre midpoint, source origin and lowest-numbered pad on both board sides');
assert.deepEqual([...layout.placements], before, 'Export does not alter placement or pad geometry');
for (const placement of layout.placements.values()) {
    const pad = placement.pads.get('1');
    const row = expected.split('\r\n').find(line => line.startsWith(placement.reference + ',')).split(',');
    assert.ok(Math.abs(parseFloat(row[6]) - pad.x) < 0.0051);
    assert.ok(Math.abs(parseFloat(row[7]) + pad.y) < 0.0051, 'Pad coordinates match the physical pad at EasyEDA export precision');
}

const serialized = JSON.parse(JSON.stringify(project.serialize()));
assert.deepEqual(Object.values(serialized.schematic.defs)[0].fo, origin, 'Source origin survives compact serialization');
const reopened = new ProjectDocument();
await reopened.load(serialized);
assert.equal(generatePickAndPlace(reopened.resolvePcbLayout().placements), expected,
    'Reopened project reproduces all source anchor coordinates without fetching');

const oldGeometry = generateFootprint('', [], shapes, bbox, 'LCSC');
const newGeometry = generateFootprint('', [], shapes, bbox, 'LCSC', origin);
assert.equal(oldGeometry.assembly, null);
assert.deepEqual(newGeometry.assembly.origin, { x: 0, y: 0 },
    'The original EasyEDA origin is the footprint-local placement origin');
const legacy = structuredClone(layout.placements);
legacy.get('U2').geometry = oldGeometry;
assert.throws(() => generatePickAndPlace(legacy), /U2.*missing.*Refresh its footprint/,
    'Missing original EasyEDA origin blocks export instead of inventing Ref coordinates');
legacy.get('U2').geometry = newGeometry;
assert.equal(generatePickAndPlace(legacy), expected, 'Origin-aware geometry exports the specified placement coordinates as Ref');

const nearZero = generateFootprint('', [], ['PAD~RECT~0.005~0~1~1~1'], null, 'Built-in');
assert.deepEqual(nearZero.assembly.origin, { x: 0, y: 0 },
    'Assembly origin uses the actual applied recentering, including the existing near-zero threshold');
assert.equal(generatePickAndPlace(new Map()), header);
const invalid = structuredClone(layout.placements);
invalid.get('U2').x = NaN;
assert.throws(() => generatePickAndPlace(invalid), /U2.*invalid footprint coordinates/);
console.log('PASS EasyEDA PnP pad-centre midpoint, bottom transforms, pad-number ordering, source metadata persistence and refresh preflight');
