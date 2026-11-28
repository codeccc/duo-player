# HTML 效果原型

折叠屏倒影播放效果的静态原型，直接用浏览器打开即可，无需构建、无依赖。是整个项目集的「效果规格参考」——扩展与后续原生端都以此为视觉与交互基准。

## 效果演示

| 图片版 | 视频版 |
| --- | --- |
| ![图片版倒影效果](image-demo.png) | ![视频版倒影效果](video-demo.png) |

## 文件

| 文件 | 说明 |
| --- | --- |
| `iphone-duo-netflix-reflection.html` | 图片版：默认加载自制演示图 `demo-image.jpg`，也可点「选择文件」换本地图片，体验倒影与 3D 机位。 |
| `iphone-duo-netflix-video.html` | 视频版：拖入本地视频文件，双画面同源播放 + 倒影渲染。 |
| `demo-image.jpg` | 自制无版权演示图（专辑封面风）。 |
| `image-demo.png` / `video-demo.png` | 效果截图。 |

## 运行

直接用浏览器打开对应 HTML 即可。建议 Chrome / Edge 最新版（依赖 `preserve-3d`、`mask`、`filter` 等现代 CSS）。

- 图片版：打开后默认显示演示图；拖拽画面旋转机位，滚轮缩放，调节折叠角观察倒影变化。
- 视频版：把本地视频文件拖进页面，或点选择文件载入。

## 关键参数（与 docs 对应）

- 半屏宽 `W = 34em`；折叠角 `fold = 90 + open/2`，下半屏 `rotateX(186° − fold)`。
- 上半屏内倾 6°，相机默认 tilt −6° 抵消；`perspective: 1300px`；机身厚度 `--th: 1.15em`。
- 倒影：`scaleY(-1)` 铰链镜像 → `scaleY(0.84)` 底边锚定 → `blur(14px) saturate(1.22) brightness(.92) contrast(1.04)` → 渐隐遮罩 → 高光/阴影/颗粒三层。
- 机位：偏航 ±70°、俯仰 [-78°, 18°]，0.28°/px；缩放 1–2.5。

详见 ../docs/倒影效果技术实现.md 与 ../docs/3D拖拽交互技术实现.md。

## 许可

原创代码遵循仓库根 [PolyForm Noncommercial 1.0.0](../LICENSE)（禁止商用）。演示图 `demo-image.jpg` 为自制素材。