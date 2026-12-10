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

test('the torus, sphere bands, and sphere caps all have outward-facing triangles', () => {
  const { samples, triangles } = createScene();
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = triangles.slice(i, i + 3).map(index => samples[index]);
    const [ux, uy, uz] = b.position.map((value, axis) => value - a.position[axis]);
    const [vx, vy, vz] = c.position.map((value, axis) => value - a.position[axis]);
    const faceNormal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const facing = faceNormal.reduce((sum, value, axis) =>
      sum + value * (a.normal[axis] + b.normal[axis] + c.normal[axis]), 0);
    assert.ok(facing > 0, `triangle ${i / 3} should face outward`);
  }
});

test('the projected ellipse scales with depth and changes shape with camera orientation', () => {
  const sample = { position: [0, 0, 0], tangentU: [1, 0, 0], tangentV: [0, 1, 0],
    normal: [0, 0, 1], sigma: [0.2, 0.1, 0.05], color: [220, 130, 60] };
  const at = (yaw, distance) => projectGaussian(sample, createCamera(yaw, 0, distance, 400, 300, { focal: 240 }));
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

test('the camera centers an isolated Gaussian and scaling preserves the ellipse orientation', () => {
  const { samples, featured } = createScene();
  const sample = samples[featured];
  const camera = createCamera(0.8, 0.25, 3, 400, 300, { target: sample.position });
  const regular = projectGaussian(sample, camera);
  const scaled = projectGaussian(sample, camera, 1.5);
  assert.deepEqual([scaled.x, scaled.y], [200, 150]);
  assert.ok(Math.abs(scaled.major - regular.major * 1.5) < 1e-9);
  assert.ok(Math.abs(scaled.minor - regular.minor * 1.5) < 1e-9);
  assert.ok(Math.abs(scaled.angle - regular.angle) < 1e-9);
});
