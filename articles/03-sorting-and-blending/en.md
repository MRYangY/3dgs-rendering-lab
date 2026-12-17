# 3DGS Rendering Lab 03 | When a Million Gaussians Overlap, What Determines the Color of a Pixel?

[All articles](../../README.md) · [简体中文](zh-CN.md) · [Live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/03-sorting-and-blending/)

In the previous article, I reduced an entire 3DGS scene to a single Gaussian. We looked at how a 3D Gaussian is projected onto the screen, how its covariance determines the shape of a 2D ellipse, and how its weight is evaluated at each pixel.

But rendering a single Gaussian is the easy part. A real scene may contain millions of Gaussians, and one pixel can receive contributions from many overlapping splats.

Coming from a traditional rendering engine background, my first instinct was to think about the depth buffer. Can we simply determine which Gaussian is closest to the camera and discard everything behind it?

Not quite.

To understand why, I've added a third interactive experiment to my [3DGS Rendering Lab](https://github.com/MRYangY/3dgs-rendering-lab), focusing on depth sorting, alpha compositing, transmittance, and early termination.

![Figure 1. Demo 03 overview](figures/01_overview_en.png)

*Figure 1. Demo 03 with its default eight-layer scene. World Space shows the Gaussian centers and 1σ ellipsoid illustrations; Render displays the composited image; the Pixel Inspector exposes each layer's contribution. The gold line represents the selected pixel's viewing ray.*

The experiment uses vanilla JavaScript and Canvas 2D. Instead of hiding the rendering process behind a GPU pipeline, it exposes how individual Gaussians contribute to a selected pixel. No pretrained model is required. Everything is calculated directly in the browser.

## 01. A pixel no longer belongs to a single primitive

In conventional opaque mesh rendering, visibility is relatively straightforward. When two triangles cover the same pixel, the depth test determines which surface is visible. The farther fragment can generally be discarded once the nearer opaque surface is established.

Gaussian splatting is different. A Gaussian doesn't represent a solid surface with a clearly defined boundary. Its influence gradually decreases as we move away from its center.

Imagine looking through several layers of colored, translucent glass. A red layer in front of a blue layer doesn't necessarily hide the blue layer completely. Depending on its opacity, some of the blue still contributes to what you see. Move the blue layer to the front, and the resulting color changes, even though the layers themselves remain exactly the same.

This analogy helps explain compositing; classical 3DGS evaluates projected 2D weights rather than literally integrating the density of each 3D Gaussian along the ray.

For an opaque mesh renderer, the question is often: *Which surface is visible at this pixel?* For a Gaussian renderer, it becomes: *How much does each Gaussian contribute to this pixel, and in what order?*

## 02. Two Gaussians are enough to demonstrate the problem

Select **Two Gaussians** in Demo 03, keep the default camera and peak opacity of 0.78, and inspect pixel (200, 200). Switch from **Near → far** to **Reversed · far first**.

![Figure 2. Near-to-far versus reversed compositing](figures/02_order_en.png)

*Figure 2. The scene and camera are unchanged. Only the order of compositing changes. The selected pixel changes from RGB (146, 98, 126) to (83, 118, 186). The remaining transmittance after both Gaussians is 0.1711 in either case.*

Why does this happen? Consider a simpler numerical example. Suppose a red Gaussian and a blue Gaussian both have an effective alpha of 0.6 at a particular pixel, against a black background. With normalized RGB, red first gives:

`C = 0.6 × Red + 0.4 × 0.6 × Blue = (0.60, 0, 0.24)`

Blue first gives:

`C = 0.6 × Blue + 0.4 × 0.6 × Red = (0.24, 0, 0.60)`

The first Gaussian receives a weight of 0.6, while the second receives only 0.24. Both cases have exactly the same accumulated opacity, but they produce different colors. Alpha compositing is not commutative. In general, a Gaussian renderer cannot composite its splats in arbitrary order.

One important detail: the reversed mode deliberately applies the same front-to-back equation to a reversed list. It treats the distant layer as foreground. It is **not** a correct implementation of conventional back-to-front source-over blending. Correctly implemented front-to-back and back-to-front compositing produce equivalent results for the same physical layer ordering, apart from numerical differences.

## 03. Opacity is not the same as pixel contribution

In the previous article, we derived the weight of a projected 2D Gaussian:

`G(p) = exp(−½ (p − μ)ᵀ Σ⁻¹ (p − μ))`

Here, μ is the projected center, Σ is the 2D covariance, and p is the pixel center. Multiplying this weight by the Gaussian's opacity coefficient gives its effective alpha:

`αᵢ(p) = oᵢ × Gᵢ(p)`

A Gaussian with a peak opacity of 0.8 may have an effective alpha close to 0.8 near its projected center, but a much smaller value toward the edge.

The alpha tells us how strongly this Gaussian affects the pixel locally. However, it still doesn't tell us its final contribution. Think of a colored glass panel behind several other panels. Even if the last panel is strongly colored, its influence depends on how much of the view remains unobstructed by the panels in front of it.

We need another quantity to describe that remaining visibility: **transmittance**.

## 04. Transmittance: the remaining visibility budget

I find it helpful to think of transmittance as a visibility budget. At the beginning, a pixel has a budget of 100%. Each Gaussian consumes a fraction of whatever remains.

Suppose three overlapping Gaussians each have an effective alpha of 0.5. The first consumes 50% of the original budget. The second consumes 50% of what remains, or 25% of the original budget. The third contributes only 12.5%.

| Layer | Incoming T | Alpha | Color weight | Remaining T |
|---|---:|---:|---:|---:|
| Gaussian 1 | 1.000 | 0.5 | 0.500 | 0.500 |
| Gaussian 2 | 0.500 | 0.5 | 0.250 | 0.250 |
| Gaussian 3 | 0.250 | 0.5 | 0.125 | 0.125 |
| Background | 0.125 | — | 0.125 | — |

The weights sum to 100%. The later layers share a progressively smaller remaining budget; their individual weights also depend on their own alpha values.

The transmittance before Gaussian i is:

`Tᵢ = ∏ (1 − αⱼ), for j < i; T₁ = 1`

The contribution of Gaussian i and the updated transmittance are:

`ΔCᵢ = Tᵢ × αᵢ × cᵢ`

`Tᵢ₊₁ = Tᵢ × (1 − αᵢ)`

This gives us the front-to-back compositing equation:

`C(p) = Σᵢ Tᵢ αᵢ cᵢ + Tₙ₊₁ Cbg`

The final term assigns the remaining transmittance to the background. Each iteration boils down to two operations: accumulate color and reduce the remaining transmittance.

## 05. Looking inside a pixel

Rendering an image tells us what the result looks like, but not necessarily how it was produced. That's why I added a **Pixel Inspector**.

![Figure 3. Pixel Inspector for eight Gaussian layers](figures/03_pixel_inspector_en.png)

*Figure 3. The inspector displays the selected pixel's final RGB, compositing steps, full-reference RGB, and a table of per-layer alpha, color weight, residual transmittance, and RGB contribution. The color bar visualizes the weights, including the background.*

Click any pixel in the rendered image and the inspector displays its contributing Gaussians. For each Gaussian it shows:

- **ID** — Gaussian identifier.
- **Z** — center depth in camera space.
- **α** — effective alpha at this pixel.
- **Tᵢαᵢ** — actual color weight.
- **Tᵢ₊₁** — remaining transmittance after this layer.
- **ΔRGB** — this layer's numerical color contribution.

Hover over a row to highlight the corresponding Gaussian in World Space. Try selecting different pixels around the overlapping ellipses. The geometry stays the same, but alpha and color weights change from pixel to pixel. A Gaussian that dominates one pixel may contribute almost nothing to its neighbor.

This is a useful distinction: sorting establishes an approximate visibility order; compositing evaluates how much each Gaussian contributes at a particular pixel.

## 06. From the equation to the renderer

In Demo 03, each pixel stores four floating-point values: R, G, B, and remaining transmittance T. Initially, RGB is zero and T is one.

The core logic in `renderer.js` is surprisingly compact:

```javascript
const t = buf[i + 3];
if (t < cutoff) continue;
const a = alphaAt(g, x, y, opacity);
if (!a) continue;
for (let k = 0; k < 3; k++) {
    buf[i + k] += t * a * g.color[k];
}
buf[i + 3] = t * (1 - a);
```

Once the relevant Gaussians have been processed, the background is added:

```javascript
for (let k = 0; k < 3; k++) {
    pixels[i + k] = Math.round(
        buf[i + k] + buf[i + 3] * background[k]
    );
}
```

There is no conventional depth buffer here. The CPU renderer maintains an accumulated color and a remaining transmittance for every pixel. Conceptually the equation describes a pixel receiving contributions from a sequence of Gaussians. The demo instead iterates over the sorted Gaussians, visiting each one's projected bounding box. Both approaches can produce the same result if each pixel receives its contributions in the same order.

The projected Gaussian is truncated at 3σ: the implementation ignores a pixel if its squared Mahalanobis distance exceeds 9. The world-space wireframes illustrate 1σ, not the full rasterized extent. The demo composites directly using 0–255 RGB values; a production renderer must also consider color-space conventions and output transfer functions.

See the complete [renderer.js](https://github.com/MRYangY/3dgs-rendering-lab/blob/main/demos/03-sorting-and-blending/renderer.js).

## 07. Why rotating the camera changes more than the projection

The Gaussians may be static, but their depth order is not. Rotate the camera around two Gaussians and the one that was previously closer may become farther away.

The demo sorts projected Gaussians using their center depth in camera space:

```javascript
if (order === 'depth') list.sort((a, b) => a.z - b.z);
```

Reset the experiment, select Two Gaussians, set Yaw to 180°, then compare Near → far and Unsorted · fixed ID.

![Figure 4. Camera-dependent depth sorting](figures/04_camera_en.png)

*Figure 4. At yaw 180°, depth sorting puts Gaussian 2 first and yields RGB (83, 118, 186); fixed ID order still puts Gaussian 1 first and yields RGB (146, 98, 126). Both use the same viewing angle.*

The sorted order follows the camera. The unsorted order does not. A conventional opaque depth test cannot solve the problem because it discards the overlapping contributions we need to preserve.

## 08. Sorting by center depth is an approximation

Section 07 explained why we need to update depth ordering when the camera moves. But even if we correctly sort the Gaussian centers every frame, the resulting visibility order is still an approximation.

### 8.1 One center depth cannot describe every pixel

Unlike mesh fragments, which have individual depth values, each Gaussian in Demo 03 has one sorting key: the depth Z of its center in camera space. A single Gaussian can cover many pixels, yet use the same depth for sorting all of them.

Imagine two elongated Gaussians, A (red) and B (blue), crossing in space. Their center depths are 5.0 and 5.2 respectively. Sorting by center depth gives A → B for every pixel.

![Figure 5a. Local depth versus center depth for crossing Gaussians](figures/05a_crossing_en.png)

*Figure 5a. A simplified top-down cross-section. Positive depth Z increases along the viewing direction. The dots on the rays mark the maximum Gaussian weight along each ray, not intersections with solid surfaces.*

For the left pixel P1, the viewing ray passes through A's strongest region before B's. For the right pixel P2, the opposite is true.

| Pixel | Local ray-peak depth order | Center-depth order |
|---|---|---|
| P1 | A → B | A → B |
| P2 | B → A | A → B |

A single global center-depth order cannot accurately represent the local depth relationship along every viewing ray. A Gaussian has no hard surface; the maximum-weight point along a ray is itself a local depth estimate, not an exact solution to visibility in overlapping continuous volumes.

### 8.2 Why can smooth camera movement produce an abrupt color change?

Consider a separate, simplified numerical example. Let the center depths of two Gaussians vary continuously with camera angle θ:

`Z_A = 5 + 0.8 sin(θ)`

`Z_B = 5 − 0.8 sin(θ)`

As the camera rotates from −1° to +1°, the depths change continuously, but the sorting order flips discretely when the two depths cross.

![Figure 5b. Small camera rotation causes a sorting-order flip](figures/05b_popping_en.png)

*Figure 5b. An illustrative numerical model, not a measured Demo 03 screenshot. At 0°, the depths are equal and the tie-breaking rule determines the actual order.*

| Camera angle | A center depth | B center depth | Compositing order |
|---|---:|---:|---|
| −1° | 4.986 | 5.014 | A → B |
| 0° | 5.000 | 5.000 | Equal depth |
| +1° | 5.014 | 4.986 | B → A |

Suppose both Gaussians have a fixed effective alpha of 0.6 at a selected pixel, with a black background and normalized RGB. Before and after the order switches, the colors are:

`C = 0.6 C_A + 0.24 C_B`

`C′ = 0.6 C_B + 0.24 C_A`

Therefore `C − C′ = 0.36(C_A − C_B)`. For pure red and blue Gaussians, the pixel abruptly changes from (0.60, 0, 0.24) to (0.24, 0, 0.60). A tiny change in camera angle does not necessarily imply a tiny change in color.

This is one cause of popping: **center depths change continuously, the sorting order changes discretely, and alpha compositing is not commutative.** In a real scene, projected weights also vary with the viewpoint; this example fixes alpha to isolate the effect of the order flip.

### 8.3 Back to Demo 03: the accuracy-performance trade-off

Switch Demo 03 to **Torus + sphere** and rotate the camera around the overlapping regions.

![Figure 5c. Torus and sphere overlap](figures/05_torus_en.png)

*Figure 5c. The 450-Gaussian scene at yaw 70°, pitch 15°, and pixel (196, 216). Contributions from the torus and sphere overlap at this pixel. The selected view illustrates the visibility problem; it does not by itself quantify popping artifacts.*

In `scene.js`, `list.sort((a, b) => a.z - b.z)` determines the order of entire Gaussians. The CPU renderer in `renderer.js` then visits their projected bounding boxes in that order. It does not compute an independent local depth and sort order for every pixel.

The original 3DGS rasterizer also uses center depths when sorting splats assigned to screen-space tiles, rather than resolving exact three-dimensional visibility independently along every pixel ray. This allows the GPU to organize and reuse ordered work efficiently, at the cost of the approximation described above.

More accurate local sorting introduces additional depth evaluation, sorting, and temporary storage costs. For example, the SIGGRAPH 2024 paper [StopThePop](https://r4dl.github.io/StopThePop/) explores hierarchical local reordering to improve view consistency and reduce popping without a full expensive per-pixel sort. This is a familiar challenge in real-time rendering: how much accuracy do we need to produce a convincing image within a limited frame budget?

## 09. When can we stop rendering a pixel?

Suppose several Gaussians have already reduced a pixel's remaining transmittance to 0.001. Everything behind them shares only 0.1% of the original visibility budget. Do we still need to evaluate every remaining Gaussian?

This is the idea behind **early termination**. The demo skips the evaluation and blending of a pixel when its remaining T is below the configured cutoff.

Reset the experiment, increase the layer count to 32, and compare cutoffs of zero and 0.1.

![Figure 6. Early termination enabled and disabled](figures/06_early_stop_en.png)

*Figure 6. With all other settings unchanged, the full reference performs 32 blends at the center pixel, while a cutoff of 0.1 performs only three. The global counts include nonzero Gaussian blends but not background compositing or reference-inspector calculations.*

| Metric | Cutoff 0 | Cutoff 0.1 |
|---|---:|---:|
| Selected pixel blends | 32 | 3 |
| Selected pixel RGB | (169, 129, 145) | (150, 116, 138) |
| Maximum channel error (8-bit) | 0 | 19 |
| Full image blend count | 2,810,911 | 1,614,368 |

In this experiment, the cutoff reduces the global blend count by approximately 42.6%. That is not a measured frame-time improvement: the CPU bounding-box loops still run, and the renderer still incurs other costs.

We can also bound the approximation. If all color channels lie in [0, 1], replacing all the remaining layers with the background changes each unrounded color channel by at most T, the remaining transmittance. In the 0–255 domain, the corresponding bound is 255T before quantization.

A GPU implementation brings additional considerations, including thread divergence, memory access patterns, and the distribution of work across pixels.

## 10. The missing stages of a Gaussian rendering pipeline

Combining the previous experiment with this one gives us the conceptual stages of a multi-Gaussian renderer.

![Figure 7. Conceptual Gaussian rendering pipeline](figures/07_pipeline_en.png)

*Figure 7. From Gaussian parameters to the final pixel. This is a conceptual diagram, not a screenshot or a complete GPU implementation. Evaluation, accumulation and termination are repeated for each contributing pixel.*

We now understand how an image is formed, but this is not yet an efficient production-scale rasterizer. A real scene may contain millions of Gaussians, many of which overlap large screen regions. Sorting, identifying relevant splats, evaluating their weights and compositing them within a real-time frame budget is a much harder problem.

The original 3DGS implementation uses a tile-based GPU rasterization pipeline. Instead of making each pixel search through the entire scene, it builds lists of relevant Gaussian instances for screen-space tiles and processes them in an approximate visibility order.

How are Gaussians assigned to tiles? Why can one Gaussian generate multiple tile instances? How are millions of instances sorted efficiently? How do GPU threads cooperate when rendering a tile?

These are the questions I want to explore in the next article.

## Wrapping up

In the previous article, we learned how a single Gaussian becomes a footprint on the screen. In this article, we learned how multiple overlapping footprints become an image.

Depth determines the approximate order. Alpha determines the local influence. Transmittance determines how much visibility remains for everything behind.

Understanding the equations is one thing. Watching them change as you rotate a camera, select a pixel, or reverse the compositing order makes the behavior much easier to understand.

Next: **[Inside the Gaussian Rasterizer — How the GPU Renders Millions of Gaussians.](../04-gaussian-rasterizer/en.md)**

---

**Project and references**

- [3DGS Rendering Lab](https://github.com/MRYangY/3dgs-rendering-lab)
- [Demo 03 — Sorting & Blending](https://mryangy.github.io/3dgs-rendering-lab/demos/03-sorting-and-blending/)
- [Demo 03 source](https://github.com/MRYangY/3dgs-rendering-lab/tree/main/demos/03-sorting-and-blending)
- [Demo 02 — Single Gaussian](https://mryangy.github.io/3dgs-rendering-lab/demos/02-single-gaussian/)
- [3D Gaussian Splatting for Real-Time Radiance Field Rendering, SIGGRAPH 2023](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)

---

[Previous · How Does a Single Gaussian End Up on the Screen?](../02-single-gaussian/en.md)
