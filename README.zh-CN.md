# 3DGS 渲染实验室

[English](README.md) · **简体中文**

面向图形渲染引擎开发者的 3D Gaussian Splatting（3DGS）系列文章和交互 Demo。

## 01 · 三角形之外

如果不使用传统的三角形网格，我们还能如何表示和渲染一个三维世界？第一个 Demo 在同一场景和相机下对比三角网格、点云和高斯泼溅。配套文章待发布。

[打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![演示录屏，依次展示点大小、高斯缩放、单高斯观察和透明度合成](demos/01-beyond-triangles/experiment.gif)

- 旋转和缩放相机，切换表示方式，对比它们如何覆盖屏幕。放大点云可以看清采样间隙。
- 在点云模式调节**点大小**，在高斯模式调节**高斯缩放**。
- 开启**只看单个高斯**和**高斯轮廓**，旋转相机观察投影椭圆的变化。
- 在高斯模式下开启透明度合成实验，对比同一对重叠高斯在两种绘制顺序下的结果。

## 02 · 一个高斯，是怎么画到屏幕上的？

用浏览器打开[单高斯实验台](demos/02-single-gaussian/index.html)，切换到中文。拖动左图环绕相机，调整椭球的缩放和旋转，再点击右图取样，查看该像素的高斯权重和透明度。实验使用 Canvas 2D，可离线运行。

## 本地运行

克隆或下载仓库，用支持 WebGL 的浏览器打开 `demos/01-beyond-triangles/index.html`。Demo 使用原生 JavaScript、WebGL 和 Canvas 2D。界面默认使用英文，右上角可切换到简体中文。

[Demo 目录](demos/01-beyond-triangles/) · [实现说明](demos/01-beyond-triangles/README.md)

如果已安装 Node.js，可在仓库根目录运行几何检查。

```bash
node --test demos/01-beyond-triangles/scene.test.cjs
```

## 许可证

本项目采用 [MIT 许可证](LICENSE)。使用、修改或分发代码时，保留版权和许可证声明即可。
