# 04 · Gaussian Rasterizer Lab

[English article](../../articles/04-gaussian-rasterizer/en.md) · [中文文章](../../articles/04-gaussian-rasterizer/zh-CN.md)

[Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/) · [打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/)

![Interactive recording of binning, prefix sums, radix sorting, and tile comparison](experiment.gif)

## Try the experiment

1. In **Bin**, drag Gaussian A across a tile boundary. **Scan** shows the exclusive prefix sum and the write interval for each Gaussian. **Emit** shows the records written to that interval.
2. Reset the scene and choose **Sort**. Pick Tile 5 and step through the radix passes. Under **Ranges**, its final interval is `[3, 6)`, with B, A, then C.
3. Choose **Blend** and click a pixel. Follow its transmittance, then try **Compare** to see how 8, 16, 32, and 64-pixel tiles change the workload. **Tile WebGPU** runs the blend on the GPU at 8, 16, and 32 pixels when available.

## 操作步骤

1. 在**分桶**里拖动 Gaussian A 跨过 Tile 边界。到**前缀和**查看写入区间，再到**生成引用**查看该区间里的记录。
2. 重置场景并进入**排序**。选中 Tile 5，逐趟查看 Radix Sort。**区间**中的最终结果是 `[3, 6)`，顺序为 B、A、C。
3. 在**合成**中点取像素，观察透射率和颜色贡献。进入**对比**，查看四档 Tile 尺寸下的工作量。支持 WebGPU 时，8、16、32 像素档可启用 GPU 合成。

## Offline and measurement

Open [index.html](index.html) directly for the CPU path, keeping the repository's `demos` directory structure. Use HTTPS or a local server with a WebGPU-capable browser for GPU compositing. Projection, binning, and radix sort run on the CPU in both modes. The original CUDA path uses a conservative square for tile overlap. This demo bins by the axis-aligned bounds of the 3σ ellipse, and the AABB CPU comparison uses Demo 03's square traversal.

**Compare tile sizes** reports CPU reference counters for a frozen scene. **Measure current** samples the current backend after warmup. GPU compute timestamps depend on device support, and GPU end-to-end timing includes CPU preprocessing, upload, and submission through completion. **Show image diff** compares the CPU AABB reference with the other path.

直接打开 [index.html](index.html) 可离线使用 CPU 模式，请保留仓库的 `demos` 目录结构。WebGPU 合成需要支持的浏览器，以及 HTTPS 或本地服务。两种模式都在 CPU 上执行投影、分桶与排序。

```sh
node --test demos/04-gaussian-rasterizer/rasterizer.test.cjs demos/publication.test.cjs
```
