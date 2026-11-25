// 应用角标 / 品牌徽标的**资源注册模块**（文件资源随主应用入包）：把
// `src/assets/apps/*.png|svg` 与 `src/assets/brands/*.svg` 注册进
// asset-registry，组件一律经 `asset-registry.ts` 的 appIcon / brandSvg 读
// （跨目录宿主如组件画廊用 data: URL 注册）。App.tsx 顶部引一次本文件即生效。

import type { ImageAsset } from "nsh"
import type { AppId } from "./data"
import { setAppIcons, setBrandSvgs } from "./asset-registry"

import appleCalendarPng from "./assets/apps/apple-calendar.png"
import appleHealthPng from "./assets/apps/apple-health.png"
import appleHomePng from "./assets/apps/apple-home.png"
import appleMailPng from "./assets/apps/apple-mail.png"
import appleMapsPng from "./assets/apps/apple-maps.png"
import appleMusicPng from "./assets/apps/apple-music.png"
import appleNotesPng from "./assets/apps/apple-notes.png"
import applePhotosPng from "./assets/apps/apple-photos.png"
import appleRemindersPng from "./assets/apps/apple-reminders.png"
import appleWeatherPng from "./assets/apps/apple-weather.png"
import gmailSvg from "./assets/apps/gmail.svg"
import outlookSvg from "./assets/apps/outlook.svg"
import gcalSvg from "./assets/apps/gcal.svg"
import outlookCalendarSvg from "./assets/apps/outlook-calendar.svg"
import feishuSvg from "./assets/apps/feishu.svg"
import larkSvg from "./assets/apps/lark.svg"
import dingtalkSvg from "./assets/apps/dingtalk.svg"
import wechatSvg from "./assets/apps/wechat.svg"
import telegramSvg from "./assets/apps/telegram.svg"
import slackSvg from "./assets/apps/slack.svg"

import googleSvg from "./assets/brands/google.svg"
import microsoftSvg from "./assets/brands/microsoft.svg"
import outlookBrandSvg from "./assets/brands/outlook.svg"

/** AppId 及别名 → 资源（别名沿用原 Avatar.SVG_ICONS 的口径：无前缀的
 *  AppId 与 `apple-` 前缀都指向同一张图；appIcon 读时再做一次前缀兜底）。 */
const APP_ICONS: Partial<Record<AppId | string, ImageAsset>> = {
  calendar: appleCalendarPng,
  health: appleHealthPng,
  home: appleHomePng,
  mail: appleMailPng,
  maps: appleMapsPng,
  music: appleMusicPng,
  notes: appleNotesPng,
  photos: applePhotosPng,
  reminders: appleRemindersPng,
  weather: appleWeatherPng,
  gmail: gmailSvg,
  outlook: outlookSvg,
  gcal: gcalSvg,
  "outlook-calendar": outlookCalendarSvg,
  feishu: feishuSvg,
  lark: larkSvg,
  dingtalk: dingtalkSvg,
  wechat: wechatSvg,
  telegram: telegramSvg,
  slack: slackSvg,
  "apple-calendar": appleCalendarPng,
  "apple-health": appleHealthPng,
  "apple-home": appleHomePng,
  "apple-mail": appleMailPng,
  "apple-maps": appleMapsPng,
  "apple-music": appleMusicPng,
  "apple-notes": appleNotesPng,
  "apple-photos": applePhotosPng,
  "apple-reminders": appleRemindersPng,
  "apple-weather": appleWeatherPng,
}

const BRAND_SVGS: Partial<Record<string, ImageAsset>> = {
  google: googleSvg,
  microsoft: microsoftSvg,
  outlook: outlookBrandSvg,
}

setAppIcons(APP_ICONS)
setBrandSvgs(BRAND_SVGS)
