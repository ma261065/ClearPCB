import assert from 'node:assert/strict';
import { createPcbFootprint } from '../../src/core/pcb-footprint.js';
import { resolvePadFlashes, resolvePlacementDrills, resolveSilk } from '../../src/shared/pcb/board-geometry.js';
import { resolveCopperPads } from '../../src/pcb/modules/copper-model.js';
import { runDRC } from '../../src/pcb/modules/drc.js';
import { exportGerbers } from '../../src/pcb/modules/gerber.js';

const make = (source, footprintShapes) => createPcbFootprint({ footprint: '', pins: [], source, footprintShapes });
const shapes = [
    'PAD~OVAL~-2.123456~0~1.23456~2.34567~1~both~1~1~0.76543~1.56789~0.654321',
    'PAD~OVAL~2.123456~0~1.23456~2.34567~2~both~1~1~0.76543~1.56789~0.654321',
    'PASTE~RECT~0.123456~0.456789~0.43216~0.87654~top',
    'HOLE~0~2~1.23456~2.34567~0.654321',
    'HOLE~0~-2~0.87654~0~0',
    'SILK~LINE~-3.123456~-3~3.123456~-3~0.12356~top',
    'SILK~CIRCLE~0~0~1.234567~0.23456~top',
    'SILK~PATH~M 0 0 L 1.123456 2~0.34567~top',
];
const original = [...shapes];
const fp = make('KiCad', shapes);
assert.deepEqual(shapes, original);
const pad = fp.padOffsets[0];
assert.deepEqual([pad.dx, pad.dy, pad.width, pad.height, pad.drill, pad.slotLength, pad.slotAngle],
    [-2.123456, 0, 1.235, 2.346, 0.765, 1.568, 0.654321]);
assert.deepEqual([fp.pasteOffsets[0].dx, fp.pasteOffsets[0].dy, fp.pasteOffsets[0].width, fp.pasteOffsets[0].height],
    [0.123456, 0.456789, 0.432, 0.877]);
const silk = fp.geometry.silks.filter(s => s.layer === 'top-silk');
assert.deepEqual(silk.map(s => s.strokeWidth), [0.124, 0.235, 0.346]);
assert.equal(silk[0].x1, -3.123456);
assert.equal(silk[1].r, 1.235);
assert.equal(silk[2].d, 'M 0 0 L 1.123456 2');
const placement = { x: 20, y: -20, rotation: 0, side: 'top',
    padOffsets: fp.padOffsets, pasteOffsets: fp.pasteOffsets, silks: fp.geometry.silks };
const placements = new Map([['part', placement]]);
const flash = resolvePadFlashes(placements)[0];
const copper = resolveCopperPads({ placements })[0];
assert.deepEqual([flash.w, flash.h, flash.drill], [1.235, 2.346, 0.765]);
assert.deepEqual([copper.width, copper.height, copper.drill], [flash.w, flash.h, flash.drill]);
assert.deepEqual(resolvePadFlashes(placements, { source: 'paste' }).map(p => [p.w, p.h]), [[0.432, 0.877]]);
const drills = resolvePlacementDrills(placements);
assert.deepEqual(drills.map(d => d.dia), [0.765, 0.765, 1.235, 0.877]);
assert.ok(Math.abs(Math.hypot(drills[2].slot.x2 - drills[2].x, drills[2].slot.y2 - drills[2].y)
    + drills[2].dia - 2.346) < 1e-12);
assert.deepEqual(resolveSilk(placements).map(s => s.width), [0.124, 0.235, 0.346]);
const pasteGraphic = fp.geometry.silks.find(s => s.pasteIndex === 0);
const pasteCorners = pasteGraphic.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
assert.ok(Math.abs(pasteCorners[2] - pasteCorners[0] - 0.432) < 1e-12);
assert.ok(Math.abs(pasteCorners[5] - pasteCorners[1] - 0.877) < 1e-12);
const files = exportGerbers({ placements, boardWidth: 40, boardHeight: 40 });
assert.match(files.get('board-PTH.drl'), /C0\.765/);
assert.match(files.get('board-NPTH.drl'), /C1\.235/);
assert.match(files.get('board-NPTH.drl'), /C0\.877/);
assert.match(files.get('board.gto'), /C,0\.1240/);

const drcFootprint = make('KiCad', [
    'PAD~RECT~-0.7~0~1.00049~1~1~top',
    'PAD~RECT~0.7~0~1.00049~1~2~top',
]);
const drcApp = { placements: new Map([['part', { padOffsets: drcFootprint.padOffsets }]]),
    netlist: [{ net: 'A', pins: [{ componentId: 'part', pinNumber: '1' }] },
        { net: 'B', pins: [{ componentId: 'part', pinNumber: '2' }] }],
    tracks: [], vias: [], pads: [], texts: new Map(), boardShapes: [] };
assert.deepEqual(runDRC(drcApp, { clearance: 0.3998 }).violations, [],
    'DRC uses the rounded width, not the larger source width');

for (const source of ['EasyEDA', 'LCSC']) {
    const ee = make(source, [
        'PAD~OVAL~100~100~4.321~8.765~11~~1~1.234~~90~~9.876~0 0 1 1',
        'HOLE~100~101~1.234',
        'TRACK~0.487~3~~100 100 101 101',
        'CIRCLE~100~100~2.123456~0.487~3',
        'ARC~0.487~3~~M 100 100 L 101 101',
        'RECT~100~100~2.123456~3.98765~3',
        'SOLIDREGION~3~~M 100 100 L 101 101~solid',
    ]);
    const p = ee.padOffsets[0];
    assert.deepEqual([p.width, p.height, p.drill, p.slotLength], [2.226, 1.098, 0.627, 2.509]);
    assert.equal(p.slotAngle, Math.PI / 4);
    assert.equal(ee.geometry.silks.find(s => s.layer === 'hole').r * 2, 0.627);
    assert.deepEqual(ee.geometry.silks.filter(s => s.layer === 'top-silk').map(s => s.strokeWidth),
        [0.124, 0.124, 0.124, 0.038, 0.038, 0.038, 0.038, 0.038]);
    const artwork = ee.geometry.silks.filter(s => s.layer === 'top-silk');
    assert.equal(artwork[1].r, 0.539);
    assert.ok(Math.abs(artwork[3].x2 - artwork[3].x1 - 0.539) < 1e-12);
    assert.ok(Math.abs(artwork[4].y2 - artwork[4].y1 - 1.013) < 1e-12);
}

for (const shape of [
    'PAD~RECT~0~0~0.0004~1~1~top',
    'PAD~RECT~0~0~1~1~1~both~1~0~0.0004',
    'PAD~RECT~0~0~1~1~1~both~1~0~1~0.0004',
    'PASTE~RECT~0~0~1~0.0004~top',
    'HOLE~0~0~0.0004~0~0',
    'HOLE~0~0~1~0.0004~0',
    'SILK~LINE~0~0~1~1~0.0004~top',
    'SILK~CIRCLE~0~0~0.0004~0.1~top',
]) assert.throws(() => make('KiCad', [shape]), /rounding collapses/);
assert.throws(() => make('EasyEDA', ['HOLE~0~0~0.0002']), /rounding collapses/);
assert.throws(() => make('EasyEDA', ['CIRCLE~0~0~0.0004~0.1~3']), /rounding collapses/);
assert.throws(() => make('EasyEDA', ['RECT~0~0~0.0004~1~3']), /rounding collapses/);
assert.equal(make('EasyEDA', ['CIRCLE~0~0~0.0003~0.1~11']).geometry.silks[0].r, 0.0005);
assert.equal(make('KiCad', ['PAD~RECT~0~0~0.0005~1~1~top']).padOffsets[0].width, 0.001);
assert.equal(make('KiCad', ['PAD~RECT~100~100~1.23456~2~1~top']).padOffsets[0].width, 1.235);
assert.equal(make('EasyEDA', ['HOLE~100~100~1.234']).geometry.silks[0].r * 2, 0.627);
assert.equal(make('EasyEDA', ['ARC~0.487~3~~M 100 100 L 101 101']).geometry.silks[0].strokeWidth, 0.124);
assert.equal(make('EasyEDA', ['SOLIDREGION~3~~M 100 100 L 101 101~solid']).geometry.silks[0].strokeWidth, 0.038);
console.log('PASS footprint dimension precision and downstream consumers');
