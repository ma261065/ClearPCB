import assert from 'node:assert/strict';
import { Component } from '../../src/components/Component.js';
import { ProjectDocument } from '../../src/core/ProjectDocument.js';
import { generateBOM } from '../../src/pcb/modules/assembly.js';

const header = 'ID,Name,Designator,Footprint,Quantity,Manufacturer Part,Manufacturer,Supplier,Supplier Part,JLCPCB Part Class\r\n';
const project = new ProjectDocument();
const definition = {
    name: 'LCSC_test', _source: 'LCSC', footprintName: 'R0402',
    symbol: { graphics: [], pins: [] }, mpn: '0402-10K', manufacturer: 'Maker, "A"',
    supplier_part_numbers: { LCSC: 'C100' }, price: 0.001, isBasic: true,
};
for (const reference of ['R10', 'R2', 'R1']) {
    project.schematicDocument.components.push(new Component(definition, {
        id: reference, reference, value: '10k',
    }));
}
project.schematicDocument.components.push(
    new Component({ ...definition, name: 'LCSC_other', mpn: 'Other-10K',
        supplier_part_numbers: { LCSC: 'C200' }, price: 0, isBasic: false },
    { id: 'R3', reference: 'R3', value: '10k' }),
    new Component({ name: 'Custom', _source: 'Project', footprintName: 'TEST',
        symbol: { graphics: [], pins: [] } }, { id: 'J1', reference: 'J1', value: 'Connector' }),
);
const placements = new Map(project.schematicDocument.components.map(component => [
    component.id, { reference: component.reference, value: component.value,
        footprint: component.definition.footprintName },
]));
const expected = header
    + '1,10k,"R1,R2,R10",R0402,3,0402-10K,"Maker, ""A""",LCSC,C100,Basic Part\r\n'
    + '2,10k,R3,R0402,1,Other-10K,"Maker, ""A""",LCSC,C200,Extended Part\r\n'
    + '3,Connector,J1,TEST,1,,,,,\r\n';
const bom = () => generateBOM(placements, project.schematicDocument.components);
assert.equal(bom(), expected,
    'EasyEDA columns include purchasing data, natural designator order and distinct orderable parts');
const reloaded = new ProjectDocument();
await reloaded.load(JSON.parse(JSON.stringify(project.serialize())));
assert.equal(generateBOM(placements, reloaded.schematicDocument.components), expected,
    'Purchasing identity and false isBasic survive compact project save/load');

assert.equal(generateBOM(new Map()), header);
assert.equal(generateBOM(new Map([['bare', { value: 'Test' }]])),
    header + '1,Test,,,1,,,,,\r\n', 'Parts without metadata or designators are still counted');
assert.equal(generateBOM(new Map([['legacy', { reference: 'U1', value: 'Device' }]]), [
    { id: 'legacy', definition: { name: 'Legacy', lcscPartNumber: 'C300' } },
]), header + '1,Device,U1,,1,,,LCSC,C300,\r\n',
'An LCSC number alone does not invent a manufacturer or Basic/Extended classification');

const variant = new Component({ ...definition, price: '0.002' },
    { id: 'variant', reference: 'R4', value: '10k' });
project.schematicDocument.components.push(variant);
placements.set(variant.id, { reference: variant.reference, value: variant.value, footprint: 'R0402' });
assert.equal(bom(), expected.replace('"R1,R2,R10",R0402,3', '"R1,R2,R4,R10",R0402,4'),
    'Price differences do not split otherwise identical parts into separate BOM rows');
console.log('PASS EasyEDA-compatible BOM columns, grouping, CSV escaping and purchasing metadata persistence');
