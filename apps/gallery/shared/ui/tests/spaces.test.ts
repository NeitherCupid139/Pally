import { expect, test } from "nsgo/test"
import {
  DEFAULT_SPACES,
  botSpaceId,
  parseSpaces,
  resolveSpaceId,
  type SidebarSpace,
} from "../src/spaces"

test("parseSpaces：空值与坏数据回退默认「生活 / 工作」空间", () => {
  expect(parseSpaces(null)).toEqual(DEFAULT_SPACES)
  expect(parseSpaces("not-json")).toEqual(DEFAULT_SPACES)
  expect(parseSpaces("[]")).toEqual(DEFAULT_SPACES)
})

test("parseSpaces：去重、清洗非法图标并保留自定义空间", () => {
  const raw = JSON.stringify([
    { id: "life", name: "生活", icon: "house", color: "#2F6BEA" },
    { id: "life", name: "重复", icon: "star", color: "#000000" },
    { id: "study", name: "学习", icon: "not-an-icon", color: "#10B981" },
  ])
  const parsed = parseSpaces(raw)
  expect(parsed).toEqual([
    { id: "life", name: "生活", icon: "house", color: "#2F6BEA" },
    { id: "study", name: "学习", icon: "folder", color: "#10B981" },
  ])
})

test("resolveSpaceId 与 botSpaceId：缺省或已删空间自动归入第一个空间", () => {
  const spaces: SidebarSpace[] = [
    { id: "life", name: "生活", icon: "house", color: "#2F6BEA" },
    { id: "work", name: "工作", icon: "monitor", color: "#141414" },
  ]
  expect(resolveSpaceId(spaces, "work")).toBe("work")
  expect(resolveSpaceId(spaces, "deleted")).toBe("life")
  expect(resolveSpaceId(spaces, undefined)).toBe("life")
  expect(botSpaceId({}, spaces)).toBe("life")
  expect(botSpaceId({ spaceId: "work" }, spaces)).toBe("work")
  expect(botSpaceId({ spaceId: "gone" }, spaces)).toBe("life")
})
