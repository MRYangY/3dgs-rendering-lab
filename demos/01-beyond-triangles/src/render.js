function createGeometryRenderer(canvas, scene) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
  if (!gl) return null;

  const vertexCode = `
    attribute vec3 position;
    attribute vec3 color;
    uniform vec3 right, up, backward;
    uniform vec2 screenScale, depthScale;
    uniform float distance, pointSize;
    varying vec3 surfaceColor;
    void main() {
      float z = distance - dot(backward, position);
      gl_Position = vec4(dot(right, position) * screenScale.x,
                         dot(up, position) * screenScale.y,
                         depthScale.x * z + depthScale.y, z);
      gl_PointSize = pointSize;
      surfaceColor = color;
    }`;
  const fragmentCode = `
    precision mediump float;
    uniform bool drawPoints;
    varying vec3 surfaceColor;
    void main() {
      if (drawPoints && length(gl_PointCoord - vec2(0.5)) > 0.5) discard;
      gl_FragColor = vec4(surfaceColor, 1.0);
    }`;
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertexCode], [gl.FRAGMENT_SHADER, fragmentCode]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

  const vertices = new Float32Array(scene.samples.flatMap(({ position, color }) => [
    ...position, ...color.map(channel => channel / 255),
  ]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(scene.triangles), gl.STATIC_DRAW);

  gl.useProgram(program);
  for (const [name, offset] of [['position', 0], ['color', 12]]) {
    const attribute = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, 24, offset);
  }
  const uniforms = Object.fromEntries([
    'right', 'up', 'backward', 'screenScale', 'depthScale', 'distance', 'pointSize', 'drawPoints',
  ].map(name => [name, gl.getUniformLocation(program, name)]));
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  return function drawGeometry(camera, drawPoints, pixelRatio) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const key of ['right', 'up', 'backward']) gl.uniform3fv(uniforms[key], camera[key]);
    gl.uniform2f(uniforms.screenScale, 2 * camera.focal / camera.width, 2 * camera.focal / camera.height);
    const { near, far } = camera;
    gl.uniform2f(uniforms.depthScale, (far + near) / (far - near), -2 * far * near / (far - near));
    gl.uniform1f(uniforms.distance, camera.distance);
    gl.uniform1f(uniforms.pointSize, 3.8 * pixelRatio);
    gl.uniform1i(uniforms.drawPoints, drawPoints ? 1 : 0);
    if (drawPoints) gl.drawArrays(gl.POINTS, 0, scene.samples.length);
    else gl.drawElements(gl.TRIANGLES, scene.triangles.length, gl.UNSIGNED_SHORT, 0);
  };
}

function drawGuides(ctx, camera) {
  function drawLine(from, to, color) {
    let start = viewPosition(from, camera);
    let end = viewPosition(to, camera);
    if (start[2] < end[2]) [start, end] = [end, start];
    if (start[2] <= camera.near) return;
    if (end[2] < camera.near) {
      const t = (camera.near - start[2]) / (end[2] - start[2]);
      end = start.map((value, i) => value + t * (end[i] - value));
    }
    const a = projectView(start, camera);
    const b = projectView(end, camera);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  const floor = -1.79;
  ctx.lineWidth = 1;
  for (let i = -5; i <= 5; i++) {
    const step = i / 2;
    const lineColor = i === 0 ? '#adb7c14b' : '#adb7c126';
    drawLine([-2.5, floor, step], [2.5, floor, step], lineColor);
    drawLine([step, floor, -2.5], [step, floor, 2.5], lineColor);
  }
  const origin = [-1.9, floor, 0.9];
  const axes = [['X', [-1.48, floor, 0.9], '#ffa886'], ['Y', [-1.9, floor + 0.42, 0.9], '#a3dcb4'],
    ['Z', [-1.9, floor, 1.32], '#a7c9f4']];
  ctx.font = '11px Consolas, monospace';
  for (const [label, end, color] of axes) {
    drawLine(origin, end, color);
    const view = viewPosition(end, camera);
    if (view[2] <= camera.near) continue;
    const point = projectView(view, camera);
    ctx.fillStyle = color;
    ctx.fillText(label, point.x + 4, point.y - 3);
  }
}

function drawSplat(ctx, { x, y, major, minor, angle, color }, opacity) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(major, minor);

  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 3);
  for (const radius of [0, 0.5, 1, 1.5, 2, 2.5, 3]) {
    const alpha = radius === 3 ? 0 : opacity * Math.exp(-radius * radius / 2);
    gradient.addColorStop(radius / 3, `rgba(${color.join(',')},${alpha})`);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(-3, -3, 6, 6);
  ctx.restore();
}

function drawContour(ctx, splat, featured) {
  ctx.beginPath();
  ctx.ellipse(splat.x, splat.y, 2 * splat.major, 2 * splat.minor, splat.angle, 0, tau);
  ctx.strokeStyle = featured ? '#fff4d6' : '#f5eee359';
  ctx.lineWidth = featured ? 1.8 : 0.7;
  ctx.stroke();
  if (featured) {
    ctx.fillStyle = '#fff4d6';
    ctx.beginPath();
    ctx.arc(splat.x, splat.y, 2.1, 0, tau);
    ctx.fill();
  }
}
