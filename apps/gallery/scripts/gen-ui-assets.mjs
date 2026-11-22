// 从 shared/ui 同步页面预览所需的图标资源到画廊自己的 `src/assets/` 并生成
// `../src/ui-assets.gen.ts`（原生 ImageAsset 静态导入，不再把 1.2 MB base64 塞进 JS/bytecode）。
//
// 为什么不用 data: URL：把图片 base64 编进 JS 会把画廊 bundle.nshc 字节码撑过
// NSH dev server WebSocket 的 16 MiB 单帧上限（tungstenite 默认 max_frame_size），
// 导致宿主连接即断开、无限重连。头像已在 `src/assets/portraits/`（由
// `AgentFacePortraits.ts` 导出 `FACE_IMAGES`），这里只同步体积很小的 apps/ 与
// brands/ 图标并以原生资源导入。
//
// 重跑：node apps/gallery/scripts/gen-ui-assets.mjs（shared/ui 资源变更后）。

import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(fileURLToPath(import.meta.url), "../../../..");
const SRC_APPS = path.join(REPO, "shared/ui/src/assets/apps");
const SRC_BRANDS = path.join(REPO, "shared/ui/src/assets/brands");
const SRC_UI = path.join(REPO, "shared/ui/src/assets/ui");
const DST_APPS = path.join(REPO, "apps/gallery/src/assets/apps");
const DST_BRANDS = path.join(REPO, "apps/gallery/src/assets/brands");
const DST_UI = path.join(REPO, "apps/gallery/src/assets/ui");
const OUT = path.join(REPO, "apps/gallery/src/ui-assets.gen.ts");

const APP_ASSETS = [
	["appleCalendarPng", "apple-calendar.png", ["calendar", "apple-calendar"]],
	["appleHealthPng", "apple-health.png", ["health", "apple-health"]],
	["appleHomePng", "apple-home.png", ["home", "apple-home"]],
	["appleMailPng", "apple-mail.png", ["mail", "apple-mail"]],
	["appleMapsPng", "apple-maps.png", ["maps", "apple-maps"]],
	["appleMusicPng", "apple-music.png", ["music", "apple-music"]],
	["appleNotesPng", "apple-notes.png", ["notes", "apple-notes"]],
	["applePhotosPng", "apple-photos.png", ["photos", "apple-photos"]],
	["appleRemindersPng", "apple-reminders.png", ["reminders", "apple-reminders"]],
	["appleWeatherPng", "apple-weather.png", ["weather", "apple-weather"]],
	["gmailSvg", "gmail.svg", ["gmail"]],
	["outlookSvg", "outlook.svg", ["outlook"]],
	["gcalSvg", "gcal.svg", ["gcal"]],
	["outlookCalendarSvg", "outlook-calendar.svg", ["outlook-calendar"]],
];

const BRAND_ASSETS = [
	["googleBrandSvg", "google.svg", "google"],
	["microsoftBrandSvg", "microsoft.svg", "microsoft"],
	["outlookBrandSvg", "outlook.svg", "outlook"],
];

const UI_ASSETS = [
	["taskClipboardPng", "task-clipboard.png", "task-clipboard"],
];

mkdirSync(DST_APPS, { recursive: true });
mkdirSync(DST_BRANDS, { recursive: true });
mkdirSync(DST_UI, { recursive: true });

for (const [, file] of APP_ASSETS) {
	copyFileSync(path.join(SRC_APPS, file), path.join(DST_APPS, file));
}
for (const [, file] of BRAND_ASSETS) {
	copyFileSync(path.join(SRC_BRANDS, file), path.join(DST_BRANDS, file));
}
for (const [, file] of UI_ASSETS) {
	copyFileSync(path.join(SRC_UI, file), path.join(DST_UI, file));
}

const lines = [];
lines.push("// 由 scripts/gen-ui-assets.mjs 生成——不要手改；shared/ui 资源变更后重跑。");
lines.push("// 使用画廊目录内的原生 ImageAsset 静态导入，避免 base64 撑爆 dev server 的 16 MiB WebSocket 帧上限。");
lines.push("");
lines.push('import type { ImageAsset } from "nsh";');
lines.push('export { FACE_IMAGES } from "./AgentFacePortraits";');
lines.push("");
for (const [ident, file] of APP_ASSETS) {
	lines.push(`import ${ident} from "./assets/apps/${file}";`);
}
lines.push("");
for (const [ident, file] of BRAND_ASSETS) {
	lines.push(`import ${ident} from "./assets/brands/${file}";`);
}
lines.push("");
for (const [ident, file] of UI_ASSETS) {
	lines.push(`import ${ident} from "./assets/ui/${file}";`);
}
lines.push("");
lines.push("/** 应用角标（AppId 及别名 → 原生资源）。 */");
lines.push("export const APP_ICONS: Partial<Record<string, ImageAsset>> = {");
for (const [ident, , keys] of APP_ASSETS) {
	for (const key of keys) {
		lines.push(`\t${JSON.stringify(key)}: ${ident},`);
	}
}
lines.push("};");
lines.push("");
lines.push("/** 品牌徽标（→ 原生资源）。 */");
lines.push("export const BRAND_SVGS: Partial<Record<string, ImageAsset>> = {");
for (const [ident, , key] of BRAND_ASSETS) {
	lines.push(`\t${JSON.stringify(key)}: ${ident},`);
}
lines.push("};");
lines.push("");
lines.push("/** 界面贴纸图标（→ 原生资源）。 */");
lines.push("export const UI_ICONS: Partial<Record<string, ImageAsset>> = {");
for (const [ident, , key] of UI_ASSETS) {
	lines.push(`\t${JSON.stringify(key)}: ${ident},`);
}
lines.push("};");
lines.push("");

writeFileSync(OUT, lines.join("\n"));
console.log(`ui-assets.gen.ts：复用 12 头像 + 同步 ${APP_ASSETS.length} 角标 + ${BRAND_ASSETS.length} 徽标 + ${UI_ASSETS.length} 贴纸图标`);
