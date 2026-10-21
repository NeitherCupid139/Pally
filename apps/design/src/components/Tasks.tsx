import type { ReactNode } from "react"
import type { Bot } from "../data"
import { cn } from "../lib"
import Avatar from "./Avatar"
import {
  Chat,
  Check,
  Home,
  Settings,
  Spinner,
  Tasks as TasksIcon,
} from "./Icons"

type Kind = "needs" | "working" | "done"
export interface Task {
  bot: Bot
  kind: Kind
  title: string
  detail: string
  progress?: number
}

export function deriveTasks(
  bots: Bot[],
  typing: Record<string, boolean>,
): Task[] {
  const out: Task[] = []
  for (const bot of bots) {
    for (const m of bot.messages) {
      if (m.kind === "computer" && m.status === "control")
        out.push({
          bot,
          kind: "needs",
          title: "Sign in to Salesforce",
          detail: "Take over its computer to sign in",
        })
      if (m.kind === "approval" && m.status === "pending")
        out.push({
          bot,
          kind: "needs",
          title: m.title,
          detail: "Waiting for your approval",
        })
      if (m.kind === "permission" && m.status === "pending")
        out.push({
          bot,
          kind: "needs",
          title: "Allow access to apps",
          detail: `${m.apps.length} apps requested`,
        })
      if (m.kind === "progress" && !m.done) {
        const d = m.steps.filter((s) => s.state === "done").length
        const cur = m.steps.find((s) => s.state === "running")
        out.push({
          bot,
          kind: "working",
          title: m.title,
          detail: cur ? cur.label : `${d} of ${m.steps.length} steps`,
          progress: d / m.steps.length,
        })
      }
      if (m.kind === "report")
        out.push({
          bot,
          kind: "done",
          title: m.title,
          detail: m.stats
            .map((s) => `${s.value} ${s.label.toLowerCase()}`)
            .join(" · "),
        })
      if (m.kind === "hotels") {
        const h = m.options.find((o) => o.id === m.picked)
        out.push(
          m.status === "choosing"
            ? {
                bot,
                kind: "needs",
                title: `Pick a hotel in ${m.city}`,
                detail: `${m.options.length} options · ${m.dates}`,
              }
            : {
                bot,
                kind: "done",
                title: `${h?.name ?? "Hotel"} booked`,
                detail: `${m.dates} · ${m.nights} nights`,
              },
        )
      }
      if (m.kind === "ride")
        out.push(
          m.status === "choosing"
            ? {
                bot,
                kind: "needs",
                title: "Confirm your airport pickup",
                detail: `KIX → ${m.to.name}`,
              }
            : {
                bot,
                kind: "done",
                title: "Airport pickup scheduled",
                detail: m.when,
              },
        )
      if (m.kind === "pr")
        out.push(
          m.status === "open"
            ? {
                bot,
                kind: "needs",
                title: `Merge PR #${m.number}`,
                detail: m.title,
              }
            : {
                bot,
                kind: "done",
                title: `Merged PR #${m.number}`,
                detail: m.title,
              },
        )
      if (m.kind === "deploy")
        out.push(
          m.live
            ? {
                bot,
                kind: "done",
                title: `${m.worker} is live`,
                detail:
                  m.metrics?.map((x) => `${x.label} ${x.value}`).join(" · ") ??
                  "",
              }
            : {
                bot,
                kind: "working",
                title: `Deploying ${m.worker}`,
                detail: `Cloudflare Workers · ${["Building", "Uploading", "Rolling out", "Going live"][m.stage]}`,
                progress:
                  (m.stage + (m.stage === 2 ? m.rollout / 100 : 0.5)) / 4,
              },
        )
    }
    if (
      typing[bot.id] &&
      !out.some((t) => t.bot.id === bot.id && t.kind === "working")
    )
      out.push({
        bot,
        kind: "working",
        title: "Working on your request",
        detail: "Thinking…",
      })
  }
  return out
}

function Section({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: ReactNode
}) {
  return (
    <section className="mt-7">
      <h2 className="mb-2 flex items-baseline gap-2 px-1 text-[13px] font-medium text-black/45">
        {title}
        <span className="tabular-nums text-black/30">{count}</span>
      </h2>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

export default function TasksPage({
  bots,
  typing,
  onOpen,
}: {
  bots: Bot[]
  typing: Record<string, boolean>
  onOpen: (botId: string) => void
}) {
  const tasks = deriveTasks(bots, typing)
  const by = (k: Kind) => tasks.filter((t) => t.kind === k)
  const needs = by("needs")
  const working = by("working")
  const done = by("done").reverse()

  const card = (t: Task, i: number) => (
    <button
      key={`${t.bot.id}-${t.kind}-${i}`}
      onClick={() => onOpen(t.bot.id)}
      className={cn(
        "anim-msg flex w-full items-center gap-3 rounded-[20px] p-3.5 text-left transition active:scale-[0.99]",
        t.kind === "needs"
          ? "bg-[#FBEFE4]"
          : t.kind === "done"
            ? "bg-[#EFF5EF]"
            : "bg-[#F4F4F1]",
      )}
    >
      <Avatar look={t.bot} members={t.bot.members} size={42} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-black/45">
          {t.bot.name}
        </span>
        <span className="mt-px block truncate text-[15.5px] font-medium tracking-[-0.01em]">
          {t.title}
        </span>
        <span className="mt-0.5 block truncate text-[13.5px] text-black/50">
          {t.detail}
        </span>
        {t.progress !== undefined && (
          <span className="mt-2 block h-1 overflow-hidden rounded-full bg-black/[0.07]">
            <span
              className="block h-full rounded-full bg-[#141414] transition-[width] duration-700"
              style={{ width: `${Math.max(6, t.progress * 100)}%` }}
            />
          </span>
        )}
      </span>
      {t.kind === "needs" ? (
        <span className="shrink-0 rounded-full bg-[#141414] px-3.5 py-2 text-[13.5px] font-medium text-white">
          Review
        </span>
      ) : t.kind === "working" ? (
        <Spinner size={18} className="shrink-0 text-[#2F6BEA]" />
      ) : (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#22A355] text-white">
          <Check size={13} strokeWidth={2.8} />
        </span>
      )}
    </button>
  )

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-white px-4 pb-[calc(env(safe-area-inset-bottom)_+_96px)] md:hidden">
      <h1 className="px-1 pt-[max(env(safe-area-inset-top),18px)] text-[34px] font-semibold leading-tight tracking-[-0.02em]">
        Tasks
      </h1>
      <p className="mt-0.5 px-1 text-[14.5px] text-black/45">
        {needs.length
          ? `${needs.length} waiting on you`
          : "Nothing waiting on you"}{" "}
        · {working.length} in progress
      </p>

      <Section title="Needs you" count={needs.length}>
        {needs.length ? (
          needs.map(card)
        ) : (
          <div className="rounded-[20px] bg-[#F4F4F1] px-4 py-6 text-center text-[14px] text-black/45">
            You're all caught up. Bots will ask here when they need a sign-in or
            an OK.
          </div>
        )}
      </Section>
      {working.length > 0 && (
        <Section title="In progress" count={working.length}>
          {working.map(card)}
        </Section>
      )}
      <Section title="Done" count={done.length}>
        {done.map(card)}
      </Section>
    </div>
  )
}

export type Tab = "home" | "bots" | "tasks" | "settings"

export function TabBar({
  tab,
  onChange,
  unread,
  needs,
}: {
  tab: Tab
  onChange: (t: Tab) => void
  unread: number
  needs: number
}) {
  const items: [Tab, string, typeof Chat, number][] = [
    ["home", "Home", Home, 0],
    ["bots", "Bots", Chat, unread],
    ["tasks", "Tasks", TasksIcon, needs],
    ["settings", "Settings", Settings, 0],
  ]
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-black/[0.07] bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 md:hidden">
      <div className="mx-auto flex h-[58px] max-w-md">
        {items.map(([id, label, Icon, badge]) => {
          const active = tab === id
          return (
            <button
              key={id}
              onClick={() => onChange(id)}
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center gap-[3px] transition active:scale-95",
                active ? "text-[#141414]" : "text-black/35",
              )}
              aria-current={active ? "page" : undefined}
            >
              <span className="relative">
                <Icon size={25} strokeWidth={active ? 2.1 : 1.8} />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[11px] font-semibold tabular-nums text-white ring-2 ring-white">
                    {badge}
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "text-[11px] tracking-tight",
                  active ? "font-semibold" : "font-medium",
                )}
              >
                {label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
