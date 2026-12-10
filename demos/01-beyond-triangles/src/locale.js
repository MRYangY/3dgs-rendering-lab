const chineseText = {
  title: '三角形之外 · 三维场景表示实验',
  lab: '3DGS 渲染实验室',
  language: '界面语言',
  heading: '三角形之外',
  subtitle: '用同一台相机，观察同一个场景的三种表示。',
  scene: '三维场景',
  viewport: '可交互三维视口',
  cameraHelp: '拖动旋转 · 滚轮或双指缩放',
  keyboardHelp: ' · 方向键旋转',
  cameraControls: '相机控制',
  zoomOut: '缩小',
  zoomIn: '放大',
  reset: '重置视角',
  controls: '实验控制',
  representation: '场景表示',
  meshName: '三角网格',
  mesh: '相连的三角面',
  pointsName: '点云',
  points: '离散采样点',
  gaussianName: '高斯',
  gaussian: '有方向的高斯',
  pointSize: '点大小',
  gaussianScale: '高斯缩放',
  aids: '观察辅助',
  guides: '辅助网格和坐标轴',
  outlines: '高斯轮廓',
  isolate: '只看单个高斯',
  sorting: '透明度合成实验',
  sortingTitle: '交换绘制顺序',
  sortingIntro: '固定视角下，橙色高斯在近处，蓝色高斯在远处。两张图只交换绘制顺序。',
  farFirst: '远 → 近',
  correct: '正确',
  farFirstCanvas: '从远到近合成，重叠区域以近处橙色为主。',
  nearFirst: '近 → 远',
  reversed: '反转',
  nearFirstCanvas: '从近到远合成，重叠区域以远处蓝色为主。',
  centerPixel: '中心像素',
};

const dynamicText = {
  en: {
    mesh: ['triangles', 'Triangles fill the space between vertices.'],
    points: ['sample points', 'Zoom in to widen the gaps. The points keep the same screen size.'],
    gaussian: ['Gaussians', 'Isolate one Gaussian and orbit to see its 2σ ellipse change.'],
    singleGaussian: 'Gaussian',
    footprint: 'Highlighted ellipse diameter',
    webglError: 'WebGL is unavailable. Switch to Gaussian, or enable WebGL and reopen the demo.',
  },
  'zh-CN': {
    mesh: ['个三角面', '三角面填满了顶点之间的区域。'],
    points: ['个采样点', '放大后，点仍保持固定的屏幕尺寸，采样间隙会变宽。'],
    gaussian: ['个高斯', '选择只看单个高斯，再旋转相机观察 2σ 椭圆的变化。'],
    singleGaussian: '个高斯',
    footprint: '高亮椭圆直径',
    webglError: '当前浏览器无法启用 WebGL。可切到高斯模式，或在启用 WebGL 后重新打开。',
  },
};

const localizedElements = Array.from(document.querySelectorAll('[data-i18n]'), element => {
  const attributes = element.dataset.i18nAttributes?.split(' ') ?? [];
  const english = attributes.length ? element.getAttribute(attributes[0]) : element.textContent;
  return { element, attributes, english };
});
const languageButtons = document.querySelectorAll('[data-language]');
const languageKey = '3dgs-beyond-triangles-language';

function savedLanguage() {
  try {
    return localStorage.getItem(languageKey) === 'zh-CN' ? 'zh-CN' : 'en';
  } catch {
    return 'en';
  }
}

function rememberLanguage(language) {
  try {
    localStorage.setItem(languageKey, language);
  } catch {
    // The current page still switches languages if the browser restricts local file storage.
  }
}

function translatePage(language) {
  document.documentElement.lang = language;
  for (const { element, attributes, english } of localizedElements) {
    const text = language === 'en' ? english : chineseText[element.dataset.i18n];
    if (attributes.length) {
      for (const attribute of attributes) element.setAttribute(attribute, text);
    } else {
      element.textContent = text;
    }
  }
  for (const button of languageButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
}
