// 字体资源注册模块（文件资源随主应用入包）：把 `src/assets/fonts/*.ttf` 注册进
// asset-registry，组件经 `fontFamily` 读。AppView.tsx 顶部引一次本文件即生效。

import { setFonts } from "./asset-registry"
import caveatFont from "./assets/fonts/Caveat.ttf"

setFonts({
  caveat: caveatFont,
})
