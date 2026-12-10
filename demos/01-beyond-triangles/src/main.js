const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const drawing = byId('drawing');
const geometry = byId('geometry');
const context = drawing.getContext('2d');
const outlines = byId('outlines');
const sorting = byId('sorting');
const sortingPanel = byId('sorting-panel');
const scene = createScene();
const initialCamera = { yaw: 0.49, pitch: 0.24, distance: 5.55 };
const orbit = { ...initialCamera };
const minDistance = 2.85;
const maxDistance = 12;
let mode = 'mesh';
let language = savedLanguage();
let pendingFrame = 0;
let drawGeometry;
try {
  drawGeometry = createGeometryRenderer(geometry, scene);
} catch (error) {
  console.error(error);
}

function canvasSize(canvas, width, height, pixelRatio) {
  const w = Math.max(1, Math.round(width * pixelRatio));
  const h = Math.max(1, Math.round(height * pixelRatio));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

function render() {
  pendingFrame = 0;
  const { width, height } = viewport.getBoundingClientRect();
  if (!width || !height) return;
  const pixelRatio = Math.min(devicePixelRatio || 1, 2);
  canvasSize(drawing, width, height, pixelRatio);
  canvasSize(geometry, width, height, pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  const camera = createCamera(orbit.yaw, orbit.pitch, orbit.distance, width, height);
  if (byId('guides').checked) drawGuides(context, camera);

  const showGaussian = mode === 'gaussian';
  const showContours = showGaussian && outlines.checked;
  const footprint = byId('footprint');
  footprint.hidden = !showContours;
  geometry.hidden = showGaussian || !drawGeometry;
  const error = byId('view-error');
  error.hidden = showGaussian || Boolean(drawGeometry);
  if (!error.hidden) error.textContent = dynamicText[language].webglError;

  if (showGaussian) {
    const splats = scene.samples.map(sample => projectGaussian(sample, camera));
    const visible = splats.filter(Boolean).sort(farToNear);
    for (const splat of visible) drawSplat(context, splat, 0.65);
    if (showContours) {
      const featured = splats[scene.featured];
      for (const splat of visible) drawContour(context, splat, false);
      if (featured) {
        drawContour(context, featured, true);
        footprint.textContent = `${dynamicText[language].footprint} ${Math.round(4 * featured.major)} × ${Math.round(4 * featured.minor)} px`;
      }
    }
  } else if (drawGeometry) {
    drawGeometry(camera, mode === 'points', pixelRatio);
  }
  byId('zoom-in').disabled = orbit.distance <= minDistance;
  byId('zoom-out').disabled = orbit.distance >= maxDistance;
}

function invalidate() {
  if (!pendingFrame) pendingFrame = requestAnimationFrame(render);
}

function setMode(nextMode) {
  mode = nextMode;
  const [unit, description] = dynamicText[language][mode];
  const count = mode === 'mesh' ? scene.triangles.length / 3 : scene.samples.length;
  byId('view-mode').textContent = byId(`${mode}-name`).textContent;
  byId('count').textContent = `${count} ${unit}`;
  byId('observation').textContent = description;
  const showGaussianControls = mode === 'gaussian';
  outlines.disabled = !showGaussianControls;
  sorting.disabled = !showGaussianControls;
  if (!showGaussianControls) sorting.checked = false;
  sortingPanel.hidden = !sorting.checked;
  invalidate();
}

function rotate(dx, dy) {
  orbit.yaw = (orbit.yaw - dx * 0.009) % tau;
  orbit.pitch = clamp(orbit.pitch + dy * 0.009, -1.48, 1.48);
  invalidate();
}

function zoom(factor) {
  orbit.distance = clamp(orbit.distance * factor, minDistance, maxDistance);
  invalidate();
}

const pointers = new Map();
viewport.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  viewport.focus({ preventScroll: true });
  viewport.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
});
viewport.addEventListener('pointermove', event => {
  const previous = pointers.get(event.pointerId);
  if (!previous) return;
  const position = [event.clientX, event.clientY];
  if (pointers.size === 1) rotate(position[0] - previous[0], position[1] - previous[1]);
  if (pointers.size === 2) {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
    const before = Math.hypot(previous[0] - other[0], previous[1] - other[1]);
    const after = Math.hypot(position[0] - other[0], position[1] - other[1]);
    if (before > 1 && after > 1) zoom(before / after);
  }
  pointers.set(event.pointerId, position);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  viewport.addEventListener(type, event => pointers.delete(event.pointerId));
}
viewport.addEventListener('wheel', event => {
  event.preventDefault();
  const scale = event.deltaMode === 1 ? 0.05 : event.deltaMode === 2 ? 0.5 : 0.0015;
  zoom(Math.exp(clamp(event.deltaY * scale, -1, 1)));
}, { passive: false });
viewport.addEventListener('keydown', event => {
  switch (event.key) {
    case 'ArrowLeft': rotate(-24, 0); break;
    case 'ArrowRight': rotate(24, 0); break;
    case 'ArrowUp': rotate(0, -24); break;
    case 'ArrowDown': rotate(0, 24); break;
    case '+': case '=': zoom(0.82); break;
    case '-': zoom(1 / 0.82); break;
    default: return;
  }
  event.preventDefault();
});
byId('zoom-in').addEventListener('click', () => zoom(0.82));
byId('zoom-out').addEventListener('click', () => zoom(1 / 0.82));
byId('reset').addEventListener('click', () => {
  Object.assign(orbit, initialCamera);
  invalidate();
});
for (const radio of document.querySelectorAll('input[name="mode"]')) {
  radio.addEventListener('change', () => setMode(radio.value));
}
byId('guides').addEventListener('change', invalidate);
outlines.addEventListener('change', invalidate);

function renderSorting() {
  if (sortingPanel.hidden) return;
  const axes = { tangentU: [1, 0, 0], tangentV: [0, 1, 0], normal: [0, 0, 1] };
  const pair = [
    { ...axes, position: [-0.19, -0.04, 0.55], sigma: [0.52, 0.31, 0.15], color: [255, 133, 66] },
    { ...axes, position: [0.24, 0.03, -0.56], sigma: [0.53, 0.38, 0.15], color: [96, 161, 255] },
  ];

  for (const [id, reverse] of [['far-first', false], ['near-first', true]]) {
    const canvas = byId(id);
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas.getBoundingClientRect();
    const pixelRatio = Math.min(devicePixelRatio || 1, 2);
    canvasSize(canvas, width, height, pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.fillStyle = '#191d20';
    ctx.fillRect(0, 0, width, height);
    const focal = Math.min(width * 1.3, height * 1.7);
    const camera = createCamera(0, 0, 4.2, width, height, focal);
    const projections = pair.map(sample => projectGaussian(sample, camera)).sort(farToNear);
    if (reverse) projections.reverse();
    for (const splat of projections) drawSplat(ctx, splat, 0.95);

    const x = width / 2;
    const y = height / 2;
    const rgba = ctx.getImageData(Math.floor(x * pixelRatio), Math.floor(y * pixelRatio), 1, 1).data;
    const hex = Array.from(rgba.slice(0, 3), channel => channel.toString(16).padStart(2, '0')).join('');
    const output = byId(`${id}-color`);
    output.textContent = `#${hex.toUpperCase()}`;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, tau);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }
}

sorting.addEventListener('change', () => {
  sortingPanel.hidden = !sorting.checked;
  renderSorting();
  if (sorting.checked) sortingPanel.scrollIntoView({ block: 'nearest' });
});
const resize = new ResizeObserver(() => {
  invalidate();
  renderSorting();
});
resize.observe(viewport);
resize.observe(byId('far-first'));
for (const button of languageButtons) {
  button.addEventListener('click', () => {
    language = button.dataset.language;
    rememberLanguage(language);
    translatePage(language);
    setMode(mode);
  });
}
translatePage(language);
setMode(document.querySelector('input[name="mode"]:checked').value);
