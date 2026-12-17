const LabGPU = (() => {
  'use strict';

  const compute = `
struct Gaussian { centerConic: vec4f, opacityConic: vec4f, color: vec4f };
struct Params { width: u32, height: u32, tileSize: u32, cols: u32, cutoff: f32 };
@group(0) @binding(0) var<storage, read> gaussians: array<Gaussian>;
@group(0) @binding(1) var<storage, read> ids: array<u32>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<uniform> params: Params;
@group(0) @binding(4) var output: texture_storage_2d<rgba8unorm, write>;
var<workgroup> sharedRange: vec2u;
var<workgroup> batch: array<Gaussian, 64>;

@compute @workgroup_size(8, 8)
fn blend(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u,
         @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { sharedRange = ranges[group.y * params.cols + group.x]; }
  let range = workgroupUniformLoad(&sharedRange);
  let axis = params.tileSize / 8u;
  let slots = axis * axis;
  var colors: array<vec3f, 16>;
  var transmittance: array<f32, 16>;
  var coords: array<vec2u, 16>;
  var inFrame: array<bool, 16>;
  for (var s = 0u; s < slots; s++) {
    let pixel = group.xy * params.tileSize + local.xy + 8u * vec2u(s % axis, s / axis);
    coords[s] = pixel;
    transmittance[s] = 1.0;
    inFrame[s] = pixel.x < params.width && pixel.y < params.height;
  }
  for (var start = range.x; start < range.y; start += 64u) {
    let count = min(64u, range.y - start);
    if (lane < count) { batch[lane] = gaussians[ids[start + lane]]; }
    workgroupBarrier();
    for (var s = 0u; s < slots; s++) {
      if (!inFrame[s]) { continue; }
      var t = transmittance[s];
      var color = colors[s];
      let pixel = vec2f(coords[s]) + vec2f(0.5);
      for (var j = 0u; j < count && t >= params.cutoff; j++) {
        let g = batch[j];
        let d = pixel - g.centerConic.xy;
        let q = g.centerConic.z * d.x * d.x + 2.0 * g.centerConic.w * d.x * d.y +
          g.opacityConic.x * d.y * d.y;
        if (q <= 9.0) {
          let alpha = g.opacityConic.y * exp(-0.5 * max(0.0, q));
          color += t * alpha * g.color.xyz;
          t *= 1.0 - alpha;
        }
      }
      transmittance[s] = t;
      colors[s] = color;
    }
    workgroupBarrier();
  }
  for (var s = 0u; s < slots; s++) {
    if (inFrame[s]) {
      let color = colors[s] + transmittance[s] * vec3f(13.0, 19.0, 27.0);
      textureStore(output, vec2i(coords[s]), vec4f(color / 255.0, 1.0));
    }
  }
}`;

  const present = `
@group(0) @binding(0) var image: texture_2d<f32>;
@vertex fn vertex(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  let points = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(points[id], 0.0, 1.0);
}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return textureLoad(image, vec2i(position.xy), 0);
}`;

  async function create(canvas, onLost) {
    if (location.protocol === 'file:' || !navigator.gpu) return null;
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    const timestamp = adapter.features.has('timestamp-query');
    const device = await adapter.requestDevice({ requiredFeatures: timestamp ? ['timestamp-query'] : [] });
    device.lost.then(onLost);
    const context = canvas.getContext('webgpu');
    if (!context) return null;
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    const computePipeline = await device.createComputePipelineAsync({
      layout: 'auto', compute: { module: device.createShaderModule({ code: compute }), entryPoint: 'blend' }
    });
    const shader = device.createShaderModule({ code: present });
    const renderPipeline = await device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module: shader, entryPoint: 'vertex' },
      fragment: { module: shader, entryPoint: 'fragment', targets: [{ format }] }
    });
    const storage = new Map();
    const paramsBuffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const querySet = timestamp ? device.createQuerySet({ type: 'timestamp', count: 2 }) : null;
    const queryBuffer = timestamp ? device.createBuffer({
      size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
    }) : null;
    let image, imageWidth, imageHeight;

    function upload(key, data) {
      const bytes = Math.max(data.byteLength, 16);
      const limit = Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize);
      if (bytes > limit) throw new RangeError('GPU storage buffer limit');
      let buffer = storage.get(key);
      if (!buffer || buffer.size < bytes) {
        buffer?.destroy();
        buffer = device.createBuffer({
          size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        });
        storage.set(key, buffer);
      }
      if (data.byteLength) device.queue.writeBuffer(buffer, 0, data);
      return { buffer, size: bytes };
    }

    async function draw(frame, cutoff, options = {}) {
      const { width, height, cols, rows, size } = frame.grid;
      if (size > 32) throw new RangeError('GPU tile size');
      const params = new ArrayBuffer(32);
      new Uint32Array(params).set([width, height, size, cols]);
      new Float32Array(params)[4] = cutoff;
      device.queue.writeBuffer(paramsBuffer, 0, params);
      const gaussianData = upload('gaussians', Rasterizer.pack(frame.gaussians));
      const ids = Uint32Array.from({ length: frame.referenceCount }, (_, i) => frame.sorted[3 * i + 2]);
      const idData = upload('ids', ids);
      const rangeData = upload('ranges', frame.ranges);
      if (!image || imageWidth !== width || imageHeight !== height) {
        image?.destroy();
        imageWidth = canvas.width = width;
        imageHeight = canvas.height = height;
        image = device.createTexture({
          size: [width, height], format: 'rgba8unorm',
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC
        });
      }
      const view = image.createView();
      const computeGroup = device.createBindGroup({
        layout: computePipeline.getBindGroupLayout(0),
        entries: [gaussianData, idData, rangeData, { buffer: paramsBuffer }, view]
          .map((resource, binding) => ({ binding, resource }))
      });
      const encoder = device.createCommandEncoder();
      const measure = Boolean(options.timestamp && querySet);
      const computePass = encoder.beginComputePass(measure ? {
        timestampWrites: { querySet, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }
      } : {});
      computePass.setPipeline(computePipeline);
      computePass.setBindGroup(0, computeGroup);
      computePass.dispatchWorkgroups(cols, rows);
      computePass.end();
      if (options.present !== false) {
        const renderGroup = device.createBindGroup({
          layout: renderPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }]
        });
        const renderPass = encoder.beginRenderPass({
          colorAttachments: [{
            view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store',
            clearValue: [0, 0, 0, 1]
          }]
        });
        renderPass.setPipeline(renderPipeline);
        renderPass.setBindGroup(0, renderGroup);
        renderPass.draw(3);
        renderPass.end();
      }
      const bytesPerRow = Math.ceil(4 * width / 256) * 256;
      const readback = options.pixels ? device.createBuffer({
        size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      }) : null;
      const timing = measure ? device.createBuffer({
        size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      }) : null;
      if (readback) encoder.copyTextureToBuffer({ texture: image }, { buffer: readback, bytesPerRow }, [width, height]);
      if (timing) {
        encoder.resolveQuerySet(querySet, 0, 2, queryBuffer, 0);
        encoder.copyBufferToBuffer(queryBuffer, 0, timing, 0, 16);
      }
      device.queue.submit([encoder.finish()]);
      try {
        await device.queue.onSubmittedWorkDone();
        const completed = performance.now();
        let pixels, computeMs;
        if (readback) {
          await readback.mapAsync(GPUMapMode.READ);
          const mapped = new Uint8Array(readback.getMappedRange());
          pixels = new Uint8ClampedArray(width * height * 4);
          for (let y = 0; y < height; y++) {
            pixels.set(mapped.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4);
          }
        }
        if (timing) {
          await timing.mapAsync(GPUMapMode.READ);
          const [start, end] = new BigUint64Array(timing.getMappedRange());
          if (end >= start) computeMs = Number(end - start) / 1e6;
        }
        return { completed, pixels, computeMs };
      } finally {
        readback?.destroy();
        timing?.destroy();
      }
    }

    return { draw, name: [adapter.info?.vendor, adapter.info?.architecture].filter(Boolean).join(' ') };
  }

  return { create };
})();
