# Beyond Triangles: Understanding 3D Gaussian Splatting Through Interactive Experiments

[All articles](../../README.md) · [简体中文](zh-CN.md) · [Live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![Beyond Triangles — article cover](figures/00_cover_5x2.png)

After years of working with graphics engines, I tend to think of a 3D scene in terms of vertices, indices, textures, and shaders.

So when I started exploring 3D Gaussian Splatting (3DGS), I wanted to understand something more fundamental than its photorealistic results: **What changes when we replace triangles with Gaussians?**

Rather than starting with millions of trained Gaussians or a complex reconstruction pipeline, I used AI-assisted development to build a small interactive rendering lab.

One torus. One sphere. One camera. Three representations.

**[Try the interactive demo](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)** · **[Source code](https://github.com/MRYangY/3dgs-rendering-lab)**

![Three rendering modes](figures/01_comparison.png)

*Figure 1. Same scene, same camera, different representations. Mesh and point images are offscreen OpenGL ES renders using the repository shaders; Gaussian images are captures of the original Canvas 2D rendering functions.*

## 01. Same Scene, Different Representations

The demo contains 450 spatial samples shared by all three rendering modes.

| Representation | Primitive count | What is rendered |
|---|---:|---|
| Triangle Mesh | 896 | Connected triangles |
| Point Cloud | 450 | Discrete points |
| Gaussian | 450 | Oriented 3D Gaussians |

The mesh connects those samples into triangles. The point cloud renders the same positions without connectivity. The Gaussian representation places an oriented spatial distribution at each of those positions.

All three modes share the same orbit camera. Switching representations does not reset the camera. This makes it easier to isolate how the representation and its rendering method affect the resulting image.

The implementation uses vanilla JavaScript, WebGL, and Canvas 2D. No external 3D framework is required. This is a controlled teaching experiment, not a performance or equal-memory benchmark.

## 02. What Happens When You Zoom In?

Switch to Point Cloud mode and move the camera closer to the scene.

![Point cloud at two camera distances](figures/02_point_zoom.png)

*Figure 2. The projected spacing increases, but the point size stays constant. Offscreen renders using the repository point shader; camera distance changes from 5.55 to 2.85.*

In this implementation, each point has a fixed screen-space size of approximately 3.8 CSS pixels. As the camera moves closer, the projected distance between neighboring points increases, but the points themselves remain the same size. The gaps become more visible.

Now switch back to Triangle Mesh. The vertices haven't changed. But triangles define connectivity between those vertices and cover the area between them.

Then switch to Gaussian mode. The same 450 sample positions now represent spatial distributions with finite rendered footprints and smoothly varying opacity. Neighboring Gaussians overlap and blend, creating a more continuous appearance.

Of course, increasing point size or sampling density can also improve the coverage of a point cloud. The important distinction is not simply that Gaussians are larger points. It is that a Gaussian describes how its contribution is distributed around a position.

## 03. A Gaussian Is Not a Point Sprite

Each Gaussian in the demo has a center position, two tangent axes, a normal axis, three standard deviations, and a base color.

The Gaussians are wider along the surface tangents and narrower along the normal direction. In other words, they are anisotropic.

A 3D Gaussian can be described by its center and covariance matrix:

**Σ₃ᴅ = R · S · Sᵀ · Rᵀ**

R defines its orientation, while S contains the standard deviations along its principal axes. The covariance describes its spatial extent and shape.

But a renderer ultimately needs to determine how that 3D distribution covers a 2D image. This is where the projection becomes interesting.

## 04. From a 3D Gaussian to a 2D Ellipse

Enable Gaussian outlines in the demo. A highlighted ellipse shows the 2σ contour of a selected Gaussian, together with its projected major and minor axis diameters.

![Gaussian outlines at two viewpoints](figures/03_gaussian_projection.png)

*Figure 3. The Gaussian remains unchanged. Its projected covariance changes with the viewpoint. In the local 900 × 590 CSS-pixel viewport, the highlighted 2σ ellipse changes from 101 × 86 to 105 × 32 CSS pixels when only camera yaw changes.*

Orbit around the scene. The ellipse can become wider, narrower, or change its orientation, even though the Gaussian itself has not changed. Move the camera closer, and its projected size generally increases.

This behavior is computed from the perspective projection Jacobian. The screen-space covariance is approximated by:

**Σ₂ᴅ = J · W · Σ₃ᴅ · Wᵀ · Jᵀ**

W is the linear part of the world-to-camera transformation. J is the Jacobian of the perspective projection evaluated at the Gaussian center.

Instead of explicitly constructing and multiplying the full covariance matrices, the demo projects each scaled covariance axis and accumulates its outer product. The essential calculation is:

```javascript
const scale = camera.focal * sample.sigma[index] / z;
const dz = -dot(camera.backward, axis);
const dx = scale * (dot(camera.right, axis) - x * dz / z);
const dy = -scale * (dot(camera.up, axis) - y * dz / z);
xx += dx * dx;
xy += dx * dy;
yy += dy * dy;
```

The resulting 2D covariance is decomposed to obtain the ellipse orientation and principal axis lengths.

![Covariance projection concept diagram](figures/04_covariance.png)

*Figure 4. Concept diagram: projecting a 3D covariance into a screen-space ellipse.*

This is the geometric distinction I wanted the demo to make visible. A Gaussian splat is not a fixed circular sprite facing the camera. Its screen-space footprint depends on its spatial covariance and the current viewpoint.

## 05. Why the Draw Order Changes the Image

Enable the Alpha compositing experiment. The demo displays two overlapping Gaussians from a fixed camera: an orange Gaussian in the foreground and a blue Gaussian in the background. Both views use the same Gaussian positions, colors, scales, and opacity settings. Only the draw order changes.

![Two draw orders and sampled pixel colors](figures/05_compositing.png)

*Figure 5. Identical Gaussians, different compositing orders, different pixel colors. Actual local Canvas 2D readouts: #E78657 (far-to-near) and #739AE1 (reversed). Exact colors depend on the viewport and browser rasterization.*

For conventional source-over alpha blending, drawing the background first and the foreground last produces the intended ordering for this pair. Reversing the order changes the resulting color in the overlap.

For two layers over a background, the expected color can be expressed as:

**C = αfCf + (1 − αf)αbCb + (1 − αf)(1 − αb)Cbg**

Here αf and αb are the effective per-pixel opacities of the foreground and background splats. The foreground attenuates the contribution of everything behind it. Swap the two layers, and their contributions change.

This is why the main Gaussian renderer sorts projected primitives from far to near before drawing them with Canvas 2D.

The original 3DGS renderer uses a different implementation: tile-based rasterization with approximate depth ordering and front-to-back transmittance accumulation. Both approaches make the same underlying issue visible. **Transparency compositing is order-dependent.**

## 06. What This Demo Implements — and What It Doesn't

This is deliberately a small rendering experiment. The Gaussian positions, orientations, scales, and colors are generated from procedural geometry rather than learned from photographs.

The renderer computes screen-space covariance on the CPU, sorts by projected center depth, and approximates the Gaussian weight function using Canvas 2D radial gradients truncated at 3σ. Mesh and point rendering use WebGL.

![Rendering architecture](figures/06_architecture.png)

*Figure 6. Concept diagram based on the lab source: WebGL for meshes and points; CPU covariance projection and Canvas 2D for Gaussian splats.*

The original 3DGS algorithm, introduced at SIGGRAPH 2023, goes considerably further. It reconstructs scenes from multi-view images by optimizing Gaussian positions, covariance, opacity, and appearance through differentiable rendering. Adaptive density control improves the distribution of Gaussians during training. A specialized GPU rasterizer then renders the optimized representation efficiently.

![Original 3DGS training pipeline](figures/07_training.png)

*Figure 7. Concept diagram: Gaussian rendering is only one part of the complete 3DGS reconstruction pipeline.*

My goal here is not to reproduce that entire pipeline. It is to make three fundamental rendering concepts observable:

- Spatial distributions instead of isolated point samples.
- View-dependent projection of anisotropic covariance.
- Order-dependent transparency compositing.

## 07. What This Means for Graphics Engines

I don't see Gaussian Splatting as a reason to abandon traditional triangle meshes. A mesh provides explicit surface geometry that is useful for animation, collision detection, physics, and material-based rendering. Gaussian Splatting offers a different representation, particularly useful for reconstructing the visual appearance of real environments.

For XR, I find the combination more interesting than either technique alone. Imagine reconstructing a real environment with Gaussians, rendering interactive objects with meshes, and using auxiliary geometry for collision and physics. The renderer would need to support multiple scene representations and resolve their visibility relationships consistently.

On mobile and XR devices, the engineering questions become even more interesting:

- How do we reduce sorting costs?
- How do we control overdraw and memory bandwidth?
- How do we integrate Gaussian splats into an existing GPU rendering pipeline?

This small experiment is my starting point for exploring those questions. The next step is to move beyond Canvas 2D and investigate GPU-based Gaussian rendering.

---

**3DGS Rendering Lab — Experiment 01: Beyond Triangles**

[Interactive demo](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/) · [Source code](https://github.com/MRYangY/3dgs-rendering-lab) · [Original 3DGS paper](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) · [Reference implementation](https://github.com/graphdeco-inria/gaussian-splatting)

---

[Next · How Does a Single Gaussian End Up on the Screen?](../02-single-gaussian/en.md)
