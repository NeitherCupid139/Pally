// [INPUT]: 无运行时依赖，纯示例笔记与目录数据
// [OUTPUT]: 导出 QuietNote、QuietFolder、QUIET_FOLDERS、QUIET_NOTES 与 quietTitleOf
// [POS]: quiet/ 复刻页的初始内容源。复刻 quiet-md 的文件夹树与信号生理长笔记，正文全部为 GFM Markdown，供编辑器直接加载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export interface QuietFolder {
  id: string;
  name: string;
  noteIds: string[];
}

export interface QuietNote {
  id: string;
  folderId: string;
  title: string;
  markdown: string;
  doc?: Record<string, unknown>;
  updated: string;
}

const ACTION_POTENTIAL = `[figure] Hodgkin–Huxley equivalent circuit | Hodgkin–Huxley equivalent circuit and gating variables, engraved plate

The Hodgkin–Huxley model is a membrane drawn as an electrical circuit: a capacitor in parallel with three conductances, each in series with a battery. From four coupled differential equations, fitted to voltage-clamp currents from a single preparation, it predicts the shape, threshold, refractory period and conduction velocity of a nerve impulse it was never fitted to. Few models in biology have been so productive or so long-lived.

## Step 1 — Why there is a resting potential at all

Ions are unequally distributed, maintained by the Na⁺/K⁺-ATPase (3 Na⁺ out, 2 K⁺ in per ATP). For one ion the equilibrium (Nernst) potential is

$$E_X = (RT/zF) ln([X]_o/[X]_i)$$

At 37 °C, $RT/F ≈ 26.7$ mV, i.e. ≈ 61.5 mV per tenfold gradient for a monovalent ion; the resting potential of −65 mV therefore requires the membrane to be far more permeable to K⁺ than to Na⁺.

| Ion | Inside (mM) | Outside (mM) | Equilibrium potential |
| --- | --- | --- | --- |
| K⁺ | 140 | 5 | −89 mV |
| Na⁺ | 12 | 145 | +67 mV |
| Cl⁻ | 4 | 110 | −89 mV |
| Ca²⁺ | 0.0001 | 2 | +132 mV |

[callout] A membrane is a capacitor in parallel with three conductances. The voltage never jumps; the conductances do.

## Step 2 — The four coupled equations

\`\`\`python
def hh_step(v, m, h, n, dt, i_ext=0.0):
    c_m = 1.0
    g_na, g_k, g_l = 120.0, 36.0, 0.3
    e_na, e_k, e_l = 50.0, -77.0, -54.4
    i_ion = g_na * m**3 * h * (v - e_na) + g_k * n**4 * (v - e_k) + g_l * (v - e_l)
    return v + dt * (i_ext - i_ion) / c_m
\`\`\`

The gating variables follow first-order kinetics, so the model is a compact state machine: three gates and one voltage.

- [x] Plot the gating variables τ_m, τ_h, τ_n against voltage
- [ ] Fit the sodium reversal potential from the rising phase
- [ ] Compare with the squid axon data of Hodgkin and Huxley
- [ ] Measure conduction velocity across temperatures

## Step 3 — What the model still explains

The action potential is not a spike added to the membrane; it is the membrane letting go of one equilibrium and falling into another. Sodium conductance rises, potassium conductance follows, and the capacitor discharges through whichever path is open.`;

const CIRCADIAN = `The suprachiasmatic nucleus keeps time without light. A transcription–translation feedback loop of CLOCK, BMAL1, PER and CRY oscillates with a period near 24 hours, and light only resets its phase.

## The loop

- CLOCK and BMAL1 bind E-box elements and start transcription of Per and Cry.
- PER and CRY accumulate in the cytoplasm, then enter the nucleus and inhibit their own transcription.
- Degradation of PER and CRY releases the brake, and the cycle begins again.

The period is remarkably stable across temperatures. A $Q_{10}$ near 1 is not what a naive biochemical oscillator predicts; the clock is compensated.

> Timekeeping is a property of the network, not of any single protein.

## Open questions

- [ ] How does phosphorylation set the delay between accumulation and repression?
- [ ] Which coupling signals synchronize neighbouring cells?
- [ ] How does the clock survive noise in protein copy number?`;

const SOMITOGENESIS = `The vertebrate body axis is segmented by a clock and a wavefront. Cells in the presomitic mesoderm oscillate through Notch, Wnt and FGF signalling; a moving threshold of FGF determines where each oscillation freezes into a somite.

## Clock and wavefront

The period of the segmentation clock sets somite length. The wavefront moves posterior to anterior as FGF decays, so the position of the last formed boundary is a readout of the phase at which cells leave the tailbud.

- [ ] Estimate the period from the oscillation of Hes7
- [ ] Compare somite length in wild-type and Dll1 mutants
- [ ] Build a minimal phase model with a moving threshold`;

const INDEX = `This library holds reading notes, field observations and half-finished arguments. Every note is a plain Markdown file in a real folder on disk.

- [ ] Add a note
- [ ] Rename a folder
- [ ] Move a page between folders`;

const OLD_MEDICINE = `Before germ theory, medicine was a library of analogies. Fever was a fire, dropsy a failure of the waterways, and the body a small republic whose humours had to be kept in balance.

> The history of medicine is not a march from error to truth. It is a record of what counted as an explanation.`;

const MURALS = `The pigments in a wall painting are a record of trade routes. Ochre comes from iron, lapis from the mountains of Badakhshan, and lead white from a pot of vinegar and lead sheets.

- [ ] Identify the blue in the Ajanta fragments
- [ ] Trace lead white from the mine to the plaster
- [ ] Compare the binding media of two periods`;

const MAPS = `A map is an argument about what matters. It chooses a projection, a centre, and a set of omissions, then presents the result as a neutral surface.

- [ ] Compare the T-O maps with portolan charts
- [ ] Note where the compass rose first appears
- [ ] Collect three maps of the same city`;

const SEEING = `The eye does not transmit an image; it transmits a difference. Retinal ganglion cells fire when the contrast in their receptive field changes, which is why a uniform field produces almost no signal at all.

> Vision begins with an edge, not with a picture.`;

const NATURAL_HISTORY = `Linnaeus gave the living world a filing cabinet. The cabinet made comparison possible, and also made it easy to mistake the label for the thing.

- [ ] Read the first edition of Systema Naturae
- [ ] List three species named after people
- [ ] Compare two herbaria sheets of the same plant`;

const JOURNAL = `A journal should be written the same day, before memory edits the afternoon into a story.

- [ ] Morning observations
- [ ] What changed
- [ ] What to look at tomorrow`;

const PRINTING = `A letterpress sorts type from a case, locks it in a chase, inks it, and presses paper against it. Every copy is slightly different because every impression is a small physical event.

- [ ] Set a line of type
- [ ] Compare machine paper with handmade paper
- [ ] Photograph the texture of the impression`;

const FIELD_NOTES = `Field notes are written standing up. They are allowed to be ugly, as long as they are specific.

- [ ] Location, weather, time
- [ ] What was seen
- [ ] What was not seen`;

const HEART = `The heart is a pump with a pacemaker. The sinoatrial node fires, the wave crosses the atria, pauses at the AV node, then travels down the Purkinje fibres to squeeze the ventricles from the apex upward.

> The beat is a travelling wave, not a single event.`;

const IMMUNITY = `Immunity is a memory written in clones. A lymphocyte that fits an antigen is expanded, and a few of its descendants stay behind after the infection is cleared.

- [ ] Compare primary and secondary responses
- [ ] Note the role of the thymus
- [ ] Draw the clonal selection loop`;

export const QUIET_FOLDERS: QuietFolder[] = [
  { id: "index", name: "Index", noteIds: ["note-index"] },
  { id: "blue", name: "Blue", noteIds: ["note-blue"] },
  {
    id: "signals",
    name: "Signals & Clocks",
    noteIds: ["action-potential", "circadian-clock", "somitogenesis"],
  },
  { id: "old-medicine", name: "Old Medicine", noteIds: ["note-old-medicine"] },
  { id: "murals", name: "Manuscripts & Murals", noteIds: ["note-murals"] },
  { id: "maps", name: "Maps & Cities", noteIds: ["note-maps"] },
  { id: "seeing", name: "Seeing", noteIds: ["note-seeing"] },
  { id: "natural-history", name: "Natural History", noteIds: ["note-natural-history"] },
  { id: "journal", name: "Journal", noteIds: ["note-journal"] },
  { id: "printing", name: "Collecting & Printing", noteIds: ["note-printing"] },
  { id: "field-notes", name: "Field Notes", noteIds: ["note-field-notes"] },
  { id: "heart", name: "Heart", noteIds: ["note-heart"] },
  { id: "immunity", name: "Immunity & Smallpox", noteIds: ["note-immunity"] },
];

export const QUIET_NOTES: QuietNote[] = [
  {
    id: "action-potential",
    folderId: "signals",
    title: "Action Potential — Hodgkin–Huxley from First Principles",
    markdown: ACTION_POTENTIAL,
    updated: "09:41",
  },
  {
    id: "circadian-clock",
    folderId: "signals",
    title: "Circadian Clock — The Transcription–Translation Feedback Loop",
    markdown: CIRCADIAN,
    updated: "昨天",
  },
  {
    id: "somitogenesis",
    folderId: "signals",
    title: "Somitogenesis — The Segmentation Clock",
    markdown: SOMITOGENESIS,
    updated: "12 月 14 日",
  },
  { id: "note-index", folderId: "index", title: "Index", markdown: INDEX, updated: "12 月 12 日" },
  { id: "note-blue", folderId: "blue", title: "Blue", markdown: "A colour made from a stone, a plant, or a small sea snail.\n\n- [ ] List three sources of blue\n- [ ] Compare their lightfastness", updated: "12 月 11 日" },
  { id: "note-old-medicine", folderId: "old-medicine", title: "Old Medicine", markdown: OLD_MEDICINE, updated: "12 月 10 日" },
  { id: "note-murals", folderId: "murals", title: "Manuscripts & Murals", markdown: MURALS, updated: "12 月 9 日" },
  { id: "note-maps", folderId: "maps", title: "Maps & Cities", markdown: MAPS, updated: "12 月 8 日" },
  { id: "note-seeing", folderId: "seeing", title: "Seeing", markdown: SEEING, updated: "12 月 8 日" },
  { id: "note-natural-history", folderId: "natural-history", title: "Natural History", markdown: NATURAL_HISTORY, updated: "12 月 7 日" },
  { id: "note-journal", folderId: "journal", title: "Journal", markdown: JOURNAL, updated: "12 月 6 日" },
  { id: "note-printing", folderId: "printing", title: "Collecting & Printing", markdown: PRINTING, updated: "12 月 5 日" },
  { id: "note-field-notes", folderId: "field-notes", title: "Field Notes", markdown: FIELD_NOTES, updated: "12 月 4 日" },
  { id: "note-heart", folderId: "heart", title: "Heart", markdown: HEART, updated: "12 月 3 日" },
  { id: "note-immunity", folderId: "immunity", title: "Immunity & Smallpox", markdown: IMMUNITY, updated: "12 月 2 日" },
];

export function quietTitleOf(note: QuietNote | null | undefined): string {
  return note?.title?.trim() || "无标题";
}
