# RB22 车房与 Spa 展示

本项目为非官方、非商业的 Blender 学习展示。车房页面及 Spa 页面保留原作者、来源及适用许可的署名，第三方素材继续适用各自条款。源码仓库的公开可见性不改变这些条款。

[打开公开演示](https://glistening-mermaid-b3ea18.netlify.app/) · [直接进入 Spa 赛道](https://glistening-mermaid-b3ea18.netlify.app/spa)

## 构建和预览

运行 `npm ci`、`npm run build` 和 `npm run preview`。构建目录为 `dist/`，车房入口是 `index.html`，Spa 入口是 `spa.html`。两条 Windows v02 影片、默认转播以及四条备用或演示影片以 HLS VOD 交付。

网页源码包含用于构建的代码、清单和小型资源。媒体分片随独立的 Netlify 构建包交付。需要从源码重建带视频的版本时，先把部署包中 `media/spa` 下的七个 `*-hls` 子目录按原层级复制到 `public/media/spa`，包括位于 `segments` 和 `windows-v02` 下的目录，再运行构建。将整个 `dist/` 作为一次完整部署上传；源码仓库可独立发布。影片采用 stream copy，浏览器通过原生 HLS 或随构建提供的 hls.js 播放。

## 主要署名

- Circuit de Spa-Francorchamps 2022 layout 由 Dave Love SketchFab（@Tyler_Dave）制作。本站调整了路面与材质、18 号车库和镜头。 [作者原页](https://sketchfab.com/3d-models/circuit-de-spa-francorchamps-2022-layout-ac681fbf548144498c130c3aa0adeb54) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- live formula 1 racing 由 Geoff Bremner 录制，经截取与其他配声混合。 [原录音](https://freesound.org/people/Geoff-Bremner-Audio/sounds/752264/) · [Sound by Geoff Bremner](https://linktr.ee/gbaudio) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)
- F1 BR 06 Engine Starts.wav 由 rfhache 录制，经剪辑与电平处理后混入点火声。其余音源、车房及车模署名见网页。 [原录音](https://freesound.org/people/rfhache/sounds/44771/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
