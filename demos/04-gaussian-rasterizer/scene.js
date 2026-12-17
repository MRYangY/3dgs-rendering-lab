const LabScene = (() => {
  'use strict';

  const sharedSamples = createScene().samples;

  function fixture(offsets) {
    const shapes = [
      [20.5, 16.5, 2.4, 2.08, 2.08, 0, [255, 176, 71], 0.86],
      [23.5, 23.5, 1.3, 1.76, 1.71, 0.38, [87, 233, 199], 0.86],
      [34, 26, 3.1, 1.95, 1.58, -0.47, [137, 159, 255], 0.88]
    ];
    return shapes.map(([x, y, z, major, minor, angle, color, opacity], id) => {
      const [dx, dy] = offsets[id];
      const shape = { x: x + dx, y: y + dy,
        z, major, minor, angle, color };
      return Rasterizer.splat(shape, opacity, 64, 48);
    });
  }

  function makeSamples(count) {
    let seed = 0x5b10c7;
    function random() {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 0x100000000;
    }
    return Array.from({ length: count }, (_, i) => {
      const base = sharedSamples[Math.floor(i * sharedSamples.length / count)];
      return { ...base, position: base.position.map(v => v + (random() - 0.5) * 0.17) };
    });
  }

  function project(samples, grid, yaw, pitch, wide) {
    const camera = createCamera(yaw, pitch, 4.6, grid.width, grid.height);
    const scale = Math.min(1.25, 1.25 * Math.sqrt(512 / samples.length));
    return samples.map((sample, i) => Rasterizer.splat(
      projectGaussian(sample, camera, scale * (wide && i % 8 === 0 ? 4 : 1)),
      wide && i % 8 === 0 ? 0.46 : 0.72, grid.width, grid.height
    ));
  }

  return { fixture, makeSamples, project };
})();
