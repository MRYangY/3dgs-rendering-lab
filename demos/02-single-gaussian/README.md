# 一个高斯，是怎么画到屏幕上的？

[在线运行演示](https://mryangy.github.io/3dgs-rendering-lab/demos/02-single-gaussian/) · [Open the live demo](https://mryangy.github.io/3dgs-rendering-lab/demos/02-single-gaussian/)

![演示录屏，展示椭球旋转、球体和薄片切换、相机环绕与像素取样](experiment.gif)

下载后用浏览器打开 [index.html](index.html) 即可离线运行。右上角可切换中文。

## 建议的观察顺序

1. 保留默认选中的像素 (98, 71)，把旋转 Z 从 32° 调到 −32°，观察 Alpha 从 0.6338 降到 0.1927。
2. 切换到球体，拖动左图环绕相机。换成薄片，再试一次，观察右图等高线的变化。
3. 点击「全部重置」，打开像素网格。在右图中点击取样，用方向键移动到 (98, 89)。它和默认取样点到中心的距离相同，Alpha 却只有 0.2555。

## 代码导览

| 文件 | 内容 |
| --- | --- |
| [math.js](math.js) | 计算椭球半轴、屏幕空间协方差、像素权重和 Alpha。相机始终朝向高斯中心，投影在中心处做线性近似。 |
| [lab.js](lab.js) | 用 Canvas 2D 绘制世界空间视图和 161 × 161 像素的热力图，处理相机和像素取样交互。 |
| [math.test.cjs](math.test.cjs) | 检查投影尺度、球体旋转不变性、等高线与薄片的数值稳定性。 |
