# 3DGS Rendering Lab

**English** · [简体中文](README.zh-CN.md)

An article series and interactive demos for graphics engine developers learning 3D Gaussian Splatting (3DGS).

## 01 · Beyond Triangles

How else can we represent and render a 3D world if we set aside triangle meshes? The first demo uses a shared scene and camera to compare a triangle mesh, a point cloud, and Gaussian splats.

**[Read the article](articles/01-beyond-triangles/en.md)** · [Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![Demo recording showing point size, Gaussian scale, an isolated Gaussian, and alpha compositing](demos/01-beyond-triangles/experiment.gif)

- Orbit and zoom, then switch representations to see how they cover the screen. Zoom in on the point cloud to see the sampling gaps.
- Adjust **Point Size** in Point Cloud mode and **Gaussian Scale** in Gaussian mode.
- Enable **Isolate one Gaussian** and **Gaussian outlines**, then orbit to see how the projected ellipse changes with the camera.
- In Gaussian mode, open the alpha compositing experiment to compare both draw orders for the same pair of overlapping Gaussians.

## 02 · Rendering a single Gaussian

How does a 3D ellipsoid become a soft ellipse on screen? Follow one Gaussian from world space to a single pixel.

**[Read the article](articles/02-single-gaussian/en.md)** · [Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/02-single-gaussian/)

![Demo recording showing rotation, sphere and disc presets, camera orbit, and pixel sampling](demos/02-single-gaussian/experiment.gif)

- Adjust **Scale** and **Rotation** to see how the projected ellipse changes.
- Switch between **Sphere** and **Disc**, then drag in the left view to orbit the camera.
- Toggle **Bounds**, **Contours**, and **Pixel grid** to inspect the footprint.
- Click the right view and use the arrow keys to compare weights and alpha at neighboring pixels.

## 03 · Sorting & blending Gaussians

Orbit the camera, reverse depth order and inspect each layer’s contribution to a pixel. Compare early termination with full compositing.

**[Read the article](articles/03-sorting-and-blending/en.md)** · [Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/03-sorting-and-blending/)

![Demo recording showing depth order, camera orbit, pixel inspection and early termination](demos/03-sorting-and-blending/experiment.gif)

- Select **Two Gaussians** and reverse the order to compare RGB at the center pixel.
- Drag the world view to inspect the scene. Drag the render to orbit the camera, then click a pixel to see each layer’s contribution.
- Increase the layer count and adjust **Stop below T** to compare blend counts and color error.

## 04 · Gaussian Rasterizer

Follow a Gaussian through tile binning, prefix sums, radix sorting, and per-pixel compositing. Compare tile work on the CPU and run the blend with WebGPU on supported devices.

**[Read the article](articles/04-gaussian-rasterizer/en.md)** · [Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/)

![Demo recording showing tile overlap, prefix sums, radix passes, and load comparisons](demos/04-gaussian-rasterizer/experiment.gif)

- Drag a Gaussian across tile boundaries, then trace its references through **Scan** and **Emit**.
- Step through **Sort**, select a tile in **Ranges**, and inspect how a pixel blends its candidates.
- Compare tile sizes, load and buffer costs, then measure the selected renderer.

## Run locally

Clone or download the repository and open `demos/01-beyond-triangles/index.html` in a WebGL-capable browser. The demo uses vanilla JavaScript, WebGL, and Canvas 2D. It opens in English by default and offers a Simplified Chinese toggle.

[Demo folder](demos/01-beyond-triangles/) · [Implementation notes in Chinese](demos/01-beyond-triangles/README.md)

For the second demo, open `demos/02-single-gaussian/index.html` in a browser. It runs offline using Canvas 2D.

[Demo folder](demos/02-single-gaussian/) · [Implementation notes in Chinese](demos/02-single-gaussian/README.md)

Open `demos/03-sorting-and-blending/index.html` offline. Keep the first two demo folders alongside it for shared files.

[Demo folder](demos/03-sorting-and-blending/) · [Implementation notes in Chinese](demos/03-sorting-and-blending/README.md)

Open `demos/04-gaussian-rasterizer/index.html` for the CPU path. Run from a local server or HTTPS to enable WebGPU when supported.

[Demo folder and controls](demos/04-gaussian-rasterizer/)

Run the publication and experiment tests from the repository root if you have Node.js installed.

```bash
node --test demos/01-beyond-triangles/scene.test.cjs
node --test demos/02-single-gaussian/math.test.cjs
node --test demos/03-sorting-and-blending/renderer.test.cjs
node --test demos/04-gaussian-rasterizer/rasterizer.test.cjs
node --test demos/publication.test.cjs
```

## License

This project is available under the [MIT License](LICENSE). You may use, modify, and distribute the code if you retain the copyright and license notices.