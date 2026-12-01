// i18n/types.ts —— Pally 支持的 5 种界面语言与偏好类型定义。

export type AppLocale = "zh-CN" | "zh-TW" | "ja" | "ko" | "en"

export type LanguagePref = "system" | AppLocale

export const SUPPORTED_LOCALES: readonly AppLocale[] = [
  "zh-CN",
  "zh-TW",
  "ja",
  "ko",
  "en",
] as const

export interface LanguageOption {
  id: LanguagePref
  /** 原生语言名称（不随当前语言翻译，方便误切语言时识别切回）。 */
  nativeLabel: string
}

/** 固定 5 种语言的原生名称；「跟随系统」的标签走当前语言翻译。 */
export const LOCALE_NATIVE_LABELS: Record<AppLocale, string> = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  ja: "日本語",
  ko: "한국어",
  en: "English",
}

export function isAppLocale(value: string | null | undefined): value is AppLocale {
  return (
    value === "zh-CN" ||
    value === "zh-TW" ||
    value === "ja" ||
    value === "ko" ||
    value === "en"
  )
}

export function isLanguagePref(value: string | null | undefined): value is LanguagePref {
  return value === "system" || isAppLocale(value)
}
