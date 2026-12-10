const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const tau = Math.PI * 2;

function createScene() {
  const samples = [];
  const triangles = [];
  const ringSegments = 32;
  const tubeSegments = 10;
  const majorRadius = 1.25;
  const minorRadius = 0.37;

  for (let i = 0; i < ringSegments; i++) {
    const u = tau * i / ringSegments;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let j = 0; j < tubeSegments; j++) {
      const v = tau * j / tubeSegments;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const radius = majorRadius + minorRadius * cv;
      samples.push({
        position: [radius * cu, radius * su, minorRadius * sv],
        normal: [cu * cv, su * cv, sv],
        tangentU: [-su, cu, 0],
        tangentV: [-cu * sv, -su * sv, cv],
        sigma: [0.58 * tau * radius / ringSegments, 0.55 * tau * minorRadius / tubeSegments, 0.044],
        color: [255, Math.round(142 + 44 * su), Math.round(81 + 19 * su)],
      });
      const nextI = (i + 1) % ringSegments;
      const nextJ = (j + 1) % tubeSegments;
      const a = i * tubeSegments + j;
      const b = nextI * tubeSegments + j;
      const c = nextI * tubeSegments + nextJ;
      const d = i * tubeSegments + nextJ;
      triangles.push(a, b, d, b, c, d);
    }
  }

  const sphereStart = samples.length;
  const sphereRings = 8;
  const sphereSegments = 16;
  const sphereRadius = 0.43;
  const sphereCenter = [0.04, 0.05, 0.02];
  function addSphereSample(theta, phi) {
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const normal = [st * cp, ct, st * sp];
    samples.push({
      position: normal.map((value, axis) => sphereCenter[axis] + sphereRadius * value),
      normal,
      tangentU: [-sp, 0, cp],
      tangentV: [ct * cp, -st, ct * sp],
      sigma: [0.6 * tau * sphereRadius * Math.max(st, 0.6) / sphereSegments, 0.092, 0.038],
      color: [104, 221, 213],
    });
  }
  for (let i = 0; i < sphereRings; i++) {
    for (let j = 0; j < sphereSegments; j++) {
      addSphereSample(Math.PI * (i + 1) / (sphereRings + 1), tau * j / sphereSegments);
      if (i === sphereRings - 1) continue;
      const next = (j + 1) % sphereSegments;
      const a = sphereStart + i * sphereSegments + j;
      const b = sphereStart + i * sphereSegments + next;
      triangles.push(a, b, a + sphereSegments, b, b + sphereSegments, a + sphereSegments);
    }
  }
  const north = samples.length;
  addSphereSample(0, 0);
  const south = samples.length;
  addSphereSample(Math.PI, 0);
  for (let j = 0; j < sphereSegments; j++) {
    const next = (j + 1) % sphereSegments;
    const lastRing = sphereStart + (sphereRings - 1) * sphereSegments;
    triangles.push(north, sphereStart + next, sphereStart + j, south, lastRing + j, lastRing + next);
  }

  for (const sample of samples) {
    const illumination = 0.52 + 0.48 * Math.max(0, dot(sample.normal, [-0.36, 0.55, 0.75]));
    sample.color = sample.color.map(channel => Math.round(channel * illumination));
  }
  return { samples, triangles, featured: 3 * tubeSegments + 2 };
}

function createCamera(yaw, pitch, distance, width, height, {
  focal = Math.min(height * 1.26, width * 1.43),
  target = [0, 0, 0],
} = {}) {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const right = [cy, 0, -sy];
  const up = [-sy * sp, cp, -cy * sp];
  const backward = [sy * cp, sp, cy * cp];
  return {
    right, up, backward,
    viewOffset: [-dot(right, target), -dot(up, target), distance + dot(backward, target)],
    width, height, focal,
    near: 0.12,
    far: 40,
  };
}

function viewPosition(point, camera) {
  return [
    dot(camera.right, point) + camera.viewOffset[0],
    dot(camera.up, point) + camera.viewOffset[1],
    camera.viewOffset[2] - dot(camera.backward, point),
  ];
}

function projectView([x, y, z], camera) {
  return { x: camera.width / 2 + camera.focal * x / z, y: camera.height / 2 - camera.focal * y / z, z };
}

function projectGaussian(sample, camera, gaussianScale = 1) {
  const [x, y, z] = viewPosition(sample.position, camera);
  if (z <= camera.near) return null;

  // Apply the perspective Jacobian to each scaled covariance axis, then sum their outer products.
  let xx = 0;
  let xy = 0;
  let yy = 0;
  const projectionScale = camera.focal * gaussianScale / z;
  for (const [index, axis] of [sample.tangentU, sample.tangentV, sample.normal].entries()) {
    const scale = projectionScale * sample.sigma[index];
    const dz = -dot(camera.backward, axis);
    const dx = scale * (dot(camera.right, axis) - x * dz / z);
    const dy = -scale * (dot(camera.up, axis) - y * dz / z);
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }

  const mean = (xx + yy) / 2;
  const spread = Math.hypot((xx - yy) / 2, xy);
  return {
    ...projectView([x, y, z], camera),
    major: Math.sqrt(mean + spread),
    minor: Math.sqrt(Math.max(0, mean - spread)),
    angle: Math.atan2(2 * xy, xx - yy) / 2,
    color: sample.color,
  };
}

const farToNear = (a, b) => b.z - a.z;
