// 界面贴纸图标资源注册模块（文件资源随主应用入包）：把
// `src/assets/ui/*.png|webp` 注册进 asset-registry，组件经 `uiIcon` 读。
// 跨目录宿主（组件画廊）用自身目录内的原生资源注册，见 gen-ui-assets.mjs。
// App.tsx 顶部引一次本文件即生效。

import type { ImageAsset } from "nsgo"
import { setUiIcons } from "./asset-registry"

import taskClipboardPng from "./assets/ui/task-clipboard.png"
import tabAppsWebp from "./assets/ui/tab-apps.webp"
import tabCommsWebp from "./assets/ui/tab-comms.webp"
import tabHomeWebp from "./assets/ui/tab-home.webp"
import tabMemoryWebp from "./assets/ui/tab-memory.webp"
import tabTasksWebp from "./assets/ui/tab-tasks.webp"

setUiIcons({
  "task-clipboard": taskClipboardPng,
  "tab-home": tabHomeWebp,
  "tab-tasks": tabTasksWebp,
  "tab-memory": tabMemoryWebp,
  "tab-apps": tabAppsWebp,
  "tab-comms": tabCommsWebp,
})
