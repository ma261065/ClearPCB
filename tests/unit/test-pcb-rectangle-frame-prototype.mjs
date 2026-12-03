import assert from 'node:assert/strict';
import { pcbRectangleFrameFromPoints, pcbRectangleFramePoints, resizePcbRectangleFrame } from '../../src/core/pcb-rectangle-frame.js';
import { pointsFormRectangle, rectangleFramePoints, rectangleFromRoundedPoints } from '../../src/shapes/rectangle-frame.js';
import { resizeRectanglePoints } from '../../src/shapes/path-operations.js';
import { pictureContours, resizePicturePoints } from '../../src/shared/pcb/picture-raster.js';
import { trackFromBoardShape } from '../../src/shared/pcb/copper-path-tracks.js';
import { AddTrackCommand } from '../../src/core/pcb-track-commands.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { pcbPosition } from '../../src/shared/pcb/position.js';
import { AddBoardShapeCommand, ModifyBoardShapeCommand, MoveBoardShapeCommand } from '../../src/core/pcb-shape-commands.js';
import { captureBoardShapeState, cloneShapeGeometry } from '../../src/core/pcb-board-shapes.js';
import { CopperFill } from '../../src/shapes/copper-fill.js';
import { AddFillCommand, ModifyFillCommand } from '../../src/core/pcb-fill-commands.js';
import { applyBoardShapeVertexResize } from '../../src/pcb/modules/board-shape-drag.js';
import { roundedShapeGeometry } from '../../src/core/pcb-shape-positions.js';
import { defaultPcbStackup } from '../../src/core/project-format.js';
import { closedShapeOutline } from '../../src/shapes/closed-outline.js';
import { distanceToSegment } from '../../src/core/geometry.js';
import { normalizeBoardPolylineKind } from '../../src/pcb/modules/board-shapes.js';
import { normalizeCopperFillKind } from '../../src/shapes/copper-fill.js';
import { boardShapeStrokeSegments } from '../../src/shared/pcb/board-shape-geometry.js';
import { sampleArcEdge } from '../../src/shapes/arc-edge.js';
import { roundedPathCorners } from '../../src/shapes/rounded-path.js';

const near = (a, b, tolerance = 1e-9) =>
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) <= tolerance, `${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const roundingBound = 0.0015;
const artwork = { width: 10, height: 5, rectangles: [{ x: 1, y: 1, width: 2, height: 1 }],
    flipHorizontal: true, flipVertical: false };

{
    const rotated = rectangleFramePoints({ x: 10, y: 20, width: 8, height: 4, rotation: 30 });
    const shape = { kind: 'polygon', points: rotated };
    const fill = new CopperFill({ kind: 'polygon', outline: rotated });
    normalizeBoardPolylineKind(shape);
    normalizeCopperFillKind(fill);
    assert.equal(shape.kind, 'polygon');
    assert.equal(fill.kind, 'polygon');
    const axis = rectangleFramePoints({ x: 10, y: 20, width: 8, height: 4, rotation: 90 });
    shape.points = axis;
    fill.outline = axis;
    normalizeBoardPolylineKind(shape);
    normalizeCopperFillKind(fill);
    assert.equal(shape.kind, 'rect');
    assert.equal(fill.kind, 'rect');

    const model = new PcbDocument();
    model.load({ stackup: defaultPcbStackup(), boardShapes: [
        { id: 'legacy-rect', k: 'rect', l: 'top-silk', lw: 0.2, cr: 1,
            x: 10, y: 20, w: 8, h: 4, rot: 30 },
        { id: 'legacy-fill', type: 'fill', kind: 'rect', l: 'top-copper', cornerRadius: 1,
            x: 10, y: 20, w: 8, h: 4, rot: 30 },
    ] });
    const oldOutline = closedShapeOutline({ kind: 'rect', points: rotated, cornerRadius: 1 });
    for (const converted of model.boardShapes) {
        assert.equal(converted.kind, 'polygon');
        assert.equal(converted.points.length, 12);
        assert.equal(Object.keys(converted.segmentBulges).length, 8);
        const outline = closedShapeOutline(converted);
        for (const point of oldOutline) {
            const distance = Math.min(...outline.map((start, index) =>
                distanceToSegment(point, start, outline[(index + 1) % outline.length])));
            assert.ok(distance < 0.003, `Rounded corner moved ${distance} mm`);
        }
    }
    const saved = model.serialize();
    const reopened = new PcbDocument();
    reopened.load(saved);
    assert.deepEqual(reopened.serialize().boardShapes.slice(0, 2), saved.boardShapes,
        'Converted polygons remain stable after saving');
}

{
    const frame = { x: 10, y: 20, width: 8, height: 4, rotation: 30, reversed: true };
    const points = rectangleFramePoints(frame);
    const model = new PcbDocument();
    model.load({ stackup: defaultPcbStackup(), boardShapes: [
        { id: 'legacy-outline', k: 'rect', l: 'board-outline', lw: 0.2, cr: 1,
            sw: { 0: 0.1, 1: 0.2, 2: 0.3, 3: 0.4 }, x: 10, y: 20, w: 8, h: 4, rot: 30, rev: true },
        { id: 'legacy-overrides', k: 'rect', l: 'top-silk', lw: 0.2, cr: 1, ncr: { 1: 0.5 },
            x: 10, y: 20, w: 8, h: 4, rot: 30, rev: true },
    ] });
    const outline = model.boardShapes.find(shape => shape.id === 'legacy-outline');
    assert.equal(outline.kind, 'polygon');
    assert.deepEqual(Object.values(outline.segmentWidths),
        [0.4, 0.1, 0.1, 0.1, 0.2, 0.2, 0.2, 0.3, 0.3, 0.3, 0.4, 0.4]);
    assert.ok(Object.values(outline.segmentBulges).every(bulge => bulge > 0),
        'Reversed winding reverses circular arc direction');
    const overrides = model.boardShapes.find(shape => shape.id === 'legacy-overrides');
    assert.equal(overrides.kind, 'polygon');
    assert.deepEqual(overrides.nodeCornerRadii, { 1: 0.5 });
    const before = closedShapeOutline({ kind: 'rect', points, cornerRadius: 1, nodeCornerRadii: { 1: 0.5 } });
    const after = closedShapeOutline(overrides);
    assert.equal(before.length, after.length);
    assert.ok(before.every((point, index) => Math.hypot(point.x - after[index].x, point.y - after[index].y) < 0.001));
    const saved = model.serialize();
    const reopened = new PcbDocument();
    reopened.load(saved);
    assert.deepEqual(reopened.serialize().boardShapes, saved.boardShapes);

}

{
    const points = rectangleFramePoints({ x: 10, y: 20, width: 8, height: 4, rotation: 0 });
    const outline = closedShapeOutline({ kind: 'rect', points, cornerRadius: 1, segmentBulges: { 0: 0.2 } });
    assert.ok(outline.some(point => point.x === points[0].x && point.y === points[0].y));
    assert.ok(outline.some(point => point.x === points[1].x && point.y === points[1].y));
    const midpoint = sampleArcEdge(points[0], points[1], 0.2, 64)[8];
    assert.ok(outline.some(point => Math.hypot(point.x - midpoint.x, point.y - midpoint.y) < 1e-9));
}

for (const radius of [0.0001, 0.001]) {
    const points = rectangleFramePoints({ x: 10, y: 20, width: 8, height: 4, rotation: 30 });
    const model = new PcbDocument();
    model.load({ stackup: defaultPcbStackup(), boardShapes: [
        { id: 'tiny-outline', k: 'rect', l: 'board-outline', lw: 0.2, cr: radius,
            sw: { 0: 0.4 }, x: 10, y: 20, w: 8, h: 4, rot: 30 },
        { id: 'tiny-fill', type: 'fill', kind: 'rect', l: 'top-copper', cornerRadius: radius,
            segmentBulges: { 0: 0.2 }, x: 10, y: 20, w: 8, h: 4, rot: 30 },
    ] });
    for (const shape of model.boardShapes) {
        assert.equal(shape.kind, 'polygon');
        assert.deepEqual(shape.points, points.map(pcbPosition), 'Tiny corners become sharp at the original vertices');
        assert.equal(shape.cornerRadius, 0);
    }
    assert.deepEqual(model.boardShapes[0].segmentWidths, { 0: 0.4 });
    assert.deepEqual(model.boardShapes[1].segmentBulges, { 0: 0.2 });
    const saved = model.serialize();
    const reopened = new PcbDocument();
    reopened.load(saved);
    assert.deepEqual(reopened.serialize().boardShapes, saved.boardShapes);
}

for (const radius of [0.002, 0.005, 0.01]) {
    const frame = { x: 10, y: 20, width: 8, height: 4, rotation: 30 };
    const points = rectangleFramePoints(frame);
    const original = closedShapeOutline({ kind: 'rect', points, cornerRadius: radius });
    const model = new PcbDocument();
    model.load({ stackup: defaultPcbStackup(), boardShapes: [
        { id: 'small-outline', k: 'rect', l: 'board-outline', lw: 0.2, cr: radius,
            x: frame.x, y: frame.y, w: frame.width, h: frame.height, rot: frame.rotation },
        { id: 'small-fill', type: 'fill', kind: 'rect', l: 'top-copper', cornerRadius: radius,
            x: frame.x, y: frame.y, w: frame.width, h: frame.height, rot: frame.rotation },
    ] });
    for (const shape of model.boardShapes) {
        assert.equal(shape.kind, 'polygon');
        assert.equal(Object.keys(shape.segmentBulges).length, 8);
        const outline = closedShapeOutline(shape);
        for (const point of original) {
            assert.ok(Math.min(...outline.map((start, index) =>
                distanceToSegment(point, start, outline[(index + 1) % outline.length]))) < 0.0015);
        }
    }
    const saved = model.serialize();
    const reopened = new PcbDocument();
    reopened.load(saved);
    assert.deepEqual(reopened.serialize().boardShapes, saved.boardShapes);
}

{
    const record = { id: 'one-arc', k: 'rect', l: 'top-silk', lw: 0.2, cr: 0.0011,
        x: 0.0002, y: 20, w: 8, h: 4, rot: 1 };
    const model = new PcbDocument();
    model.load({ stackup: defaultPcbStackup(), boardShapes: [record] });
    const shape = model.boardShapes.find(item => item.id === record.id);
    assert.equal(shape.kind, 'polygon');
    assert.equal(Object.keys(shape.segmentBulges).length, 0,
        'A radius rounded to 0.001 mm becomes a sharp corner');
    assert.ok(shape.points.every((point, index) => {
        const next = shape.points[(index + 1) % shape.points.length];
        return point.x !== next.x || point.y !== next.y;
    }));
    const saved = model.serialize();
    const reopened = new PcbDocument();
    reopened.load(saved);
    assert.deepEqual(reopened.serialize().boardShapes.slice(0, 1), saved.boardShapes);

    const widths = { 0: 0.4, 1: 0.5, 2: 0.6, 3: 0.7 };
    const mixed = new PcbDocument();
    mixed.load({ stackup: defaultPcbStackup(), boardShapes: [{ ...record, sw: widths }] });
    const converted = mixed.boardShapes.find(item => item.id === record.id);
    const points = rectangleFramePoints({ x: record.x, y: record.y, width: record.w, height: record.h, rotation: record.rot });
    const corners = roundedPathCorners(points, points.map(() => record.cr), true, true, 0);
    let collapsed = 0;
    for (const [index, corner] of corners.entries()) {
        const midpoint = sampleArcEdge(corner.entry, corner.exit, corner.bulge, 8)[0];
        const entry = pcbPosition(corner.entry), middle = pcbPosition(midpoint), exit = pcbPosition(corner.exit);
        if (!((entry.x === middle.x && entry.y === middle.y) || (middle.x === exit.x && middle.y === exit.y))) continue;
        collapsed++;
        const vertex = pcbPosition(points[index]);
        const vertexIndex = converted.points.findIndex(point => point.x === vertex.x && point.y === vertex.y);
        assert.ok(vertexIndex >= 0, 'Collapsed corner becomes sharp');
        const incoming = (vertexIndex + converted.points.length - 1) % converted.points.length;
        assert.equal(converted.segmentWidths[incoming], widths[(index + 3) % 4]);
        assert.equal(converted.segmentWidths[vertexIndex], widths[index]);
        assert.ok(!converted.segmentBulges[vertexIndex], 'The adjoining straight edge keeps its width');
    }
    assert.ok(collapsed > 0, 'The fixture exercises a collapsed midpoint');
    const mixedSaved = mixed.serialize();
    const mixedReopened = new PcbDocument();
    mixedReopened.load(mixedSaved);
    assert.deepEqual(mixedReopened.serialize().boardShapes.slice(0, 1), mixedSaved.boardShapes);
}

for (const reversed of [false, true]) {
    for (const segmentBulges of [{ 0: 0.2 }, { 0: -0.2, 2: 0.15 }]) {
        const points = rectangleFramePoints({ x: 10, y: 20, width: 8, height: 4, rotation: 30, reversed });
        const source = { kind: 'rect', layer: 'top-silk', points, lineWidth: 0.2, cornerRadius: 1,
            segmentBulges, segmentWidths: { 0: 0.4, 1: 0.5, 2: 0.6, 3: 0.7 } };
        const before = closedShapeOutline(source);
        const stroke = boardShapeStrokeSegments(source);
        for (const point of before) {
            assert.ok(Math.min(...stroke.map(segment => distanceToSegment(point, segment.start, segment.end))) < 0.002,
                'Computed outline follows the drawn curved path');
        }
        for (const index of [0, 1]) {
            assert.ok(before.some(point => Math.hypot(point.x - points[index].x, point.y - points[index].y) < 1e-9),
                'Both ends of a curved side have sharp corners');
        }
        const arcMidpoint = sampleArcEdge(points[0], points[1], segmentBulges[0], 64)[8];
        assert.ok(before.some(point => Math.hypot(point.x - arcMidpoint.x, point.y - arcMidpoint.y) < 1e-9),
            'The computed boundary includes the curved side');

        const model = new PcbDocument();
        model.load({ stackup: defaultPcbStackup(), boardShapes: [
            { id: 'curved-outline', k: 'rect', l: 'board-outline', lw: 0.2, cr: 1,
                sw: source.segmentWidths, sb: segmentBulges, x: 10, y: 20, w: 8, h: 4, rot: 30, rev: reversed },
            { id: 'curved-fill', type: 'fill', kind: 'rect', l: 'top-copper', cornerRadius: 1,
                segmentBulges, x: 10, y: 20, w: 8, h: 4, rot: 30, rev: reversed },
        ] });
        for (const converted of model.boardShapes) {
            assert.equal(converted.kind, 'polygon');
            const after = closedShapeOutline(converted);
            for (const point of before) {
                assert.ok(Math.min(...after.map((start, index) =>
                    distanceToSegment(point, start, after[(index + 1) % after.length]))) < 0.003,
                'Legacy conversion preserves curved sides and circular corners');
            }
        }
        const outline = model.boardShapes.find(shape => shape.id === 'curved-outline');
        const start = outline.points.findIndex(point => Math.hypot(point.x - points[0].x, point.y - points[0].y) < 0.001);
        assert.ok(start >= 0);
        assert.equal(outline.segmentBulges[start], segmentBulges[0]);
        assert.equal(outline.segmentWidths[start], 0.4);
        const saved = model.serialize();
        const reopened = new PcbDocument();
        reopened.load(saved);
        assert.deepEqual(reopened.serialize().boardShapes, saved.boardShapes);
    }
}

for (const reversed of [false, true]) {
    const source = { x: 12.1234, y: -7.2344, width: 8.123456, height: 3.654321, rotation: 37, reversed };
    const sourcePoints = rectangleFramePoints(source);
    const frame = pcbRectangleFrameFromPoints(sourcePoints);
    assert.deepEqual({ x: frame.x, y: frame.y }, pcbPosition(source));
    assert.equal('points' in frame, false, 'The frame is the only stored geometry');
    assert.equal(frame.width, 8.123);
    assert.equal(frame.height, 3.654);
    assert.equal(!!frame.reversed, reversed);
    assert.deepEqual(JSON.parse(JSON.stringify(frame)), frame);

    const initial = pcbRectangleFramePoints(frame);
    initial.forEach((point, index) => near(point, sourcePoints[index], roundingBound));
    const target = pcbPosition({ x: initial[2].x + (initial[0].x - initial[2].x) * 1.3,
        y: initial[2].y + (initial[0].y - initial[2].y) * 1.3 });
    for (const kind of ['rect', 'image']) {
        const precise = rectangleFramePoints(frame);
        const preview = kind === 'rect' ? resizeRectanglePoints(precise, 0, target) : resizePicturePoints(precise, 0, target);
        const resized = resizePcbRectangleFrame(frame, 0, target, kind);
        const corners = pcbRectangleFramePoints(resized);
        assert.deepEqual(pcbPosition(resized), { x: resized.x, y: resized.y });
        if (kind === 'rect') near(corners[0], target, roundingBound);
        assert.equal(!!resized.reversed, reversed);
        corners.forEach((point, index) => near(point, preview[index], roundingBound));
        if (kind === 'image') {
            const ratio = frame.width / frame.height;
            assert.ok(Math.abs(resized.width - resized.height * ratio) <= 0.0005 * (1 + ratio) + 1e-9);
            const before = pictureContours({ artwork, points: preview });
            const after = pictureContours({ artwork, points: corners });
            assert.equal(after.length, before.length);
            after.forEach((contour, index) =>
                contour.forEach((point, vertex) => near(point, before[index][vertex], roundingBound)));
        }
    }
    const crossing = pcbPosition({
        x: initial[2].x - 0.8 * (initial[1].x - initial[2].x) + 1.2 * (initial[3].x - initial[2].x),
        y: initial[2].y - 0.8 * (initial[1].y - initial[2].y) + 1.2 * (initial[3].y - initial[2].y),
    });
    const crossedPreview = resizeRectanglePoints(rectangleFramePoints(frame), 0, crossing);
    const crossed = resizePcbRectangleFrame(frame, 0, crossing, 'rect');
    assert.equal(!!crossed.reversed, !reversed, 'Crossing a side preserves corner indices and flips winding');
    pcbRectangleFramePoints(crossed).forEach((point, index) => near(point, crossedPreview[index], roundingBound));

    const corners = pcbRectangleFramePoints(frame);
    const rectangle = { id: 'framed-copper', kind: 'rect', layer: 'top-copper', lineWidth: 0.2,
        filled: false, copperMode: 'add', net: 'N', cornerRadius: 0,
        segmentWidths: { 1: 0.4 }, nodeCornerRadii: { 2: 0.3 }, points: corners };
    const track = trackFromBoardShape(rectangle);
    const document = new PcbDocument();
    const add = new AddTrackCommand(document, track);
    add.execute();
    assert.equal(track.getEdgeWidth('e1'), 0.4);
    assert.equal(track.nodeCornerRadius('n2'), 0.3);
    for (const [index, corner] of corners.entries()) {
        assert.deepEqual(track.nodes.get(`n${index}`), pcbPosition(corner));
        near(track.nodes.get(`n${index}`), corner, roundingBound);
    }
    assert.ok(pointsFormRectangle([...track.nodes.values()], { coordinateTolerance: 0.001 }),
        'Rounded copper remains rectangular within the coordinate quantization bound');
    assert.throws(() => resizePcbRectangleFrame({ x: 0, y: 0, width: 1, height: 1, rotation: 0 },
        4, { x: 0, y: 0 }, 'rect'), /valid corner/);
    add.undo();
    assert.equal(document.tracks.length, 0);
    add.execute();
    assert.equal(document.tracks[0], track);

    const snapped = pcbPosition(corners[1]);
    assert.deepEqual(snapped, corners[1], 'Derived corners use canonical PCB coordinates');
    assert.notDeepEqual(snapped, rectangleFramePoints(frame)[1]);
}

for (const rotation of [0, 17.3, 45, 90, 137.5, 270]) {
    for (const reversed of [false, true]) {
        const source = rectangleFramePoints({ x: 25, y: -30, width: 8, height: 4, rotation, reversed });
        const frame = pcbRectangleFrameFromPoints(source);
        const before = pcbRectangleFramePoints(frame);
        for (let handle = 0; handle < 4; handle++) {
            const fixed = before[(handle + 2) % 4];
            const target = pcbPosition({ x: fixed.x + (before[handle].x - fixed.x) * 1.3,
                y: fixed.y + (before[handle].y - fixed.y) * 1.3 });
            const resized = resizePcbRectangleFrame(frame, handle, target, 'rect');
            const points = pcbRectangleFramePoints(resized);
            near(points[handle], target, roundingBound);
            near(points[(handle + 2) % 4], fixed, roundingBound);
            assert.ok(rectangleFromRoundedPoints(points));
            assert.deepEqual(pcbRectangleFramePoints(JSON.parse(JSON.stringify(resized))), points);
        }
    }
}
assert.throws(() => pcbRectangleFramePoints({ x: 1.2345, y: 0, width: 1, height: 1, rotation: 0 }),
    /three-decimal centre/);

{
    const frame = { x: 0, y: 0, width: 0.01, height: 100, rotation: 37 };
    const before = { frame, points: pcbRectangleFramePoints(frame) };
    const target = { x: before.points[0].x - 1, y: before.points[0].y - 1 };
    for (const kind of ['rect', 'image']) {
        const preview = { kind, points: before.points.map(point => ({ ...point })) };
        applyBoardShapeVertexResize(preview, { before, handle: 0 }, target);
        const geometry = roundedShapeGeometry(kind, { points: preview.points });
        near(geometry.points[2], before.points[2], roundingBound);
        assert.ok(Math.abs(geometry.frame.rotation - frame.rotation) < 0.0002);
    }
}

const thinPoints = rectangleFramePoints({ x: 0, y: 0, width: 0.01, height: 100, rotation: 37 }).map(pcbPosition);
const thinFrame = pcbRectangleFrameFromPoints(thinPoints);
pcbRectangleFramePoints(thinFrame).forEach((point, index) => near(point, thinPoints[index], roundingBound));

for (const kind of ['rect', 'image']) {
    const model = new PcbDocument();
    const shape = { id: kind, kind, layer: 'top-silk', lineWidth: 0.2, filled: true,
        copperMode: 'add', plated: false, net: '', cornerRadius: 0,
        points: rectangleFramePoints({ x: 12.1234, y: -7.2344, width: 8.1234, height: 3.6543, rotation: kind === 'image' ? 37 : 0 }),
        ...(kind === 'image' ? { artwork, name: 'Image' } : {}) };
    new AddBoardShapeCommand(model, shape).execute();
    assert.ok(shape.rectangleFrame, 'Committed geometry is a frame');
    assert.deepEqual(shape.points, pcbRectangleFramePoints(shape.rectangleFrame));
    assert.ok(Object.isFrozen(shape.points), 'Derived corners cannot be edited independently');
    const original = cloneShapeGeometry(shape);
    const moved = structuredClone(original);
    moved.points.forEach(point => { point.x += 3; point.y -= 2; });
    const move = new MoveBoardShapeCommand(model, shape, original, moved);
    move.execute();
    assert.deepEqual(shape.rectangleFrame, { ...original.frame, x: original.frame.x + 3, y: original.frame.y - 2 });
    move.undo();
    assert.deepEqual(cloneShapeGeometry(shape), original);
    move.execute();
    const saved = model.serialize();
    const reopened = new PcbDocument();
    reopened.load(saved);
    const restored = reopened.boardShapes.find(item => item.id === kind);
    assert.deepEqual(restored.rectangleFrame, shape.rectangleFrame);
    assert.deepEqual(restored.points, shape.points);
    if (kind === 'rect') {
        const before = captureBoardShapeState(shape);
        const after = structuredClone(before);
        after.kind = 'polygon';
        const change = new ModifyBoardShapeCommand(model, shape, before, after);
        change.execute();
        assert.equal(shape.kind, 'polygon');
        assert.equal(shape.rectangleFrame, undefined);
        change.undo();
        assert.equal(shape.kind, 'rect');
        assert.deepEqual(cloneShapeGeometry(shape), before.geom);
    }
}

{
    const model = new PcbDocument();
    const fill = new CopperFill({ id: 'framed-fill', kind: 'rect', layer: 'top-copper',
        outline: rectangleFramePoints({ x: 2.1234, y: -3.4564, width: 7.1234, height: 2.9876, rotation: 0 }) });
    new AddFillCommand(model, fill).execute();
    const before = fill.captureState();
    assert.ok(before.frame);
    assert.deepEqual(fill.outline, pcbRectangleFramePoints(before.frame));
    const after = structuredClone(before);
    after.outline.forEach(point => { point.x += 3; point.y -= 2; });
    const move = new ModifyFillCommand(fill, before, after);
    move.execute();
    assert.deepEqual(fill.rectangleFrame, { ...before.frame, ...pcbPosition({ x: before.frame.x + 3, y: before.frame.y - 2 }) });
    move.undo();
    assert.deepEqual(fill.captureState(), before);
    move.execute();
    const reopened = new PcbDocument();
    reopened.load(model.serialize());
    const restored = reopened.copperFills.find(item => item.id === fill.id);
    assert.deepEqual(restored.captureState(), fill.captureState());
    const polygon = fill.captureState();
    polygon.kind = 'polygon';
    const change = new ModifyFillCommand(fill, fill.captureState(), polygon);
    change.execute();
    assert.equal(fill.rectangleFrame, undefined);
    change.undo();
    assert.deepEqual(fill.rectangleFrame, restored.rectangleFrame);
}

{
    const model = new PcbDocument();
    const points = rectangleFramePoints({ x: 2, y: 3, width: 4, height: 2, rotation: 0 });
    const moved = points.map(point => ({ x: point.x + 1, y: point.y }));
    const shape = { id: 'accessor-shape', kind: 'rect', layer: 'top-silk', lineWidth: 0.2, points };
    const fill = new CopperFill({ id: 'accessor-fill', kind: 'rect', layer: 'top-copper', outline: points });
    new AddBoardShapeCommand(model, shape).execute();
    new AddFillCommand(model, fill).execute();
    shape.points = moved;
    fill.outline = moved;
    assert.deepEqual(shape.points, moved);
    assert.deepEqual(fill.outline, moved);
    shape.kind = 'polygon';
    fill.kind = 'polygon';
    shape.points = moved;
    fill.outline = moved;
    assert.equal(shape.rectangleFrame, undefined);
    assert.equal(fill.rectangleFrame, undefined);
    assert.deepEqual(shape.points, moved);
    assert.deepEqual(fill.outline, moved);
}

console.log('PASS PCB rectangle frames: model, resize, image orientation, persistence and copper conversion');
