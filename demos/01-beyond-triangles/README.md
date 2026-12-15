# 三角形之外

[打开在线演示](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/) · [Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/01-beyond-triangles/)

![演示录屏，展示点云、高斯投影和透明度合成](experiment.gif)

打开 [`index.html`](index.html) 即可运行。Demo 使用原生 JavaScript、WebGL 和 Canvas 2D，样例几何在浏览器内生成。

界面默认使用英文。右上角可在英文和简体中文之间切换，浏览器支持本地存储时会记住选择。

## 怎样观察

1. 拖动视口旋转，使用滚轮、双指缩放或 `+` / `−` 按钮改变距离。视口也支持方向键旋转和 `+` / `−` 缩放。
2. 在同一视角切换三种表示。Mesh 把采样顶点连成三角面。Point Cloud 用固定屏幕尺寸画同一批顶点，调节**点大小**或拉近相机观察采样间隙。Gaussian 以每个顶点为中心放置一个有方向的三维高斯，**高斯缩放**统一调整各轴的标准差。
3. 在 Gaussian 模式开启**只看单个高斯**，相机会绕高亮样本旋转。打开**高斯轮廓**可描出 `2σ` 椭圆，面板显示长、短轴直径。关闭单高斯观察后，相机的旋转中心回到整个场景。
4. 在 Gaussian 模式开启透明度合成实验。在固定相机下比较同一对彩色高斯，跨面板观察重叠处的中心像素。Canvas 2D 的 `source-over` 按远到近绘制时，近处的暖色覆盖在远处的蓝色上。

## 代码入口

| 文件 | 内容 |
| --- | --- |
| [`src/scene.js`](src/scene.js) | 程序生成的环体和球体、共用相机、用于高斯投影的透视雅可比和协方差分解 |
| [`src/render.js`](src/render.js) | WebGL 深度测试及三角面/点绘制、辅助轴、Canvas 2D 高斯椭圆与透明度合成 |
| [`src/main.js`](src/main.js) | 模式切换、相机交互、视口更新和固定视角的排序实验 |
| [`src/locale.js`](src/locale.js) | 中英界面文字、动态读数与语言偏好 |

高斯的中心来自网格顶点，协方差轴沿几何切向和法向，尺寸由场景代码设定。透视投影在高斯中心做一阶近似，画面截断在 `3σ`，合成按投影中心的深度排序。这些选择适合逐步查看表示和合成过程。

核心几何检查可以从仓库根目录用 `node --test demos/01-beyond-triangles/scene.test.cjs` 运行。
