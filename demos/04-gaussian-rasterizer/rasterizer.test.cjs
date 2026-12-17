const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Rasterizer = require('./rasterizer');
const source = ['../01-beyond-triangles/src/scene.js', 'scene.js']
  .map(file => fs.readFileSync(path.join(__dirname, file), 'utf8')).join('\n');
const LabScene = vm.runInNewContext(source + '\nLabScene', { Rasterizer });
const fixture = () => LabScene.fixture([[0, 0], [0, 0], [0, 0]]);

test('the boundary scene produces the seven references shown in the article', () => {
  const frame = Rasterizer.prepare(fixture(), Rasterizer.tileGrid(64, 48, 16), {}, true);
  assert.deepEqual([...frame.counts], [4, 1, 2]);
  assert.deepEqual([...frame.offsets], [0, 4, 5, 7]);
  assert.deepEqual([...frame.ranges.slice(10, 12)], [3, 6]);
  assert.deepEqual([frame.sorted[11], frame.sorted[14], frame.sorted[17]], [1, 0, 2]);
  assert.deepEqual([...frame.ranges.slice(4, 6)], [0, 0]);
  assert.deepEqual([...frame.passes[0].entries].filter((_, index) => index % 3 === 0), [0, 1, 4, 5, 5, 5, 6]);
  assert.ok(frame.passes.at(-1).entries.every((value, i) => value === frame.sorted[i]));
});

test('exclusive scan handles zero overlap and rejects excessive allocation', () => {
  assert.deepEqual([...Rasterizer.scan([2, 3, 0, 1, 4])], [0, 2, 5, 5, 6, 10]);
  assert.deepEqual([...Rasterizer.scan([0, 0])], [0, 0, 0]);
  assert.throws(() => Rasterizer.scan([3, 6], 8), RangeError);
});

test('radix handles the high tile word, unsigned depth and stable ties', () => {
  const rows = [
    [256, 32, 0], [8, 0x80200000, 1], [8, 0x40200000, 2], [2, 40, 3], [8, 0x40200000, 4], [256, 1, 5]
  ];
  const sorted = Rasterizer.radixSort(Uint32Array.from(rows.flat()), 257);
  assert.deepEqual([...sorted], rows.toSorted(([a, b], [c, d]) => a - c || b - d).flat());
});

test('CPU paths match at partial tiles and with early termination', () => {
  const box = { x: 34, y: 25, z: 1.2, major: 7, minor: 2.5, angle: 0.6, color: [240, 122, 27] };
  const g = Array.from({ length: 70 }, (_, i) =>
    Rasterizer.splat({ ...box, z: box.z + i * 0.02, color: [240, 122, i] }, 0.5, 37, 29));
  g.push(null);
  for (const size of [8, 16, 32, 64]) {
    const grid = Rasterizer.tileGrid(37, 29, size);
    const frame = Rasterizer.prepare(g, grid);
    for (const cutoff of [0, 0.1]) {
      const tile = Rasterizer.finish(Rasterizer.renderTiles(frame, cutoff));
      const aabb = Rasterizer.finish(Rasterizer.renderBounds(g, grid, cutoff));
      assert.deepEqual(tile.pixels, aabb.pixels);
      assert.equal(tile.blends, aabb.blends);
      assert.ok(tile.visits <= Rasterizer.loads(frame).upper);
    }
  }
});

test('empty frames and exact tile boundaries do not create extra candidates', () => {
  const grid = Rasterizer.tileGrid(35, 25, 16);
  const boxes = Rasterizer.countTiles([{ box: [0, 0, 16, 16] }, { box: [32, 16, 35, 25] }, null], 16);
  assert.deepEqual([...boxes.counts], [1, 1, 0]);
  const frame = Rasterizer.prepare([], grid);
  assert.ok(frame.ranges.every(n => n === 0));
  assert.equal(Rasterizer.loads(frame).empty, grid.length);
  assert.deepEqual([...Rasterizer.finish(Rasterizer.renderTiles(frame, 0)).pixels.slice(-4)], [13, 19, 27, 255]);
});

test('pixel inspector reproduces the rendered pixel color', () => {
  const grid = Rasterizer.tileGrid(64, 48, 16);
  const frame = Rasterizer.prepare(fixture(), grid);
  const x = 21, y = 20;
  const tile = Math.floor(y / 16) * grid.cols + Math.floor(x / 16);
  const at = 4 * (y * grid.width + x);
  for (const cutoff of [0, 0.6]) {
    const { pixels } = Rasterizer.finish(Rasterizer.renderTiles(frame, cutoff));
    const trace = Rasterizer.inspect(frame, x, y, cutoff, frame.ranges[2 * tile], frame.ranges[2 * tile + 1]);
    assert.deepEqual(trace.rgb, [...pixels.slice(at, at + 3)]);
  }
});
