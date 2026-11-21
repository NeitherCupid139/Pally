// card-text.ts —— 卡片 / 消息 → 纯文本的确定性转写。
//
// 消费方是卡片消息悬停操作扇的「复制」、侧栏「导出对话」与 ⌘K 消息检索
// （messageSearchText）：把已校验的卡片数据转成一段可粘贴 / 可检索的文本。
// 纯函数、零业务逻辑；侧栏一行摘要（Sidebar.preview）语义不同，不共用这份转写。

import type { CardView, Message, WeatherView } from "./data"
import { loanPayment } from "../../components/src/kit/kit-loan"
import { bmiHealthyRange, bmiLevel, bmiScore } from "../../components/src/kit/kit-bmi"
import { decisionShares } from "../../components/src/kit/kit-decision"
import { parseCronExpr } from "../../components/src/kit/kit-cron"
import { budgetTotals } from "../../components/src/kit/kit-budget"
import { workoutTotalSets } from "../../components/src/kit/kit-workout"
import { scorecardTotals } from "../../components/src/kit/kit-scorecard"
import { savingsTotals } from "../../components/src/kit/kit-savings"
import { regexMatches } from "../../components/src/kit/kit-regex"
import { textStats } from "../../components/src/kit/kit-textstats"
import { sleepSuggestions } from "../../components/src/kit/kit-sleep"
import { sunReport, todayYMD } from "../../components/src/kit/kit-sun"
import { TDEE_ACTIVITY, tdeeReport } from "../../components/src/kit/kit-tdee"
import { ELEMENT_CATS, elementByZ } from "../../components/src/kit/kit-element"
import { epochReport } from "../../components/src/kit/kit-epoch"
import { aqiBand } from "../../components/src/kit/kit-aqi"
import { decodeBase64, encodeBase64 } from "../../components/src/kit/kit-base64"
import { unitPriceRows } from "../../components/src/kit/kit-unitprice"
import { burnReport } from "../../components/src/kit/kit-burn"
import { paceReport } from "../../components/src/kit/kit-pace"
import { dateDiffReport } from "../../components/src/kit/kit-datediff"
import { fuelReport } from "../../components/src/kit/kit-fuel"
import { percentReport } from "../../components/src/kit/kit-percent"
import { radixRows, radixBitLength } from "../../components/src/kit/kit-radix"
import { caffeineReport } from "../../components/src/kit/kit-caffeine"
import { ageReport } from "../../components/src/kit/kit-age"
import { salaryReport } from "../../components/src/kit/kit-salary"
import { waterReport } from "../../components/src/kit/kit-water"
import { downloadReport } from "../../components/src/kit/kit-download"
import { gradeReport } from "../../components/src/kit/kit-grade"
import { ratioReport } from "../../components/src/kit/kit-ratio"
import { calcReport } from "../../components/src/kit/kit-calc"
import { discountReport } from "../../components/src/kit/kit-discount"
import { playbackReport, playbackDurationText } from "../../components/src/kit/kit-playback"
import { etaReport, etaDurationText } from "../../components/src/kit/kit-eta"
import { distanceReport } from "../../components/src/kit/kit-distance"
import { numcnReport } from "../../components/src/kit/kit-numcn"
import { installmentReport } from "../../components/src/kit/kit-installment"
import { pregnancyReport } from "../../components/src/kit/kit-pregnancy"
import { idCardReport } from "../../components/src/kit/kit-idcard"
import { weeknumReport } from "../../components/src/kit/kit-weeknum"
import { tipReport } from "../../components/src/kit/kit-tip"
import { vatReport } from "../../components/src/kit/kit-vat"
import { targetReport } from "../../components/src/kit/kit-target"
import { stepsReport } from "../../components/src/kit/kit-steps"
import { inflateReport } from "../../components/src/kit/kit-inflate"
import { hourlyReport } from "../../components/src/kit/kit-hourly"
import { overtimeReport } from "../../components/src/kit/kit-overtime"
import { paintReport } from "../../components/src/kit/kit-paint"
import { deficitReport } from "../../components/src/kit/kit-deficit"
import { powerReport } from "../../components/src/kit/kit-power"
import { parkingDurationText, parkingReport } from "../../components/src/kit/kit-parking"
import { tileReport } from "../../components/src/kit/kit-tile"
import { bodyFatReport } from "../../components/src/kit/kit-bodyfat"
import { SUBSCRIPTION_CYCLE_LABEL, subscriptionReport } from "../../components/src/kit/kit-subscription"
import { contrastReport } from "../../components/src/kit/kit-contrast"
import { oneRepMaxReport } from "../../components/src/kit/kit-onerepmax"
import { MACRO_GOAL_LABEL, macroReport } from "../../components/src/kit/kit-macros"
import { subnetReport } from "../../components/src/kit/kit-subnet"
import { roiReport } from "../../components/src/kit/kit-roi"

/** 金额显示：整数去尾巴、小数留 2 位、千分位。 */
function money(n: number): string {
  const fixed = Number.isInteger(n) ? `${n}` : n.toFixed(2)
  const [int, dec] = fixed.split(".")
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return dec ? `${grouped}.${dec}` : grouped
}

/** 金额显示（不千分位）：整数去尾巴、小数留 2 位 —— 转写文本用，与卡面同源。 */
function moneyPlain(n: number): string {
  const fixed = Number.isInteger(n) ? `${n}` : n.toFixed(2)
  return fixed
}

const checkbox = (done?: boolean) => (done ? "[x]" : "[ ]")

/** 单位价显示：最多 4 位小数、去掉尾随零（单位价常有 4 位有效数字，2 位会丢）。 */
function unitMoney(n: number): string {
  const rounded = Math.round(n * 10000) / 10000
  const fixed = String(rounded)
  return fixed.includes("e") ? fixed : fixed.replace(/0+$/, "").replace(/\.$/, "")
}

/**
 * 富卡片 → 纯文本（每种卡一种紧凑形态；字段缺失照实省略）。
 * now 只为可复现：年龄 / 孕周这类按「今天」派生的行随它走，缺省取当前时刻。
 */
export function cardToText(card: CardView, now = Date.now()): string {
  switch (card.type) {
    case "map":
      return card.data.title
        ? `地图：${card.data.title}（${card.data.markers.map((m) => m.title).join("、")}）`
        : `地图：${card.data.markers.map((m) => m.title).join("、")}`
    case "stock":
      return `${card.data.name}（${card.data.pair}）最新 ${money(card.data.price)}`
    case "event":
      return `活动：${card.data.title} · ${card.data.time} · ${card.data.place}`
    case "calendar":
      return card.data.days
        .map(
          (day) =>
            `${day.dateLabel} ${day.meetings.map((mt) => `${mt.time} ${mt.title}`).join("；") || "无安排"}`,
        )
        .join("\n")
    case "boarding":
      return [
        `航班 ${card.data.flight} ${card.data.date}`,
        `${card.data.from.code} ${card.data.from.time} → ${card.data.to.code} ${card.data.to.time}`,
        `座位 ${card.data.seat} · 登机口 ${card.data.gate} · 登机 ${card.data.board}`,
      ].join("\n")
    case "receipt":
      return [
        card.data.store,
        ...card.data.items.map((item) => `${item.name}  ${money(item.price)}`),
        ...card.data.tax.map((t) => `${t.label}  ${money(t.tax)}`),
      ].join("\n")
    case "mail":
      return card.data.items
        .map((item) => `${item.unread ? "●" : "○"} ${item.from}：${item.subject}（${item.time}）`)
        .join("\n")
    case "heart":
      return `心率 ${card.data.bpm} bpm${card.data.mode === "active" ? "（活动）" : card.data.mode === "resting" ? "（静息）" : ""}`
    case "focus":
      return `专注 ${card.data.minutes} 分钟`
    case "parcel":
      return [
        `快递 ${card.data.carrier} ${card.data.tracking} · ${card.data.status}`,
        ...card.data.events.map((e) => `${e.time} ${e.text}${e.place ? `（${e.place}）` : ""}`),
      ].join("\n")
    case "cart":
      return [
        card.data.merchant ? `购物车 · ${card.data.merchant}` : "购物车",
        ...card.data.items.map((item) => `${item.name} ×${item.qty}  ${money(item.price * item.qty)}`),
        `合计 ${money(card.data.total)}`,
      ].join("\n")
    case "todo":
      return [
        card.data.title,
        ...card.data.items.map((item) => `${checkbox(item.done)} ${item.text}${item.note ? `（${item.note}）` : ""}`),
      ].join("\n")
    case "date": {
      // 合并卡：倒数日 / 日期间隔 / 周数共一个转写入口。
      const d = card.data
      if (d.variant === "countdown") return `倒数日：${d.data.title} · ${d.data.date}`
      if (d.variant === "datediff") {
        const r = dateDiffReport(d.data.from, d.data.to)
        if (!r) return `日期间隔：${d.data.from} → ${d.data.to}`
        return [
          `日期间隔：${d.data.from} → ${d.data.to}`,
          `相隔 ${r.days} 天 · 工作日 ${r.workdays} 天 · 周末 ${r.weekendDays} 天 · 约合 ${r.weeks} 周`,
          `结束日是${r.toWeekdayText}`,
        ].join("\n")
      }
      const r = weeknumReport(d.data.date)
      if (!r) return `周数：${d.data.date}`
      return [
        `周数：${d.data.date}（${r.weekday}）`,
        `${r.isoYear} 年第 ${r.week} 周（ISO） · 年内第 ${r.dayOfYear} 天 · Q${r.quarter}${r.leap ? " · 闰年" : ""}`,
      ].join("\n")
    }
    case "countdown":
      return `倒数日：${card.data.title} · ${card.data.date}`
    case "translate":
      return card.data.translated
    case "recipe":
      return [
        card.data.name,
        "",
        "配料",
        ...card.data.ingredients.map((line) => `- ${line}`),
        "",
        "步骤",
        ...card.data.steps.map((line, i) => `${i + 1}. ${line}`),
      ].join("\n")
    case "music":
      return `正在播放：${card.data.name} · ${card.data.artist}`
    case "fx":
      return `${money(card.data.amount)} ${card.data.from} = ${money(card.data.converted)} ${card.data.to}（1 ${card.data.from} = ${card.data.rate.toFixed(4)} ${card.data.to}${card.data.date ? `，${card.data.date}` : ""}）`
    case "word":
      return [
        `${card.data.word}${card.data.phonetic ? ` ${card.data.phonetic}` : ""}`,
        ...card.data.meanings.map((m) => `${m.pos ? `${m.pos} ` : ""}${m.def}`),
        ...(card.data.examples ?? []).map((e) => `- ${e.text}${e.translated ? `\n  ${e.translated}` : ""}`),
      ].join("\n")
    case "rank": {
      // 合并卡：对比 / 决策 / 评分三档共用一个类型，转写按 variant 选。
      const d = card.data
      if (d.variant === "compare") {
        return [
          `对比：${d.data.title}`,
          ...d.data.options.map(
            (option) =>
              `${option.name}${option.score !== undefined ? `（${option.score}）` : ""}\n  优：${option.pros.join("、") || "—"}\n  缺：${option.cons.join("、") || "—"}`,
          ),
          ...(d.data.verdict ? [`结论：${d.data.verdict}`] : []),
        ].join("\n")
      }
      if (d.variant === "decision") {
        const shares = decisionShares(d.data.options)
        return [
          d.data.title ? `决策：${d.data.title}` : "决策",
          `选了「${d.data.chosen}」${d.data.reason ? `：${d.data.reason}` : ""}`,
          `候选：${shares.map((s) => `${s.label} ${s.share}%`).join(" / ")}`,
        ].join("\n")
      }
      const totals = scorecardTotals(d.data.items)
      return [
        `评分：${d.data.title ?? "评分表"}`,
        ...d.data.items.map((item) => `- ${item.label} ${item.score}/${item.max ?? 5}`),
        `合计 ${money(totals.score)}/${money(totals.max)}（${totals.percent}%）`,
      ].join("\n")
    }
    case "debt": {
      // 合并卡：房贷与分期共用一份转写入口。
      const d = card.data
      if (d.variant === "installment") {
        const r = installmentReport(d.data.principal, d.data.months, d.data.feeRate)
        const currency = d.data.currency ?? "¥"
        if (!r) return `分期：${currency}${d.data.principal} · ${d.data.months} 期`
        return [
          `分期：${currency}${d.data.principal} · ${d.data.months} 期 · 每期 ${(d.data.feeRate * 100).toFixed(2).replace(/\.?0+$/, "")}%`,
          `每期还 ${currency}${r.perPeriod} · 总手续费 ${currency}${r.totalFee}`,
          `名义年化 ${r.nominalPct}% · 实际年化（IRR）${r.irrPct}%`,
        ].join("\n")
      }
      const method = d.data.method ?? "equal_payment"
      const pay = loanPayment(d.data.principal, d.data.rate, d.data.years, method)
      const head = `房贷：本金 ${d.data.principal} 万 · 年利率 ${d.data.rate}% · ${d.data.years} 年（${method === "equal_principal" ? "等额本金" : "等额本息"}）`
      const monthly =
        pay.monthly !== undefined
          ? `月供约 ${money(pay.monthly)} 元`
          : `首月约 ${money(pay.firstMonth ?? 0)} 元，末月约 ${money(pay.lastMonth ?? 0)} 元`
      return `${head}\n${monthly}，利息合计 ${money(pay.interest)} 元`
    }
    case "bill": {
      // 合并卡：分账与小费分摊共用一份转写入口。
      const d = card.data
      if (d.variant === "tip") {
        const r = tipReport(d.data.bill, d.data.tipRate, d.data.people)
        if (!r) return `AA：账单 ${d.data.bill}`
        const currency = d.data.currency ?? "¥"
        const ratePart = d.data.tipRate !== undefined ? ` · ${d.data.tipRate * 100}% 小费` : ""
        return [
          `AA：账单 ${currency}${d.data.bill}${ratePart} · ${d.data.people} 人`,
          `每人付 ${currency}${moneyPlain(r.perPerson)} · 含小费总额 ${currency}${moneyPlain(r.total)}${r.roundUp > 0 ? ` · 凑整多收 ${currency}${moneyPlain(r.roundUp)}` : ""}`,
        ].join("\n")
      }
      const cur = d.data.currency ?? ""
      return [
        `分账：${d.data.title}`,
        ...d.data.expenses.map((e) => `- ${e.payer} 付 ${cur}${money(e.amount)}${e.note ? `（${e.note}）` : ""}`),
      ].join("\n")
    }
    case "compare":
      return [
        `对比：${card.data.title}`,
        ...card.data.options.map(
          (option) =>
            `${option.name}${option.score !== undefined ? `（${option.score}）` : ""}\n  优：${option.pros.join("、") || "—"}\n  缺：${option.cons.join("、") || "—"}`,
        ),
        ...(card.data.verdict ? [`结论：${card.data.verdict}`] : []),
      ].join("\n")
    case "trip":
      return [
        `行程：${card.data.title}`,
        ...card.data.days.map((day) =>
          [
            `${day.label}${day.title ? ` ${day.title}` : ""}`,
            ...day.items.map((item) => `  ${item.time ? `${item.time} ` : ""}${item.name}${item.place ? `（${item.place}）` : ""}`),
          ].join("\n"),
        ),
        ...(card.data.tips ?? []).map((tip) => `贴士：${tip}`),
      ].join("\n")
    case "palette":
      return card.data.colors.map((c) => `${c.hex}${c.name ? ` ${c.name}` : ""}${c.usage ? `（${c.usage}）` : ""}`).join("\n")
    case "timeline":
      return [
        card.data.title,
        ...card.data.items.map(
          (step) => `${checkbox(step.done)} ${step.date} ${step.label}${step.desc ? ` — ${step.desc}` : ""}`,
        ),
      ].join("\n")
    case "habit":
      return [
        `打卡：${card.data.name}`,
        ...card.data.days.map((day) => `${checkbox(day.done)} ${day.date}`),
      ].join("\n")
    case "snippet":
      return [
        `${card.data.title}${card.data.lang ? `（${card.data.lang}）` : ""}`,
        "",
        card.data.code,
      ].join("\n")
    case "meeting":
      return [
        `纪要：${card.data.title}${card.data.date ? `（${card.data.date}）` : ""}`,
        ...(card.data.attendees?.length ? [`出席：${card.data.attendees.join("、")}`] : []),
        "",
        ...card.data.points.map((point) => `- ${point}`),
        ...(card.data.actions?.length
          ? ["", ...card.data.actions.map((a) => `待办：${a.text}${a.owner ? `（${[a.owner, a.due].filter(Boolean).join("，")}）` : ""}`)]
          : []),
      ].join("\n")
    case "split": {
      const cur = card.data.currency ?? ""
      return [
        `分账：${card.data.title}`,
        ...card.data.expenses.map((e) => `- ${e.payer} 付 ${cur}${money(e.amount)}${e.note ? `（${e.note}）` : ""}`),
      ].join("\n")
    }
    case "chart": {
      // 图表值不是货币：整数原样、小数去掉尾零（不用 money 的两位小数）。
      const plain = (n: number) => (Number.isInteger(n) ? `${n}` : `${Number(n.toFixed(2))}`)
      const unit = card.data.unit ? ` ${card.data.unit}` : ""
      return [
        `统计图：${card.data.title}`,
        ...card.data.items.map((item) => `- ${item.label} ${plain(item.value)}${unit}`),
      ].join("\n")
    }
    case "expense": {
      const cur = card.data.currency ?? ""
      const total = card.data.items.reduce((acc, item) => acc + Math.round(item.amount * 100), 0) / 100
      return [
        `记账：${card.data.title}`,
        ...card.data.items.map((item) => `- ${item.name}  ${cur}${money(item.amount)}${item.category ? `（${item.category}）` : ""}`),
        `合计 ${cur}${money(total)}`,
      ].join("\n")
    }
    case "goal": {
      const unit = card.data.unit ? ` ${card.data.unit}` : ""
      return [
        `目标：${card.data.title} · ${card.data.done}/${card.data.target}${unit}`,
        ...(card.data.milestones ?? []).map((m) => `${checkbox(m.done)} ${m.label}`),
      ].join("\n")
    }
    case "rep": {
      // 合并卡：换算 / Base64 / 进制 / 中文数字 / 时间戳共一个转写入口。
      const d = card.data
      if (d.variant === "convert") {
        return [
          `换算：${d.data.value} ${d.data.unit}`,
          ...d.data.items.map((item) => `= ${item.value} ${item.unit}`),
        ].join("\n")
      }
      if (d.variant === "base64") {
        const value = d.data.mode === "decode" ? (decodeBase64(d.data.text) ?? "") : encodeBase64(d.data.text)
        return [d.data.mode === "decode" ? "Base64 解码：" : "Base64 编码：", value].join("\n")
      }
      if (d.variant === "radix") {
        const rows = radixRows(d.data.value, d.data.base)
        const bits = radixBitLength(d.data.value)
        if (!rows) return `进制：${d.data.value}`
        return [
          `进制：${d.data.value}${d.data.base !== undefined && d.data.base !== 10 ? ` (${d.data.base} 进制)` : ""}${bits ? ` · 位宽 ${bits} 位` : ""}`,
          ...rows.map((row) => `${row.label}：${row.text}`),
        ].join("\n")
      }
      if (d.variant === "numcn") {
        const r = numcnReport(d.data.value, d.data.currency)
        if (!r) return `中文数字：${d.data.value}`
        return [
          `中文数字：${r.cn}`,
          `大写：${r.cnUpper}`,
          ...(r.rmb ? [`金额：${r.rmb}`] : []),
        ].join("\n")
      }
      const r = epochReport(d.data.ts, d.data.unit ?? "s")
      return [
        `时间戳：${d.data.ts} ${d.data.unit === "ms" ? "毫秒" : "秒"}（${r.relative}）`,
        `本地 ${r.local} ${r.weekday} · UTC ${r.utc} · ${r.iso}`,
      ].join("\n")
    }
    case "convert":
      return [
        `换算：${card.data.value} ${card.data.unit}`,
        ...card.data.items.map((item) => `= ${item.value} ${item.unit}`),
      ].join("\n")
    case "links":
      return [
        card.data.title ? `链接：${card.data.title}` : "链接",
        ...card.data.items.map((item) => `- ${item.name} ${item.url}`),
      ].join("\n")
    case "loan": {
      const method = card.data.method ?? "equal_payment"
      const pay = loanPayment(card.data.principal, card.data.rate, card.data.years, method)
      const head = `房贷：本金 ${card.data.principal} 万 · 年利率 ${card.data.rate}% · ${card.data.years} 年（${method === "equal_principal" ? "等额本金" : "等额本息"}）`
      const monthly =
        pay.monthly !== undefined
          ? `月供约 ${money(pay.monthly)} 元`
          : `首月约 ${money(pay.firstMonth ?? 0)} 元，末月约 ${money(pay.lastMonth ?? 0)} 元`
      return `${head}\n${monthly}，利息合计 ${money(pay.interest)} 元`
    }
    case "bmi": {
      const bmi = bmiScore(card.data.height, card.data.weight)
      const [lo, hi] = bmiHealthyRange(card.data.height)
      return `健康指标：BMI ${bmi}（${bmiLevel(bmi)}）\n身高 ${card.data.height} cm · 体重 ${card.data.weight} kg · 健康体重 ${lo}–${hi} kg`
    }
    case "shortcut":
      return [
        card.data.title ?? "快捷键",
        ...card.data.items.map((item) => `- ${item.keys} ${item.desc}`),
      ].join("\n")
    case "gitdiff":
      return [
        card.data.title ?? "代码改动",
        ...card.data.lines.map(
          (line) => `${line.op === "add" ? "+ " : line.op === "del" ? "- " : "  "}${line.text}`,
        ),
      ].join("\n")
    case "decision": {
      const shares = decisionShares(card.data.options)
      return [
        card.data.title ? `决策：${card.data.title}` : "决策",
        `选了「${card.data.chosen}」${card.data.reason ? `：${card.data.reason}` : ""}`,
        `候选：${shares.map((s) => `${s.label} ${s.share}%`).join(" / ")}`,
      ].join("\n")
    }
    case "worldclock": {
      // 时刻是渲染快照：复制文本只转写清单与偏移，不复制会过期的时刻。
      return [
        card.data.title ? `时区对照：${card.data.title}` : "时区对照",
        ...card.data.items.map((item) => `- ${item.city} UTC${item.offset >= 0 ? "+" : ""}${item.offset}`),
      ].join("\n")
    }
    case "password":
      // 密码本体在卡片上（点卡上的复制钮拿走）；转写只带参数，避免把密码写进文本层。
      return [
        card.data.title ?? "密码",
        `${card.data.length} 位 · ${(card.data.sets ?? ["upper", "lower", "digit", "symbol"]).join("+")}${card.data.exclude === "ambiguous" ? " · 去易混" : ""}`,
        "（密码在卡片上生成，点卡上的复制按钮拿走）",
      ].join("\n")
    case "cron": {
      const parsed = parseCronExpr(card.data.expr)
      return [
        `Cron：${card.data.expr}${card.data.desc ? `（${card.data.desc}）` : ""}`,
        parsed ? "表达式合法，触发时刻见卡片" : "表达式不合法",
      ].join("\n")
    }
    case "quote":
      return [
        `「${card.data.text}」${card.data.author ? `—— ${card.data.author}` : ""}`,
        ...(card.data.translated ? [card.data.translated] : []),
      ].join("\n")
    case "month":
      return [
        `月历：${card.data.month}`,
        ...card.data.marks.map((m) => `- ${m.date.slice(5)} ${m.label}（${m.kind ?? "标记"}）`),
      ].join("\n")
    case "budget": {
      // 合计与剩余由界面推算（围栏里不写），转写沿用同一口径。
      const totals = budgetTotals(card.data.items)
      return [
        `预算：${card.data.title ?? "预算"}`,
        ...card.data.items.map((item) => {
          const over = item.spent > item.budget
          return `- ${item.category} 已花 ${money(item.spent)} / 预算 ${money(item.budget)}（${over ? `超 ${money(item.spent - item.budget)}` : `剩 ${money(item.budget - item.spent)}`}）`
        }),
        `合计已花 ${money(totals.spent)} / ${money(totals.budget)}`,
      ].join("\n")
    }
    case "pick":
      // 抽中的结果在卡片上（界面本机随机抽）；转写只带候选，不带会变的结果。
      return [
        `抽签：${card.data.title ?? "抽签"}`,
        `候选：${card.data.options.join(" / ")}`,
        "（结果在卡片上，由界面本机随机抽）",
      ].join("\n")
    case "quiz":
      return [
        card.data.title ? `测验：${card.data.title}` : "测验",
        ...card.data.items.map((item, i) => `${i + 1}. ${item.q}\n   答：${item.a}`),
      ].join("\n")
    case "workout": {
      const metaParts = [card.data.meta?.level, card.data.meta?.duration].filter(Boolean).join(" · ")
      return [
        `训练：${card.data.title ?? "训练计划"}${metaParts ? `（${metaParts}）` : ""}`,
        ...card.data.items.map((item) => `- ${item.name} ${item.sets}×${item.reps}`),
        `共 ${workoutTotalSets(card.data.items)} 组`,
      ].join("\n")
    }
    case "scorecard": {
      // 总分与占比由界面推算（同卡片口径）。
      const totals = scorecardTotals(card.data.items)
      return [
        `评分：${card.data.title ?? "评分表"}`,
        ...card.data.items.map((item) => `- ${item.label} ${item.score}/${item.max ?? 5}`),
        `合计 ${money(totals.score)}/${money(totals.max)}（${totals.percent}%）`,
      ].join("\n")
    }
    case "qrcode":
      // 码在卡片上（本机渲染，扫一扫拿走）；转写只带编码内容。
      return [
        `二维码：${card.data.label ?? ""}`.trimEnd(),
        card.data.text,
        "（码在卡片上，由界面在你设备上渲染）",
      ].join("\n")
    case "savings": {
      // 未来价值与利息由界面按月复利推算（同卡片口径）。
      const totals = savingsTotals(card.data.principal, card.data.monthly, card.data.rate, card.data.years)
      const cur = card.data.currency ?? ""
      return [
        `储蓄：${card.data.title ?? "储蓄计划"} · ${card.data.years} 年 ${card.data.rate}%/年`,
        `到期约 ${cur}${money(totals.future)}，其中投入 ${cur}${money(totals.putIn)}、利息 ${cur}${money(totals.interest)}`,
      ].join("\n")
    }
    case "regex": {
      // 匹配结果由界面在示例上求值（同卡片口径）。
      const results = card.data.samples.map((sample) => regexMatches(card.data.pattern, card.data.flags, sample))
      return [
        `正则：/${card.data.pattern}/${card.data.flags ?? ""}`,
        ...results.map((r) => `- ${JSON.stringify(r.sample)}：${r.count} 处命中`),
      ].join("\n")
    }
    case "textstats": {
      // 各项统计由界面计数（同卡片口径）。
      const stats = textStats(card.data.text)
      return [
        `文本统计：${card.data.title ?? "文本"}`,
        `字符 ${stats.chars}（去空白 ${stats.charsNoSpace}）· 词数 ${stats.words} · ${stats.lines} 行 ${stats.paragraphs} 段 · 约读 ${stats.minutes} 分钟`,
      ].join("\n")
    }
    case "sleep": {
      // 各档建议时刻由界面按周期推算（同卡片口径）。
      const mode = card.data.mode === "wake" ? `想在 ${card.data.time} 醒` : `打算 ${card.data.time} 睡`
      return [
        `睡眠：${mode}`,
        ...sleepSuggestions(card.data.mode, card.data.time).map(
          (s) => `- ${card.data.mode === "wake" ? "入睡" : "起床"} ${s.at}（${s.cycles} 个周期 · ${s.hours} 小时）`,
        ),
      ].join("\n")
    }
    case "sun": {
      // 各时刻由界面按 NOAA 算法从经纬度推算（同卡片口径）。
      const tz = card.data.tz ?? -new Date().getTimezoneOffset() / 60
      const date = card.data.date ?? todayYMD()
      const r = sunReport(card.data.lat, card.data.lon, tz, date)
      if (r.polar === "day") return `日出日落：${card.data.place ?? ""} · ${date} 极昼（太阳不落山）`.trimEnd()
      if (r.polar === "night") return `日出日落：${card.data.place ?? ""} · ${date} 极夜（太阳不升起）`.trimEnd()
      return [
        `日出日落：${card.data.place ?? ""} · ${date}`,
        `日出 ${r.sunrise} · 日落 ${r.sunset} · 白昼 ${Math.floor((r.dayMinutes ?? 0) / 60)} 小时 ${(r.dayMinutes ?? 0) % 60} 分`,
        `黄金时刻 早 ${r.goldenMorning} / 晚 ${r.goldenEvening} · 晨昏蒙影 ${r.civilBegin} – ${r.civilEnd}`,
      ].join("\n")
    }
    case "tdee": {
      // BMR / TDEE / 营养素由界面按公式推算（同卡片口径）。
      const r = tdeeReport(card.data.sex, card.data.age, card.data.height, card.data.weight, card.data.activity ?? "moderate")
      return [
        `代谢：${card.data.sex === "male" ? "男" : "女"} · ${card.data.age} 岁 · ${card.data.height} cm · ${card.data.weight} kg · ${TDEE_ACTIVITY[card.data.activity ?? "moderate"].label}`,
        `TDEE ${r.tdee} 千卡/天 · 基础代谢 ${r.bmr} 千卡 · 碳水 ${r.carbs} 克 / 蛋白 ${r.protein} 克 / 脂肪 ${r.fat} 克`,
      ].join("\n")
    }
    case "element": {
      // 名称与原子量取自内置元素表（同卡片口径）。
      const el = elementByZ(card.data.z)
      if (!el) return `元素：${card.data.z} 号`
      return `元素：${el.zh}（${el.sym}，${el.z} 号）· 原子量 ${el.mass} · ${ELEMENT_CATS[el.cat].label}`
    }
    case "epoch": {
      // 本地 / UTC / 相对时间由界面按渲染时刻换算（同卡片口径）。
      const r = epochReport(card.data.ts, card.data.unit ?? "s")
      return [
        `时间戳：${card.data.ts} ${card.data.unit === "ms" ? "毫秒" : "秒"}（${r.relative}）`,
        `本地 ${r.local} ${r.weekday} · UTC ${r.utc} · ${r.iso}`,
      ].join("\n")
    }
    case "aqi": {
      // 分级与建议由界面按六档口径映射（同卡片口径）。
      const band = aqiBand(card.data.aqi)
      const pollutants = [
        ["PM2.5", card.data.pm25],
        ["PM10", card.data.pm10],
        ["O₃", card.data.o3],
        ["NO₂", card.data.no2],
        ["SO₂", card.data.so2],
        ["CO", card.data.co],
      ]
        .filter((p): p is [string, number] => typeof p[1] === "number")
        .map(([label, value]) => `${label} ${value}`)
        .join(" · ")
      return [
        `空气质量：${card.data.place} · AQI ${card.data.aqi}（${band.level}）`,
        pollutants ? `${pollutants}` : band.advice,
      ].join("\n")
    }
    case "base64": {
      // 编码结果由界面本机算（同卡片口径）。
      const value = card.data.mode === "decode" ? (decodeBase64(card.data.text) ?? "") : encodeBase64(card.data.text)
      return [
        card.data.mode === "decode" ? "Base64 解码：" : "Base64 编码：",
        value,
      ].join("\n")
    }
    case "unitprice": {
      // 单位价与排名由界面按规格折算（同卡片口径）。
      const cur = card.data.currency ? `${card.data.currency} ` : ""
      const rows = unitPriceRows(card.data.items)
      return [
        `比价：${card.data.title ?? `${rows.length} 件商品`}`,
        ...rows.map(
          (r) =>
            `- ${r.name}：${cur}${money(r.price)} / ${r.qty}${r.unit} = ${cur}${unitMoney(r.per)} 每 ${r.unit}${r.best ? "（最划算）" : ""}`,
        ),
      ].join("\n")
    }
    case "burn": {
      // 消耗热量由界面按内置 MET 表算（同卡片口径）。
      const r = burnReport(card.data.activity, card.data.minutes, card.data.weightKg)
      if (!r) return `运动消耗：${card.data.activity} ${card.data.minutes} 分钟`
      return [
        `运动消耗：${r.label} · ${card.data.minutes} 分钟 · ${card.data.weightKg} kg`,
        `约 ${r.kcal} 千卡（每分钟 ${r.kcalPerMin} 千卡，MET ${r.met}）`,
      ].join("\n")
    }
    case "pace": {
      // 配速与完赛预测由界面算（同卡片口径）。
      const r = paceReport(card.data.distanceKm, card.data.durationSec)
      return [
        `配速：${card.data.distanceKm} 公里 · 用时 ${r.durationText}`,
        `每公里 ${r.paceText} · 平均 ${Math.round(r.speedKmh * 10) / 10} km/h`,
        ...r.predictions.map((p) => `- 预测 ${p.label}：${p.text}`),
      ].join("\n")
    }
    case "datediff": {
      // 天数与工作日由界面算（同卡片口径）。
      const r = dateDiffReport(card.data.from, card.data.to)
      if (!r) return `日期间隔：${card.data.from} → ${card.data.to}`
      return [
        `日期间隔：${card.data.from} → ${card.data.to}`,
        `相隔 ${r.days} 天 · 工作日 ${r.workdays} 天 · 周末 ${r.weekendDays} 天 · 约合 ${r.weeks} 周`,
        `结束日是${r.toWeekdayText}`,
      ].join("\n")
    }
    case "fuel": {
      // 油量与费用由界面算（同卡片口径）。
      const r = fuelReport(card.data.distanceKm, card.data.consumption, card.data.price)
      if (!r) return `油费：${card.data.distanceKm} 公里`
      return [
        `油费：${card.data.distanceKm} 公里 · ${card.data.consumption} L/100km · ${card.data.price} 元/L`,
        `约需 ${r.litersText} 升 · 油费 ${r.costText} 元 · 每公里 ${r.perKm.toFixed(2)} 元`,
      ].join("\n")
    }
    case "percent": {
      // 百分比与剩余由界面算（同卡片口径）。
      const r = percentReport(card.data.part, card.data.whole)
      if (!r) return `百分比：${card.data.part} / ${card.data.whole}`
      return [
        `百分比：${card.data.part} / ${card.data.whole} = ${r.pctText}`,
        r.over ? `已超出 ${Math.abs(r.remaining)}` : `剩余 ${r.remaining}`,
      ].join("\n")
    }
    case "radix": {
      // 各进制表示与位宽由界面算（同卡片口径）。
      const rows = radixRows(card.data.value, card.data.base)
      const bits = radixBitLength(card.data.value)
      if (!rows) return `进制：${card.data.value}`
      return [
        `进制：${card.data.value}${card.data.base !== undefined && card.data.base !== 10 ? ` (${card.data.base} 进制)` : ""}${bits ? ` · 位宽 ${bits} 位` : ""}`,
        ...rows.map((row) => `${row.label}：${row.text}`),
      ].join("\n")
    }
    case "caffeine": {
      // 睡前残留由界面按半衰期算（同卡片口径）。
      const r = caffeineReport(card.data.items, card.data.bedtime)
      if (!r) return `咖啡因：${card.data.items.length} 杯`
      return [
        `咖啡因：全天 ${r.totalMg} mg · ${r.bedtime} 就寝时约剩 ${r.residualMg} mg（${r.bandText}）`,
        ...card.data.items.map((item) => `- ${item.at} ${item.name} ${item.mg} mg`),
      ].join("\n")
    }
    case "age": {
      // 周岁 / 生肖 / 星座由界面按本地日历算（同卡片口径）。
      const r = ageReport(card.data.date, now)
      if (!r) return `年龄：${card.data.date}`
      return [
        `年龄：${card.data.date} · 周岁 ${r.years} 岁 ${r.months} 个月`,
        `生肖${r.zodiac} · ${r.starSign} · 出生至今 ${r.totalDays} 天`,
        r.isBirthdayToday ? "今天生日" : `下一个生日还有 ${r.nextBirthdayInDays} 天（${r.nextBirthdayWeekdayText}）`,
      ].join("\n")
    }
    case "pay": {
      // 合并卡：税后 / 时薪 / 加班费共一个转写入口。
      const d = card.data
      if (d.variant === "hourly") {
        const r = hourlyReport(d.data.monthly, d.data.hoursPerDay, d.data.daysPerMonth)
        if (!r) return `时薪：月薪 ${d.data.monthly}`
        const currency = d.data.currency ?? "¥"
        return [
          `时薪：月薪 ${currency}${d.data.monthly} · ${r.daysPerMonth} 天 × ${r.hoursPerDay} 小时`,
          `时薪约 ${currency}${r.hourlyText} · 日薪 ${currency}${r.dailyText} · 加班 1.5 倍 ${currency}${Math.round(r.hourly * 15) / 10}/时`,
        ].join("\n")
      }
      if (d.variant === "overtime") {
        const r = overtimeReport({ monthly: d.data.monthly, hourly: d.data.hourly, hours: d.data.hours, kind: d.data.kind })
        if (!r) return `加班费：${d.data.hours} 小时`
        const currency = d.data.currency ?? "¥"
        return [
          `加班费：${r.kindLabel} ${d.data.hours} 小时 · 基数 ${currency}${moneyPlain(r.base)}/时`,
          `按 ${r.multiplier} 倍算应得 ${currency}${moneyPlain(r.pay)}（${r.rates.map((t) => `${t.x}× ${currency}${moneyPlain(t.pay)}`).join(" · ")}）`,
        ].join("\n")
      }
      const r = salaryReport(d.data.gross, d.data.social, d.data.special)
      if (!r) return `税后工资：税前 ${d.data.gross} 元`
      return [
        `税后工资：税前 ${d.data.gross} 元 · 个人所得税 ${r.tax} 元`,
        `到手 ${r.net} 元 · 税率档 ${Math.round(r.rate * 100)}%（应纳税所得额 ${r.taxable} 元）`,
      ].join("\n")
    }
    case "salary": {
      // 税额与到手由界面按内置税率表算（同卡片口径）。
      const r = salaryReport(card.data.gross, card.data.social, card.data.special)
      if (!r) return `税后工资：税前 ${card.data.gross} 元`
      return [
        `税后工资：税前 ${card.data.gross} 元 · 个人所得税 ${r.tax} 元`,
        `到手 ${r.net} 元 · 税率档 ${Math.round(r.rate * 100)}%（应纳税所得额 ${r.taxable} 元）`,
      ].join("\n")
    }
    case "water": {
      // 推荐量与剩余由界面按 30ml/kg 算（同卡片口径）。
      const r = waterReport(card.data.weightKg, card.data.cups)
      if (!r) return `饮水：${card.data.cups.length} 杯`
      return [
        `饮水：已喝 ${r.totalMl} ml · 推荐 ${r.recommendMl} ml（完成 ${r.percent}%）`,
        r.done ? `已达标（超出 ${r.totalMl - r.recommendMl} ml）` : `还差 ${r.remainingMl} ml`,
        ...card.data.cups.map((cup) => `- ${cup.at ? `${cup.at} ` : ""}${cup.name} ${cup.ml} ml`),
      ].join("\n")
    }
    case "download": {
      // 耗时与换算由界面算（同卡片口径，十进制）。
      const r = downloadReport(card.data.size, card.data.sizeUnit ?? "MB", card.data.speed, card.data.speedUnit ?? "Mbps")
      if (!r) return `下载：${card.data.size} ${card.data.sizeUnit ?? "MB"}`
      return [
        `下载：${card.data.size} ${card.data.sizeUnit ?? "MB"} · ${card.data.speed} ${card.data.speedUnit ?? "Mbps"}`,
        `理论耗时 ${r.durationText} · 有效速率 ${r.mbPerSec} MB/s`,
      ].join("\n")
    }
    case "grade": {
      // 加权平均与学分合计由界面算（同卡片口径）。
      const r = gradeReport(card.data.items)
      if (!r) return `成绩：${card.data.items.length} 门课`
      return [
        `成绩：${card.data.items.length} 门课 · 学分 ${r.credits}`,
        `加权平均 ${r.average} · 最好 ${r.bestName} · 最弱 ${r.worstName}`,
        ...card.data.items.map((item) => `- ${item.name} ${item.score} 分（${item.credit} 学分）`),
      ].join("\n")
    }
    case "ratio": {
      // 配料用量由界面按主料缩放（同卡片口径）。
      const r = ratioReport(card.data.baseName, card.data.baseAmount, card.data.items)
      if (!r) return `配比：${card.data.baseName} ${card.data.baseAmount}`
      const unitSuffix = card.data.unit ? ` ${card.data.unit}` : ""
      return [
        `配比：${r.ratioText}`,
        ...card.data.items.map((item, i) => `- ${item.name} ${r.amounts[i]}${unitSuffix}（每 1 份${card.data.baseName}配 ${item.per}）`),
        `总量 ${r.total}${unitSuffix}`,
      ].join("\n")
    }
    case "doc": {
      const sourceLabel =
        card.data.source === "obsidian"
          ? "Obsidian"
          : card.data.source === "docs"
            ? "Docs"
            : card.data.source === "doc"
              ? "文档"
              : "Notion"
      const head = [
        `${sourceLabel}：${card.data.emoji ? `${card.data.emoji} ` : ""}${card.data.title}`,
        card.data.workspace,
        card.data.updated,
      ]
        .filter(Boolean)
        .join(" · ")
      return [head, card.data.excerpt, card.data.url].filter(Boolean).join("\n")
    }
    case "mermaid":
      return card.data.code
    case "calc": {
      // 结果由界面按内置求值器算（同卡片口径）。
      const r = calcReport(card.data.expr)
      const unitSuffix = card.data.unit ? ` ${card.data.unit}` : ""
      if (!r) return `算式：${card.data.expr}`
      return `算式：${r.expr} = ${r.valueText}${unitSuffix}`
    }
    case "discount": {
      // 实付与省了多少由界面按「先折扣后满减、每满可叠加」推算（同卡片口径）。
      const r = discountReport(card.data.original, card.data.discount, card.data.tiers)
      if (!r) return `折扣：原价 ${card.data.original}`
      const currency = card.data.currency ?? "¥"
      const ratePart = card.data.discount !== undefined ? ` · ${card.data.discount * 10} 折` : ""
      const tierLines = (card.data.tiers ?? []).map((tier, i) => {
        const hit = r.tiersHit[i]
        return `- 满 ${tier.threshold} 减 ${tier.off}${hit > 0 ? ` × ${Math.round((hit / tier.off) * 100) / 100} 轮（− ${currency}${hit}）` : "（未达门槛）"}`
      })
      return [
        `折扣：原价 ${currency}${card.data.original}${ratePart}`,
        `实付 ${currency}${money(r.pay)} · 共省 ${currency}${money(r.saved)}`,
        ...tierLines,
      ].join("\n")
    }
    case "playback": {
      // 倍速耗时与省下多少由界面算（同卡片口径）。
      const r = playbackReport(card.data.durationSec, card.data.speed)
      if (!r) return `倍速：${card.data.durationSec} 秒`
      return [
        `倍速：原时长 ${playbackDurationText(card.data.durationSec)} · ${card.data.speed} 倍速`,
        `倍速后 ${r.speededText} · 省 ${r.savedText}`,
      ].join("\n")
    }
    case "eta": {
      // 到达时刻由界面按本机日历推算（同卡片口径）。
      const r = etaReport(card.data.depart, card.data.legs)
      if (!r) return `到达：${card.data.depart} 出发`
      return [
        `到达：${card.data.depart} 出发 · 路上 ${r.totalText}`,
        `${r.crossesMidnight ? "次日" : "今天"} ${r.arriveText} 到`,
        ...card.data.legs.map((leg, i) => `- ${leg.label ?? `第 ${i + 1} 段`} ${etaDurationText(leg.minutes)}`),
      ].join("\n")
    }
    case "distance": {
      // 距离由界面按 haversine 推算（同卡片口径）。
      const r = distanceReport(card.data.from, card.data.to)
      const fromName = card.data.from.name ?? "起点"
      const toName = card.data.to.name ?? "终点"
      if (!r) return `距离：${fromName} → ${toName}`
      return [
        `距离：${fromName} → ${toName}`,
        `直线 ${r.distanceText}${r.bearingText !== "同一点" ? `（往${r.bearingText}）` : ""}`,
      ].join("\n")
    }
    case "numcn": {
      // 中文数字与大写金额由界面按万进制转写（同卡片口径）。
      const r = numcnReport(card.data.value, card.data.currency)
      if (!r) return `中文数字：${card.data.value}`
      return [
        `中文数字：${r.cn}`,
        `大写：${r.cnUpper}`,
        ...(r.rmb ? [`金额：${r.rmb}`] : []),
      ].join("\n")
    }
    case "installment": {
      // 每期还款与实际年化由界面按等本等费 + IRR 推算（同卡片口径）。
      const r = installmentReport(card.data.principal, card.data.months, card.data.feeRate)
      const currency = card.data.currency ?? "¥"
      if (!r) return `分期：${currency}${card.data.principal} · ${card.data.months} 期`
      return [
        `分期：${currency}${card.data.principal} · ${card.data.months} 期 · 每期 ${(card.data.feeRate * 100).toFixed(2).replace(/\.?0+$/, "")}%`,
        `每期还 ${currency}${r.perPeriod} · 总手续费 ${currency}${r.totalFee}`,
        `名义年化 ${r.nominalPct}% · 实际年化（IRR）${r.irrPct}%`,
      ].join("\n")
    }
    case "pregnancy": {
      // 孕周与预产期由界面按本地日历推算（同卡片口径）。
      const r = pregnancyReport(card.data.lmp, now)
      if (!r) return `孕周：末次月经 ${card.data.lmp}`
      return [
        `孕周：末次月经 ${card.data.lmp}`,
        `${r.stageText} · ${r.weeksText}`,
        `预产期 ${r.dueDate}（${r.daysToDue >= 0 ? "还有" : "已过"} ${Math.abs(r.daysToDue)} 天）`,
      ].join("\n")
    }
    case "idcard": {
      // 校验结论 / 出生 / 性别 / 省份由界面按 GB 11643 推算（同卡片口径）；号码打码。
      const r = idCardReport(card.data.id)
      if (!r) return `身份证：格式不对`
      return [
        `身份证：${r.masked}`,
        `${r.checkOk ? "校验位正确" : `校验位不符（应为 ${r.expectedCheck}）`}`,
        `出生 ${r.birth} · ${r.gender} · ${r.province ?? "未知省份码"}`,
      ].join("\n")
    }
    case "weeknum": {
      // ISO 周数与年内第几天由界面推算（同卡片口径）。
      const r = weeknumReport(card.data.date)
      if (!r) return `周数：${card.data.date}`
      return [
        `周数：${card.data.date}（${r.weekday}）`,
        `${r.isoYear} 年第 ${r.week} 周（ISO） · 年内第 ${r.dayOfYear} 天 · Q${r.quarter}${r.leap ? " · 闰年" : ""}`,
      ].join("\n")
    }
    case "tip": {
      // 小费 / 总额 / 每人由界面算（同卡片口径）。
      const r = tipReport(card.data.bill, card.data.tipRate, card.data.people)
      if (!r) return `AA：账单 ${card.data.bill}`
      const currency = card.data.currency ?? "¥"
      const ratePart = card.data.tipRate !== undefined ? ` · ${card.data.tipRate * 100}% 小费` : ""
      return [
        `AA：账单 ${currency}${card.data.bill}${ratePart} · ${card.data.people} 人`,
        `每人付 ${currency}${moneyPlain(r.perPerson)} · 含小费总额 ${currency}${moneyPlain(r.total)}${r.roundUp > 0 ? ` · 凑整多收 ${currency}${moneyPlain(r.roundUp)}` : ""}`,
      ].join("\n")
    }
    case "vat": {
      // 税额与不含税 / 含税价由界面算（同卡片口径）。
      const r = vatReport(card.data.amount, card.data.rate, card.data.mode ?? "invent")
      if (!r) return `价税分离：${card.data.amount}`
      const currency = card.data.currency ?? "¥"
      return [
        `价税分离：${card.data.mode === "ex" ? "不含税价" : "含税价"} ${currency}${card.data.amount} · 税率 ${card.data.rate * 100}%`,
        `税额 ${currency}${moneyPlain(r.tax)} · 不含税 ${currency}${moneyPlain(r.net)} · 含税 ${currency}${moneyPlain(r.gross)}`,
      ].join("\n")
    }
    case "target": {
      // 剩余部分所需分数由界面按加权口径反推（同卡片口径）。
      const r = targetReport(card.data.target, card.data.items, card.data.remainingWeight, card.data.max)
      const max = card.data.max ?? 100
      const head = `目标分数：${card.data.title ?? "目标"} · 目标 ${card.data.target} / ${max}`
      if (!r) return head
      const earnedPart = card.data.items.map((item) => `${item.name} ${item.score}（占 ${item.weight}）`).join("、")
      return [
        head,
        `${card.data.remainingName ?? "剩余"}要考 ${r.reachable ? r.needText : `${r.needText}（超出满分，还差 ${r.shortBy} 分）`} · 已得加权 ${r.earnedWeighted} · 保底 ${r.floor}`,
        earnedPart ? `已出分：${earnedPart}` : "",
      ].filter(Boolean).join("\n")
    }
    case "steps": {
      // 距离与热量由界面按步幅推算（同卡片口径）。
      const r = stepsReport(card.data.steps, card.data.heightCm, card.data.weightKg)
      if (!r) return `步数：${card.data.steps} 步`
      return [
        `步数：${card.data.steps} 步 · 步幅约 ${r.strideM} 米`,
        `约走 ${r.kmText} · 消耗 ${r.kcal} 千卡 · 折合爬楼 ${r.floors} 层`,
      ].join("\n")
    }
    case "inflate": {
      // 等价金额由界面按年复利折算（同卡片口径）。
      const r = inflateReport(card.data.amount, card.data.rate, card.data.years, card.data.mode ?? "later")
      if (!r) return `购买力：${card.data.amount}`
      const currency = card.data.currency ?? "¥"
      return [
        `购买力：${currency}${card.data.amount} · 年通胀 ${card.data.rate * 100}% · ${card.data.years} 年`,
        `${card.data.mode === "earlier" ? "折合今天" : `${card.data.years} 年后要花`} ${currency}${r.equivalentText}（同样东西要多付约 ${Math.round(r.ratio * 100)}%）`,
      ].join("\n")
    }
    case "hourly": {
      // 时薪与日薪由界面按 21.75 计薪天折算（同卡片口径）。
      const r = hourlyReport(card.data.monthly, card.data.hoursPerDay, card.data.daysPerMonth)
      if (!r) return `时薪：月薪 ${card.data.monthly}`
      const currency = card.data.currency ?? "¥"
      return [
        `时薪：月薪 ${currency}${card.data.monthly} · ${r.daysPerMonth} 天 × ${r.hoursPerDay} 小时`,
        `时薪约 ${currency}${r.hourlyText} · 日薪 ${currency}${r.dailyText} · 加班 1.5 倍 ${currency}${Math.round(r.hourly * 15) / 10}/时`,
      ].join("\n")
    }
    case "overtime": {
      // 加班费由界面按劳动法倍数算（同卡片口径）。
      const r = overtimeReport({ monthly: card.data.monthly, hourly: card.data.hourly, hours: card.data.hours, kind: card.data.kind })
      if (!r) return `加班费：${card.data.hours} 小时`
      const currency = card.data.currency ?? "¥"
      return [
        `加班费：${r.kindLabel} ${card.data.hours} 小时 · 基数 ${currency}${moneyPlain(r.base)}/时`,
        `按 ${r.multiplier} 倍算应得 ${currency}${moneyPlain(r.pay)}（${r.rates.map((t) => `${t.x}× ${currency}${moneyPlain(t.pay)}`).join(" · ")}）`,
      ].join("\n")
    }
    case "material": {
      // 合并卡：涂料与瓷砖共一个转写入口。
      const d = card.data
      if (d.variant === "tile") {
        const l = d.data.tileLengthCm ?? 60
        const w = d.data.tileWidthCm ?? 60
        const waste = d.data.wastePct ?? 8
        const r = tileReport(d.data.areaM2, d.data.tileLengthCm, d.data.tileWidthCm, d.data.wastePct, d.data.perBox)
        if (!r) return `瓷砖：${d.data.areaM2} m²`
        return [
          `瓷砖：${d.data.areaM2} m² · ${l} × ${w} 厘米 · 损耗 ${waste}%`,
          `约 ${r.pieces} 片（折合 ${r.coverageM2} m²${r.boxes !== null ? ` · ${r.boxes} 箱` : ""}）`,
        ].join("\n")
      }
      const r = paintReport(d.data.lengthM, d.data.widthM, d.data.heightM, d.data.openingsM2, d.data.coveragePerL, d.data.coats)
      if (!r) return `涂料：${d.data.lengthM} × ${d.data.widthM} 米`
      return [
        `涂料：${d.data.lengthM} × ${d.data.widthM} × ${d.data.heightM ?? 2.8} 米 · 刷 ${d.data.coats ?? 2} 遍`,
        `墙面约 ${r.wallArea} m² · 约需 ${r.litersText}（5L 装 ${r.buckets5L} 桶 / 18L 装 ${r.buckets18L} 桶）`,
      ].join("\n")
    }
    case "paint": {
      // 用量与桶数由界面按墙面面积算（同卡片口径）。
      const r = paintReport(card.data.lengthM, card.data.widthM, card.data.heightM, card.data.openingsM2, card.data.coveragePerL, card.data.coats)
      if (!r) return `涂料：${card.data.lengthM} × ${card.data.widthM} 米`
      return [
        `涂料：${card.data.lengthM} × ${card.data.widthM} × ${card.data.heightM ?? 2.8} 米 · 刷 ${card.data.coats ?? 2} 遍`,
        `墙面约 ${r.wallArea} m² · 约需 ${r.litersText}（5L 装 ${r.buckets5L} 桶 / 18L 装 ${r.buckets18L} 桶）`,
      ].join("\n")
    }
    case "deficit": {
      // 所需天数由界面按 7700 千卡/kg 折算（同卡片口径）。
      const r = deficitReport(card.data.nowKg, card.data.goalKg, card.data.loseKg, card.data.dailyDeficit)
      if (!r) return `热量缺口：现在 ${card.data.nowKg} kg`
      return [
        `热量缺口：${card.data.goalKg !== undefined ? `${card.data.nowKg} → ${card.data.goalKg} kg` : `减 ${r.loseKg} kg`} · 每天 ${r.dailyDeficit} 千卡缺口`,
        `大约要 ${r.daysText} · 总共亏 ${r.totalKcal} 千卡 · 每周约减 ${Math.round((r.dailyDeficit * 7) / 77) / 100} kg`,
      ].join("\n")
    }
    case "power": {
      // 耗电量与电费由界面按功率折算（同卡片口径）。
      const hours = card.data.hoursPerDay ?? 8
      const price = card.data.pricePerKwh ?? 0.6
      const count = card.data.count ?? 1
      const r = powerReport(card.data.watts, card.data.hoursPerDay, card.data.pricePerKwh, card.data.count)
      if (!r) return `电费：${card.data.watts} 瓦`
      return [
        `电费：${card.data.watts} 瓦${count > 1 ? ` × ${count} 台` : ""} · 每天 ${hours} 小时 · 电价 ${price} 元/度`,
        `每天 ${r.kwhDay} 度 · 每月约 ¥${moneyPlain(r.costMonth)} · 每年约 ¥${moneyPlain(r.costYear)} · 碳排放 ${r.carbonYear} kg/年`,
      ].join("\n")
    }
    case "parking": {
      // 时长与金额由界面按半小时向上取整算（同卡片口径）。
      const r = parkingReport(card.data.enter, card.data.exit, card.data.ratePerHour, card.data.freeMinutes, card.data.cap)
      if (!r) return `停车：${card.data.enter} → ${card.data.exit}`
      return [
        `停车：${card.data.enter} → ${card.data.exit}${r.overnight ? "（次日）" : ""} · ¥${moneyPlain(card.data.ratePerHour)}/小时`,
        `停车 ${parkingDurationText(r.minutes)} · 免费 ${r.freeMinutes} 分钟 · 应付 ¥${moneyPlain(r.fee)}${r.capped ? "（封顶价）" : ""}`,
      ].join("\n")
    }
    case "tile": {
      // 片数与箱数由界面按面积折算（同卡片口径）。
      const l = card.data.tileLengthCm ?? 60
      const w = card.data.tileWidthCm ?? 60
      const waste = card.data.wastePct ?? 8
      const r = tileReport(card.data.areaM2, card.data.tileLengthCm, card.data.tileWidthCm, card.data.wastePct, card.data.perBox)
      if (!r) return `瓷砖：${card.data.areaM2} m²`
      return [
        `瓷砖：${card.data.areaM2} m² · ${l} × ${w} 厘米 · 损耗 ${waste}%`,
        `约 ${r.pieces} 片（折合 ${r.coverageM2} m²${r.boxes !== null ? ` · ${r.boxes} 箱` : ""}）`,
      ].join("\n")
    }
    case "bodyfat": {
      // 体脂率与分级由界面按海军围度公式算（同卡片口径）。
      const sexText = card.data.sex === "male" ? "男" : "女"
      const r = bodyFatReport(card.data.sex, card.data.heightCm, card.data.waistCm, card.data.neckCm, card.data.hipCm, card.data.weightKg)
      const girth = `身高 ${card.data.heightCm} cm · 腰 ${card.data.waistCm} / 颈 ${card.data.neckCm}${card.data.hipCm !== undefined ? ` / 臀 ${card.data.hipCm}` : ""} cm`
      if (!r) return `体脂率：${sexText} · ${girth}`
      return [
        `体脂率：${sexText} · ${girth}`,
        `约 ${r.pct}%（${r.categoryLabel}，参考 ${r.rangeText}）${r.fatMassKg !== null ? ` · 脂肪 ${r.fatMassKg} kg / 去脂 ${r.leanMassKg} kg` : ""}`,
      ].join("\n")
    }
    case "subscription": {
      // 年支出与月均由界面按周期折算（同卡片口径）。
      const currency = card.data.currency ?? "¥"
      const r = subscriptionReport(card.data.items)
      if (!r) return `订阅：${card.data.items.length} 项`
      return [
        `订阅：${card.data.items.length} 项`,
        `每年 ${currency}${moneyPlain(r.yearlyTotal)} · 每月约 ${currency}${moneyPlain(r.monthlyTotal)}`,
        ...r.lines.map(
          (line) => `- ${line.name} ${SUBSCRIPTION_CYCLE_LABEL[line.cycle]} ${currency}${moneyPlain(line.amount)} → 每年 ${currency}${moneyPlain(line.yearly)}`,
        ),
      ].join("\n")
    }
    case "contrast": {
      // 对比度与 WCAG 各档由界面按相对亮度算（同卡片口径）。
      const r = contrastReport(card.data.fg, card.data.bg)
      if (!r) return `对比度：${card.data.fg} / ${card.data.bg}`
      return [
        `颜色对比度：${r.fg} 文字 / ${r.bg} 背景`,
        `${r.ratio.toFixed(2)} : 1 · ${r.level === "Fail" ? "未达到 WCAG 要求" : `达到 ${r.level}`}`,
        `正文 AA ${r.aaNormal ? "通过" : "不通过"} · 正文 AAA ${r.aaaNormal ? "通过" : "不通过"} · 大字 AA ${r.aaLarge ? "通过" : "不通过"} · 大字 AAA ${r.aaaLarge ? "通过" : "不通过"}`,
      ].join("\n")
    }
    case "onerepmax": {
      // 1RM 与训练表由界面按 Brzycki 算（同卡片口径）。
      const r = oneRepMaxReport(card.data.weightKg, card.data.reps)
      if (!r) return `1RM：${card.data.weightKg} kg × ${card.data.reps} 次`
      return [
        `1RM 估算：${card.data.weightKg} kg × ${card.data.reps} 次`,
        `估算单次极限 ${r.oneRepMax} kg${r.highReps ? "（次数超过 10，误差偏大）" : ""}`,
        ...r.rows.map((row) => `- ${row.pct}%：${row.weightKg} kg（约 ${row.reps} 次）`),
      ].join("\n")
    }
    case "macros": {
      // 克数与占比由界面按蛋白 g/kg + 脂肪 25% 算（同卡片口径）。
      const goal = card.data.goal ?? "maintain"
      const r = macroReport(card.data.kcal, card.data.weightKg, goal)
      if (!r) return `宏量：${card.data.kcal} 千卡`
      return [
        `宏量分配：${card.data.kcal} 千卡 · ${card.data.weightKg} kg · ${MACRO_GOAL_LABEL[goal]}`,
        `蛋白质 ${r.protein.grams} g（${r.protein.kcal} 千卡 · ${r.protein.pct}%）`,
        `脂肪 ${r.fat.grams} g（${r.fat.kcal} 千卡 · ${r.fat.pct}%）`,
        `碳水 ${r.carb.grams} g（${r.carb.kcal} 千卡 · ${r.carb.pct}%）`,
      ].join("\n")
    }
    case "subnet": {
      // 网络 / 广播 / 主机数由界面按位运算算（同卡片口径）。
      const r = subnetReport(card.data.ip, card.data.prefix)
      if (!r) return `子网：${card.data.ip}/${card.data.prefix}`
      return [
        `子网：${r.network}`,
        `掩码 ${r.mask} · 反掩码 ${r.wildcard} · 广播 ${r.broadcast}`,
        `可用 ${r.firstHost} – ${r.lastHost} · ${r.hostCount} 个主机${r.kind === "point" ? "（/31 点对点）" : r.kind === "host" ? "（/32 单主机）" : ""}`,
      ].join("\n")
    }
    case "roi": {
      // 回本与回报率由界面按线性口径算（同卡片口径）。
      const currency = card.data.currency ?? "¥"
      const r = roiReport(card.data.invest, card.data.monthlyProfit)
      if (!r) return `回本：投入 ${currency}${moneyPlain(card.data.invest)}`
      return [
        `回本：投入 ${currency}${moneyPlain(card.data.invest)} · 每月净赚 ${currency}${moneyPlain(card.data.monthlyProfit)}`,
        `回本时间 ${r.paybackText}`,
        ...r.milestones.map(
          (m) => `- ${m.years} 年：累计 ${currency}${moneyPlain(m.profit)} · 回报率 ${m.roiPct >= 0 ? "+" : ""}${m.roiPct}%`,
        ),
      ].join("\n")
    }
  }
}

/** 天气卡 → 纯文本（实况 + 每天一行，含降水概率与预计降水量）。 */
export function weatherToText(view: WeatherView): string {
  const current = view.current
  return [
    `天气：${view.place} · ${view.source}`,
    current.temp !== null ? `实况 ${Math.round(current.temp)}°${current.feels_like !== null ? `（体感 ${Math.round(current.feels_like)}°）` : ""} · ${current.text}` : current.text,
    ...view.days.map((day) => {
      const precip: string[] = []
      if (typeof day.precip_prob === "number" && Number.isFinite(day.precip_prob)) {
        precip.push(`降水概率 ${Math.round(day.precip_prob)}%`)
      }
      if (typeof day.precip_mm === "number" && Number.isFinite(day.precip_mm)) {
        const mm = Math.round(day.precip_mm * 10) / 10
        precip.push(`预计降水量 ${mm}mm`)
      }
      return `${day.tab} ${day.cond} ${Math.round(day.lo)}°~${Math.round(day.hi)}°${precip.length ? ` · ${precip.join("，")}` : ""}`
    }),
  ].filter((line) => line !== "").join("\n")
}

/** 消息 → 可检索文本的会话级缓存：Message 是不可变值（编辑 / 贴纸 / 状态更新
 *  都换新对象），转写又是确定性纯函数，同一条消息的转写只需算一次。⌘K 每敲一个
 *  字都会扫全部消息，不缓存会把 IRR 二分、NOAA 太阳时刻这类推算重复跑一遍。 */
const SEARCH_TEXT_CACHE = new WeakMap<Message, string>()

/**
 * 一条消息的可检索文本（纯函数）：文字气泡给原文，卡片 / ready 天气给各自的
 * 确定性转写（与悬停复制、导出对话同一份口径），其余消息（审批 / 提问 / 系统
 * 行 / loading 与 error 天气）给空串——它们不是可回找的内容。
 */
export function messageSearchText(m: Message): string {
  const cached = SEARCH_TEXT_CACHE.get(m)
  if (cached !== undefined) return cached
  const text =
    m.kind === "user" || m.kind === "bot"
      ? m.text
      : m.kind === "card"
        ? cardToText(m.card)
        : m.kind === "weather" && m.state === "ready" && m.data
          ? weatherToText(m.data)
          : ""
  SEARCH_TEXT_CACHE.set(m, text)
  return text
}
