(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const cpuCanvas = $('cpu-canvas'), gpuCanvas = $('gpu-canvas'), overlay = $('overlay');
  const view = overlay.getContext('2d'), cpu = cpuCanvas.getContext('2d');
  const workspaces = [{}, {}];
  const stages = ['project', 'bin', 'scan', 'duplicate', 'sort', 'ranges', 'blend', 'compare', 'baseline', 'stress'];
  const state = {
    step: 'bin', language: 0, scene: 'boundary', size: 16, backend: 'tiles', count: 256,
    gaussian: 0, x: 21, y: 20, pass: 0, batch: 0, cutoff: 0, layout: 'web',
    offsets: [[0, 0], [0, 0], [0, 0]], yaw: 0.35, pitch: 0.47
  };
  let gpu, sampleCache, version = 0, request = 0, frame, result, difference, comparison, benchmark;
  let working = '', dragging;

  const t = key => LabLocale[key][state.language];
  const fmt = (number, digits = 0) => new Intl.NumberFormat(state.language ? 'zh-CN' : 'en', {
    maximumFractionDigits: digits
  }).format(number);
  const hex = n => n.toString(16).toUpperCase().padStart(8, '0');
  const escapeHtml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const interval = (start, end) => '[' + start + ', ' + end + ')';
  const idLabel = id => state.scene === 'boundary' ? 'ABC'[id] : 'G' + id;
  const later = () => new Promise(resolve => setTimeout(resolve, 0));
  const ms = value => value == null ? '—' : value.toFixed(2) + ' ms';
  const bytes = value => value < 1024 ? fmt(value) + ' B' : fmt(value / 1024, 1) + ' KiB';
  const checkbox = id => $(id).checked;
  const currentCutoff = () => state.cutoff;
  const stageButton = step => step === 'baseline' || step === 'stress' ? 'compare' : step;

  function translate() {
    document.documentElement.lang = state.language ? 'zh-CN' : 'en';
    document.title = t('title') + ' · 3DGS Rendering Lab';
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.aria)));
    $('language').textContent = state.language ? 'English' : '简体中文';
    $('language').lang = state.language ? 'en' : 'zh-CN';
    refresh();
  }

  function syncControls() {
    $('scene').value = state.scene;
    $('tile-size').value = state.size;
    $('backend').value = state.backend;
    $('scale').value = state.count;
    $('gaussian').value = state.gaussian;
    $('gaussian-control').hidden = state.scene !== 'boundary';
    $('scale-control').hidden = state.scene === 'boundary';
    $('backend').options[2].disabled = !gpu || state.size > 32;
  }

  function status() {
    const key = working || (state.backend === 'gpu' ? 'gpuActive' :
      state.size === 64 ? 'gpuTileLimit' : location.protocol === 'file:' ? 'offline' : gpu ? 'gpuReady' : 'gpuOff');
    $('renderer-status').textContent = t(key);
  }

  function selectStage(step) {
    state.step = stages.includes(step) ? step : 'bin';
    state.pass = 0;
    state.batch = 0;
    if (state.step === 'baseline') state.backend = 'bounds';
    if (state.step === 'stress' && state.scene !== 'wide') setScene('wide');
    syncControls();
    refresh();
  }

  function setScene(scene) {
    state.scene = scene;
    state.offsets = [[0, 0], [0, 0], [0, 0]];
    state.yaw = 0.35;
    state.pitch = 0.47;
    state.x = scene === 'boundary' ? 21 : 320;
    state.y = scene === 'boundary' ? 20 : 180;
    state.gaussian = 0;
    state.pass = 0;
    state.batch = 0;
  }

  function queue() {
    version++;
    working = 'pending';
    difference = comparison = benchmark = undefined;
    if (!request) request = requestAnimationFrame(() => {
      request = 0;
      updateFrame(version);
    });
    status();
  }

  function makeFrame(config, buffer, trace) {
    const small = config.scene === 'boundary';
    const grid = Rasterizer.tileGrid(small ? 64 : 640, small ? 48 : 360, config.size);
    const start = performance.now();
    if (!small && sampleCache?.count !== config.count) {
      sampleCache = { count: config.count, samples: LabScene.makeSamples(config.count) };
    }
    const gaussians = small ? LabScene.fixture(config.offsets) :
      LabScene.project(sampleCache.samples, grid, config.yaw, config.pitch, config.scene === 'wide');
    const projection = performance.now() - start;
    const next = Rasterizer.prepare(gaussians, grid, buffer, trace);
    next.ms.projection = projection;
    next.scene = config.scene;
    return next;
  }

  async function inSlices(generator, token) {
    let elapsed = 0;
    while (token === version) {
      const start = performance.now();
      do {
        const step = generator.next();
        if (step.done) return { ...step.value, cpuMs: elapsed + performance.now() - start };
      } while (performance.now() - start < 10);
      elapsed += performance.now() - start;
      await later();
    }
    return null;
  }

  function showPixels(pixels, grid, showGpu) {
    gpuCanvas.hidden = !showGpu;
    cpuCanvas.hidden = showGpu;
    if (pixels) {
      cpuCanvas.width = grid.width;
      cpuCanvas.height = grid.height;
      cpu.putImageData(new ImageData(pixels, grid.width, grid.height), 0, 0);
    }
  }

  async function updateFrame(token) {
    try {
      const slot = (frame?.slot ?? 1) ^ 1;
      const next = makeFrame(state, workspaces[slot], state.scene === 'boundary');
      next.slot = slot;
      const { grid } = next;
      const cutoff = currentCutoff();
      let image;
      if (state.backend === 'gpu' && gpu) {
        const start = performance.now();
        const output = await gpu.draw(next, cutoff, { timestamp: true });
        if (token !== version) return;
        image = { computeMs: output.computeMs, submitMs: output.completed - start };
      } else {
        const render = state.backend === 'bounds' ? Rasterizer.renderBounds(next.gaussians, grid, cutoff) :
          Rasterizer.renderTiles(next, cutoff);
        image = await inSlices(render, token);
      }
      if (token !== version || !image) return;
      next.stats = Rasterizer.loads(next);
      if (state.backend === 'gpu') {
        // Counts use the same candidates and cutoff as the CPU-side pixel inspector.
        const diagnostic = await inSlices(Rasterizer.renderTiles(next, cutoff), token);
        if (token !== version || !diagnostic) return;
        image.visits = diagnostic.visits;
        image.blends = diagnostic.blends;
      }
      frame = next;
      result = image;
      const box = overlay.parentElement;
      box.style.aspectRatio = grid.width + ' / ' + grid.height;
      const rect = box.getBoundingClientRect();
      if (rect.width > 0) setOverlaySize(rect.width, rect.height);
      showPixels(result.pixels, grid, state.backend === 'gpu');
      working = '';
      refresh();
    } catch (error) {
      if (token !== version) return;
      if (state.backend === 'gpu') {
        console.warn(error);
        gpu = undefined;
        state.backend = 'tiles';
        syncControls();
        queue();
      } else {
        if (!(error instanceof RangeError)) console.error(error);
        working = 'heavy';
        status();
      }
    }
  }

  function setOverlaySize(width, height) {
    const density = Math.min(devicePixelRatio, 2);
    overlay.width = Math.max(1, Math.round(width * density));
    overlay.height = Math.max(1, Math.round(height * density));
  }

  function selectedTile() {
    const { size, cols, width, height } = frame.grid;
    const x = Math.min(state.x, width - 1), y = Math.min(state.y, height - 1);
    const tx = Math.floor(x / size), ty = Math.floor(y / size), id = ty * cols + tx;
    return { x, y, tx, ty, id, start: frame.ranges[id * 2], end: frame.ranges[id * 2 + 1] };
  }

  function selectedGaussian(tile) {
    if (state.scene === 'boundary') return state.gaussian;
    return tile.start < tile.end ? frame.sorted[tile.start * 3 + 2] : frame.gaussians.findIndex(Boolean);
  }

  function drawOverlay() {
    if (!frame || frame.scene !== state.scene) return;
    const { width, height, size, cols, rows } = frame.grid;
    const scaleX = overlay.width / width, scaleY = overlay.height / height;
    const tile = selectedTile();
    view.setTransform(1, 0, 0, 1, 0, 0);
    view.clearRect(0, 0, overlay.width, overlay.height);
    view.save();
    view.scale(scaleX, scaleY);
    const line = 1 / Math.min(scaleX, scaleY);

    if (checkbox('heat')) {
      for (let id = 0; id < frame.grid.length; id++) {
        const ratio = frame.stats.values[id] / Math.max(1, frame.stats.peak);
        if (!ratio) continue;
        view.fillStyle = 'rgba(255,139,76,' + (Math.sqrt(ratio) * 0.6) + ')';
        view.fillRect(id % cols * size, Math.floor(id / cols) * size, size, size);
      }
    }
    if (checkbox('grid')) {
      view.strokeStyle = '#a6c1dd45';
      view.lineWidth = line;
      view.beginPath();
      for (let x = size; x < width; x += size) { view.moveTo(x, 0); view.lineTo(x, height); }
      for (let y = size; y < height; y += size) { view.moveTo(0, y); view.lineTo(width, y); }
      view.stroke();
    }
    const id = selectedGaussian(tile);
    const g = frame.gaussians[id];
    const showingBounds = ['project', 'bin', 'scan', 'duplicate'].includes(state.step);
    if (g && showingBounds) {
      const [x0, y0, x1, y1] = g.box, [tx0, ty0, tx1, ty1] = frame.boxes[id];
      view.fillStyle = '#ffc47728';
      view.fillRect(tx0 * size, ty0 * size, (tx1 - tx0) * size, (ty1 - ty0) * size);
      view.lineWidth = line * 1.6;
      view.strokeStyle = '#ffc477';
      view.setLineDash([4 * line, 3 * line]);
      view.strokeRect(x0, y0, x1 - x0, y1 - y0);
      view.setLineDash([]);
      view.beginPath();
      view.ellipse(g.x, g.y, g.major * 3, g.minor * 3, g.angle, 0, 2 * Math.PI);
      view.stroke();
    }
    view.strokeStyle = '#83ebcb';
    view.lineWidth = line * 2;
    view.strokeRect(tile.tx * size + line, tile.ty * size + line,
      Math.min(size, width - tile.tx * size) - 2 * line, Math.min(size, height - tile.ty * size) - 2 * line);
    if (state.step === 'blend') {
      view.fillStyle = '#ffffff';
      const p = Math.max(0.54, 3 * line);
      view.fillRect(tile.x + 0.5 - p / 2, tile.y + 0.5 - p / 2, p, p);
      if (state.layout === 'web' && size <= 32) {
        view.strokeStyle = '#83ebcb';
        view.lineWidth = line * 1.2;
        for (let y = tile.ty * size + tile.y % 8; y < Math.min(height, (tile.ty + 1) * size); y += 8) {
          for (let x = tile.tx * size + tile.x % 8; x < Math.min(width, (tile.tx + 1) * size); x += 8) {
            if (x !== tile.x || y !== tile.y) view.strokeRect(x + 0.5 - p / 2, y + 0.5 - p / 2, p, p);
          }
        }
      }
    }
    view.restore();

    if (state.scene === 'boundary') {
      const unit = Math.max(1, overlay.width / overlay.clientWidth);
      view.font = 'bold ' + 11 * unit + 'px monospace';
      view.textBaseline = 'middle';
      if (checkbox('grid') && cols * rows < 65) {
        view.fillStyle = '#a6bcd5';
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) view.fillText(y * cols + x, x * size * scaleX + 5 * unit, y * size * scaleY + 9 * unit);
        }
      }
      if (showingBounds) frame.gaussians.forEach((shape, index) => {
        if (!shape) return;
        const x = shape.x * scaleX, y = shape.y * scaleY;
        view.fillStyle = '#0d131b';
        view.beginPath();
        view.arc(x, y, 8 * unit, 0, 2 * Math.PI);
        view.fill();
        view.fillStyle = index === id ? '#ffc477' : '#ebeff4';
        view.fillText(idLabel(index), x - 3.2 * unit, y + unit);
      });
    }
  }

  function table(headers, rows) {
    return '<div class="scroll"><table><thead><tr>' + headers.map(label => '<th scope="col">' + label + '</th>').join('') +
      '</tr></thead><tbody>' + rows.map(({ cells, mark }) =>
        '<tr' + (mark ? ' class="mark"' : '') + '>' + cells.map(cell => '<td>' + cell + '</td>').join('') + '</tr>'
      ).join('') + '</tbody></table></div>';
  }

  function lines(...content) {
    return content.map(line => '<p>' + line + '</p>').join('');
  }

  function button(id, label, action, disabled = false) {
    const el = document.createElement('button');
    el.type = 'button';
    el.id = id;
    el.textContent = t(label);
    el.disabled = disabled;
    el.addEventListener('click', action);
    $('step-actions').append(el);
  }

  function selectAction(id, label, entries, value, action) {
    const el = document.createElement('select');
    el.id = id;
    el.setAttribute('aria-label', t(label));
    for (const [key, text] of entries) el.add(new Option(text, key));
    el.value = value;
    el.addEventListener('change', () => action(el.value));
    $('step-actions').append(el);
  }

  function keyCells(entries, index) {
    const offset = index * 3;
    const gaussId = entries[offset + 2];
    return [index, entries[offset], fmt(frame.gaussians[gaussId].depth, 3),
      hex(entries[offset]) + ' │ ' + hex(entries[offset + 1]), idLabel(gaussId)];
  }

  function showKeys(entries, start, end, tile, cap = 160) {
    const rows = [];
    for (let i = start; i < Math.min(end, start + cap); i++) {
      rows.push({ cells: keyCells(entries, i), mark: entries[3 * i] === tile.id });
    }
    if (!rows.length) return lines(t('none'));
    const content = table([t('index'), t('tile'), t('depth'), t('key'), t('id')], rows);
    return content + (rows.length < end - start ? lines(fmt(rows.length) + ' / ' + fmt(end - start)) : '');
  }

  function inspectProjection(id) {
    const g = frame.gaussians[id];
    if (!g) return lines(t('clipped'));
    return lines(idLabel(id), t('center') + ' (' + fmt(g.x, 3) + ', ' + fmt(g.y, 3) + ')',
      t('depth') + ' ' + fmt(g.depth, 4), t('conic') + ' (' + g.conic.map(n => fmt(n, 5)).join(', ') + ')',
      t('boundsLabel') + ' ' + interval(g.box[0], g.box[2]) + ' × ' + interval(g.box[1], g.box[3]));
  }

  function inspectScan(id) {
    const ids = frame.gaussians.length <= 20 ? frame.gaussians.map((_, index) => index) : [id].filter(index => index >= 0);
    return lines(t('total') + ' <strong class="big">' + fmt(frame.referenceCount) + '</strong>') +
      table([t('gaussian'), t('count'), t('write')], ids.map(i =>
        ({ cells: [idLabel(i), frame.counts[i], interval(frame.offsets[i], frame.offsets[i + 1])], mark: i === id })
      ));
  }

  function inspectBin(id, tile) {
    if (!frame.boxes[id]) return lines(t('noRange'));
    const [x0, y0, x1, y1] = frame.boxes[id], covered = [];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1 && covered.length < 24; x++) covered.push(y * frame.grid.cols + x);
      if (covered.length >= 24) break;
    }
    const count = frame.counts[id];
    return lines(idLabel(id) + ' <strong class="big">' + count + '</strong> ' + t('refs'),
      '<span class="tile-list">' + t('tile') + ' ' + covered.join(', ') + (count > covered.length ? '…' : '') + '</span>',
      t('tile') + ' ' + tile.id + ' · ' + (tile.end - tile.start) + ' ' + t('refs'));
  }

  function inspectEmit(id, tile) {
    if (id < 0 || !frame.counts[id]) return lines(t('noRange'));
    const start = frame.offsets[id], end = frame.offsets[id + 1], rect = frame.boxes[id], rows = [];
    const columns = rect[2] - rect[0];
    for (let i = start; i < Math.min(end, start + 50); i++) {
      const offset = i - start;
      const tileId = (rect[1] + Math.floor(offset / columns)) * frame.grid.cols + rect[0] + offset % columns;
      rows.push({ cells: [i, tileId, idLabel(id)], mark: tileId === tile.id });
    }
    return lines(t('write') + ' ' + interval(start, end)) +
      table([t('index'), t('tile'), t('id')], rows) +
      (rows.length < end - start ? lines(fmt(rows.length) + ' / ' + fmt(end - start)) : '');
  }

  function inspectSort(tile) {
    if (!frame.passes.length) {
      return lines(t('largeSort')) + showKeys(frame.sorted, tile.start, tile.end, tile);
    }
    const last = frame.passes.length - 1;
    state.pass = Math.min(state.pass, last);
    const pass = frame.passes[state.pass];
    button('previous-pass', 'prev', () => { state.pass--; refresh('previous-pass'); }, state.pass === 0);
    button('next-pass', 'next', () => { state.pass++; refresh('next-pass'); }, state.pass === last);
    button('final-pass', 'sorted', () => { state.pass = last; refresh('previous-pass'); }, state.pass === last);
    const activeBuckets = pass.buckets ? [...pass.buckets.entries()].filter(([, n]) => n).map(([k, n]) =>
      k.toString(16).toUpperCase().padStart(2, '0') + ' × ' + n).join(' · ') : '';
    const label = state.pass ? state.pass + ' / ' + last + ' · ' + t(pass.word ? 'depth' : 'tile') +
      ' · ' + t('byte') + ' ' + pass.shift / 8 : t('before');
    return lines(label, pass.buckets ? t('buckets') + ' · ' + activeBuckets : t('refs') + ' ' + frame.referenceCount) +
      showKeys(pass.entries, 0, frame.referenceCount, tile);
  }

  function inspectBlend(tile) {
    const { size } = frame.grid;
    const cuda = state.layout === 'cuda', batchSize = cuda ? 256 : 64;
    const batches = Math.ceil((tile.end - tile.start) / batchSize);
    state.batch = Math.min(state.batch, Math.max(0, batches - 1));
    selectAction('layout', 'backend', [['web', t('webLayout')], ['cuda', t('cudaLayout')]], state.layout, value => {
      state.layout = value; state.batch = 0; refresh('layout');
    });
    selectAction('cutoff', 'cutoff', [[0, t('cutoff') + ' · ' + t('off')], [0.01, 'T < 0.01'], [0.1, 'T < 0.10']],
      state.cutoff, value => { state.cutoff = Number(value); queue(); });
    if (batches > 1) {
      selectAction('batch', 'batch', Array.from({ length: batches }, (_, i) => [i, t('batch') + ' ' + (i + 1)]),
        state.batch, value => { state.batch = Number(value); refresh('batch'); });
    }
    const lane = cuda ? (size === 16 ? (tile.x % 16) + 16 * (tile.y % 16) : '—') :
      (size <= 32 ? (tile.x % 8) + 8 * (tile.y % 8) : '—');
    const traced = Rasterizer.inspect(frame, tile.x, tile.y, currentCutoff(), tile.start, tile.end);
    const rows = traced.rows.slice(state.batch * batchSize, (state.batch + 1) * batchSize);
    return lines(t('result') + ' <strong class="big">' + traced.rgb.join(' · ') + '</strong>',
      '(' + tile.x + ', ' + tile.y + ') · ' + t('lane') + ' ' + lane + ' · ' + t('batch') + ' ' +
      (batches ? state.batch + 1 : 0) + ' / ' + batches,
      '<span class="note">' + t(cuda ? 'cudaBatchNote' : 'webBatchNote') + ' ' + t('cpuTrace') + '</span>') +
      (rows.length ? table([t('id'), 'α', 'T', t('blend')], rows.map(row => ({
        cells: [idLabel(row.id), fmt(row.alpha, 4), fmt(row.t, 4),
          t(row.stopped ? 'stopped' : row.alpha ? 'blended' : 'rejected')], mark: Boolean(row.alpha)
      }))) : lines(t('none')));
  }

  function inspectCompare() {
    button('tile-comparison', 'runCompare', compareTiles, working !== '');
    button('measure', 'measure', measure, working !== '');
    button('difference', difference ? 'hideDifference' : 'difference', compareImage, working !== '');
    const output = [];
    if (benchmark) {
      output.push(lines(t('median') + ' · ' + t('endToEnd') + ' ' + ms(benchmark.total) +
        (state.backend === 'gpu' ? ' · ' + t('compute') + ' ' + ms(benchmark.compute) : ''),
        t('environment') + ' · ' + escapeHtml(benchmark.device)));
    }
    if (difference) output.push(lines(t('maxDiff') + ' <strong class="big">' + difference.max + '</strong>'));
    if (comparison) {
      output.push(table([t('tileSize'), t('refs'), t('tilesEmpty'), t('load')],
        comparison.map(row => ({ cells: row.slice(0, 4), mark: Number(row[0]) === state.size }))));
      output.push(table([t('tileSize'), t('visits'), t('blends'), t('sortMemory'), t('sortMs')],
        comparison.map(row => ({ cells: [row[0], ...row.slice(4)], mark: Number(row[0]) === state.size }))));
    }
    if (!output.length) output.push(lines(t('theoretical'), '1080p · 8 / 16 / 32 / 64', '32,400 / 8,160 / 2,040 / 510 ' + t('tile')));
    return output.join('');
  }

  function detail(tile) {
    const focus = document.activeElement?.id;
    $('step-actions').replaceChildren();
    const id = selectedGaussian(tile);
    let html;
    switch (state.step) {
      case 'project': html = inspectProjection(id); break;
      case 'bin': html = inspectBin(id, tile); break;
      case 'scan': html = inspectScan(id); break;
      case 'duplicate': html = inspectEmit(id, tile); break;
      case 'sort': html = inspectSort(tile); break;
      case 'ranges': html = lines(t('range') + ' <strong class="big">' + interval(tile.start, tile.end) +
        '</strong> · ' + (tile.end - tile.start) + ' ' + t('refs')) + showKeys(frame.sorted, tile.start, tile.end, tile); break;
      case 'blend': html = inspectBlend(tile); break;
      default: html = inspectCompare();
    }
    $('detail').classList.toggle('compare-data', comparison != null && stageButton(state.step) === 'compare');
    $('detail').innerHTML = html;
    if (focus && $('step-actions').contains($(focus)) && !$(focus).disabled) $(focus).focus();
  }

  function refresh(focus) {
    syncControls();
    status();
    document.querySelectorAll('[data-step]').forEach(el => {
      if (el.dataset.step === stageButton(state.step)) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    $('step-title').textContent = t(state.step);
    $('step-description').textContent = t(state.step + 'Description') +
      (state.scene !== 'boundary' && state.step === 'bin' ? ' ' + t('orbit') : '');
    if (!frame || frame.scene !== state.scene) return;
    const tile = selectedTile(), { grid, stats, referenceCount } = frame;
    $('resolution').textContent = grid.width + ' × ' + grid.height + ' px';
    $('selection').textContent = t('tile') + ' ' + tile.id + ' (' + tile.tx + ', ' + tile.ty + ')';
    $('metrics').innerHTML = [
      ['visible', fmt(stats.visible) + ' / ' + fmt(frame.gaussians.length)],
      ['refs', fmt(referenceCount)], ['ratio', stats.visible ? fmt(referenceCount / stats.visible, 2) + '×' : '—'],
      ['tilesEmpty', fmt(grid.length) + ' / ' + fmt(stats.empty)],
      ['load', [fmt(stats.mean, 2), fmt(stats.p95), fmt(stats.peak)].join(' / ')],
      ['ceiling', fmt(stats.upper)], ['visits', fmt(result.visits ?? 0)], ['blends', fmt(result.blends ?? 0)],
      ['sortMemory', bytes(referenceCount * 12) + ' / ' + bytes(frame.bufferBytes)]
    ].map(([label, value]) => '<div><dt>' + t(label) + '</dt><dd>' + value + '</dd></div>').join('');
    const time = frame.ms;
    const times = state.backend === 'bounds' ? [[t('projectMs'), time.projection], [t('baselineMs'), result.cpuMs]] : [
      [t('projectMs'), time.projection], [t('binMs'), time.bin], [t('sortMs'), time.sort],
      [t('rangesMs'), time.ranges], [state.backend === 'gpu' ? t('compute') : t('blendMs'), result.computeMs ?? result.cpuMs]
    ];
    $('timing').textContent = times.map(([label, duration]) => label + ' ' + ms(duration)).join(' · ');
    detail(tile);
    drawOverlay();
    if (focus && $(focus) && !$(focus).disabled) $(focus).focus();
  }

  function startTask() {
    working = 'measuring';
    refresh();
    return version;
  }

  async function compareTiles() {
    const token = startTask();
    const config = { ...state };
    const rows = [];
    try {
      for (const size of [8, 16, 32, 64]) {
        await later();
        if (token !== version) return;
        const candidate = makeFrame({ ...config, size }, {});
        const stats = Rasterizer.loads(candidate);
        const output = await inSlices(Rasterizer.renderTiles(candidate, config.cutoff), token);
        if (!output) return;
        rows.push([size, fmt(candidate.referenceCount), fmt(candidate.grid.length) + ' / ' + fmt(stats.empty),
          [fmt(stats.mean, 1), fmt(stats.p95), fmt(stats.peak)].join(' / '), fmt(output.visits), fmt(output.blends),
          bytes(candidate.referenceCount * 12) + ' / ' + bytes(candidate.bufferBytes), ms(candidate.ms.sort)]);
      }
      comparison = rows;
    } catch (error) {
      console.warn(error);
      if (token === version) { working = 'heavy'; refresh(); }
      return;
    }
    if (token === version) { working = ''; refresh('tile-comparison'); }
  }

  async function compareImage() {
    if (difference) {
      difference = undefined;
      if (!result.pixels) showPixels(undefined, frame.grid, true);
      else showPixels(result.pixels, frame.grid, false);
      refresh('difference');
      return;
    }
    const token = startTask();
    const checked = frame, cutoff = currentCutoff(), backend = state.backend;
    try {
      const reference = await inSlices(Rasterizer.renderBounds(checked.gaussians, checked.grid, cutoff, false), token);
      if (!reference) return;
      const output = backend === 'gpu' ? await gpu.draw(checked, cutoff, { pixels: true, present: false }) :
        backend === 'bounds' ? await inSlices(Rasterizer.renderTiles(checked, cutoff, false), token) : result;
      if (!output || token !== version) return;
      const pixels = new Uint8ClampedArray(reference.pixels.length);
      let max = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const delta = Math.max(...[0, 1, 2].map(k => Math.abs(reference.pixels[i + k] - output.pixels[i + k])));
        max = Math.max(max, delta);
        pixels[i] = delta ? Math.min(255, 48 + 24 * delta) : 13;
        pixels[i + 1] = delta ? 19 : 28;
        pixels[i + 2] = delta ? 62 : 35;
        pixels[i + 3] = 255;
      }
      difference = { max };
      showPixels(pixels, checked.grid, false);
    } catch (error) {
      console.warn(error);
      if (token === version) { working = 'heavy'; refresh(); }
      return;
    }
    if (token === version) { working = ''; refresh('difference'); }
  }

  async function measure() {
    const token = startTask(), config = { ...state };
    const totals = [], compute = [], sortingWorkspace = {};
    try {
      for (let i = 0; i < 18; i++) {
        await later();
        if (token !== version) return;
        const start = performance.now();
        let timing, total;
        if (config.backend === 'bounds') {
          const grid = frame.grid;
          const source = config.scene === 'boundary' ? LabScene.fixture(config.offsets) :
            LabScene.project(sampleCache.samples, grid, config.yaw, config.pitch, config.scene === 'wide');
          Rasterizer.finish(Rasterizer.renderBounds(source, grid, config.cutoff, false));
          total = performance.now() - start;
        } else {
          const candidate = makeFrame(config, sortingWorkspace);
          if (config.backend === 'gpu') timing = await gpu.draw(candidate, config.cutoff, { timestamp: true });
          else Rasterizer.finish(Rasterizer.renderTiles(candidate, config.cutoff, false));
          total = (timing?.completed ?? performance.now()) - start;
        }
        if (i >= 3) {
          totals.push(total);
          if (timing?.computeMs != null) compute.push(timing.computeMs);
        }
      }
      if (token !== version) return;
      const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
      const device = (config.backend === 'gpu' && gpu?.name ? gpu.name + ' · ' : '') +
        (navigator.userAgent.split(' ').filter(part => /^(Edg|Chrome|Firefox|Version)/.test(part)).at(-1) || 'Browser');
      benchmark = { total: median(totals), compute: median(compute), device };
    } catch (error) {
      console.warn(error);
      if (token === version) { working = 'heavy'; refresh(); }
      return;
    }
    if (token === version) { working = ''; refresh('measure'); }
  }

  function point(event) {
    const rect = overlay.getBoundingClientRect(), { width, height } = frame.grid;
    return [
      Math.max(0, Math.min(width - 1, (event.clientX - rect.left) * width / rect.width)),
      Math.max(0, Math.min(height - 1, (event.clientY - rect.top) * height / rect.height))
    ];
  }

  overlay.addEventListener('pointerdown', event => {
    if (!frame || frame.scene !== state.scene || !event.isPrimary) return;
    const [x, y] = point(event);
    const canDrag = state.scene === 'boundary' && ['project', 'bin', 'scan', 'duplicate'].includes(state.step);
    const id = canDrag ? frame.gaussians.findIndex(g => g && Math.hypot(x - g.x, y - g.y) <= 3) : -1;
    const offset = id === -1 ? [0, 0] : state.offsets[id];
    if (id !== -1) state.gaussian = id;
    dragging = { id, x, y, offset, yaw: state.yaw, pitch: state.pitch, moved: false };
    overlay.setPointerCapture(event.pointerId);
    [state.x, state.y] = [Math.floor(x), Math.floor(y)];
    state.batch = 0;
    refresh();
  });
  overlay.addEventListener('pointermove', event => {
    if (!dragging || !event.isPrimary) return;
    const [x, y] = point(event), dx = x - dragging.x, dy = y - dragging.y;
    if (!dragging.moved && Math.hypot(dx, dy) < 0.45) return;
    dragging.moved = true;
    if (dragging.id !== -1) {
      state.offsets[dragging.id] = [dragging.offset[0] + dx, dragging.offset[1] + dy];
      queue();
    } else if (state.scene !== 'boundary') {
      state.yaw = dragging.yaw + dx * 0.012;
      state.pitch = Math.max(-1.5, Math.min(1.5, dragging.pitch + dy * 0.012));
      queue();
    }
  });
  overlay.addEventListener('lostpointercapture', () => { dragging = undefined; });
  overlay.addEventListener('keydown', event => {
    const deltas = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] };
    if (!frame || !deltas[event.key]) return;
    event.preventDefault();
    const [dx, dy] = deltas[event.key], { width, height, size } = frame.grid;
    const increment = event.shiftKey ? size : 1;
    state.x = Math.max(0, Math.min(width - 1, state.x + dx * increment));
    state.y = Math.max(0, Math.min(height - 1, state.y + dy * increment));
    refresh();
  });

  document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => {
    if (location.hash !== '#' + button.dataset.step) location.hash = button.dataset.step;
  }));
  window.addEventListener('hashchange', () => {
    const previous = state.scene + state.backend, wasWorking = working !== '';
    selectStage(location.hash.slice(1));
    if (previous !== state.scene + state.backend || wasWorking) queue();
  });
  $('language').addEventListener('click', () => { state.language = 1 - state.language; translate(); });
  $('gaussian').addEventListener('change', () => { state.gaussian = Number($('gaussian').value); refresh(); });
  $('scene').addEventListener('change', () => { setScene($('scene').value); queue(); syncControls(); });
  $('tile-size').addEventListener('change', () => {
    state.size = Number($('tile-size').value);
    if (state.size > 32 && state.backend === 'gpu') state.backend = 'tiles';
    state.pass = state.batch = 0;
    queue();
    syncControls();
  });
  $('scale').addEventListener('change', () => { state.count = Number($('scale').value); queue(); });
  $('backend').addEventListener('change', () => { state.backend = $('backend').value; queue(); });
  $('grid').addEventListener('change', drawOverlay);
  $('heat').addEventListener('change', drawOverlay);
  $('reset').addEventListener('click', () => { setScene(state.scene); state.cutoff = 0; queue(); });
  new ResizeObserver(entries => {
    const { width, height } = entries[0].contentRect;
    if (width && height) { setOverlaySize(width, height); drawOverlay(); }
  }).observe(overlay.parentElement);

  selectStage(location.hash.slice(1));
  translate();
  queue();
  LabGPU.create(gpuCanvas, () => {
    gpu = undefined;
    if (state.backend === 'gpu') { state.backend = 'tiles'; queue(); }
    syncControls();
    status();
  }).then(renderer => { gpu = renderer; syncControls(); status(); })
    .catch(error => { console.warn('WebGPU initialization', error); status(); });
})();
