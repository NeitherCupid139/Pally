// i18n/index.ts —— Pally 国际化核心模块（基于 NSH `nsh/i18n` 与响应式 signal）。
//
// 支持 5 种语言：简体中文 (zh-CN)、繁体中文 (zh-TW)、日语 (ja)、韩语 (ko)、英语 (en)，
// 以及「跟随系统」("system") 偏好档位。
//
// 设计要点（符合 COMPAT.md §1 响应式约定）：
// 1. 通过 `nsh/i18n` 的 `addTranslations` / `setLocale` 同步原生引擎语言环境
//    （让 `locale()` 与 `Intl.*` 同步跟随）。
// 2. 同时维护模块级 `currentLocale` signal 供 `t()` 读取：在任何宿主（主应用、
//    组件画廊、headless 测试）都能保证切语言即时响应式刷新且零缺键兜底。
// 3. `t(key, params)` 的 key 受 `I18nKey` 强类型约束，占位符统一采用 `%{name}`。

import { locale, signal } from "nsgo"
import { localeSettings } from "../../../../stubs/nsgo-compat"
import { addTranslations, setLocale } from "../../../../stubs/nsh-i18n"
import { zhCN, type I18nKey } from "./zh-CN"
import { zhTW } from "./zh-TW"
import { ja } from "./ja"
import { ko } from "./ko"
import { en } from "./en"
import {
  isAppLocale,
  isLanguagePref,
  LOCALE_NATIVE_LABELS,
  SUPPORTED_LOCALES,
  type AppLocale,
  type LanguagePref,
} from "./types"

export {
  isAppLocale,
  isLanguagePref,
  LOCALE_NATIVE_LABELS,
  SUPPORTED_LOCALES,
  type AppLocale,
  type LanguagePref,
  type I18nKey,
}

const DICTS: Record<AppLocale, Record<I18nKey, string>> = {
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  ja,
  ko,
  en,
}

// 启动时将 5 套词典注册到 NSH 原生 i18n 引擎；若运行在最小测试宿主中则静默忽略。
try {
  addTranslations({
    "zh-CN": zhCN,
    "zh-TW": zhTW,
    ja,
    ko,
    en,
  })
} catch {
  /* 忽略不支持 addTranslations 的最小宿主环境 */
}

/** 将任意 BCP 47 语言标签归一到 Pally 支持的 5 种语言之一。 */
export function normalizeLocaleTag(tag: string | null | undefined): AppLocale | null {
  if (!tag) return null
  const lower = tag.trim().toLowerCase().replace(/_/g, "-")
  if (!lower) return null
  if (lower.startsWith("zh")) {
    if (
      lower.includes("hant") ||
      lower.includes("-tw") ||
      lower.includes("-hk") ||
      lower.includes("-mo")
    ) {
      return "zh-TW"
    }
    return "zh-CN"
  }
  if (lower.startsWith("ja")) return "ja"
  if (lower.startsWith("ko")) return "ko"
  if (lower.startsWith("en")) return "en"
  return null
}

/** 根据系统首选语言列表解析最匹配的受支持语言（无匹配回落英语）。 */
export function resolveSystemLocale(): AppLocale {
  try {
    const langs = localeSettings()?.languages
    if (Array.isArray(langs)) {
      for (const lang of langs) {
        const matched = normalizeLocaleTag(lang)
        if (matched) return matched
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const matched = normalizeLocaleTag(locale())
    if (matched) return matched
  } catch {
    /* ignore */
  }
  return "en"
}

/** 当前用户语言偏好（可为 "system" 或 5 种固定语言之一）。 */
export const languagePref = signal<LanguagePref>("zh-CN")

/** 当前实际生效的界面语言。 */
export const currentLocale = signal<AppLocale>("zh-CN")

/** 应用偏好语言并同步至 NSH 运行时（`setLocale`）。 */
export function applyLanguagePref(pref: string | null | undefined): AppLocale {
  const normalizedPref: LanguagePref = isLanguagePref(pref) ? pref : "zh-CN"
  languagePref.set(normalizedPref)
  const resolved: AppLocale =
    normalizedPref === "system" ? resolveSystemLocale() : normalizedPref
  currentLocale.set(resolved)
  try {
    setLocale(normalizedPref === "system" ? null : resolved)
  } catch {
    /* 最小宿主不支持 setLocale 时仍保留 signal 响应式切换 */
  }
  return resolved
}

/** 插值替换：`%{name}` -> params[name]。 */
function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/%\{([a-zA-Z0-9_]+)\}/g, (full, name: string) => {
    const val = params[name]
    return val === undefined ? full : String(val)
  })
}

/** 读取当前语言的翻译文案（响应式：必须在 JSX 表达式或访问器内调用）。 */
export function t(key: I18nKey, params?: Record<string, string | number>): string {
  const loc = currentLocale()
  const dict = DICTS[loc] ?? zhCN
  const raw = dict[key] ?? zhCN[key] ?? key
  return interpolate(raw, params)
}

/** 按指定语言读取文案（供单测或非当前语言预览使用）。 */
export function tFor(
  loc: AppLocale,
  key: I18nKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTS[loc] ?? zhCN
  const raw = dict[key] ?? zhCN[key] ?? key
  return interpolate(raw, params)
}

/** 语言选择器选项列表（在 JSX / 访问器内调用，确保「跟随系统」随语言更新）。 */
export function languageOptions(): [LanguagePref, string][] {
  return [
    ["system", t("lang.system")],
    ["zh-CN", LOCALE_NATIVE_LABELS["zh-CN"]],
    ["zh-TW", LOCALE_NATIVE_LABELS["zh-TW"]],
    ["ja", LOCALE_NATIVE_LABELS.ja],
    ["ko", LOCALE_NATIVE_LABELS.ko],
    ["en", LOCALE_NATIVE_LABELS.en],
  ]
}
