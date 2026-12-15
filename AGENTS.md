# 3DGS Rendering Lab 发布规范

新增或更新 Demo 时，保持系列的深色界面、英文默认语言和简体中文切换。发布每篇 Demo 前完成以下检查。

- 在 Demo 目录放置可直接运行的 index.html、README.md 和真实交互录制的 experiment.gif。录屏沿用英文界面，宽约 1024 px、10 fps、循环播放，展示主要操作和结果，避免裁掉关键面板。
- 根目录 README.md 和 README.zh-CN.md 的对应章节保持相同顺序。依次展示标题、简介、对应语言的文章链接（已发布时）、GitHub Pages 在线演示、GIF 和操作要点。
- Demo 自己的 README 顶部也要有中英文在线入口和同一张 GIF。在线入口使用 https://mryangy.github.io/3dgs-rendering-lab/demos/<目录名>/，本地 HTML 路径只用于离线说明。
- 运行 node --test demos/publication.test.cjs 和各实验测试。部署后验证在线页面可打开。
