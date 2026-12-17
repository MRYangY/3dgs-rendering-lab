# 3DGS 渲染实验室

[English](README.md) · **简体中文**

面向图形渲染引擎开发者的 3D Gaussian Splatting（3DGS）系列文章和交互 Demo。

## 01 · 三角形之外

如果不使用传统的三角形网格，我们还能如何表示和渲染一个三维世界？第一个 Demo 在同一场景和相机下对比三角网格、点云和高斯泼溅。

**[阅读中文文章](articles/01-beyond-triangles/zh-CN.md)** · [打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![演示录屏，依次展示点大小、高斯缩放、单高斯观察和透明度合成](demos/01-beyond-triangles/experiment.gif)

- 旋转和缩放相机，切换表示方式，对比它们如何覆盖屏幕。放大点云可以看清采样间隙。
- 在点云模式调节**点大小**，在高斯模式调节**高斯缩放**。
- 开启**只看单个高斯**和**高斯轮廓**，旋转相机观察投影椭圆的变化。
- 在高斯模式下开启透明度合成实验，对比同一对重叠高斯在两种绘制顺序下的结果。

## 02 · 一个高斯，是怎么画到屏幕上的？

三维椭球投影到屏幕上，怎么就成了一个边缘柔和的椭圆？第二个 Demo 只画一个高斯，可以一路追到单个像素的 Alpha 值。

**[阅读中文文章](articles/02-single-gaussian/zh-CN.md)** · [打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/02-single-gaussian/)

![演示录屏，展示椭球旋转、球体和薄片切换、相机环绕与像素取样](demos/02-single-gaussian/experiment.gif)

- 调整**缩放**和**旋转**，观察投影椭圆的大小和朝向。
- 切换**球体**和**薄片**，拖动左图环绕相机，对比两者的投影。
- 开关**包围盒**、**等高线**和**像素网格**，观察高斯在屏幕上的覆盖范围。
- 点击右图，用方向键逐个像素移动，比较相邻像素的高斯权重和 Alpha 值。

## 03 · 多个高斯重叠时，像素的颜色由谁决定？

旋转相机、交换深度顺序，点击像素查看每层的颜色贡献。调整提前终止阈值，对比合成次数和颜色误差。

**[阅读中文文章](articles/03-sorting-and-blending/zh-CN.md)** · [打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/03-sorting-and-blending/)

![演示录屏，展示高斯排序、相机旋转、像素取样和提前终止](demos/03-sorting-and-blending/experiment.gif)

- 切换到**两个高斯**，交换合成顺序，对比中心像素的 RGB。
- 拖动世界空间视图观察高斯分布，拖动渲染结果旋转相机，点击像素查看每层贡献。
- 增加层数并调整**终止阈值**，比较合成次数和颜色误差。

## 04 · Gaussian 光栅化

跟踪一个 Gaussian 如何经过 Tile 分桶、前缀和、基数排序与像素合成。对比 CPU 上的工作量，并在支持 WebGPU 的设备上运行 GPU 合成。

**[阅读中文文章](articles/04-gaussian-rasterizer/zh-CN.md)** · [打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/04-gaussian-rasterizer/)

![演示录屏，展示 Tile 覆盖、前缀和、基数排序与负载对比](demos/04-gaussian-rasterizer/experiment.gif)

- 拖动 Gaussian 跨越 Tile 边界，在**前缀和**和**生成引用**中追踪它的记录。
- 逐趟查看**排序**，在**区间**里选择一个 Tile，再检查候选怎样合成到一个像素。
- 对比不同 Tile 尺寸的负载和缓冲开销，再测量当前渲染器的耗时。

## 本地运行

克隆或下载仓库，用支持 WebGL 的浏览器打开 `demos/01-beyond-triangles/index.html`。Demo 使用原生 JavaScript、WebGL 和 Canvas 2D。界面默认使用英文，右上角可切换到简体中文。

[Demo 目录](demos/01-beyond-triangles/) · [实现说明](demos/01-beyond-triangles/README.md)

第二个 Demo 用浏览器打开 `demos/02-single-gaussian/index.html` 即可离线运行。

[Demo 目录](demos/02-single-gaussian/) · [实现说明](demos/02-single-gaussian/README.md)

第三个 Demo 可离线打开 `demos/03-sorting-and-blending/index.html`，请保留前两篇的目录结构。

[Demo 目录](demos/03-sorting-and-blending/) · [实现说明](demos/03-sorting-and-blending/README.md)

直接打开 `demos/04-gaussian-rasterizer/index.html` 可使用 CPU 模式。支持 WebGPU 时，可通过本地服务或 HTTPS 启用 GPU 合成。

[Demo 目录及操作说明](demos/04-gaussian-rasterizer/)

如果已安装 Node.js，可在仓库根目录运行实验和发布检查。

```bash
node --test demos/01-beyond-triangles/scene.test.cjs
node --test demos/02-single-gaussian/math.test.cjs
node --test demos/03-sorting-and-blending/renderer.test.cjs
node --test demos/04-gaussian-rasterizer/rasterizer.test.cjs
node --test demos/publication.test.cjs
```

## 许可证

本项目采用 [MIT 许可证](LICENSE)。使用、修改或分发代码时，保留版权和许可证声明即可。