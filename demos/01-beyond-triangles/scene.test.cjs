const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'src', 'scene.js'), 'utf8');
const { createScene, createCamera, projectGaussian, farToNear } = vm.runInNewContext(
  source + '\n({ createScene, createCamera, projectGaussian, farToNear })',
);

test('the mesh uses the same vertices as the point and Gaussian modes', () => {
  const { samples, triangles } = createScene();
  assert.ok(samples.length > 2);
  assert.equal(triangles.length % 3, 0);
  assert.equal(new Set(triangles).size, samples.length);
  assert.ok(triangles.every(index => Number.isInteger(index) && index >= 0 && index < samples.length));
});

test('the projected ellipse scales with depth and changes shape with camera orientation', () => {
  const sample = { position: [0, 0, 0], tangentU: [1, 0, 0], tangentV: [0, 1, 0],
    normal: [0, 0, 1], sigma: [0.2, 0.1, 0.05], color: [220, 130, 60] };
  const at = (yaw, distance) => projectGaussian(sample, createCamera(yaw, 0, distance, 400, 300, 240));
  const front = at(0, 4);
  assert.deepEqual([front.x, front.y, front.z], [200, 150, 4]);
  assert.ok(Math.abs(front.major - 12) < 1e-9);
  assert.ok(Math.abs(front.minor - 6) < 1e-9);
  assert.ok(Math.abs(at(0, 2).major - 2 * front.major) < 1e-9);
  assert.ok(Math.abs(at(Math.PI / 2, 4).major - 6) < 1e-9);
  assert.ok(Math.abs(at(Math.PI / 2, 4).minor - 3) < 1e-9);
  assert.equal(at(0, 0.1), null);
  assert.deepEqual([front, at(0, 7), at(0, 2)].sort(farToNear).map(splat => splat.z), [7, 4, 2]);
});
