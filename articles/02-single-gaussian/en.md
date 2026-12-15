# 3DGS Rendering Lab 02 | How Does a Single Gaussian End Up on the Screen?

[All articles](../../README.md) · [简体中文](zh-CN.md) · [Live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/02-single-gaussian/)

In the previous article, I used a simple 3D scene to compare three ways of representing and rendering a scene: triangle meshes, point clouds, and Gaussian splatting. When many Gaussians are distributed in 3D space and composited on the screen, they can produce a continuous-looking image without an explicit triangle surface.

But there was one question I left unanswered: how does a Gaussian in 3D space actually contribute to a pixel on the screen?

For this article, I've stripped the scene down to a single Gaussian. No training, no spherical harmonics, and no sorting or occlusion between Gaussians for now. I want to focus on one thing: projecting a 3D Gaussian onto the screen and calculating its contribution to each pixel.

I've added a second interactive experiment to my 3DGS Rendering Lab for this purpose.

Project: [3DGS Rendering Lab](https://github.com/MRYangY/3dgs-rendering-lab) · Experiment: [demos/02-single-gaussian](https://github.com/MRYangY/3dgs-rendering-lab/tree/main/demos/02-single-gaussian). Download the repository and open `index.html` in that directory to run it offline.

![Figure 1: Single-Gaussian rendering lab](figures/01_lab_overview.png)

*Figure 1. Demo 2 running with its default settings. World space is on the left, screen space in the middle, the pixel inspector below, and the parameter controls on the right.*

The lab has three main views. World Space shows the shape and orientation of the 3D Gaussian and the position of the camera. Screen Space shows the projected 2D Gaussian, its contours, and its pixel distribution. The Pixel Inspector exposes the covariance, Gaussian weight, and alpha for a selected pixel. The entire experiment uses vanilla JavaScript and Canvas 2D. It requires neither WebGL nor a pretrained model.

## 01. What exactly is a Gaussian?

In traditional mesh rendering, a vertex typically contains attributes such as position, normal, and UV coordinates. A vertex alone, however, doesn't tell us how large a 3D region it represents or which pixels it should cover. We generally need triangle connectivity to establish the region to rasterize.

A 3D Gaussian is different. Think of it as a soft cloud of colored ink: strongest at the center and gradually fading outward. It can be round, elongated, or flattened into a thin disc. Moving its center or changing its shape and orientation changes the footprint it leaves on the screen.

The ink cloud is just a way of visualizing the spatial distribution. Classical 3DGS does not integrate a density field along each ray in the way a volume renderer does. As we'll see, it evaluates a projected 2D weight directly.

Setting view-dependent color aside for now, a Gaussian can be described by its position (center), scale (standard deviations along three local axes), rotation, opacity coefficient, and color.

In this experiment, I've fixed its center at the world origin so we can focus on changing the shape through scale and rotation.

![Figure 2: Three Gaussian shapes](figures/02_gaussian_shapes.png)

*Figure 2. Screenshots of the Sphere, Ellipsoid, and Disc presets, with the projection guides disabled to make their shapes easier to see.*

When the three scale values are equal, the distribution is isotropic and spherical. Unequal scales produce an anisotropic ellipsoid. Make one scale very small and the Gaussian resembles a thin disc.

This flexibility is one reason 3DGS can efficiently fit complex surfaces. Gaussians don't all have to be spherical; they can adapt their shapes and orientations to the local structure of the scene.

The ellipsoid drawn in the lab is not a solid geometric surface. It represents an isosurface of the 3D Gaussian. Mathematically, a Gaussian has no hard boundary: its weight keeps decreasing as we move away from its center. The left view uses a solid 1σ illustration and a 3σ wireframe to make that distribution easier to see.

## 02. Why do we need a covariance matrix?

Imagine holding a sponge ball. Stretch it in one direction, squeeze it in another, then rotate it. If you put the sponge in world space and record only its center, someone else wouldn't have enough information to reconstruct its shape.

They would also need to know which direction it extends furthest in, which direction is narrowest, and how those directions are oriented in world space. A covariance matrix is a mathematical way of encoding this spatial distribution. It is neither a color matrix nor a model matrix containing translation.

3DGS uses a 3 × 3 covariance matrix to express this information:

`Σ = R S Sᵀ Rᵀ`

Here, S is a diagonal matrix containing the three local standard deviations, and R is a rotation matrix. With no rotation, we have:

```
    [ sx²   0     0  ]
Σ = [  0   sy²    0  ]
    [  0    0    sz² ]
```

The diagonal entries are the variances along the three axes, or the squares of the corresponding standard deviations. The off-diagonal entries don't introduce a new shape parameter; they describe how coordinate components vary together in the current coordinate system.

For example, take an elongated Gaussian aligned with the X axis, with greater variance along X than along Y. Rotate it 45° around Z. Moving along its major axis now increases X and Y together, so the previously zero XY covariance can become positive. The Gaussian hasn't changed its proportions; only its orientation has changed. If all three scales are equal, rotation leaves the covariance unchanged.

Graphics programmers may find another interpretation more familiar. Start with a unit sphere, scale it along its local X, Y, and Z axes, and then rotate it to obtain an ellipsoid of arbitrary orientation. If the linear transformation is M = RS, its covariance is Σ = MMᵀ. M contains no translation because translation moves the center without changing the distribution around it.

In the demo's `math.js`, there is no need to explicitly construct the full 3 × 3 covariance matrix. The code calculates the three scaled and rotated local semi-axes instead. These vectors are exactly the columns of M, and we can use them directly to compute the screen-space covariance later.

## 03. From a 3D Gaussian to a 2D Gaussian

In a conventional graphics pipeline, a vertex position is transformed into clip space using an MVP matrix, followed by perspective division and the viewport transformation. We can project the center of a Gaussian in the same way.

But a Gaussian has spatial extent. Knowing where its center lands on the screen isn't enough to tell us the size or shape of its footprint.

Think of a coin. Viewed face-on, it looks almost circular. Turn it gradually toward an edge-on view and its silhouette gets narrower. A Gaussian's projected footprint has a similar dependence on viewing direction, except that we're dealing with a soft weight distribution rather than the hard silhouette of a coin.

![Figure 3: A disc-shaped Gaussian viewed from different camera angles](figures/03_view_projection.png)

*Figure 3. Actual demo screenshots. Select Disc, set all three rotation angles to 0°, hold Pitch at 0° and Distance at 6.6, and change only Yaw to 0°, 45°, and 90°. Each column shows world space and its corresponding screen-space projection.*

The problem we need to solve is how to transform the covariance from three-dimensional world space into two-dimensional screen space. Let W denote the world-to-camera rotation. The camera-space covariance is:

`Σ_camera = W Σ Wᵀ`

Next comes perspective projection. With a camera coordinate system in which Z points forward and Y points down, and ignoring the principal-point offset, we can write it as:

`u = fx · X / Z`, `v = fy · Y / Z`

Here's the catch. A line segment close to the camera occupies more pixels than an equally long segment farther away. Suppose the focal length is 100 px. A horizontal segment of length 0.1 at depth Z = 2 projects to 5 px; at Z = 4, it projects to just 2.5 px. Perspective division makes this transformation nonlinear.

What if we only care about a small neighborhood around the Gaussian's center? Think of the Jacobian as a local projection ruler. It tells us how much the screen coordinates change when a 3D coordinate moves slightly in a particular direction. For instance, how many pixels does a horizontal movement of 0.01 world units produce? What happens to the projection when depth changes a little?

Classical 3DGS uses this idea to linearize perspective projection around the Gaussian's mean. The Jacobian is:

```
    [ fx/Z    0    -fx·X/Z² ]
J = [  0     fy/Z  -fy·Y/Z² ]
```

Each column describes the local screen displacement caused by a small change in X, Y, or Z. The terms with negative signs capture the effect of depth: for a point away from the optical axis, increasing its depth moves its projection toward the screen position of that axis.

We can break the transformation into two steps. First, W rotates the 3D distribution into camera space. Then J maps small spatial displacements around the mean into screen-space displacements. When a linear transformation L acts on a covariance, the result is Σ′ = LΣLᵀ. Combining the two steps gives us:

`Σ₂ᴅ = J W Σ Wᵀ Jᵀ`

We now have a 2D Gaussian approximation of the original 3D Gaussian. The word *local* matters here. If the Gaussian is very large, very close to the camera, or extends significantly along depth, the projection ruler at its center may no longer describe its entire distribution well. This is not an exact perspective projection integral, and an arbitrary perspective-projected 3D Gaussian is not guaranteed to remain Gaussian in 2D.

In this experiment, the camera always looks at the world origin, and the Gaussian is centered there. Its mean therefore lies on the optical axis: X = 0, Y = 0, and Z = distance. The experiment uses a 161 × 161 pixel region, equal horizontal and vertical focal lengths, and a fixed vertical field of view of 50°.

The Jacobian simplifies to:

```
    [ f/Z    0     0 ]
J = [  0    f/Z    0 ]
```

where f = 161 / (2 × tan(25°)) ≈ 172.63 px.

A small depth displacement of the mean still lies on the optical axis, which explains why the third column vanishes. That does not mean the Gaussian's scale along the world Z axis can never influence its projection. After rotating the camera, the original world Z direction may have a lateral component in camera space.

Try reducing Distance from 6.0 to 3.0 in the demo without changing the camera orientation. The local projection scale f/Z doubles, and the ellipse grows accordingly. This simplified setup lets us concentrate on the relationship between Gaussian shape, camera orientation, and projected footprint.

## 04. How does a 2 × 2 matrix determine the ellipse on the screen?

After projection, we obtain a two-dimensional covariance matrix:

```
      [ xx   xy ]
Σ₂ᴅ = [ xy   yy ]
```

It describes the Gaussian's distribution in screen space, in units of px². The xx and yy entries are the variances along the screen X and Y axes, and xy is the covariance between them.

Imagine trying to measure a tilted ellipse with two rulers: one horizontal and one vertical. They tell you how far the ellipse extends horizontally and vertically, but they won't necessarily tell you its actual major and minor axis lengths. For that, you need to rotate the rulers into the right directions.

Eigenvalue decomposition finds those principal axes. The eigenvectors tell us which way to point the rulers, and the eigenvalues give us the variances in those directions. Since variance is measured in px², taking the square root gives us standard deviations measured in pixels.

For a symmetric 2 × 2 covariance matrix, we can compute the eigenvalues analytically:

```
D = sqrt((xx − yy)² + 4xy²)
λ₁ = (xx + yy + D) / 2
λ₂ = (xx + yy − D) / 2
major = sqrt(λ₁)
minor = sqrt(λ₂)
θ = 0.5 × atan2(2xy, xx − yy)
```

This gives us the three quantities needed to describe the projected ellipse: the standard deviations along its major and minor axes and its orientation. For example, if an unrotated 2D Gaussian has xx = 400, yy = 100, and xy = 0, its standard deviations are 20 px and 10 px. Its 1σ ellipse has semi-axes of 20 and 10 px, while its 3σ ellipse has semi-axes of 60 and 30 px.

The lab draws the 1σ, 2σ, and 3σ contours using these values. If the eigenvalues are equal, the projection is circular, and there is no unique principal-axis orientation. That doesn't affect the drawing.

![Figure 4: The projected ellipse in screen space](figures/04_screen_covariance.png)

*Figure 4. The default ellipsoid's screen-space footprint, captured from the running demo. The three contours represent 1σ, 2σ, and 3σ. The dashed rectangle is the 3σ AABB. The demo does not draw the principal axes separately.*

There are three simple experiments worth trying here.

**Experiment A:** Select Sphere and orbit the camera. Since the scale is identical in all three directions, the projected distribution remains isotropic as the viewing direction changes.

**Experiment B:** Select Disc and orbit the camera. Viewed close to its normal direction, the disc has a larger footprint. As the view approaches edge-on, its projected ellipse becomes narrower.

**Experiment C:** Keep the shape fixed and halve the camera distance. Under the on-axis projection model used here, both projected semi-axes double, while the entries of the screen-space covariance become four times as large.

## 05. Why do we need a bounding box?

We now know the shape of the Gaussian in screen space. The next question is how to rasterize it. For one Gaussian, evaluating its weight at every pixel on the screen is perfectly manageable. But a real 3DGS scene may contain millions of Gaussians. Checking every pixel for every Gaussian isn't practical.

Return to the ink cloud analogy. The ink may theoretically leave a tiny trace far from its center, but there's little reason to inspect the entire canvas when drawing it. A more practical approach is to mark out a region worth evaluating and compute the pixel weights within it.

At the 3σ contour, the relative weight is exp(−9/2), or about 1.11% of the peak. Beyond that, it falls off even further. This is one possible choice of influence range, not a universal cutoff used identically by every renderer.

The demo draws an axis-aligned bounding box (AABB) enclosing the 3σ ellipse. Its half-width and half-height are:

`halfWidth = 3 × sqrt(xx)`, `halfHeight = 3 × sqrt(yy)`

The bounding box is not the mathematical boundary of the Gaussian. It simply illustrates a finite region of influence.

![Figure 5: Sampling a pixel outside the bounding box](figures/05_bounds_outside.png)

*Figure 5. With Bounds, Contours, and Pixel Grid enabled, select pixel (150, 80), outside the bounding box. The actual weight and alpha are both nonzero (rounded to 0.0001 in the interface).*

I've deliberately left bounding-box clipping out of this demo. Even outside the 3σ box, the Pixel Inspector continues to calculate the Gaussian weight and alpha. In a real renderer, finite screen-space bounds can help with culling and tile assignment and reduce the amount of subsequent computation. The exact truncation strategy involves a trade-off between performance and image quality.

## 06. How is the alpha of a pixel calculated?

So far, we've described the geometry of the Gaussian's screen-space distribution. To draw it, we still need to determine its contribution to individual pixels. Let μ be its projected center and p the position of the current pixel. Define d = p − μ.

For an isotropic circular Gaussian, the Euclidean distance from the center and its standard deviation are sufficient. But for an ellipse with different standard deviations along different axes, two pixels equally far from the center can have very different weights.

Consider a screen-space Gaussian with a major-axis standard deviation of 20 px and a minor-axis standard deviation of 5 px. Pick two pixels, each 10 px from the center: one along the major axis, the other along the minor axis.

| Pixel position | Euclidean distance | Distance in standard deviations along that axis | Gaussian weight |
|---|---:|---:|---:|
| Along the major axis | 10 px | 0.5σ | 0.8825 |
| Along the minor axis | 10 px | 2σ | 0.1353 |

The pixels are equally far from the center, yet the first remains in a relatively dense part of our ink cloud, while the second has moved far from its narrow central region. Ordinary pixel distance cannot distinguish the two cases.

Mahalanobis distance is a way to measure distance using the Gaussian's own scale. The same physical displacement corresponds to fewer standard deviations along a broad axis and more along a narrow one. It also accounts for orientation without requiring us to manually rotate the pixel coordinates into the Gaussian's principal-axis frame.

We use the inverse covariance matrix to calculate a normalized squared distance:

`q = dᵀ Σ₂ᴅ⁻¹ d`

Here, q is the squared Mahalanobis distance, not the distance itself. In our previous axis-aligned example, this becomes dx² / 20² + dy² / 5². The inverse covariance effectively divides by the variance in each principal direction.

If the ellipse is rotated, the inverse covariance will generally contain a cross term. Write the matrix as:

```
        [ A   B ]
Σ₂ᴅ⁻¹ = [ B   C ]
```

The matrix expression expands into a simple quadratic form:

`q = A · dx² + 2B · dx · dy + C · dy²`

The Gaussian weight is w = exp(−q / 2). This converts distance into a smoothly decaying weight. At the center, q = 0 and w = 1. As q increases, w approaches zero. We're using a Gaussian weight with a peak of one, not a normalized probability density function.

Finally, the alpha contributed by this Gaussian at the current pixel is α = opacity × w. Think of opacity as a knob that changes the overall intensity of the ink cloud. It scales every pixel's alpha without changing the shape of the distribution itself.

The corresponding code in the demo is short:

```javascript
function sample({A, B, C}, x, y, opacity) {
    const q = A*x*x + 2*B*x*y + C*y*y;
    const weight = Math.exp(-q/2);
    return {q, weight, alpha: weight*opacity};
}
```

This is particularly useful from a GPU implementation perspective. The relatively involved covariance calculation has been reduced to a few precomputed coefficients. The pixel stage only needs to evaluate the quadratic form and an exponential to obtain alpha. There's no need to invert a matrix for every pixel.

## 07. Tracing a single pixel by hand

Rather than simply reading the formulas, I prefer to see the intermediate values. That's why I added the Pixel Inspector below the two main views. Click any pixel in screen space to inspect the screen covariance, pixel offset, squared Mahalanobis distance, Gaussian weight, and final alpha.

![Figure 6: Calculation for the default selected pixel](figures/06_pixel_inspector.png)

*Figure 6. World space, screen space, and the Pixel Inspector cropped from the default running demo. The selected pixel is (98, 71), with w = 0.6889 and α = 0.6338.*

With the default settings, the screen center is μ = (80, 80), and the selected pixel is p = (98, 71), giving d = (18, −9). The Gaussian's shape and rotation, together with the camera position, produce approximately the following covariance and its inverse:

```
      [  435.57  -205.87 ]
Σ₂ᴅ = [ -205.87   265.82 ]

        [ 0.00362135  0.00280456 ]
Σ₂ᴅ⁻¹ = [ 0.00280456  0.00593389 ]
```

Substituting the pixel offset into the quadratic form gives q ≈ 0.7453, so w = exp(−0.7453 / 2) ≈ 0.6889. The Gaussian's opacity is 0.92, and therefore α = 0.92 × 0.6889 ≈ 0.6338.

That value of 0.6338 is not the pixel's RGB value. It's a blending coefficient for compositing the Gaussian. If the Gaussian were red and the background opaque black, simple linear color blending would produce about 63.38% of the original red component. Click the center pixel instead: q becomes zero, the Gaussian weight is one, and alpha equals the Gaussian's opacity.

Moving outward along either principal axis gives the following relative weights at the 1σ, 2σ, and 3σ contours:

| Position | Gaussian weight |
|---|---:|
| Center | 1.0000 |
| 1σ | 0.6065 |
| 2σ | 0.1353 |
| 3σ | 0.0111 |

That's why the Gaussian gradually fades toward its edges instead of abruptly disappearing.

Another useful experiment is to adjust Opacity. It changes the amplitude of alpha across the entire 2D distribution, but leaves the covariance, shape, and orientation of the ellipse unchanged. Scale and opacity serve different purposes in rendering.

## 08. Actually drawing a Gaussian

Once we have the preceding calculations, drawing the Gaussian is fairly straightforward. The demo creates a 161 × 161 offscreen canvas and iterates over all 25,921 pixels. For each pixel, it:

1. Computes the offset from the Gaussian's center.
2. Evaluates the squared Mahalanobis distance using the inverse covariance.
3. Calculates the Gaussian weight.
4. Multiplies it by opacity to obtain alpha.
5. Maps alpha to a false-color palette.
6. Writes the result into ImageData.

The result is written to the offscreen canvas through `putImageData()`, then enlarged for display in the interface.

There's a subtle but important detail here: the colors in the right-hand view visualize alpha, rather than representing the Gaussian's own RGB color. The ImageData pixels themselves are written with full opacity. The palette simply makes it easier to inspect the Gaussian's contribution at different pixels.

If we were drawing an actual colored Gaussian over an opaque background, the single-Gaussian color blend could be written as:

`C_out = α · C_gaussian + (1 − α) · C_background`

When several Gaussians influence the same pixel, imagine looking at a background through sheets of differently colored, partially transparent film. The first sheet blocks some of the color coming from behind it; the next sheet can only contribute through what the first sheet lets through. In addition to individual alpha values, we therefore need to consider depth order and accumulated transmittance. This analogy is only meant to build intuition for alpha compositing; we'll look at the actual calculation in a later experiment.

## 09. How does this differ from a real 3DGS rasterizer?

The purpose of this lab is to understand single-Gaussian rendering, not to build a high-performance 3DGS renderer. I've left out much of what a real implementation needs: large-scale Gaussian data loading and GPU buffer management, frustum culling, screen-space low-pass filtering and antialiasing, tile binning, depth sorting, alpha compositing, early termination, and spherical harmonics for view-dependent color.

A classical 3DGS GPU rasterizer first computes each Gaussian's projected center, screen-space covariance, inverse covariance, and screen-space bounds. It then assigns Gaussians to relevant screen tiles and evaluates their contributions to pixels in depth order.

Think of tile binning as creating a list of candidate Gaussians for each small region of the screen. When rendering a tile, we only need to examine Gaussians that could affect that region, rather than iterate through every Gaussian in the scene. Sorting and alpha compositing then operate on those candidates. The covariance projection and alpha calculation from this experiment provide the mathematical foundation for that pipeline.

![Figure 7: From a single Gaussian to a full 3DGS rasterizer](figures/07_rendering_pipeline.png)

*Figure 7. A technical pipeline diagram, not a demo screenshot. The upper section shows the single-Gaussian mathematical stages; the lower section illustrates the additional stages of a complete renderer.*

From the perspective of a traditional GPU pipeline, Gaussian projection resembles primitive setup, and per-pixel weight computation resembles fragment evaluation. The implementation itself, however, isn't limited to the fixed-function rasterization pipeline. It can also be built using compute shaders or other GPU parallel programming approaches.

## Wrapping up

We can now connect the stages of single-Gaussian rendering:

3D Gaussian Parameters → 3D Covariance → Camera Space Transformation → Perspective Jacobian → 2D Covariance → Inverse Covariance → Per-pixel Gaussian Weight → Alpha.

Given the 3D attributes of a Gaussian and the position of the camera, we can now calculate its contribution to any pixel on the screen under this projection model. Rendering one Gaussian is less complicated than it might initially seem. The real challenge is performing these calculations efficiently for millions of Gaussians while handling occlusion and alpha compositing.

In the next article, I'd like to explore what happens when several Gaussians cover the same pixel. How do we calculate the final color, and why does their drawing order matter?

---

**Project and references**

- [3DGS Rendering Lab](https://github.com/MRYangY/3dgs-rendering-lab)
- [math.js — Core mathematical implementation](https://github.com/MRYangY/3dgs-rendering-lab/blob/main/demos/02-single-gaussian/math.js)
- [lab.js — Pixel rasterization and interaction](https://github.com/MRYangY/3dgs-rendering-lab/blob/main/demos/02-single-gaussian/lab.js)
- [3D Gaussian Splatting for Real-Time Radiance Field Rendering, SIGGRAPH 2023](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)

---

[Previous · Beyond Triangles](../01-beyond-triangles/en.md) · [Next · When a Million Gaussians Overlap, What Determines the Color of a Pixel?](../03-sorting-and-blending/en.md)
