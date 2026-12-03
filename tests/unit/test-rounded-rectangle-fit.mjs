import assert from 'node:assert/strict';
import { rectangleFramePoints, rectangleFromRoundedPoints, validateRectanglePoints } from '../../src/shapes/rectangle-frame.js';
import { pcbPosition } from '../../src/shared/pcb/position.js';

for (const [width, height] of [[1, 2], [0.01, 100], [0.1, 0.1], [100, 0.01]]) {
    for (const rotation of [0, 17.3, 37, 45, 89.9, 137, 271.2]) {
        for (const reversed of [false, true]) {
            const points = rectangleFramePoints({ x: 12.34525, y: -7.89025, width, height, rotation, reversed })
                .map(pcbPosition);
            const fitted = rectangleFromRoundedPoints(points);
            assert.ok(fitted, `Expected a rounded rectangle: ${JSON.stringify({ width, height, rotation, reversed, points })}`);
            assert.deepEqual(fitted.map(pcbPosition), points, 'Fitted corners round back to the original points');
            validateRectanglePoints(fitted);
        }
    }
}
assert.ok(rectangleFromRoundedPoints([
    { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.101, y: 0.1 }, { x: 0.001, y: 0.1 },
]), 'A small skew can be indistinguishable from rounding');
const small = [{ x: -0.247, y: 0.295 }, { x: -0.247, y: 0.296 },
    { x: -0.247, y: 0.297 }, { x: -0.248, y: 0.296 }];
assert.deepEqual(rectangleFromRoundedPoints(small)?.map(pcbPosition), small,
    'A tiny rounded rectangle may have three collinear corners');
assert.equal(rectangleFromRoundedPoints([
    { x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.104, y: 0.1 }, { x: 0.004, y: 0.1 },
]), null, 'A skew beyond rounding cannot be a rounded rectangle');
assert.equal(rectangleFromRoundedPoints([
    { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 0 },
]), null, 'A self-crossing polygon is not a rectangle');
console.log('PASS fitting rounded rectangles across orientations, sizes and winding');
