// ui-program.ts —— 把模型的回答拆成「正文 + OpenUI 程序块」。
//
// 契约：`apps/cli/src/runtime/mod.rs` 的系统提示词（`UI_PROGRAM`）要求模型在回答
// 结构化数据时，于末尾附一段 ```ui 代码块。真实任务结果（`task.result`）是纯文本，
// 这里负责把它还原成两类消息：正文照旧走 text 气泡，程序块走 `kind: "intelligent"`。
//
// 校验优先：程序块必须能被 `parseUI` 解开、且有 `root` 语句，才当成界面渲染；
// 否则整段回落到普通文本——宁可显示原文，也不显示一个红的解析错误框。

import { parseUI } from "../../../apps/gallery/src/intelligent-ui-lang"

export interface ReplyParts {
  /** 去掉程序块之后剩下的正文（多块时只保留块外文字，已 trim）。 */
  text: string
  /** 校验通过的 OpenUI 程序，按出现顺序。 */
  programs: string[]
}

/** 围栏块：语言标记不限（模型常写成 ```ui，也会写成 ```js / 漏标记）；
 *  真正的门槛是 `isProgram` 的解析校验。 */
const FENCE = /```[A-Za-z0-9_+-]*[ \t]*\r?\n([\s\S]*?)```/gi

/** 程序体积上限：超过就当普通文本，避免异常输出把渲染层拖死。 */
const MAX_PROGRAM = 32 * 1024

/** 一段源码是否是可用程序（能解析、有 root、体积不失控）。 */
const isProgram = (source: string): boolean => {
  const body = source.trim()
  if (body === "" || body.length > MAX_PROGRAM) return false
  try {
    return parseUI(body).some((s) => s.name === "root")
  } catch {
    return false
  }
}

/**
 * 拆分一条回答。
 * - 有合法的 ```ui 块 → `programs` 非空，`text` 是块外正文；
 * - 没有 → `programs` 为空，调用方把原文当文本气泡（含围栏，保持诚实）。
 */
export const parseReply = (raw: string): ReplyParts => {
  const programs: string[] = []
  const spans: { start: number; end: number }[] = []

  FENCE.lastIndex = 0
  for (let m = FENCE.exec(raw); m !== null; m = FENCE.exec(raw)) {
    const body = m[1] ?? ""
    if (!isProgram(body)) continue
    programs.push(body.trim())
    spans.push({ start: m.index, end: m.index + m[0].length })
  }

  if (programs.length === 0) {
    // 模型偶尔不包围栏、整条就是程序。
    const whole = raw.trim()
    if (whole.startsWith("root =") && isProgram(whole)) return { text: "", programs: [whole] }
    return { text: raw, programs: [] }
  }

  let text = ""
  let cursor = 0
  for (const span of spans) {
    text += raw.slice(cursor, span.start)
    cursor = span.end
  }
  text += raw.slice(cursor)

  return { text: text.trim(), programs }
}