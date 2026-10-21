import { useEffect, useState } from "react"
import type { Face, Look, Shape } from "../data"
import { COLORS, TEMPLATES } from "../data"
import { cn } from "../lib"
import Avatar from "./Avatar"
import { X } from "./Icons"

export default function NewBotDialog({
  onClose,
  onCreate,
}: {
  onClose: () => void
  onCreate: (b: Look & { name: string; desc: string }) => void
}) {
  const [name, setName] = useState("")
  const [desc, setDesc] = useState("")
  const [color, setColor] = useState(COLORS[6])
  const [shape, setShape] = useState<Shape>("round")
  const [face, setFace] = useState<Face>("dots")

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const ok = name.trim().length > 0
  const looks: [Shape, Face][] = [
    ["round", "dots"],
    ["round", "dash"],
    ["blob", "dash"],
    ["drop", "dots"],
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-8"
      role="dialog"
      aria-modal
    >
      <div
        className="anim-fade absolute inset-0 bg-black/35 backdrop-blur-[3px]"
        onClick={onClose}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (ok)
            onCreate({
              name: name.trim(),
              desc: desc.trim(),
              color,
              shape,
              face,
            })
        }}
        className="anim-sheet relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-5 md:max-w-[480px] md:rounded-[26px] md:p-6 md:shadow-[0_40px_120px_-20px_rgba(0,0,0,.45)]"
      >
        <div className="mx-auto -mt-1.5 mb-3 h-1 w-10 rounded-full bg-black/15 md:hidden" />
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[22px] font-semibold tracking-[-0.02em]">
              New bot
            </h2>
            <p className="mt-0.5 text-[14.5px] text-black/50">
              Give it a job. It gets its own computer.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1.5 flex size-9 items-center justify-center rounded-full text-black/50 hover:bg-black/5 hover:text-black"
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </div>

        <div className="mt-5 flex items-center gap-4 rounded-[20px] bg-[#F4F4F1] p-4">
          <div className="flex size-[72px] items-center justify-center rounded-[20px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,.05)]">
            <Avatar look={{ color, shape, face }} size={52} />
          </div>
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  className={cn(
                    "size-6 rounded-full transition",
                    c === color
                      ? "ring-2 ring-black ring-offset-2 ring-offset-[#F4F4F1]"
                      : "hover:scale-110",
                  )}
                  style={{ background: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
            <div className="flex gap-1.5">
              {looks.map(([s, f]) => (
                <button
                  type="button"
                  key={s + f}
                  onClick={() => {
                    setShape(s)
                    setFace(f)
                  }}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-[11px] transition",
                    s === shape && f === face
                      ? "bg-white shadow-[0_0_0_1.5px_#141414]"
                      : "hover:bg-white/70",
                  )}
                  aria-label={`${s} face`}
                >
                  <Avatar look={{ color, shape: s, face: f }} size={24} />
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="mt-5 block">
          <span className="text-[13.5px] font-medium text-black/60">Name</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Research Assistant"
            className="mt-1.5 h-12 w-full rounded-[14px] bg-black/[0.045] px-4 text-[16px] outline-none transition placeholder:text-black/35 focus:bg-white focus:shadow-[0_0_0_1.5px_#141414]"
          />
        </label>
        <label className="mt-4 block">
          <span className="text-[13.5px] font-medium text-black/60">
            What should it do?
          </span>
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            rows={3}
            placeholder="Describe the job in a sentence or two"
            className="mt-1.5 w-full resize-none rounded-[14px] bg-black/[0.045] px-4 py-3 text-[16px] leading-[1.45] outline-none transition placeholder:text-black/35 focus:bg-white focus:shadow-[0_0_0_1.5px_#141414]"
          />
        </label>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {TEMPLATES.map((t) => (
            <button
              type="button"
              key={t.name}
              onClick={() => {
                setName(t.name)
                setDesc(t.desc)
              }}
              className="h-8 rounded-full bg-white px-3 text-[13px] font-medium text-black/65 shadow-[inset_0_0_0_1px_rgba(0,0,0,.09)] transition hover:text-black"
            >
              {t.name}
            </button>
          ))}
        </div>

        <button
          type="submit"
          disabled={!ok}
          className="mt-6 h-12 w-full rounded-full bg-[#141414] text-[16px] font-medium text-white transition hover:bg-black active:scale-[0.99] disabled:opacity-30"
        >
          Create bot
        </button>
      </form>
    </div>
  )
}
