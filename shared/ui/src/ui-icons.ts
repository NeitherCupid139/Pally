// 界面贴纸图标资源注册模块（文件资源随主应用入包）：把
// `src/assets/ui/*.png` 注册进 asset-registry，组件经 `uiIcon` 读。
// 跨目录宿主（组件画廊）用自身目录内的原生资源注册，见 gen-ui-assets.mjs。
// App.tsx 顶部引一次本文件即生效。

import type { ImageAsset } from "nsh"
import { setUiIcons } from "./asset-registry"

import taskClipboardPng from "./assets/ui/task-clipboard.png"

setUiIcons({ "task-clipboard": taskClipboardPng })
