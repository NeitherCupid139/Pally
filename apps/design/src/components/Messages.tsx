import { useState } from "react"
import type { AppId, Bot, Message } from "../data"
import { APPS, SALES_DRAFTS } from "../data"
import { cn } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import ComputerScreen, { Scaled } from "./ComputerScreen"
import { DeployCard, HotelsCard, PrCard, RideCard } from "./GenUI"
import { Check, ChevronDown, Expand, File, Shield, Spinner, X } from "./Icons"
import { Btn, Card, Pill, Resolved } from "./ui"

export interface Actions {
  takeOver: (msgId: string) => void
  computerDone: (msgId: string) => void
  openComputer: () => void
  approve: (msgId: string) => void
  decline: (msgId: string) => void
  allow: (msgId: string, apps: AppId[]) => void
  deny: (msgId: string) => void
  pickHotel: (msgId: string, hotelId: string) => void
  pickRide: (msgId: string, optionId: string) => void
  merge: (msgId: string) => void
}

function ComputerCard({
  m,
  bot,
  a,
}: {
  m: Extract<Message, { kind: "computer" }>
  bot: Bot
  a: Actions
}) {
  const done = m.status === "done"
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-[16px] font-semibold tracking-tight">Computer</h4>
        {done ? (
          <Pill tone="green">Signed in</Pill>
        ) : (
          <Pill tone="amber" pulse>
            You're in control
          </Pill>
        )}
      </div>
      <p className="mt-1 text-[15px] leading-[1.5] text-black/85">{m.task}</p>
      <button
        onClick={a.openComputer}
        className="group relative mt-3 block w-full overflow-hidden rounded-[16px] ring-1 ring-black/5"
        aria-label="Open computer view"
      >
        <Scaled w={800} h={500}>
          <div className="pointer-events-none absolute inset-0">
            <ComputerScreen screen={done ? "accounts" : "login"} bot={bot} />
          </div>
        </Scaled>
        <span className="absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-md transition group-hover:opacity-100">
          <Expand size={15} />
        </span>
      </button>
      {done ? (
        <Resolved>
          Handed back to {bot.name} · {m.doneAt}
        </Resolved>
      ) : (
        <div className="mt-3 flex gap-2">
          <Btn onClick={() => a.takeOver(m.id)}>Take over</Btn>
          <Btn variant="secondary" onClick={() => a.computerDone(m.id)}>
            I'm done
          </Btn>
        </div>
      )}
    </Card>
  )
}

function ProgressCard({ m }: { m: Extract<Message, { kind: "progress" }> }) {
  const doneCount = m.steps.filter((s) => s.state === "done").length
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-[16px] font-semibold tracking-tight">{m.title}</h4>
        {m.done ? (
          <Pill tone="green">
            Finished{m.duration ? ` in ${m.duration}` : ""}
          </Pill>
        ) : (
          <Pill tone="blue" pulse>
            {doneCount} of {m.steps.length}
          </Pill>
        )}
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-black/[0.06]">
        <div
          className="h-full rounded-full bg-[#141414] transition-[width] duration-700 ease-out"
          style={{ width: `${(doneCount / m.steps.length) * 100}%` }}
        />
      </div>
      <ol className="mt-3 flex flex-col">
        {m.steps.map((s, i) => (
          <li key={i} className="flex min-h-9 items-center gap-3 py-1">
            <span className="flex size-5 shrink-0 items-center justify-center">
              {s.state === "done" ? (
                <span className="anim-pop flex size-5 items-center justify-center rounded-full bg-[#141414] text-white">
                  <Check size={12} strokeWidth={2.8} />
                </span>
              ) : s.state === "running" ? (
                <Spinner size={18} className="text-[#141414]" />
              ) : (
                <span className="size-[18px] rounded-full border-[1.5px] border-dashed border-black/20" />
              )}
            </span>
            <span
              className={cn(
                "flex-1 text-[14.5px] transition-colors",
                s.state === "pending" ? "text-black/40" : "text-black/85",
              )}
            >
              {s.label}
            </span>
            {s.state === "done" && s.detail && (
              <span className="anim-fade shrink-0 text-[13px] tabular-nums text-black/45">
                {s.detail}
              </span>
            )}
          </li>
        ))}
      </ol>
    </Card>
  )
}

function DraftView({
  d,
  compact,
}: {
  d: typeof SALES_DRAFTS[number]
  compact?: boolean
}) {
  return (
    <div className="rounded-[16px] bg-white p-3.5 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
      <div className="flex items-center gap-2 text-[12.5px] text-black/50">
        <AppTile app={d.channel === "email" ? "gmail" : "linkedin"} size={16} />
        <span className="truncate">
          To <span className="text-black/75">{d.to}</span> · {d.company}
        </span>
      </div>
      {d.subject && (
        <div className="mt-2 text-[14.5px] font-semibold tracking-tight">
          {d.subject}
        </div>
      )}
      <p
        className={cn(
          "mt-1 whitespace-pre-line text-[14px] leading-[1.5] text-black/70",
          compact && "line-clamp-3",
        )}
      >
        {d.body}
      </p>
    </div>
  )
}

function ApprovalCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "approval" }>
  a: Actions
}) {
  const [open, setOpen] = useState(false)
  const drafts = m.drafts ?? []
  const shown = open ? drafts : drafts.slice(0, 1)
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-black/45">Approval</span>
        {m.status === "pending" && (
          <Pill tone="amber" pulse>
            Needs your OK
          </Pill>
        )}
        {m.status === "approved" && <Pill tone="green">Approved</Pill>}
        {m.status === "declined" && <Pill tone="gray">On hold</Pill>}
      </div>
      <h4 className="mt-1 text-[17px] font-semibold tracking-tight">
        {m.title}
      </h4>
      <p className="mt-1 text-[15px] leading-[1.5] text-black/75">{m.body}</p>

      {m.details && (
        <dl className="mt-3 divide-y divide-black/[0.05] rounded-[16px] bg-white px-3.5 shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
          {m.details.map((d) => (
            <div
              key={d.label}
              className="flex items-center justify-between gap-4 py-2.5 text-[14px]"
            >
              <dt className="text-black/50">{d.label}</dt>
              <dd className="text-right font-medium">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {drafts.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {shown.map((d) => (
            <DraftView key={d.to} d={d} compact={!open} />
          ))}
          <button
            onClick={() => setOpen((o) => !o)}
            className="flex items-center gap-1 self-start px-1 py-1 text-[13.5px] font-medium text-black/55 hover:text-black"
          >
            {open
              ? "Show less"
              : `Show ${drafts.length - 1} more of ${m.total ?? drafts.length}`}
            <ChevronDown
              size={15}
              className={cn("transition", open && "rotate-180")}
            />
          </button>
        </div>
      )}

      {m.footnote && (
        <div className="mt-2 flex items-center gap-1.5 text-[12.5px] text-black/45">
          <Shield size={14} />
          {m.footnote}
        </div>
      )}

      {m.status === "pending" ? (
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Btn onClick={() => a.approve(m.id)}>{m.primary}</Btn>
          <Btn variant="secondary" onClick={() => a.decline(m.id)}>
            Not yet
          </Btn>
        </div>
      ) : m.status === "approved" ? (
        <Resolved>Approved by you</Resolved>
      ) : (
        <Resolved icon={<X size={15} className="text-black/40" />}>
          Held for changes
        </Resolved>
      )}
    </Card>
  )
}

function PermissionCard({
  m,
  bot,
  a,
}: {
  m: Extract<Message, { kind: "permission" }>
  bot: Bot
  a: Actions
}) {
  const [on, setOn] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(m.apps.map((x) => [x.app, true])),
  )
  const count = Object.values(on).filter(Boolean).length
  const pending = m.status === "pending"
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-[16px] font-semibold tracking-tight">Access</h4>
        {pending ? (
          <Pill tone="amber" pulse>
            Needs your OK
          </Pill>
        ) : m.status === "allowed" ? (
          <Pill tone="green">Connected</Pill>
        ) : (
          <Pill tone="gray">Not now</Pill>
        )}
      </div>
      <p className="mt-1 text-[15px] leading-[1.5] text-black/75">
        {bot.name} works on its own computer. Choose what it can use. You can
        change this anytime.
      </p>
      <div className="mt-3 divide-y divide-black/[0.05] rounded-[16px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
        {m.apps.map(({ app, scope }) => {
          const checked = pending ? on[app] : (m.granted ?? []).includes(app)
          return (
            <label
              key={app}
              className={cn(
                "flex items-center gap-3 px-3.5 py-3",
                pending && "cursor-pointer",
              )}
            >
              <AppTile app={app} size={30} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-medium">
                  {APPS[app].name}
                </span>
                <span className="block truncate text-[13px] text-black/50">
                  {scope}
                </span>
              </span>
              <input
                type="checkbox"
                className="peer sr-only"
                checked={!!checked}
                disabled={!pending}
                onChange={(e) =>
                  setOn((o) => ({ ...o, [app]: e.target.checked }))
                }
              />
              <span
                className={cn(
                  "relative h-[26px] w-[44px] shrink-0 rounded-full transition peer-focus-visible:ring-2 peer-focus-visible:ring-black/30",
                  checked ? "bg-[#22A355]" : "bg-black/15",
                  !pending && "opacity-60",
                )}
              >
                <span
                  className={cn(
                    "absolute top-[3px] size-5 rounded-full bg-white shadow transition-[left]",
                    checked ? "left-[21px]" : "left-[3px]",
                  )}
                />
              </span>
            </label>
          )
        })}
      </div>
      {pending ? (
        <div className="mt-3.5 flex gap-2">
          <Btn
            onClick={() =>
              count &&
              a.allow(
                m.id,
                m.apps.filter((x) => on[x.app]).map((x) => x.app),
              )
            }
            className={cn(!count && "pointer-events-none opacity-40")}
          >
            Allow {count}
          </Btn>
          <Btn variant="secondary" onClick={() => a.deny(m.id)}>
            Not now
          </Btn>
        </div>
      ) : m.status === "allowed" ? (
        <Resolved>{m.granted?.length} apps connected</Resolved>
      ) : (
        <Resolved icon={<X size={15} className="text-black/40" />}>
          Skipped for now
        </Resolved>
      )}
    </Card>
  )
}

function ReportCard({ m }: { m: Extract<Message, { kind: "report" }> }) {
  return (
    <Card className="bg-[#EFF5EF]">
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-[#22A355] text-white">
          <Check size={14} strokeWidth={2.8} />
        </span>
        <span className="text-[13px] font-medium text-[#1F7A3E]">Done</span>
      </div>
      <h4 className="mt-2 text-[19px] font-semibold tracking-tight">
        {m.title}
      </h4>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {m.stats.map((s) => (
          <div
            key={s.label}
            className="rounded-[14px] bg-white/80 px-3 py-2.5 shadow-[0_0_0_1px_rgba(0,0,0,.04)]"
          >
            <div className="text-[22px] font-semibold leading-tight tracking-tight tabular-nums">
              {s.value}
            </div>
            <div className="mt-0.5 text-[12.5px] text-black/50">{s.label}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 divide-y divide-black/[0.05] rounded-[16px] bg-white/80 px-3.5 shadow-[0_0_0_1px_rgba(0,0,0,.04)]">
        {m.rows.map((r) => (
          <div
            key={r.title}
            className="flex items-center justify-between gap-4 py-2.5 text-[14px]"
          >
            <span className="min-w-0 truncate font-medium">{r.title}</span>
            <span className="shrink-0 text-right text-black/50">{r.meta}</span>
          </div>
        ))}
      </div>
      {m.note && (
        <p className="mt-3 text-[14px] leading-[1.5] text-black/60">{m.note}</p>
      )}
    </Card>
  )
}

export function Typing() {
  return (
    <div className="anim-msg flex w-fit items-center gap-1 rounded-[22px] bg-[#F4F4F1] px-4 py-[15px]">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="anim-typing size-[7px] rounded-full bg-black/35"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </div>
  )
}

export default function MessageView({
  m,
  bot,
  bots,
  a,
}: {
  m: Message
  bot: Bot
  bots: Bot[]
  a: Actions
}) {
  switch (m.kind) {
    case "user":
      return (
        <div className="flex flex-col items-end gap-1.5">
          {m.attachment && (
            <div className="flex items-center gap-2 rounded-[16px] bg-[#F4F4F1] px-3 py-2 text-[14px]">
              <File size={16} className="text-black/50" />
              {m.attachment}
            </div>
          )}
          {m.text && (
            <div className="max-w-[85%] whitespace-pre-wrap rounded-[22px] bg-[#141414] px-4 py-2.5 text-[15px] leading-[1.5] text-white md:max-w-[78%]">
              {m.text}
            </div>
          )}
        </div>
      )
    case "system":
      return (
        <div className="py-3 text-center text-[13.5px] text-black/45">
          {m.text}
        </div>
      )
    case "bot": {
      const from = m.from ? bots.find((b) => b.id === m.from) : undefined
      return (
        <div className="flex flex-col items-start gap-1.5">
          {from && (
            <div className="flex items-center gap-1.5 pl-1 text-[12.5px] font-medium text-black/50">
              <Avatar look={from} size={16} />
              {from.name}
            </div>
          )}
          <div className="max-w-[88%] rounded-[22px] bg-[#F4F4F1] px-4 py-2.5 text-[15px] leading-[1.5] text-black/90 md:max-w-[80%]">
            {m.text}
            {m.chips && (
              <div className="mb-0.5 mt-2.5 flex flex-wrap gap-1.5">
                {m.chips.map((c) => (
                  <span
                    key={c.app}
                    className={cn(
                      "inline-flex h-7 items-center gap-1.5 rounded-full bg-white pl-1.5 pr-2.5 text-[13px] font-medium shadow-[0_0_0_1px_rgba(0,0,0,.06)]",
                      !c.ok && "text-black/45",
                    )}
                  >
                    <AppTile app={c.app} size={17} />
                    {APPS[c.app].name}
                    {c.ok ? (
                      <Check
                        size={13}
                        strokeWidth={2.6}
                        className="text-[#22A355]"
                      />
                    ) : (
                      <span className="size-1.5 rounded-full bg-[#D9640F]" />
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )
    }
    case "computer":
      return <ComputerCard m={m} bot={bot} a={a} />
    case "progress":
      return <ProgressCard m={m} />
    case "approval":
      return <ApprovalCard m={m} a={a} />
    case "permission":
      return <PermissionCard m={m} bot={bot} a={a} />
    case "report":
      return <ReportCard m={m} />
    case "hotels":
      return <HotelsCard m={m} a={a} />
    case "ride":
      return <RideCard m={m} a={a} />
    case "pr":
      return <PrCard m={m} a={a} />
    case "deploy":
      return <DeployCard m={m} />
  }
}
