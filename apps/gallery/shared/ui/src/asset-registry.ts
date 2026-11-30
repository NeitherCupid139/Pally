// 跨 app 资源接缝 —— 组件读本 app 的二进制资源（png / webp / svg）都走这里，
// 不直接 import 资源文件：nsh 打包器要求「the files an app imports ship with
// it」，资源必须在各 app 自己的目录里才能随包（软链会被 canonicalize 拒，
// 没有 app 目录之外的资源根配置）。
//
// 主应用在入口注册文件资源（`face-assets.ts` / `app-icons.ts`，App.tsx 顶部
// 引一次）；组件画廊这类跨目录宿主由生成脚本换成 data: URL 注册
// （`apps/gallery/scripts/gen-ui-assets.mjs` → `apps/gallery/src/ui-assets.gen.ts`，
// 引擎实测支持 data: URL 图片，2026-11-18 真宿主 onLoad 验证）。
// 未注册时的兜底是 1×1 透明 png：headless / 未接资源的宿主不崩，只是图不可见。

import type { ImageAsset } from "nsgo"
import type { AgentFacePortrait } from "../../components/src/kit/agent-face"
import { FACE_BY_ID, FACE_SPECS, type FaceId } from "../../components/src/kit/agent-face-portraits"
import type { AppId } from "./data"

/** 1×1 透明 png（RGBA）：未注册资源时的兜底。 */
const BLANK: ImageAsset = {
  url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
  size: { width: 1, height: 1 },
}

/** 资源形态：导入的资源对象，或 data: URL 字符串（`Image.src` 两者都收）。 */
type AssetSource = ImageAsset | string

let faces: Record<FaceId, AssetSource> | null = null
let icons: Partial<Record<AppId | string, AssetSource>> | null = null
let brands: Partial<Record<string, AssetSource>> | null = null
let uiIcons: Partial<Record<string, AssetSource>> | null = null
let fonts: Partial<Record<string, string>> | null = null

/** 注册助理头像底图（FaceId → 资源），宿主入口调一次。 */
export function setFaceImages(map: Record<FaceId, AssetSource>): void {
  faces = map
}

/** 注册应用角标（AppId 及别名 → 资源），宿主入口调一次。 */
export function setAppIcons(map: Partial<Record<AppId | string, AssetSource>>): void {
  icons = map
}

/** 注册品牌徽标（google / microsoft / outlook → svg 资源），宿主入口调一次。 */
export function setBrandSvgs(map: Partial<Record<string, AssetSource>>): void {
  brands = map
}

/** 注册界面贴纸图标（任务 tab 等），宿主入口调一次。 */
export function setUiIcons(map: Partial<Record<string, AssetSource>>): void {
  uiIcons = map
}

/** 注册自定义字体族名（`.ttf` / `.otf` 导入值），宿主入口调一次。 */
export function setFonts(map: Partial<Record<string, string>>): void {
  fonts = map
}

/** 助理头像底图（脸框标定随 spec 走，图未注册时给透明兜底）。 */
export function facePortrait(id: FaceId): AgentFacePortrait {
  const spec = FACE_BY_ID[id] ?? FACE_SPECS[0]!
  return { label: spec.label, src: (faces && faces[spec.id]) ?? BLANK, face: spec.face }
}

/** 应用角标资源：先查实名，再查 `apple-` 前缀别名（calendar → apple-calendar）。 */
export function appIcon(id: AppId | string): AssetSource | undefined {
  return icons?.[id] ?? (id.startsWith("apple-") ? undefined : icons?.[`apple-${id}`])
}

/** 品牌徽标资源（github 等无 svg 的由组件回落矢量标）。 */
export function brandSvg(id: string): AssetSource | undefined {
  return brands?.[id]
}

/** 界面贴纸图标资源（未注册返回 undefined，调用方回落 Icons 字标）。 */
export function uiIcon(name: string): AssetSource | undefined {
  return uiIcons?.[name]
}

/** 自定义字体族名（未注册返回 undefined，调用方回落系统默认字体）。 */
export function fontFamily(name: string): string | undefined {
  return fonts?.[name]
}
