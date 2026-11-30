// 应用角标 / 品牌徽标的**资源注册模块**（文件资源随主应用入包）：把
// `src/assets/apps/*.png|svg` 与 `src/assets/brands/*.svg` 注册进
// asset-registry，组件一律经 `asset-registry.ts` 的 appIcon / brandSvg 读
// （跨目录宿主如组件画廊用 data: URL 注册）。App.tsx 顶部引一次本文件即生效。

import type { ImageAsset } from "nsgo"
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
import gmailPng from "./assets/apps/gmail.png"
import outlookPng from "./assets/apps/outlook.png"
import gcalPng from "./assets/apps/gcal.png"
import outlookCalendarPng from "./assets/apps/outlook-calendar.png"
import feishuPng from "./assets/apps/feishu.png"
import larkPng from "./assets/apps/lark.png"
import dingtalkPng from "./assets/apps/dingtalk.png"
import wechatPng from "./assets/apps/wechat.png"
import telegramPng from "./assets/apps/telegram.png"
import slackPng from "./assets/apps/slack.png"
import locationPng from "./assets/apps/location.png"
import airtablePng from "./assets/apps/airtable.png"
import alipayPng from "./assets/apps/alipay.png"
import amapPng from "./assets/apps/amap.png"
import baidumapPng from "./assets/apps/baidumap.png"
import bilibiliPng from "./assets/apps/bilibili.png"
import bookingPng from "./assets/apps/booking.png"
import cloudflarePng from "./assets/apps/cloudflare.png"
import context7Png from "./assets/apps/context7.png"
import ctripPng from "./assets/apps/ctrip.png"
import dianpingPng from "./assets/apps/dianping.png"
import didiPng from "./assets/apps/didi.png"
import discordPng from "./assets/apps/discord.png"
import dockerPng from "./assets/apps/docker.png"
import doubanPng from "./assets/apps/douban.png"
import elemePng from "./assets/apps/eleme.png"
import exaPng from "./assets/apps/exa.png"
import figmaPng from "./assets/apps/figma.png"
import fliggyPng from "./assets/apps/fliggy.png"
import flomoPng from "./assets/apps/flomo.png"
import gdocsPng from "./assets/apps/gdocs.png"
import gdrivePng from "./assets/apps/gdrive.png"
import githubPng from "./assets/apps/github.png"
import gitlabPng from "./assets/apps/gitlab.png"
import gsheetsPng from "./assets/apps/gsheets.png"
import hexPng from "./assets/apps/hex.png"
import hubspotPng from "./assets/apps/hubspot.png"
import jiraPng from "./assets/apps/jira.png"
import kuaidi100Png from "./assets/apps/kuaidi100.png"
import linearPng from "./assets/apps/linear.png"
import linkedinPng from "./assets/apps/linkedin.png"
import luckinPng from "./assets/apps/luckin.png"
import mcdonaldsPng from "./assets/apps/mcdonalds.png"
import meituanPng from "./assets/apps/meituan.png"
import notionPng from "./assets/apps/notion.png"
import obsidianPng from "./assets/apps/obsidian.png"
import playwrightPng from "./assets/apps/playwright.png"
import postgresPng from "./assets/apps/postgres.png"
import railway12306Png from "./assets/apps/12306.png"
import rampPng from "./assets/apps/ramp.png"
import salesforcePng from "./assets/apps/salesforce.png"
import sentryPng from "./assets/apps/sentry.png"
import spotifyPng from "./assets/apps/spotify.png"
import starbucksPng from "./assets/apps/starbucks.png"
import stripePng from "./assets/apps/stripe.png"
import supabasePng from "./assets/apps/supabase.png"
import todoistPng from "./assets/apps/todoist.png"
import uberPng from "./assets/apps/uber.png"
import variflightPng from "./assets/apps/variflight.png"
import vercelPng from "./assets/apps/vercel.png"
import wecomPng from "./assets/apps/wecom.png"
import xiaohongshuPng from "./assets/apps/xiaohongshu.png"
import youtubePng from "./assets/apps/youtube.png"
import yuquePng from "./assets/apps/yuque.png"
import zoomPng from "./assets/apps/zoom.png"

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
  gmail: gmailPng,
  outlook: outlookPng,
  gcal: gcalPng,
  "outlook-calendar": outlookCalendarPng,
  feishu: feishuPng,
  lark: larkPng,
  dingtalk: dingtalkPng,
  wechat: wechatPng,
  telegram: telegramPng,
  slack: slackPng,
  location: locationPng,
  "12306": railway12306Png,
  airtable: airtablePng,
  alipay: alipayPng,
  amap: amapPng,
  baidumap: baidumapPng,
  bilibili: bilibiliPng,
  booking: bookingPng,
  cloudflare: cloudflarePng,
  context7: context7Png,
  ctrip: ctripPng,
  dianping: dianpingPng,
  didi: didiPng,
  discord: discordPng,
  docker: dockerPng,
  douban: doubanPng,
  eleme: elemePng,
  exa: exaPng,
  figma: figmaPng,
  fliggy: fliggyPng,
  flomo: flomoPng,
  gdocs: gdocsPng,
  gdrive: gdrivePng,
  github: githubPng,
  gitlab: gitlabPng,
  gsheets: gsheetsPng,
  hex: hexPng,
  hubspot: hubspotPng,
  jira: jiraPng,
  kuaidi100: kuaidi100Png,
  linear: linearPng,
  linkedin: linkedinPng,
  luckin: luckinPng,
  mcdonalds: mcdonaldsPng,
  meituan: meituanPng,
  notion: notionPng,
  obsidian: obsidianPng,
  playwright: playwrightPng,
  postgres: postgresPng,
  ramp: rampPng,
  salesforce: salesforcePng,
  sentry: sentryPng,
  spotify: spotifyPng,
  starbucks: starbucksPng,
  stripe: stripePng,
  supabase: supabasePng,
  todoist: todoistPng,
  uber: uberPng,
  variflight: variflightPng,
  vercel: vercelPng,
  wecom: wecomPng,
  xiaohongshu: xiaohongshuPng,
  youtube: youtubePng,
  yuque: yuquePng,
  zoom: zoomPng,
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
