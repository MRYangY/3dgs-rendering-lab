# 3DGS Rendering Lab

**English** · [简体中文](README.zh-CN.md)

An article series and interactive demos for graphics engine developers learning 3D Gaussian Splatting (3DGS).

## 01 · Beyond Triangles

How else can we represent and render a 3D world if we set aside triangle meshes? The first demo uses a shared scene and camera to compare a triangle mesh, a point cloud, and Gaussian splats. The companion article is forthcoming.

[Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![Demo recording showing point size, Gaussian scale, an isolated Gaussian, and alpha compositing](demos/01-beyond-triangles/experiment.gif)

- Orbit and zoom, then switch representations to see how they cover the screen. Zoom in on the point cloud to see the sampling gaps.
- Adjust **Point Size** in Point Cloud mode and **Gaussian Scale** in Gaussian mode.
- Enable **Isolate one Gaussian** and **Gaussian outlines**, then orbit to see how the projected ellipse changes with the camera.
- In Gaussian mode, open the alpha compositing experiment to compare both draw orders for the same pair of overlapping Gaussians.

## 02 · Rendering a single Gaussian

[Open the single Gaussian lab](demos/02-single-gaussian/index.html) in a browser. Orbit the camera, reshape the ellipsoid, and select a pixel to trace its weight and alpha. This standalone Canvas 2D demo works offline.

## Run locally

Clone or download the repository and open `demos/01-beyond-triangles/index.html` in a WebGL-capable browser. The demo uses vanilla JavaScript, WebGL, and Canvas 2D. It opens in English by default and offers a Simplified Chinese toggle.

[Demo folder](demos/01-beyond-triangles/) · [Implementation notes in Chinese](demos/01-beyond-triangles/README.md)

Run the geometry checks from the repository root if you have Node.js installed.

```bash
node --test demos/01-beyond-triangles/scene.test.cjs
node --test demos/02-single-gaussian/math.test.cjs
```

## License

This project is available under the [MIT License](LICENSE). You may use, modify, and distribute the code if you retain the copyright and license notices.
