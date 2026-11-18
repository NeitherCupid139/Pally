// 从 shared/ui 的资源文件生成画廊的 data: URL 注册表（`../src/ui-assets.gen.ts`）。
//
// 为什么：nsh 打包器要求「the files an app imports ship with it」——资源必须在
// app 自己的目录里才能随包，跨目录的 shared/ui 资源进不了画廊的 bundle（软链
// 也会被 canonicalize 拒）。引擎支持 data: URL 图片（2026-11-18 真宿主 onLoad
// 实测），所以走 gen-icons 的先例：生成 TS 数据随包。接缝与注册见
// shared/ui/src/asset-registry.ts。
//
// 重跑：node apps/gallery/scripts/gen-ui-assets.mjs（资源文件变更后）。
// 产物入 git，与 icons-used.ts 同口径。

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(fileURLToPath(import.meta.url), "../../../..");
const PORTRAITS = path.join(REPO, "shared/ui/src/assets/portraits");
const APPS = path.join(REPO, "shared/ui/src/assets/apps");
const BRANDS = path.join(REPO, "shared/ui/src/assets/brands");
const OUT = path.join(REPO, "apps/gallery/src/ui-assets.gen.ts");

const mime = (file) => {
	if (file.endsWith(".svg")) return "image/svg+xml";
	if (file.endsWith(".png")) return "image/png";
	return "image/webp";
};
const dataUrl = (dir, file) =>
	`data:${mime(file)};base64,${readFileSync(path.join(dir, file)).toString("base64")}`;

/** 与主应用 face-assets.ts / app-icons.ts 的注册清单一一对应（漂移会在
 * 画廊的类型检查里炸：键要满足 FaceId / AppId 的联合）。 */
const FACE_FILES = {
	monalisa: "Monalisa.webp",
	napoleon: "Napoleon.webp",
	vangogh: "Vangogh.webp",
	zeus: "Zeus.webp",
	beethoven: "Beethoven.webp",
	columbus: "Columbus.webp",
	davinci: "Davinci.webp",
	descartes: "Descartes.webp",
	einstein: "Einstein.webp",
	joan: "Joan-of-arc.webp",
	lincoln: "Lincoln.webp",
	meisje: "Meisje.webp",
};

const APP_FILES = [
	["calendar", "apple-calendar.png"],
	["health", "apple-health.png"],
	["home", "apple-home.png"],
	["mail", "apple-mail.png"],
	["maps", "apple-maps.png"],
	["music", "apple-music.png"],
	["notes", "apple-notes.png"],
	["photos", "apple-photos.png"],
	["reminders", "apple-reminders.png"],
	["weather", "apple-weather.png"],
	["gmail", "gmail.svg"],
	["outlook", "outlook.svg"],
	["gcal", "gcal.svg"],
	["outlook-calendar", "outlook-calendar.svg"],
	["apple-calendar", "apple-calendar.png"],
	["apple-health", "apple-health.png"],
	["apple-home", "apple-home.png"],
	["apple-mail", "apple-mail.png"],
	["apple-maps", "apple-maps.png"],
	["apple-music", "apple-music.png"],
	["apple-notes", "apple-notes.png"],
	["apple-photos", "apple-photos.png"],
	["apple-reminders", "apple-reminders.png"],
	["apple-weather", "apple-weather.png"],
];

const BRAND_FILES = [
	["google", "google.svg"],
	["microsoft", "microsoft.svg"],
	["outlook", "outlook.svg"],
];

const lines = [];
lines.push("// 由 scripts/gen-ui-assets.mjs 生成——不要手改；shared/ui 资源变更后重跑。");
lines.push("// data: URL 形态的接入说明见 shared/ui/src/asset-registry.ts 头注。");
lines.push("");
lines.push('import type { FaceId } from "../../../shared/components/src/kit/grok-face-portraits";');
lines.push("");
lines.push("/** 助理头像底图（FaceId → data: URL）。 */");
lines.push("export const FACE_IMAGES: Record<FaceId, string> = {");
for (const [key, file] of Object.entries(FACE_FILES)) {
	lines.push(`\t${key}: ${JSON.stringify(dataUrl(PORTRAITS, file))},`);
}
lines.push("};");
lines.push("");
lines.push("/** 应用角标（AppId 及别名 → data: URL）。 */");
lines.push("export const APP_ICONS: Partial<Record<string, string>> = {");
for (const [key, file] of APP_FILES) {
	lines.push(`\t${JSON.stringify(key)}: ${JSON.stringify(dataUrl(APPS, file))},`);
}
lines.push("};");
lines.push("");
lines.push("/** 品牌徽标（→ data: URL）。 */");
lines.push("export const BRAND_SVGS: Partial<Record<string, string>> = {");
for (const [key, file] of BRAND_FILES) {
	lines.push(`\t${key}: ${JSON.stringify(dataUrl(BRANDS, file))},`);
}
lines.push("};");
lines.push("");

writeFileSync(OUT, lines.join("\n"));
console.log(`ui-assets.gen.ts：${Object.keys(FACE_FILES).length} 头像 + ${APP_FILES.length} 角标 + ${BRAND_FILES.length} 徽标`);
