# Duo 倒影特效 · 项目集

围绕同一个「折叠屏倒影播放」效果的多端项目集合：上半屏是真画面，下半屏像黑玻璃一样映出模糊、压暗、向前渐隐的倒影，支持 3D 机位与折叠角调节。

本仓库按 **项目分目录** 组织，根目录放统一的许可与说明。每个子项目可独立运行/安装，后续新增端（PC 工具、Widget 等）会以新目录加入。

> ⚠️ 授权：原创代码采用 [PolyForm Noncommercial 1.0.0](./LICENSE) —— **可学习、可修改、可非商业分发，禁止商用**。
> 这是「源码可见（source-available）」许可，不是 OSI 认证的「开源」。第三方组件（如 hls.js）仍按其各自许可独立授权，详见 [NOTICE](./NOTICE)。

![Duo Player 效果](screenshots/01-hero.png)

## 子项目

| 目录 | 项目 | 形态 | 状态 |
| --- | --- | --- | --- |
| [`html-prototype/`](html-prototype/) | HTML 效果原型 | 浏览器直接打开的静态页（图片版 + 视频版） | ✅ 可用 |
| [`extension/`](extension/) | Duo Player 浏览器扩展 | Manifest V3（Chrome / Edge），已上架 [Chrome 网上应用店](https://chromewebstore.google.com/detail/mbddbopnhphaaemcmogagaambiepndnd) | ✅ 可用 |
| `pc-tool/` | PC 端工具 | 原生桌面小工具 / 播放器 | 🗓️ 规划中 |
| `widget/` | 桌面 Widget | 系统小组件 / 壁纸 | 🗓️ 规划中 |

> 规划中的目录尚未创建，落地时会补充各自的 README 与源码。

## 共享资料

| 目录 | 内容 |
| --- | --- |
| [`docs/`](docs/) | 跨项目技术文档：[倒影效果技术实现](docs/倒影效果技术实现.md)、[3D 拖拽交互技术实现](docs/3D拖拽交互技术实现.md)、[后续研发方向](docs/后续研发方向.md) |
| [`screenshots/`](screenshots/) | 效果截图（README 与文档配图） |

## 效果一览

| 全屏播放 | 影院模式 |
| --- | --- |
| ![全屏](screenshots/02-fullscreen.png) | ![影院](screenshots/03-theater.png) |

- **倒影管线**：同源画面 → 铰链镜像 `scaleY(-1)` → 底边锚定压缩 → 模糊/饱和/亮度/对比度 → 渐隐遮罩 → 高光/阴影/颗粒三层叠加 → 环境光均值取色。
- **3D 机位**：`preserve-3d` + `perspective`，偏航 ±70°、俯仰 [-78°, 18°]，折叠角联动下半屏翻转。
- **视频接力**（扩展）：嗅探页面 `.mp4` / `.m3u8`，悬停播放器浮出气泡，一键在浮层里播放；右下角图标可收起/展开，收起不中断播放。

## 快速开始

- **跑原型**：浏览器打开 [`html-prototype/`](html-prototype/) 里的 HTML，详见其 [README](html-prototype/README.md)。
- **装扩展**：从 [Chrome 网上应用店](https://chromewebstore.google.com/detail/mbddbopnhphaaemcmogagaambiepndnd)一键安装，或开发者模式加载 [`extension/`](extension/) 源码，详见其 [README](extension/README.md)。

## 许可

- 原创代码：[PolyForm Noncommercial 1.0.0](./LICENSE)（禁止商用），适用于本仓库所有子项目的原创部分。
- hls.js：[MIT](extension/vendor/hls.js.LICENSE.txt)。
- 分发时请保留 `LICENSE` 与 `NOTICE`。