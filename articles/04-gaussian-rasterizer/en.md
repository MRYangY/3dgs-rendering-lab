# 3DGS Rendering Lab 04 | Inside the Gaussian Rasterizer: How Does the GPU Render Millions of Gaussians?

[All articles](../../README.md) · [简体中文](zh-CN.md) · [Live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/)

![Gaussian Rasterizer Lab · English cover](figures/en/cover_en_5x2.png)

In the last two experiments, we projected a single 3D Gaussian into a screen-space ellipse and explored how overlapping translucent Gaussians contribute to the color of one pixel.

But there's quite a distance between rendering an image and rendering it in real time.

A 1080p image contains roughly 2.07 million pixels. If a scene has one million Gaussians and every pixel checks every Gaussian, that's potentially 2.07 trillion candidate checks per frame.

Of course, a real renderer doesn't do that. The previous demo already restricted each Gaussian's work to its projected bounding box.

But if we want the GPU to handle millions of differently shaped, overlapping Gaussians, we still have a problem to solve:

**How do we give the right work to the right threads in advance?**

For this fourth experiment, I've added a Gaussian Rasterizer Lab that exposes the individual stages of the rasterization pipeline.

[Live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/)

One clarification before we start: this is an educational implementation. Binning, prefix sums and sorting run on the CPU; final pixel compositing can run on the CPU or via WebGPU on supported devices. It isn't a performance replica of the original CUDA rasterizer.

## 01. Divide the screen into tiles

Imagine delivering parcels to an entire apartment building. Having every resident search through all the building's parcels would be inefficient.

Instead, sort the parcels by floor. Residents only need to look at the parcels delivered to their floor.

A Gaussian rasterizer uses a similar idea to organize work spatially. It divides the screen into small rectangular regions called **tiles**.

The original 3DGS CUDA rasterizer uses 16 × 16 pixel tiles. A 1080p image therefore contains 120 × 68, or 8,160 tiles (only part of the last row contains valid pixels).

Rather than asking each tile to search through the entire scene, the rasterizer sends each projected Gaussian's ID to the tiles it might affect.

Open the demo, select **Boundary case**, and keep the tile size at 16 × 16.

![Figure 1. The default boundary scene](figures/en/02_bin.png)

*Figure 1 | The actual demo divides a 64 × 48 pixel image into four columns and three rows. The bounding box of orange Gaussian A's 3σ ellipse overlaps tiles 0, 1, 4 and 5. The mint outline marks the selected tile 5.*

There is a detail worth noticing. A Gaussian fades gradually away from its center; it doesn't have a natural hard boundary. The demo truncates its influence at a 3σ ellipse, using the ellipse's axis-aligned bounding box (AABB) to conservatively identify tiles. The original CUDA implementation instead bins using a conservative square radius derived from the largest projected eigenvalue.

Think of the bounding box as a cardboard box around a parcel. There can be empty space inside, but the parcel is contained in it. A tile touched by the box won't necessarily contain only affected pixels. The pixel stage will make the more precise decision.

## 02. Three Gaussians, seven records?

In the default scene:

- A overlaps four tiles: 0, 1, 4 and 5.
- B overlaps one tile: 5.
- C overlaps two tiles: 5 and 6.

That produces 4 + 1 + 2 = 7 Gaussian–tile references.

The important word is *reference*. We don't copy A's position, color and covariance four times. Its attributes exist once, with four delivery slips addressed to different tiles.

Try dragging A toward the middle of tile 0 in the upper-left corner.

![Figure 2. Binning after dragging A](figures/en/03_bin_drag.png)

*Figure 2 | Actual demo: A now falls within a single tile. Its references decrease from four to one. B and C remain unchanged, and the total reference count drops from seven to four.*

This is **tile binning**. A large Gaussian may touch dozens of tiles or more, while many small Gaussians may land in a single tile.

Suppose one million visible Gaussians overlap five tiles each on average. The next stage would process five million references, not one million. It's just a hypothetical example, but it helps explain why screen-space footprint size matters for performance.

## 03. Prefix sum: reserve the space before anyone writes

We know A needs four records, B needs one and C needs two. Where should each Gaussian write those records in a GPU buffer?

If three workers write to an array simultaneously without knowing where to start, they might overwrite each other's data.

Imagine assigning seats to three groups at a train station: four passengers, one passenger and two passengers. You don't need everyone to compete for seats. Reserve the spaces in advance:

- A: seats 0, 1, 2 and 3.
- B: seat 4.
- C: seats 5 and 6.

The algorithm behind this is a **prefix sum**, or **scan**.

Reset the scene and switch to **Scan**.

![Figure 3. Write intervals computed by prefix sum](figures/en/04_scan.png)

*Figure 3 | Actual demo: counts [4, 1, 2] produce offsets [0, 4, 5, 7], including the final total. Each Gaussian receives a non-overlapping write interval.*

| Gaussian | Required slots | Write interval |
|---|---:|---|
| A | 4 | [0, 4) |
| B | 1 | [4, 5) |
| C | 2 | [5, 7) |

With zero-based indexing, [0, 4) includes indices 0 through 3, but not 4.

A prefix sum is simply answering: how many slots did everyone before me need?

**offset[i] = sum of the tile-reference counts before Gaussian i**

Each thread now knows where to write. The demo uses an exclusive scan, excluding the current item. The original CUDA rasterizer uses an inclusive scan and takes the previous result as the starting offset. Different representations, same allocation problem.

A GPU can perform scans cooperatively in parallel, using blocks and intermediate sums rather than making every Gaussian wait for the previous one. To keep this process visible, the demo runs the scan on the CPU.

## 04. Emit: write the delivery slips

Switch to **Emit** and select Gaussian A.

![Figure 4. Emitting A's four references](figures/en/05_emit.png)

*Figure 4 | Actual demo: A writes four records for tiles 0, 1, 4 and 5 at indices 0 through 3.*

We can represent the resulting buffer like this:

(0,A) (1,A) (4,A) (5,A) (5,B) (5,C) (6,C)

Each pair contains a tile ID and Gaussian ID. In practice, records also carry the Gaussian's camera-space center depth.

Why include depth? As we saw in Lab 03, the blending order of translucent Gaussians changes the resulting color.

Tile 5 has received A, B and C, but their order here follows the process that emitted them. B has depth 1.3, A has depth 2.4, and C has depth 3.1. Front-to-back compositing should visit B → A → C.

## 05. One sort, two jobs

In the previous step, we generated seven Gaussian references. But those records are simply in emission order, not rendering order.

Look at tile 5. Its current Gaussian order is A → B → C. B has a depth of 1.3, A is farther away at 2.4, and C is at 3.1. Following the front-to-back compositing rule from Lab 03, tile 5 should use the center-depth order B → A → C.

We have two things to accomplish:

- Records belonging to the same tile must be contiguous.
- Within each tile, Gaussians must be ordered by center depth, from near to far.

### 5.1 What if we sort twice?

Let's simplify the process into two steps.

First, sort all the records by depth, from near to far. B moves to the front, followed by A and then C. But the three references belonging to tile 5 still aren't grouped together.

Second, sort the records by tile ID, with one condition: when two records have the same tile ID, preserve their relative order from the previous step.

![Figure 5a. Following the two stable sorts](figures/en/06a_stable_sort.png)

*Figure 5a | Conceptual diagram using the default demo's data. Sorting by depth and then stably by tile ID produces the contiguous B, A, C sequence. Mint outlines mark the tile 5 records. The actual byte passes are simplified into two logical steps here.*

Now the same tile's records are grouped together without destroying the depth order established earlier.

This is a **stable sort**: when two elements have equal values for the current sorting field, their relative order is preserved.

Why sort by depth before sorting by tile?

The last stable sort establishes the primary grouping. We want tile ID first and depth second, so we establish the depth order first, then stably group by tile ID.

### 5.2 Why construct a 64-bit key?

A real 3DGS rasterizer can combine the two fields into a single sort key instead of submitting two independent sorting tasks.

Think of the key as a delivery address: building number + floor number. Compare the building first; only compare the floor when the buildings match.

The original CUDA rasterizer puts tile ID in the high 32 bits and the depth bit pattern in the low 32 bits. The Gaussian ID is an associated value that travels with the record.

![Figure 5b. The structure of the 64-bit sort key](figures/en/06b_sort_key.png)

*Figure 5b | Conceptual key diagram for Gaussian B in tile 5. The high bits determine the tile and the low bits determine the depth order within it. The Gaussian ID is separate from the 64-bit key.*

When we sort the complete key in ascending order, tile ID naturally takes priority. Depth breaks the tie when tile IDs match.

That's the main idea. We'll return to why the depth bits can be compared at the end of this section.

### 5.3 How does radix sort work?

A conventional comparison sort repeatedly compares pairs of elements. Radix sort takes a different approach: split numbers into smaller parts and process one part at a time.

Imagine four numbered cards: 21, 13, 12 and 22.

On the first pass, look only at the ones digit. Put the cards into buckets, collect the buckets in ascending digit order, and get 21, 12, 22, 13. Both 12 and 22 entered bucket 2, so keep their original order inside it.

On the second pass, look only at the tens digit and repeat the stable bucketing process. The result is 12, 13, 21, 22.

![Figure 5c. Understanding radix sort with decimal cards](figures/en/06c_radix_digits.png)

*Figure 5c | Conceptual example: inspect one digit at a time and preserve order within each bucket. Processing ones before tens produces the complete ascending order.*

This approach, starting with the least significant part, is called LSD radix sort.

3DGS uses the same idea with binary data. The demo processes one byte (8 bits) per pass, giving 256 possible buckets.

For the default 12-tile scene, the demo performs five passes:

- First four passes: process the four depth bytes, least significant first.
- Fifth pass: process the relevant low byte of tile ID.

Because each pass is stable, the result is grouped by tile ID, with the records inside each tile ordered by depth.

The GPU can parallelize bucket counting, prefix sums and scattering records rather than relying exclusively on pairwise comparisons. The original CUDA rasterizer uses CUB's parallel radix sort; the demo illustrates the process with a CPU implementation. It does not run CUB in the browser.

### 5.4 Back to the demo: verify the sorted buffer

Open **Sort** and press **Next pass** repeatedly to follow the five passes through the reference buffer.

![Figure 5d. The actual demo's final radix sort result](figures/en/06_sort.png)

*Figure 5d | Actual demo: after five passes, tile 5's B, A and C records occupy consecutive indices 3, 4 and 5. The next section will use this range.*

The buffer now meets both requirements: records from the same tile are contiguous, and each tile's records run from near to far by center depth.

Remember that this is still sorting Gaussian center depths, not resolving an exact visibility order for each pixel. The approximation errors and popping discussed in Lab 03 can still occur.

**Technical note: why can we sort depth bits?**

A depth of 1.3 is a float32 number. Converting it to integer 1 would discard the fractional part. Instead, we preserve its 32-bit representation and reinterpret those bits as an unsigned integer. For example, float32 1.3 has the bit pattern 0x3FA66666. For positive, finite float32 depths, unsigned ordering of those bit patterns preserves numerical ordering.

This is why tile ID and depth bits can be combined into a 64-bit key. The demo uses two 32-bit words to represent these fields, applying the same sorting idea.

## 06. Ranges: give each tile its own list

After sorting, all references remain in a single contiguous array. We don't need to allocate a separate dynamic array for every tile.

Instead, store each tile's start and end indices in that array.

Switch to **Ranges** and select tile 5.

![Figure 6. Tile 5's contiguous range](figures/en/07_ranges.png)

*Figure 6 | Actual demo: tile 5 has the half-open interval [3, 6), containing B, A and C in that order.*

Tile 5 can start at offset 3 and find its three candidates. Tile 2 has no candidates. Its range is empty, so its pixels receive only the background.

At this point, a tile doesn't need to know how many Gaussians exist in the whole scene. It only needs its own small, ordered list.

That's what makes the next step practical to parallelize.

## 07. How does a GPU turn a list into 256 pixels?

We now have a 16 × 16 tile and the Gaussians that might influence it.

In the original CUDA rasterizer, one 16 × 16 thread block renders one tile, with a thread assigned to each pixel, excluding out-of-frame pixels at the image edges.

Imagine 256 students in a classroom. Each has a different worksheet to complete, but everyone needs the same pile of books.

There's no need to send 256 students to the library separately for 256 copies of the material. They can bring a batch of books into the classroom together and put it on a shared table.

GPU shared memory is like that table. Threads cooperate to load a batch of Gaussian data from global memory, and individual pixel threads reuse it to perform their own calculations. The original CUDA renderer shares batches of up to 256 candidates.

The demo's WebGPU implementation uses a different layout: an 8 × 8 workgroup of 64 invocations. For a 16 × 16 tile, each invocation handles four pixels; for a 32 × 32 tile, it handles 16. Each batch shares up to 64 Gaussians.

Switch to **Blend** and keep the default pixel (21, 20).

![Figure 7. Per-pixel compositing and workgroup mapping](figures/en/08_blend.png)

*Figure 7 | Actual demo: invocation 37 owns the selected pixel in the WebGPU layout. Outlined pixels share that invocation. The table uses the CPU reference: B and A contribute, but C is outside this pixel's effective ellipse.*

Pixels in the same tile share the candidate list, but each pixel has its own color. Some candidates are too far from a pixel and must be skipped.

We can reduce last time's compositing equation to two lines:

**color += remaining transmittance × current alpha × Gaussian color**

**remaining transmittance *= (1 − current alpha)**

Think of transmittance as a visibility budget that starts at 100%. In Figure 7, B consumes about 10.13%, then A consumes 12.06% of the remaining budget. About 79.03% remains. C is outside the effective ellipse and consumes nothing. The background accounts for the rest, giving final RGB (47, 58, 49).

Once the remaining transmittance gets very small, evaluating more layers may hardly change the color. That's why the demo exposes an **early termination** threshold.

But one pixel finishing early doesn't mean every pixel in the workgroup has finished. Threads must still obey shared-memory synchronization. The original CUDA renderer can exit subsequent batches when the whole block is done. The demo's WebGPU shader skips further evaluations for completed pixels but continues the workgroup's batch loop and synchronization.

## 08. Are smaller tiles always better? Let's measure the work

At this point, smaller tiles might sound like an obvious win: tighter candidate lists should mean a faster renderer.

I added a comparison experiment to the demo. It freezes the scene, camera, Gaussian count and compositing rules, varying only the tile size.

Select **Wide splats**, set the Gaussian count to 2,048, keep the default camera and early termination disabled, open **Compare**, enable the load heatmap, and click **Compare tile sizes**.

![Figure 8. Workload comparison across tile sizes](figures/en/09_compare.png)

*Figure 8 | Actual demo: CPU reference counts for a frozen 640 × 360 scene at four tile sizes. A brighter heatmap tile means a longer candidate list, not more measured GPU time.*

| Tile size | Tile references | CPU candidate visits | CPU actual blends |
|---|---:|---:|---:|
| 8 × 8 | 169,507 | 10,848,448 | 6,636,684 |
| 16 × 16 | 50,502 | 12,875,776 | 6,636,684 |
| 32 × 32 | 17,472 | 17,723,136 | 6,636,684 |
| 64 × 64 | 7,459 | 30,143,488 | 6,636,684 |

Small tiles are like finer delivery zones. Each candidate is considered by fewer unrelated pixels, reducing unnecessary checks. The downside is that a Gaussian is more likely to span several tiles, creating more references and increasing sorting and buffer costs.

Large tiles have coarser candidate lists. The number of references drops from 169,507 to 7,459, but more pixels must check Gaussians that don't affect them. Candidate visits actually increase to around 30.14 million.

More interestingly, the number of actual blends is identical at all four sizes: 6,636,684. The candidate workload changed, but the Gaussian–pixel pairs that genuinely contribute did not.

The demo's two sorting-record work buffers occupy about 3,972.8 KiB at 8 × 8, compared with 174.8 KiB at 64 × 64 (excluding other data structures). It's a classic memory-versus-computation trade-off.

These are CPU reference counters, not GPU performance rankings. They don't establish 16 × 16 as universally optimal. A real GPU adds cache behavior, shared-memory capacity, register pressure, thread divergence, load imbalance and parallelism to the picture. The 64 × 64 mode is CPU-only in this demo.

## 09. Two rendering paths, one image?

The CPU rasterizer from the previous article sorts Gaussians by depth, then visits the pixels inside each projected bounding box.

The new Tile CPU path builds a list for each tile first, then visits the list from each pixel.

The two paths organize work differently. If the effective footprint, depth order, compositing rules and termination conditions remain the same, they should produce the same image.

So I didn't just compare the rendered pictures. With the preceding scene and 16 × 16 tile size unchanged, click **Show image diff**.

![Figure 9. Image difference between Tile CPU and AABB CPU](figures/en/10_diff.png)

*Figure 9 | Actual demo: the maximum difference across all 8-bit RGB channels and pixels is zero for this configuration. The dark image represents matching pixels, not the original rendered scene.*

For this experiment, organizing work into tiles changed the execution strategy without changing the output pixels. This isn't a mathematical proof of identical results for every view, input or GPU implementation.

On WebGPU-capable devices, you can also select **Tile WebGPU** to run GPU compositing and compare the output. **Measure current** warms up for three frames and reports the median of 15 measured frames. A separate GPU compute time is available when timestamp queries are supported. End-to-end timing includes CPU preprocessing, uploads, submission and waiting for GPU completion; it's not the same as kernel execution time alone.

WebGPU was unavailable in the screenshot environment, so I'm not going to attach an unverified GPU speedup figure.

## Wrapping up

Combining the first four experiments, we now have a fairly complete view of the forward 3DGS rendering pipeline:

**Project → Bin → Scan → Emit → Sort → Identify tile ranges → Composite pixels.**

Coming from traditional graphics pipelines, what interests me most isn't any individual equation. It's the change in how we organize the work.

When rendering triangles, the hardware rasterization pipeline already takes care of much of the coverage and parallel execution work. The classical 3DGS CUDA path has to organize those stages itself: decide what work to generate, where to store it, in what order to read it, and how threads can reuse the data.

Once you understand this, you stop looking only at the number of Gaussians when trying to explain why two scenes with the same primitive count perform so differently.

You also need to ask how large the projected footprints are, how many tiles they touch, how evenly the candidates are distributed, and how many pixels can finish early.

Next, I'd like to explore the distance between this educational rasterizer and a GPU-native implementation: which remaining stages can move onto the GPU, and how memory access and data layout affect performance.

---

Project and references:

- [Interactive demo](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/)
- [Demo source](../../demos/04-gaussian-rasterizer/)
- [Previous article](../03-sorting-and-blending/en.md)
- [Original paper](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)
- [Original CUDA implementation](https://github.com/graphdeco-inria/diff-gaussian-rasterization/tree/main/cuda_rasterizer)
