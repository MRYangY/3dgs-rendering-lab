const Rasterizer = (() => {
  'use strict';

  const background = [13, 19, 27];
  const maxReferences = 2_000_000;
  const stride = 12;
  const depthFloat = new Float32Array(1);
  const depthWord = new Uint32Array(depthFloat.buffer);

  function splat(projected, opacity, width, height) {
    if (!projected) return null;
    const { x, y, major, minor, angle, color } = projected;
    const depth = Math.fround(projected.z);
    if (![x, y, major, minor, angle, depth].every(Number.isFinite) ||
        depth <= 0 || minor <= 0 || major <= 0) return null;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const dx = 3 * Math.hypot(major * cosine, minor * sine);
    const dy = 3 * Math.hypot(major * sine, minor * cosine);
    const clip = (cx, cy) => [
      Math.max(0, Math.floor(x - cx)), Math.max(0, Math.floor(y - cy)),
      Math.min(width, Math.ceil(x + cx)), Math.min(height, Math.ceil(y + cy))
    ];
    const box = clip(dx, dy);
    if (box[0] >= box[2] || box[1] >= box[3]) return null;
    const inverseMajor = 1 / major ** 2, inverseMinor = 1 / minor ** 2;
    const conic = [
      cosine ** 2 * inverseMajor + sine ** 2 * inverseMinor,
      cosine * sine * (inverseMajor - inverseMinor),
      sine ** 2 * inverseMajor + cosine ** 2 * inverseMinor
    ].map(Math.fround);
    if (!conic.every(Number.isFinite)) return null;
    depthFloat[0] = depth;
    return {
      x: Math.fround(x), y: Math.fround(y), depth, depthBits: depthWord[0], major, minor,
      angle, color, opacity: Math.fround(opacity), conic, box, baselineBox: clip(3 * major, 3 * major)
    };
  }

  function tileGrid(width, height, size) {
    const cols = Math.ceil(width / size), rows = Math.ceil(height / size);
    return { width, height, size, cols, rows, length: cols * rows };
  }

  function overlaps(splat, size) {
    if (!splat) return null;
    const [x0, y0, x1, y1] = splat.box;
    return [Math.floor(x0 / size), Math.floor(y0 / size),
      Math.floor((x1 - 1) / size) + 1, Math.floor((y1 - 1) / size) + 1];
  }

  function countTiles(gaussians, size) {
    const boxes = gaussians.map(splat => overlaps(splat, size));
    const counts = Uint32Array.from(boxes, box => box ? (box[2] - box[0]) * (box[3] - box[1]) : 0);
    return { counts, boxes };
  }

  function scan(counts, limit = maxReferences) {
    const offsets = new Uint32Array(counts.length + 1);
    let total = 0;
    for (let i = 0; i < counts.length; i++) {
      total += counts[i];
      if (total > limit || total > 0xffffffff) throw new RangeError('tile reference budget');
      offsets[i + 1] = total;
    }
    return offsets;
  }

  function references(length, workspace, slot) {
    if (!workspace) return new Uint32Array(length * 3);
    if ((workspace[slot]?.length ?? 0) < length * 3 || !workspace[slot]) {
      workspace[slot] = new Uint32Array(length * 3);
    }
    return workspace[slot].subarray(0, length * 3);
  }

  function emit(gaussians, boxes, offsets, cols, workspace) {
    const result = references(offsets.at(-1), workspace, 'input');
    for (let id = 0; id < boxes.length; id++) {
      if (!boxes[id]) continue;
      const [x0, y0, x1, y1] = boxes[id];
      let write = offsets[id] * 3;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          result[write++] = y * cols + x;
          result[write++] = gaussians[id].depthBits;
          result[write++] = id;
        }
      }
    }
    return result;
  }

  function radixSort(input, tileCount, workspace, trace) {
    let source = input;
    let target = references(input.length / 3, workspace, 'scratch');
    const buckets = new Uint32Array(256);
    const offsets = new Uint32Array(256);
    const tilePasses = Math.ceil(Math.log2(tileCount) / 8);
    for (let pass = 0; pass < 4 + tilePasses; pass++) {
      const word = pass < 4 ? 1 : 0;
      const shift = (pass % 4) * 8;
      buckets.fill(0);
      for (let i = 0; i < source.length; i += 3) buckets[(source[i + word] >>> shift) & 255]++;
      let offset = 0;
      for (let bucket = 0; bucket < 256; bucket++) {
        offsets[bucket] = offset;
        offset += buckets[bucket];
      }
      for (let i = 0; i < source.length; i += 3) {
        const dest = offsets[(source[i + word] >>> shift) & 255]++ * 3;
        target[dest] = source[i];
        target[dest + 1] = source[i + 1];
        target[dest + 2] = source[i + 2];
      }
      trace?.({ word, shift, buckets: buckets.slice(), entries: target.slice() });
      [source, target] = [target, source];
    }
    return source;
  }

  function tileRanges(sorted, tileCount) {
    const result = new Uint32Array(tileCount * 2);
    for (let start = 0; start < sorted.length;) {
      const tile = sorted[start];
      let end = start + 3;
      while (end < sorted.length && sorted[end] === tile) end += 3;
      result[2 * tile] = start / 3;
      result[2 * tile + 1] = end / 3;
      start = end;
    }
    return result;
  }

  function prepare(gaussians, grid, workspace = {}, trace = false) {
    const start = performance.now();
    const { counts, boxes } = countTiles(gaussians, grid.size);
    const offsets = scan(counts);
    const input = emit(gaussians, boxes, offsets, grid.cols, workspace);
    const passes = trace ? [{ entries: input.slice() }] : [];
    const bin = performance.now();
    const sorted = radixSort(input, grid.length, workspace, trace ? pass => passes.push(pass) : null);
    const sort = performance.now();
    const ranges = tileRanges(sorted, grid.length);
    const range = performance.now();
    const referenceCount = offsets.at(-1);
    return {
      gaussians, grid, counts, boxes, offsets, sorted, passes, ranges, referenceCount,
      bufferBytes: workspace.input.byteLength + workspace.scratch.byteLength,
      ms: { bin: bin - start, sort: sort - bin, ranges: range - sort }
    };
  }

  function alphaAt(g, x, y) {
    const dx = x + 0.5 - g.x, dy = y + 0.5 - g.y;
    const [a, b, c] = g.conic;
    const q = a * dx * dx + 2 * b * dx * dy + c * dy * dy;
    return q <= 9 ? g.opacity * Math.exp(-0.5 * Math.max(0, q)) : 0;
  }

  function writePixel(output, index, r, g, b, t) {
    output[index] = Math.round(r + t * background[0]);
    output[index + 1] = Math.round(g + t * background[1]);
    output[index + 2] = Math.round(b + t * background[2]);
    output[index + 3] = 255;
  }

  function* renderTiles(frame, cutoff, track = true) {
    const { grid, ranges, sorted, gaussians } = frame;
    const { width, height, size, cols } = grid;
    const pixels = new Uint8ClampedArray(width * height * 4);
    let visits = 0, blends = 0;
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y / size) * cols;
      for (let x = 0; x < width; x++) {
        const tile = row + Math.floor(x / size);
        let r = 0, g = 0, b = 0, t = 1;
        for (let i = ranges[tile * 2] * 3 + 2, end = ranges[tile * 2 + 1] * 3; i < end && t >= cutoff; i += 3) {
          const splat = gaussians[sorted[i]];
          if (track) visits++;
          const alpha = alphaAt(splat, x, y);
          if (!alpha) continue;
          const weight = t * alpha;
          r += weight * splat.color[0];
          g += weight * splat.color[1];
          b += weight * splat.color[2];
          t *= 1 - alpha;
          if (track) blends++;
        }
        writePixel(pixels, (y * width + x) * 4, r, g, b, t);
      }
      if (y % 8 === 7) yield;
    }
    return { pixels, visits, blends };
  }

  function* renderBounds(gaussians, grid, cutoff, track = true) {
    const { width, height } = grid;
    const accum = new Float64Array(width * height * 4);
    const ids = gaussians.flatMap((g, id) => g ? [id] : []);
    ids.sort((a, b) => gaussians[a].depth - gaussians[b].depth || a - b);
    for (let i = 3; i < accum.length; i += 4) accum[i] = 1;
    let visits = 0, blends = 0;
    for (const [index, id] of ids.entries()) {
      const g = gaussians[id];
      const [x0, y0, x1, y1] = g.baselineBox;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4, t = accum[i + 3];
          if (track) visits++;
          if (t < cutoff) continue;
          const alpha = alphaAt(g, x, y);
          if (!alpha) continue;
          const weight = t * alpha;
          accum[i] += weight * g.color[0];
          accum[i + 1] += weight * g.color[1];
          accum[i + 2] += weight * g.color[2];
          accum[i + 3] = t * (1 - alpha);
          if (track) blends++;
        }
      }
      if (index % 32 === 31) yield;
    }
    const pixels = new Uint8ClampedArray(accum.length);
    for (let i = 0; i < accum.length; i += 4) writePixel(pixels, i, accum[i], accum[i + 1], accum[i + 2], accum[i + 3]);
    return { pixels, visits, blends };
  }

  function inspect(frame, x, y, cutoff, start, end) {
    let t = 1;
    const rgb = [0, 0, 0], rows = [];
    for (let i = start; i < end; i++) {
      const id = frame.sorted[3 * i + 2], g = frame.gaussians[id];
      const stopped = t < cutoff;
      const alpha = stopped ? 0 : alphaAt(g, x, y);
      const weight = t * alpha;
      for (let c = 0; c < 3; c++) rgb[c] += weight * g.color[c];
      t *= 1 - alpha;
      rows.push({ id, alpha, weight, t, stopped });
    }
    return { rows, t, rgb: rgb.map((v, c) => Math.round(v + t * background[c])) };
  }

  function loads(frame) {
    const { grid, ranges } = frame;
    const values = new Uint32Array(grid.length);
    let peak = 0, empty = 0, upper = 0, visible = 0;
    for (const g of frame.gaussians) if (g) visible++;
    for (let tile = 0; tile < grid.length; tile++) {
      const load = ranges[2 * tile + 1] - ranges[2 * tile];
      values[tile] = load;
      peak = Math.max(peak, load);
      if (!load) empty++;
      const width = Math.min(grid.size, grid.width - (tile % grid.cols) * grid.size);
      const height = Math.min(grid.size, grid.height - Math.floor(tile / grid.cols) * grid.size);
      upper += width * height * load;
    }
    const ordered = values.slice().sort();
    return { values, peak, empty, upper, visible, mean: frame.referenceCount / grid.length,
      p95: ordered[Math.ceil(0.95 * grid.length) - 1] };
  }

  function finish(generator) {
    let step = generator.next();
    while (!step.done) step = generator.next();
    return step.value;
  }

  function pack(gaussians) {
    const packed = new Float32Array(gaussians.length * stride);
    gaussians.forEach((g, id) => {
      if (g) packed.set([g.x, g.y, g.conic[0], g.conic[1], g.conic[2], g.opacity, 0, 0, ...g.color], id * stride);
    });
    return packed;
  }

  return { background, splat, tileGrid, countTiles, scan, emit, radixSort, tileRanges, prepare, alphaAt,
    renderTiles, renderBounds, inspect, loads, finish, pack };
})();

if (typeof module !== 'undefined') module.exports = Rasterizer;
