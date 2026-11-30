// 由 scripts/gen-ui-assets.mjs 生成——不要手改；shared/ui 资源变更后重跑。
// 使用画廊目录内的原生 ImageAsset 静态导入，避免 base64 撑爆 dev server 的 16 MiB WebSocket 帧上限。

import type { ImageAsset } from "nsgo";
export { FACE_IMAGES } from "./AgentFacePortraits";

import appleCalendarPng from "./assets/apps/apple-calendar.png";
import appleHealthPng from "./assets/apps/apple-health.png";
import appleHomePng from "./assets/apps/apple-home.png";
import appleMailPng from "./assets/apps/apple-mail.png";
import appleMapsPng from "./assets/apps/apple-maps.png";
import appleMusicPng from "./assets/apps/apple-music.png";
import appleNotesPng from "./assets/apps/apple-notes.png";
import applePhotosPng from "./assets/apps/apple-photos.png";
import appleRemindersPng from "./assets/apps/apple-reminders.png";
import appleWeatherPng from "./assets/apps/apple-weather.png";
import gmailSvg from "./assets/apps/gmail.svg";
import outlookSvg from "./assets/apps/outlook.svg";
import gcalSvg from "./assets/apps/gcal.svg";
import outlookCalendarSvg from "./assets/apps/outlook-calendar.svg";

import googleBrandSvg from "./assets/brands/google.svg";
import microsoftBrandSvg from "./assets/brands/microsoft.svg";
import outlookBrandSvg from "./assets/brands/outlook.svg";

import taskClipboardPng from "./assets/ui/task-clipboard.png";

/** 应用角标（AppId 及别名 → 原生资源）。 */
export const APP_ICONS: Partial<Record<string, ImageAsset>> = {
	"calendar": appleCalendarPng,
	"apple-calendar": appleCalendarPng,
	"health": appleHealthPng,
	"apple-health": appleHealthPng,
	"home": appleHomePng,
	"apple-home": appleHomePng,
	"mail": appleMailPng,
	"apple-mail": appleMailPng,
	"maps": appleMapsPng,
	"apple-maps": appleMapsPng,
	"music": appleMusicPng,
	"apple-music": appleMusicPng,
	"notes": appleNotesPng,
	"apple-notes": appleNotesPng,
	"photos": applePhotosPng,
	"apple-photos": applePhotosPng,
	"reminders": appleRemindersPng,
	"apple-reminders": appleRemindersPng,
	"weather": appleWeatherPng,
	"apple-weather": appleWeatherPng,
	"gmail": gmailSvg,
	"outlook": outlookSvg,
	"gcal": gcalSvg,
	"outlook-calendar": outlookCalendarSvg,
};

/** 品牌徽标（→ 原生资源）。 */
export const BRAND_SVGS: Partial<Record<string, ImageAsset>> = {
	"google": googleBrandSvg,
	"microsoft": microsoftBrandSvg,
	"outlook": outlookBrandSvg,
};

/** 界面贴纸图标（→ 原生资源）。 */
export const UI_ICONS: Partial<Record<string, ImageAsset>> = {
	"task-clipboard": taskClipboardPng,
};
