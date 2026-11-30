import { expect, test } from "nsgo/test"
import {
  applyLanguagePref,
  currentLocale,
  languageOptions,
  languagePref,
  normalizeLocaleTag,
  SUPPORTED_LOCALES,
  t,
  tFor,
} from "../src/i18n"
import { zhCN } from "../src/i18n/zh-CN"
import { zhTW } from "../src/i18n/zh-TW"
import { ja } from "../src/i18n/ja"
import { ko } from "../src/i18n/ko"
import { en } from "../src/i18n/en"

test("国际化：BCP 47 语言标签归一到 5 种支持语言", () => {
  expect(normalizeLocaleTag("zh-Hans-CN")).toBe("zh-CN")
  expect(normalizeLocaleTag("zh_SG")).toBe("zh-CN")
  expect(normalizeLocaleTag("zh-Hant-TW")).toBe("zh-TW")
  expect(normalizeLocaleTag("zh-HK")).toBe("zh-TW")
  expect(normalizeLocaleTag("zh-MO")).toBe("zh-TW")
  expect(normalizeLocaleTag("ja-JP")).toBe("ja")
  expect(normalizeLocaleTag("ko-KR")).toBe("ko")
  expect(normalizeLocaleTag("en-US")).toBe("en")
  expect(normalizeLocaleTag("en-GB")).toBe("en")
  // 未支持语言回落英文
  expect(normalizeLocaleTag("fr-FR")).toBe("en")
  expect(normalizeLocaleTag("de-DE")).toBe("en")
})

test("国际化：5 套词典键集合与占位符完全一致", () => {
  const baseKeys = Object.keys(zhCN).sort()
  const dicts = { "zh-TW": zhTW, ja, ko, en } as const
  const placeholderRe = /%\{[a-zA-Z0-9_]+\}/g

  for (const [loc, dict] of Object.entries(dicts)) {
    const keys = Object.keys(dict).sort()
    expect(keys).toEqual(baseKeys)
    for (const key of baseKeys) {
      const expected = ((zhCN as Record<string, string>)[key].match(placeholderRe) ?? []).sort()
      const actual = ((dict as Record<string, string>)[key].match(placeholderRe) ?? []).sort()
      expect(actual).toEqual(expected)
      expect((dict as Record<string, string>)[key].length).toBeGreaterThan(0)
    }
    void loc
  }
})

test("国际化：动态切换 5 种语言并正确插值，测试后恢复简体中文", () => {
  expect(SUPPORTED_LOCALES).toEqual(["zh-CN", "zh-TW", "ja", "ko", "en"])

  applyLanguagePref("en")
  expect(languagePref()).toBe("en")
  expect(currentLocale()).toBe("en")
  expect(t("settings.title")).toBe("Settings")
  expect(t("settings.apps.connectedGroup", { count: 3 })).toBe("Connected · 3")

  applyLanguagePref("ja")
  expect(currentLocale()).toBe("ja")
  expect(t("settings.title")).toBe("設定")

  applyLanguagePref("ko")
  expect(currentLocale()).toBe("ko")
  expect(t("settings.title")).toBe("설정")

  applyLanguagePref("zh-TW")
  expect(currentLocale()).toBe("zh-TW")
  expect(t("settings.title")).toBe("設定")

  // tFor 不改变当前全局语言
  expect(tFor("en", "newBot.title")).toBe("Recruit New Assistant")
  expect(currentLocale()).toBe("zh-TW")

  // 语言选项含「跟随系统」+ 5 种目标语言
  const opts = languageOptions()
  expect(opts.map((o) => o.id)).toEqual(["system", "zh-CN", "zh-TW", "ja", "ko", "en"])

  // 恢复默认简体中文，确保不影响其他测试
  applyLanguagePref("zh-CN")
  expect(currentLocale()).toBe("zh-CN")
  expect(t("settings.title")).toBe("设置")
})
