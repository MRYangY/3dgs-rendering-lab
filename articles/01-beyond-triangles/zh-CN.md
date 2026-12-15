# 三角形之外：通过交互实验理解 3D Gaussian Splatting

[系列目录](../../README.zh-CN.md) · [English](en.md) · [打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![Beyond Triangles — 文章封面](figures/00_cover_5x2.png)

从事多年图形引擎开发之后，我习惯于通过顶点、索引、纹理和 Shader 来理解一个三维场景。

因此，当我开始研究 3D Gaussian Splatting（3DGS）时，相比它照片级真实的渲染结果，我更想理解一个基础问题：**当我们使用 Gaussian 替代三角形时，究竟发生了什么变化？**

我没有从数百万个经过训练的高斯或者复杂的三维重建管线开始，而是利用 AI 辅助开发，构建了一个小型交互式渲染实验室。

一个环体。一个球体。一台相机。三种表示方式。

**[在线交互实验](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)** · **[项目源码](https://github.com/MRYangY/3dgs-rendering-lab)**

![三种渲染模式](figures/01_comparison.png)

*图1. 同一个场景，同一台相机，不同的场景表示方式。网格和点云使用仓库 Shader 在 OpenGL ES 中离屏渲染；高斯画面来自原始 Canvas 2D 渲染函数的实际执行。*

## 01. 同一个场景，不同的表示方式

Demo 包含450个空间采样点，三种渲染模式共用这些采样点。

| 表示方式 | 图元数量 | 渲染内容 |
|---|---:|---|
| Triangle Mesh | 896 | 相互连接的三角形 |
| Point Cloud | 450 | 离散采样点 |
| Gaussian | 450 | 具有方向的三维高斯 |

Mesh 将这些采样点连接成三角形。Point Cloud 渲染相同的位置，但不包含连接关系。Gaussian 则在每个采样位置放置一个具有方向的空间分布。

三种模式共用同一台环绕相机。切换渲染模式时，相机不会重置。这样可以更容易地观察场景表示方式及其渲染方法如何影响最终图像。

整个实现使用原生 JavaScript、WebGL 和 Canvas 2D，不需要外部三维图形框架。这是一个受控教学实验，而不是性能或同等内存预算的基准测试。

## 02. 当相机靠近时，会发生什么？

切换到 Point Cloud 模式，然后让相机靠近场景。

![不同相机距离下的点云](figures/02_point_zoom.png)

*图2. 投影后的点间距不断增大，但点本身的尺寸保持不变。使用仓库点云 Shader 离屏渲染，相机距离从5.55变化到2.85。*

在当前实现中，每个点具有固定的屏幕空间尺寸，约为3.8 CSS像素。随着相机靠近，相邻点投影到屏幕后的距离不断增大，但点本身的尺寸没有改变。因此，采样间隙会变得更加明显。

现在切换回 Triangle Mesh。顶点没有改变，但三角形定义了这些顶点之间的连接关系，并覆盖顶点之间的区域。

然后切换到 Gaussian 模式。同样的450个采样位置，现在表示具有有限渲染覆盖范围和连续透明度变化的空间分布。相邻的高斯通过相互重叠和混合，形成更加连续的视觉效果。

当然，增大点的尺寸或者提高采样密度，同样可以改善点云的覆盖率。真正重要的区别，并不是 Gaussian 比 Point 更大，而是 Gaussian 描述了一个采样位置周围的贡献如何分布。

## 03. Gaussian 不是 Point Sprite

Demo 中的每个 Gaussian 包含中心位置、两条切向轴、一条法向轴、三个标准差和基础颜色。

Gaussian 沿物体表面的切向分布较宽，沿法向分布较窄。换句话说，它们具有各向异性。

一个三维高斯可以通过中心位置和协方差矩阵描述：

**Σ₃ᴅ = R · S · Sᵀ · Rᵀ**

R 定义高斯的朝向，S 包含高斯沿主轴方向的标准差。协方差描述了高斯的空间范围与形状。

但是，渲染器最终需要确定这个三维分布如何覆盖二维图像。这就是投影过程有趣的地方。

## 04. 从三维高斯到二维椭圆

在 Demo 中开启 Gaussian outlines。高亮椭圆展示了选定 Gaussian 的2σ轮廓，同时界面会显示其投影后的长轴和短轴直径。

![两个观察角度下的高斯轮廓](figures/03_gaussian_projection.png)

*图3. Gaussian 本身没有改变，但其投影协方差会随观察视角发生变化。在本地900 × 590 CSS像素视口中，仅改变相机 yaw，高亮2σ椭圆的直径就从101 × 86变化为105 × 32 CSS像素。*

围绕场景旋转相机。即使 Gaussian 本身没有改变，投影后的椭圆也可能变宽、变窄或者改变方向。让相机靠近，其投影尺寸通常也会变大。

这一行为通过透视投影的 Jacobian 矩阵计算得到。屏幕空间协方差可以近似表示为：

**Σ₂ᴅ = J · W · Σ₃ᴅ · Wᵀ · Jᵀ**

W 是世界空间到相机空间变换的线性部分。J 是在 Gaussian 中心位置计算得到的透视投影 Jacobian。

Demo 没有显式构造完整的协方差矩阵并进行矩阵乘法，而是分别投影每个经过尺度变换的协方差轴，并累加它们的外积。核心计算如下：

```javascript
const scale = camera.focal * sample.sigma[index] / z;
const dz = -dot(camera.backward, axis);
const dx = scale * (dot(camera.right, axis) - x * dz / z);
const dy = -scale * (dot(camera.up, axis) - y * dz / z);
xx += dx * dx;
xy += dx * dy;
yy += dy * dy;
```

然后对得到的二维协方差进行分解，获取椭圆的朝向以及主轴长度。

![协方差投影原理图](figures/04_covariance.png)

*图4. 原理示意：将三维协方差投影为屏幕空间椭圆。*

这就是我希望通过 Demo 直观展示的几何区别。Gaussian Splat 不是一个始终面向相机的固定圆形 Sprite。它的屏幕空间覆盖范围取决于自身的空间协方差以及当前观察视角。

## 05. 为什么改变绘制顺序会改变画面？

开启 Alpha compositing experiment。Demo 使用固定相机展示两个相互重叠的 Gaussian：前景是橙色 Gaussian，背景是蓝色 Gaussian。两张画面使用相同的高斯位置、颜色、尺度和透明度设置。唯一改变的是绘制顺序。

![两种绘制顺序与采样像素颜色](figures/05_compositing.png)

*图5. 相同的 Gaussian，不同的合成顺序，不同的像素颜色。本地 Canvas 2D 实际读数：从远到近为 #E78657，反向为 #739AE1。具体颜色取决于视口和浏览器光栅化结果。*

对于传统的 source-over Alpha Blending，先绘制背景，再绘制前景，可以获得这两个高斯所需的前后覆盖关系。交换绘制顺序，会改变重叠区域的最终颜色。

两个图层在背景上的预期合成颜色可以表示为：

**C = αfCf + (1 − αf)αbCb + (1 − αf)(1 − αb)Cbg**

这里的 αf 和 αb 分别是前景和背景 Splat 在当前像素处的有效不透明度。前景会衰减其后方所有内容对最终颜色的贡献。交换两个图层，它们的颜色贡献也会随之改变。

这就是为什么主 Gaussian Renderer 在使用 Canvas 2D 绘制之前，会将投影后的高斯按照从远到近的顺序排列。

原始3DGS渲染器采用另一种实现：基于 Tile 的光栅化、近似深度排序以及从前向后的透射率累积。两种实现都体现了同一个基础问题：**透明度合成与顺序有关。**

## 06. 这个 Demo 实现了什么，又没有实现什么？

这是一个有意保持简单的渲染实验。Gaussian 的位置、朝向、尺度和颜色来自程序化几何，而不是通过照片训练得到。

渲染器在 CPU 上计算屏幕空间协方差，按照投影中心深度进行排序，并使用截断在3σ的 Canvas 2D 径向渐变近似高斯权重函数。Mesh 和 Point Cloud 则通过 WebGL 渲染。

![渲染架构图](figures/06_architecture.png)

*图6. 基于实验室源码绘制的原理图：使用 WebGL 渲染网格和点云，使用 CPU 协方差投影及 Canvas 2D 渲染高斯。*

2023年发表于 SIGGRAPH 的原始3DGS算法，完成了更多的工作。它通过可微分渲染，优化 Gaussian 的位置、协方差、不透明度和外观参数，从多视角图像中重建场景。训练过程中的自适应密度控制能够改善 Gaussian 的分布。随后通过专门的 GPU Rasterizer，高效渲染优化后的场景表示。

![原始3DGS训练流程](figures/07_training.png)

*图7. 原理示意：Gaussian Rendering 只是完整3DGS重建管线的一部分。*

这个 Demo 的目标不是复现整个3DGS管线，而是让三个基础渲染概念能够被直观观察：

- 使用空间分布替代孤立的采样点。
- 各向异性协方差的视角相关投影。
- 与顺序有关的透明度合成。

## 07. 这对图形引擎意味着什么？

我不认为 Gaussian Splatting 的出现意味着需要抛弃传统三角形网格。Mesh 提供了显式表面几何，对于动画、碰撞检测、物理模拟和基于材质的渲染都很有价值。Gaussian Splatting 提供了另一种表示方式，尤其适合重建真实环境的视觉外观。

对于 XR，我认为将两种技术结合起来，比单独使用其中一种更有意思。设想使用 Gaussian 重建真实环境，使用 Mesh 渲染可交互物体，再通过辅助几何实现碰撞检测和物理交互。渲染器需要支持多种场景表示，并正确处理它们之间的可见性关系。

在移动端和 XR 设备上，工程问题会变得更加有趣：

- 如何降低排序开销？
- 如何控制 Overdraw 和内存带宽？
- 如何将 Gaussian Splat 集成到已有的 GPU 渲染管线中？

这个小实验是我探索这些问题的起点。下一步，我想尝试摆脱 Canvas 2D，研究基于 GPU 的 Gaussian Rendering。

---

**3DGS Rendering Lab — 实验01：三角形之外**

[在线交互实验](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/) · [项目源码](https://github.com/MRYangY/3dgs-rendering-lab) · [原始3DGS论文](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) · [参考实现](https://github.com/graphdeco-inria/gaussian-splatting)

---

[下一篇 · 一个高斯，是怎么画到屏幕上的？](../02-single-gaussian/zh-CN.md)
