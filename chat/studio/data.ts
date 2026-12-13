// [INPUT]: 依赖 ./types 的书籍研究工作台契约
// [OUTPUT]: 导出 OUTPUT_CATEGORIES、SKILLS、INITIAL_NOTEBOOKS、INITIAL_SESSIONS、INITIAL_SOURCES、INITIAL_MESSAGES、INITIAL_ARTIFACTS、INITIAL_IDEAS、INITIAL_TODOS、SOURCE_KIND_META 与综合/生成助手
// [POS]: 初始数据与本地综合层。覆盖四本主题书籍、每书可折叠历史会话、带完整可读分节的参考文献、未归书全局条目，以及按文稿/音视/演练/展示四类组织的目录精华。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type {
  ArtifactKind,
  BookSession,
  KnowledgeIdea,
  Notebook,
  NotebookMessage,
  NotebookSource,
  OutputCategory,
  ResearchTodo,
  SourceKind,
  StudioArtifact,
  StudioSkill,
} from "./types";

export const OUTPUT_CATEGORIES: { id: OutputCategory; name: string; icon: string }[] = [
  { id: "doc", name: "文稿", icon: "file-text" },
  { id: "media", name: "音视", icon: "headphones" },
  { id: "practice", name: "演练", icon: "book-open-check" },
  { id: "visual", name: "展示", icon: "presentation" },
];

export const SOURCE_KIND_META: Record<SourceKind, { label: string; icon: string }> = {
  pdf: { label: "PDF", icon: "file-text" },
  web: { label: "网页", icon: "globe" },
  audio: { label: "音频", icon: "headphones" },
  video: { label: "视频", icon: "video" },
  note: { label: "摘录", icon: "sticky-note" },
};

export const SKILLS: StudioSkill[] = [
  {
    id: "paper", name: "研究简报", shortName: "简报", category: "doc", slashKey: "简报", description: "提炼核心论点、结构与结论。", icon: "file-text", kind: "paper",
    roles: [
      { id: "author", name: "研究员", title: "结构提炼", initials: "R" },
      { id: "critic", name: "审稿人", title: "质疑边界", initials: "C" },
    ],
    templates: [
      { id: "summary", name: "精华简报", description: "背景、核心论证、结论与边界。" },
      { id: "outline", name: "全书脉络", description: "按篇章节梳理结构大纲。" },
    ],
    accept: ["pdf", "link", "text"],
    systemPrompt: "你是研究简报作者。基于勾选参考文献提炼精炼、可追溯的 Markdown 结构简报。",
  },
  {
    id: "broadcast", name: "音频播客", shortName: "播客", category: "media", slashKey: "播客", description: "双人播客逐句稿与音频播放。", icon: "headphones", kind: "broadcast",
    roles: [{ id: "host", name: "播客主播", title: "双人对谈", initials: "H" }],
    templates: [
      { id: "podcast", name: "双人音频概览", description: "3 分钟双人对谈讲清重点。" },
      { id: "listen", name: "精听逐句稿", description: "逐句文本、重点词与连读。" },
    ],
    accept: ["audio", "pdf", "link"],
    systemPrompt: "你是双人播客策划。基于参考文献撰写自然流畅的双人对谈逐句稿与重点词。",
  },
  {
    id: "video", name: "导读脚本", shortName: "脚本", category: "media", slashKey: "脚本", description: "分镜、旁白与字幕节奏。", icon: "video", kind: "video",
    roles: [{ id: "director", name: "编导", title: "分镜脚本", initials: "D" }],
    templates: [{ id: "brief", name: "60 秒导读", description: "开场钩子、论证与收束。" }],
    accept: ["video", "text"],
    systemPrompt: "你是视频编导。基于参考文献输出分场画面、旁白与字幕脚本。",
  },
  {
    id: "reading", name: "做题测验", shortName: "做题", category: "practice", slashKey: "做题", description: "生成理解测验并即时批改。", icon: "book-open-check", kind: "reading",
    roles: [{ id: "quiz", name: "命题审校", title: "理解检验", initials: "Q" }],
    templates: [{ id: "quiz", name: "理解自测", description: "核心论证选择题与答案解析。" }],
    accept: ["text", "pdf", "link"],
    systemPrompt: "你是命题教练。先提炼文章结构，再出 Quiz 选择题与标准答案。",
  },
  {
    id: "vocabulary", name: "术语闪卡", shortName: "闪卡", category: "practice", slashKey: "闪卡", description: "提炼关键术语与间隔复习。", icon: "layers", kind: "vocabulary",
    roles: [{ id: "cards", name: "词卡教练", title: "术语提炼", initials: "C" }],
    templates: [{ id: "glossary", name: "核心术语卡", description: "词条、精准释义与例句。" }],
    accept: ["text", "pdf"],
    systemPrompt: "你是术语闪卡教练。输出 ## 词条、释义、例句与复习间隔建议。",
  },
  {
    id: "speaking", name: "口语对练", shortName: "口语", category: "practice", slashKey: "口语", description: "凝练口述讲稿与跟读评分。", icon: "mic", kind: "speaking",
    roles: [{ id: "coach", name: "口语教练", title: "表达润色", initials: "S" }],
    templates: [{ id: "retell", name: "30 秒复述", description: "口语化改写与跟读打分。" }],
    accept: ["audio", "text"],
    systemPrompt: "你是口语教练。输出 ## 当前版本、## 更自然的说法 与简短评分。",
  },
  {
    id: "slides", name: "PPT 演示", shortName: "PPT", category: "visual", slashKey: "PPT", description: "16:9 逐页演示文稿与翻页。", icon: "presentation", kind: "slides",
    roles: [{ id: "editor", name: "演示策划", title: "逐页大纲", initials: "P" }],
    templates: [
      { id: "deck", name: "研究汇报 PPT", description: "问题、发现、证据与行动。" },
      { id: "pitch", name: "故事路演 PPT", description: "价值主张、场景与架构。" },
    ],
    accept: ["text", "pdf", "link"],
    systemPrompt: "你是演示文稿设计师。输出逐页 Markdown，每页以 ## 第 N 页 开头并含三要点。",
  },
  {
    id: "board", name: "视觉画板", shortName: "画板", category: "visual", slashKey: "画板", description: "结构草图、三色板与原型。", icon: "grid", kind: "board",
    roles: [{ id: "designer", name: "信息设计", title: "界面草图", initials: "B" }],
    templates: [{ id: "diagram", name: "架构草图", description: "布局骨架与原型代码。" }],
    accept: ["image", "text"],
    systemPrompt: "你是信息设计师。结合参考文献输出结构草图、配色与 TSX 原型片段。",
  },
  {
    id: "image", name: "概念插画", shortName: "插画", category: "visual", slashKey: "插画", description: "封面视觉提示词与三色板。", icon: "image", kind: "image",
    roles: [{ id: "artist", name: "装帧画师", title: "视觉概念", initials: "I" }],
    templates: [{ id: "cover", name: "主题封面", description: "画面隐喻、构图与配色。" }],
    accept: ["image", "text"],
    systemPrompt: "你是概念画师。输出视觉提示词、构图描述与三色方案。",
  },
];

export const INITIAL_NOTEBOOKS: Notebook[] = [
  {
    id: "nb-transformer",
    title: "Transformer 原理与演进",
    icon: "book-open",
    summary: "通读自注意力论文与显存 IO 优化文献，抽丝剥茧沉淀简报、双人播客、术语闪卡与演示文稿。",
    prompts: [
      "对比自注意力与 RNN 在长距离依赖上的核心差异",
      "拆解 FlashAttention 如何在不丢精度的前提下压低 HBM 读写",
      "梳理当前参考文献尚未解决的超长上下文瓶颈",
    ],
    updatedAt: "09:42",
  },
  {
    id: "nb-english",
    title: "英语精读与表达手册",
    icon: "book",
    summary: "结合 BBC 报道原文、个人口述与高频学术词表，边读边练并浓缩为可随身复习的演练清单。",
    prompts: [
      "提炼报道里最地道的 3 个表达并给出口语替换句",
      "整理本篇的连读与弱读难点",
      "把 30 秒英文自我介绍压缩得更有节奏感",
    ],
    updatedAt: "10:12",
  },
  {
    id: "nb-urban",
    title: "步行城市与街区尺度",
    icon: "globe",
    summary: "围绕步行友好街区健康收益与混合用地规划冲突，系统阅读论文并沉淀测验、简报与汇报 PPT。",
    prompts: [
      "总结步行街区对社区健康与商业活力的双重影响",
      "混合用地改造在落地时最常遇到哪些阻力？",
      "基于勾选文献起草一份 4 页城市更新汇报",
    ],
    updatedAt: "10:35",
  },
  {
    id: "nb-pally",
    title: "Pally 产品架构手记",
    icon: "notebook",
    summary: "围绕「探索建书 → 通读文献 → 多会话探究 → 浓缩进目录」完整闭环，沉淀交互与架构共识。",
    prompts: [
      "讲清为什么阅读态是探究与浓缩之前不可或缺的一步",
      "如何界定全局无约束收集箱与单书强绑定资产的边界？",
      "把这套架构总结成一版 4 页内部宣讲 PPT",
    ],
    updatedAt: "11:20",
  },
];

export const INITIAL_SESSIONS: BookSession[] = [
  { id: "ses-tr-1", notebookId: "nb-transformer", title: "自注意力并行机制拆解", updatedAt: "09:32" },
  { id: "ses-tr-2", notebookId: "nb-transformer", title: "FlashAttention 显存 IO 推导", updatedAt: "09:41" },
  { id: "ses-en-1", notebookId: "nb-english", title: "BBC 报道精听与连读", updatedAt: "10:06" },
  { id: "ses-en-2", notebookId: "nb-english", title: "30 秒英文自我介绍润色", updatedAt: "10:11" },
  { id: "ses-ur-1", notebookId: "nb-urban", title: "混合用地收益与阻力对比", updatedAt: "10:28" },
  { id: "ses-pa-1", notebookId: "nb-pally", title: "阅读-探究-浓缩闭环推演", updatedAt: "11:10" },
];

export const INITIAL_SOURCES: NotebookSource[] = [
  {
    id: "s-attn-pdf",
    notebookId: "nb-transformer",
    title: "Attention Is All You Need.pdf",
    kind: "pdf",
    meta: "PDF · 15 页 · 2.1 MB",
    excerpt: "完全抛弃循环与卷积，仅以多头自注意力与位置编码建模序列依赖；在 WMT 2014 翻译任务上显著缩短训练时长。",
    overview: [
      "提出完全基于自注意力的序列到序列架构 Transformer，摆脱 RNN 串行计算。",
      "缩放点积与多头机制使模型能在 O(1) 路径长度内捕获任意距离依赖。",
      "在 WMT 2014 英德/英法翻译刷新 BLEU，同时训练耗时降为前代零头。",
    ],
    sections: [
      {
        id: "sec-attn-1",
        heading: "1. 研究背景：序列建模的串行瓶颈",
        body: "传统循环神经网络（RNN/LSTM）沿时间步逐一更新隐状态 h_t，这种固有的顺序依赖阻碍了样本内部的并行计算，在长序列训练中极易受显存与吞吐限制。卷积方案虽可并行，但连接远距离位置仍需堆叠多层卷积核。",
      },
      {
        id: "sec-attn-2",
        heading: "2. 缩放点积与多头自注意力",
        body: "自注意力通过 Query、Key、Value 三组线性投影，直接计算序列内所有词元两两相关性；除以 sqrt(d_k) 防止点积过大落入 softmax 梯度饱和区。多头机制将表示拆入多个子空间并行关注不同句法与语义关系，再拼接映射输出。",
      },
      {
        id: "sec-attn-3",
        heading: "3. 位置编码与计算权衡",
        body: "因不含循环与卷积，模型通过正弦/余弦位置编码注入序列顺序信息。自注意力的单层路径长度为 O(1)，但时间与空间复杂度随序列长度呈 O(n^2) 增长，为后续长上下文优化埋下主线。",
      },
    ],
    checked: true,
    addedAt: "09:15",
  },
  {
    id: "s-flash-web",
    notebookId: "nb-transformer",
    title: "FlashAttention: IO-Aware Exact Attention",
    kind: "web",
    meta: "论文主页 · 18 分钟阅读",
    excerpt: "通过分块 tiling 与在线 softmax 将注意力计算保留在高速 SRAM 中，把 HBM 读写复杂度降至线性，不牺牲精确性。",
    overview: [
      "指出标准注意力的真实瓶颈在 GPU HBM 与片上 SRAM 的显存搬运，而非 FLOPs。",
      "利用分块 Tiling 与在线 Softmax 统计量更新，避免在 HBM 物化 N×N 注意力矩阵。",
      "反向传播采用重计算换显存，实现精确等价且数倍加速。",
    ],
    sections: [
      {
        id: "sec-flash-1",
        heading: "1. 硬件存储层级与 IO 瓶颈",
        body: "现代 GPU 的片上 SRAM 带宽比高带宽显存 HBM 快一个数量级以上，但容量仅有几十 MB。标准注意力反复将 N×N 中间矩阵写回 HBM 再读出，导致算力单元长时间等待数据搬运。",
      },
      {
        id: "sec-flash-2",
        heading: "2. 分块计算与在线 Softmax",
        body: "FlashAttention 将 Q、K、V 切成适配 SRAM 的块逐块载入，在片上完成局部点积并通过维护块级最大值与归一化因子完成精确的在线 softmax 合并，最终仅把结果 O 写回 HBM一次。",
      },
    ],
    checked: true,
    addedAt: "09:24",
  },
  {
    id: "s-rope-note",
    notebookId: "nb-transformer",
    title: "旋转位置编码 RoPE 推演摘录",
    kind: "note",
    meta: "摘录 · 680 字",
    excerpt: "将相对位置信息以复数旋转矩阵注入 Query 与 Key 内积，兼具外推能力与计算简洁性。",
    overview: [
      "以绝对位置旋转实现相对位置内积，兼得绝对编码效率与相对编码泛化性。",
      "内积天然随相对距离增大呈现远程衰减特性。",
    ],
    sections: [
      {
        id: "sec-rope-1",
        heading: "复数旋转与相对位置性质",
        body: "对第 m 个位置的 Query 施加角度 mθ 旋转，对第 n 个位置的 Key 施加角度 nθ 旋转，二者点积仅依赖角度差 (m-n)θ，从而在不修改注意力矩阵结构的前提下精确注入相对距离。",
      },
    ],
    checked: true,
    addedAt: "09:38",
  },
  {
    id: "s-bbc-audio",
    notebookId: "nb-english",
    title: "BBC 6 Minute English · Public Transit.mp3",
    kind: "audio",
    meta: "音频 · 06:12",
    excerpt: "The government has announced a new plan to expand public transit and reduce congestion in major cities.",
    overview: [
      "围绕大城市公共交通扩建提案展开 6 分钟慢速新闻对话。",
      "高频词汇聚焦 expand、congestion、proposal 与 commuter。",
    ],
    sections: [
      {
        id: "sec-bbc-1",
        heading: "原文对话节选",
        body: "The government has announced a new plan to expand public transit. The proposal aims to reduce congestion in major cities while making daily commuting more affordable for residents.",
      },
      {
        id: "sec-bbc-2",
        heading: "语音连读与语调笔记",
        body: "句中 has announced 发生辅音连读（haz-announced），aims to 弱化为 aimz-tə；重音落在 new plan、expand 与 reduce congestion 三个核心信息点上。",
      },
    ],
    checked: true,
    addedAt: "09:50",
  },
  {
    id: "s-intro-audio",
    notebookId: "nb-english",
    title: "个人英文介绍录音 Take 1.m4a",
    kind: "audio",
    meta: "音频 · 00:32",
    excerpt: "Hi, I'm Casey. I work on design systems and enjoy turning messy ideas into clear interfaces.",
    overview: [
      "30 秒设计系统工程师英文开场初稿，结构清晰但动词偏口语。",
      "适合用更凝练的主谓结构提升专业表达密度。",
    ],
    sections: [
      {
        id: "sec-intro-1",
        heading: "录音转写原稿",
        body: "Hi, I'm Casey. I work on design systems and enjoy turning messy ideas into clear interfaces that teams can rely on every day.",
      },
    ],
    checked: true,
    addedAt: "09:55",
  },
  {
    id: "s-walk-article",
    notebookId: "nb-urban",
    title: "Walkable Neighborhoods & Public Health.pdf",
    kind: "pdf",
    meta: "PDF · 24 页 · 3.4 MB",
    excerpt: "混合用地与高连通度街区使居民日均步行时间提升 34%，显著改善心血管健康与邻里社交频率。",
    overview: [
      "覆盖 14 座城市样本，量化评估街区连通度与居民步行时长的相关性。",
      "混合用地与 400 米尺度日常设施可达性是转化率最强的两个因子。",
    ],
    sections: [
      {
        id: "sec-walk-1",
        heading: "1. 步行友好度与健康指标",
        body: "对比高连通度老城混合街区与单一居住郊区，前者居民日均步行时长平均高出 34%，心血管慢性病风险与孤独感指标同步显著下降。",
      },
      {
        id: "sec-walk-2",
        heading: "2. 混合用地与最后 400 米",
        body: "仅有大型城市绿道并不足以驱动日常步行；底商连续性、过街等待时间短于 45 秒以及 400 米内满足生鲜/咖啡/站点需求，才是决定步行习惯的关键。",
      },
    ],
    checked: true,
    addedAt: "10:15",
  },
  {
    id: "s-street-web",
    notebookId: "nb-urban",
    title: "15-Minute City 规划争议综述",
    kind: "web",
    meta: "网页 · 12 分钟阅读",
    excerpt: "剖析商住混合改造中的土地权属冲突、老城区停车位缩减阻力与最后一公里接驳方案。",
    overview: [
      "汇总巴黎、巴塞罗那等试点推进 15 分钟生活圈时的治理挑战。",
      "拆解商住权属、停车位博弈与微循环公交补贴三种解法。",
    ],
    sections: [
      {
        id: "sec-street-1",
        heading: "现实落地中的三大阻力",
        body: "在既有城区推进步行优先改造时，常遭遇临街商户对卸货通道减少的担忧、存量车主对路侧停车位取消的抵触，以及不同地块权属主体难以协同开放底层公共空间的问题。",
      },
    ],
    checked: true,
    addedAt: "10:22",
  },
  {
    id: "s-pally-interview",
    notebookId: "nb-pally",
    title: "深度用户访谈纪要 · 12 位研究者",
    kind: "pdf",
    meta: "PDF · 9 页 · 860 KB",
    excerpt: "研究者需要的不只是生成按钮，而是先通读文献、再持续探究、最后把精华浓缩进目录的完整闭环。",
    overview: [
      "12 位访谈对象中有 10 位表示在读懂原材料前不信任黑盒生成摘要。",
      "高频需求：单书内绑定自己的文献/灵感/待办，同时保留全局散装收集箱。",
    ],
    sections: [
      {
        id: "sec-pally-1",
        heading: "1. 为什么阅读必须先于生成",
        body: "几乎所有深度研究者都习惯先自己通览一遍原文建立心智轮廓，再就具体段落向 AI 追问、反驳与横向对比；没有沉浸阅读现场的工具很难建立知识信任感。",
      },
      {
        id: "sec-pally-2",
        heading: "2. 从多线探究到浓缩精华",
        body: "围绕同一本书往往会开启多条不同切面的探究会话（原理线、工程线、写作线），最终只需要把最凝练的简报、播客、做题与 PPT 留在右侧目录里反复复盘。",
      },
    ],
    checked: true,
    addedAt: "10:52",
  },
  {
    id: "s-global-inbox",
    notebookId: null,
    title: "How to Take Smart Notes 读书摘录（未归书）",
    kind: "note",
    meta: "全局摘录 · 待归档",
    excerpt: "卡片盒笔记法的核心是先用自己的话消化文献，再将原子洞见编织进主题脉络，避免沦为素材囤积。",
    overview: [
      "区分闪念笔记、文献笔记与永久笔记三层沉淀结构。",
      "可随时从全局资源库一键归入任意一本书作为参考文献。",
    ],
    sections: [
      {
        id: "sec-global-1",
        heading: "卡片盒三层笔记边界",
        body: "临时灵感应先落入无约束收集箱，避免打断阅读心流；待聚焦某个具体主题成书时，再把相关文献与卡片归入对应书籍参与探究。",
      },
    ],
    checked: true,
    addedAt: "11:15",
  },
];

export const INITIAL_MESSAGES: NotebookMessage[] = [
  {
    id: "nm-1",
    notebookId: "nb-transformer",
    sessionId: "ses-tr-1",
    side: "user",
    text: "基于已勾选参考文献，用三句话讲清 Transformer 为什么比 RNN 更适合并行训练，以及长上下文的代价在哪？",
    time: "09:32",
  },
  {
    id: "nm-2",
    notebookId: "nb-transformer",
    sessionId: "ses-tr-1",
    side: "assistant",
    text: "1. 自注意力让任意两个词元在 O(1) 路径内直接交互，彻底消除了 RNN 按时间步串行等待的瓶颈。\n2. 多头注意力把表示投影到多个子空间，同时捕获句法与语义依赖，再用 RoPE 注入相对位置关系。\n3. 代价在于标准注意力矩阵随序列长度呈 O(n^2) 增长，需要借助 FlashAttention 的分块 SRAM 计算压低显存带宽瓶颈。",
    time: "09:32",
    citations: [
      { index: 1, sourceId: "s-attn-pdf", title: "Attention Is All You Need.pdf" },
      { index: 2, sourceId: "s-rope-note", title: "旋转位置编码 RoPE 推演摘录" },
      { index: 3, sourceId: "s-flash-web", title: "FlashAttention: IO-Aware Exact Attention" },
    ],
  },
  {
    id: "nm-tr2-1",
    notebookId: "nb-transformer",
    sessionId: "ses-tr-2",
    side: "user",
    text: "FlashAttention 为什么不需要近似就能把显存占用压到线性？",
    time: "09:41",
  },
  {
    id: "nm-tr2-2",
    notebookId: "nb-transformer",
    sessionId: "ses-tr-2",
    side: "assistant",
    text: "关键在于分块 Tiling 与在线 Softmax：每次只把 Q/K/V 的小块搬进高速片上 SRAM 计算局部注意力，动态维护块最大值与归一化分母，全程不把完整 N×N 矩阵写回 HBM；反向传播时再按块重计算，以极小算力换取大幅 IO 节省。",
    time: "09:41",
    citations: [
      { index: 1, sourceId: "s-flash-web", title: "FlashAttention: IO-Aware Exact Attention" },
    ],
  },
  {
    id: "nm-3",
    notebookId: "nb-english",
    sessionId: "ses-en-1",
    side: "user",
    text: "提炼这期 BBC 报道里最值得精读的一句话与连读要点。",
    time: "10:06",
  },
  {
    id: "nm-4",
    notebookId: "nb-english",
    sessionId: "ses-en-1",
    side: "assistant",
    text: "推荐重点精读：\"The government has announced a new plan to expand public transit.\"\n- 连读：has announced 读作 haz-announced；aims to 弱化为 aimz-tə。\n- 替换词：expand 可与 scale up 互换，congestion 对应日常的 heavy traffic。",
    time: "10:06",
    citations: [
      { index: 1, sourceId: "s-bbc-audio", title: "BBC 6 Minute English · Public Transit.mp3" },
    ],
  },
  {
    id: "nm-5",
    notebookId: "nb-urban",
    sessionId: "ses-ur-1",
    side: "user",
    text: "步行友好城市最核心的正面收益与现实阻力分别是什么？",
    time: "10:28",
  },
  {
    id: "nm-6",
    notebookId: "nb-urban",
    sessionId: "ses-ur-1",
    side: "assistant",
    text: "收益侧：混合用地与高连通度街区可把日均步行时长拉升约 34%，同步改善心血管健康与社区社交频率。\n阻力侧：老城改造常面临土地权属冲突、路侧停车位缩减阻力与最后一公里接驳缺口。",
    time: "10:28",
    citations: [
      { index: 1, sourceId: "s-walk-article", title: "Walkable Neighborhoods & Public Health.pdf" },
      { index: 2, sourceId: "s-street-web", title: "15-Minute City 规划争议综述" },
    ],
  },
  {
    id: "nm-7",
    notebookId: "nb-pally",
    sessionId: "ses-pa-1",
    side: "user",
    text: "如何把「探索建书 → 通读文献 → 多会话探究 → 浓缩进目录」串成一个自然循环？",
    time: "11:10",
  },
  {
    id: "nm-8",
    notebookId: "nb-pally",
    sessionId: "ses-pa-1",
    side: "assistant",
    text: "先在探索主页输入主题自动生出一本书；翻开后先在阅读态把原文过一遍、对疑点段落点「问这段」直接切进探究会话；同一本书可折叠多条历史会话分线深挖，最后通过 `/`、生成菜单或「转为…」把最精华的简报、播客、做题与 PPT 归档到右侧目录。",
    time: "11:10",
    citations: [
      { index: 1, sourceId: "s-pally-interview", title: "深度用户访谈纪要 · 12 位研究者" },
    ],
  },
];

export const INITIAL_ARTIFACTS: StudioArtifact[] = [
  {
    id: "a-paper", notebookId: "nb-transformer", skillId: "paper", category: "doc", kind: "paper", title: "自注意力与 IO 优化精华简报", summary: "浓缩三份核心文献的方法与边界", status: "done", owner: "研究员", updatedAt: "09:35", sourceCount: 3,
    content: "## 背景\n- RNN 顺序依赖限制并行吞吐\n- 长距离上下文需要 O(1) 交互路径\n\n## 核心机制\n- 缩放点积与多头投影并行捕获子空间语义\n- RoPE 以复数旋转注入相对距离\n- FlashAttention 以 SRAM 分块压低 HBM 读写\n\n## 开放边界\n- 超长上下文的 KV Cache 显存占用仍待压缩",
    tags: ["文稿", "Transformer"], colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
  },
  {
    id: "a-tr-podcast", notebookId: "nb-transformer", skillId: "broadcast", category: "media", kind: "broadcast", title: "双人播客 · 读懂 FlashAttention", summary: "03:20 双人对谈逐句稿", status: "done", owner: "播客主播", updatedAt: "09:42", sourceCount: 2,
    content: "## 逐句稿\nHost A: Most people think attention is slow because of matrix math, right?\nHost B: Exactly — FlashAttention showed the real bottleneck is shuttling huge matrices between HBM and SRAM.\nHost A: By tiling blocks on-chip with online softmax, it stays exact and runs multiple times faster.\n\n## 重点词\n- bottleneck 瓶颈\n- tiling 分块计算\n- exact 精确等价",
    tags: ["音视", "播客"], colors: ["#E8EDF5", "#A9BEDF", "#3C639E"],
  },
  {
    id: "a-tr-glossary", notebookId: "nb-transformer", skillId: "vocabulary", category: "practice", kind: "vocabulary", title: "Transformer 核心术语闪卡", summary: "3 组核心概念与间隔复习", status: "working", owner: "词卡教练", updatedAt: "09:40", sourceCount: 3,
    content: `## Self-Attention
自注意力：序列内每个位置与所有位置计算相关性权重。
- Replaces recurrence with parallel pairwise weighting.
- 记忆提示：全员两两直连。

## Tiling
分块计算：将大矩阵切入高速 SRAM 分批完成运算。
- FlashAttention avoids materializing the full N×N matrix in HBM.
- 记忆提示：瓦片化搬运。

## RoPE
旋转位置编码：通过复数旋转矩阵向 Q/K 注入相对位置。
- Encodes relative distance directly in dot-product attention.
- 记忆提示：角度差即距离差。

## 复习建议
- 精读完简报后间隔复测`,
    tags: ["演练", "闪卡"], colors: ["#F5F1E5", "#E0CE93", "#9A822A"], review: { "Self-Attention": 1, Tiling: 0, RoPE: 2 },
  },
  {
    id: "a-tr-slides", notebookId: "nb-transformer", skillId: "slides", category: "visual", kind: "slides", title: "Transformer 演进 4 页 PPT", summary: "从 Attention 到 FlashAttention", status: "done", owner: "演示策划", updatedAt: "09:45", sourceCount: 3,
    content: "## 第 1 页 · 从串行到并行\n- RNN 按时间步等待，无法充分利用并行算力\n- 自注意力将任意两词交互路径压缩至 O(1)\n- 多头投影同时捕获句法与语义依赖\n\n## 第 2 页 · 相对位置与 RoPE\n- 通过复数旋转矩阵编码位置差 (m-n)θ\n- 不改变点积注意力结构，具备优良长文外推\n\n## 第 3 页 · 真正的瓶颈在 IO\n- 片上 SRAM 带宽远高于 HBM，但容量极小\n- FlashAttention 分块计算 + 在线 Softmax 避免物化 N×N 矩阵\n\n## 第 4 页 · 下一步研究焦点\n- KV Cache 量化与稀疏注意力协同\n- 百万级上下文下的推理延迟实测",
    tags: ["展示", "PPT"], colors: ["#E8EDF5", "#A9BEDF", "#3C639E"],
  },
  {
    id: "a-broadcast", notebookId: "nb-english", skillId: "broadcast", category: "media", kind: "broadcast", title: "BBC Public Transit 精听播客", summary: "逐句稿与连读要点", status: "done", owner: "播客主播", updatedAt: "10:12", sourceCount: 1,
    content: "## 逐句稿\nThe government has announced a new plan to expand public transit.\nThe proposal aims to reduce congestion in major cities.\n\n## 重点词\n- expand 扩展\n- congestion 拥堵\n- proposal 提案\n\n## 连读提示\n- has announced → haz-announced\n- aims to → aimz-tə",
    tags: ["音视", "播客"], colors: ["#E8EDF5", "#A9BEDF", "#3C639E"],
  },
  {
    id: "a-speaking", notebookId: "nb-english", skillId: "speaking", category: "practice", kind: "speaking", title: "英文自我介绍口语打磨", summary: "30 秒凝练版与跟读评分", status: "working", owner: "口语教练", updatedAt: "10:14", sourceCount: 1,
    content: "## 当前版本\nHi, I'm Casey. I work on design systems and enjoy turning messy ideas into clear interfaces.\n\n## 更自然的说法\nI design systems that help teams ship interfaces with less guesswork.\n\n## 评分\nfluency 8 · accuracy 7 · naturalness 8",
    tags: ["演练", "口语"], colors: ["#E6F3EE", "#9AD5BC", "#2F8A66"],
  },
  {
    id: "a-reading", notebookId: "nb-urban", skillId: "reading", category: "practice", kind: "reading", title: "步行街区理解自测 Quiz", summary: "2 道核心题 + 即时批改", status: "working", owner: "命题审校", updatedAt: "10:30", sourceCount: 2,
    content: `## 核心脉络
- 混合用地与高连通度将日均步行时长提升 34%
- 老城改造面临权属、停车位与接驳三大现实阻力

## Quiz 1
Why do cities promote walking?
- A. Lower cost only
- B. Health and social benefits
- C. Faster traffic

## Quiz 2
What is a challenge of mixed-use development?
- A. Land use conflict
- B. Fewer shops
- C. Longer commutes

## 答案
1. B
2. A`,
    tags: ["演练", "做题"], colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
  },
  {
    id: "a-pally-slides", notebookId: "nb-pally", skillId: "slides", category: "visual", kind: "slides", title: "Pally 书籍工作台 4 页 PPT", summary: "探索 → 阅读 → 探究 → 目录", status: "done", owner: "演示策划", updatedAt: "11:18", sourceCount: 1,
    content: "## 第 1 页 · 像一本书一样做研究\n- 从探索主页输入主题，一键在书架建书\n- 左栏绑定本书资产，中栏专注阅读与探究，右栏沉淀目录精华\n\n## 第 2 页 · 阅读必须先于生成\n- 点击参考文献进入全宽沉浸阅读器\n- 30 秒导览 + 完整分节 + 段落一键「问这段」\n\n## 第 3 页 · 多线历史会话不串味\n- 书架每本书可折叠展开多条探究会话\n- 回复带 [1] 原文跳转与「转为…」浓缩入口\n\n## 第 4 页 · 目录只留抽丝剥茧后的精华\n- 文稿 / 音视 / 演练 / 展示 4 类清晰归档\n- 零按钮墙，安静如一本书",
    tags: ["展示", "PPT"], colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
  },
];

export const INITIAL_IDEAS: KnowledgeIdea[] = [
  {
    id: "idea-1",
    notebookId: "nb-transformer",
    title: "IO 感知比纯算力更决定长上下文速度",
    content: "FlashAttention 证明真正的瓶颈往往在 HBM 与 SRAM 之间的数据搬运，而非 FLOPs 本身。",
    sourceTitle: "FlashAttention: IO-Aware Exact Attention",
    tags: ["架构", "性能"],
    updatedAt: "09:38",
  },
  {
    id: "idea-2",
    notebookId: "nb-english",
    title: "用动词短语压缩英文自我介绍",
    content: "把 \"work on design systems and enjoy turning messy ideas into clear interfaces\" 改写为 \"design systems that help teams ship interfaces with less guesswork\"。",
    sourceTitle: "个人英文介绍录音 Take 1.m4a",
    tags: ["表达", "精炼"],
    updatedAt: "10:05",
  },
  {
    id: "idea-3",
    notebookId: "nb-urban",
    title: "最后 400 米可达性决定步行转化率",
    content: "仅有大型绿道不够，底商密度、过街等待时长与 400 米生活设施共同决定日常步行习惯。",
    sourceTitle: "Walkable Neighborhoods & Public Health.pdf",
    tags: ["城市研究", "洞察"],
    updatedAt: "10:31",
  },
  {
    id: "idea-4",
    notebookId: "nb-pally",
    title: "阅读 → 探究 → 浓缩才是吃透一本书的节奏",
    content: "先通读文献建立心智地图，再分会话深度探究，最后把真正留下的精华归入右栏目录。",
    sourceTitle: "深度用户访谈纪要 · 12 位研究者",
    tags: ["产品哲学"],
    updatedAt: "11:14",
  },
  {
    id: "idea-global-1",
    notebookId: null,
    title: "散装随想：好的研究工具应该像安静的书房",
    content: "不靠满屏功能按钮制造焦虑，而是在你想起某个问题时，能 1 秒开始探索并在书架沉淀成一本书。",
    tags: ["随想", "未归书"],
    updatedAt: "11:22",
  },
];

export const INITIAL_TODOS: ResearchTodo[] = [
  { id: "t1", notebookId: "nb-transformer", title: "补读 FlashAttention-2 分块并行章节", detail: "核对序列维度并行相比头并行的利用率差异", status: "planned", tag: "精读", owner: "Casey" },
  { id: "t2", notebookId: "nb-urban", title: "整理 3 个欧洲步行街区改造案例", detail: "补充巴塞罗那超级街区的商业营业额数据", status: "planned", tag: "案例", owner: "Mara" },
  { id: "t3", notebookId: "nb-english", title: "完成 BBC Public Transit 逐句跟读", detail: "打磨 has announced 与 aims to 连读", status: "doing", tag: "演练", owner: "Casey" },
  { id: "t4", notebookId: "nb-pally", title: "验收阅读态与目录四分类闭环", detail: "确认播客迷你条、PPT 翻页与错题溯源流畅", status: "doing", tag: "产品", owner: "Jonas" },
  { id: "t5", notebookId: "nb-transformer", title: "沉淀自注意力精华简报", detail: "已归入右栏文稿分类并关联 3 份文献", status: "done", tag: "精华", owner: "Casey" },
  { id: "t-global-1", notebookId: null, title: "整理本周待读 PDF 清单（未归书）", detail: "从桌面筛选值得新建书籍精读的 3 篇论文", status: "planned", tag: "收集", owner: "Casey" },
];

export function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function synthesizeLocalAnswer(prompt: string, checkedSources: NotebookSource[]): string {
  if (checkedSources.length === 0) {
    return "当前未勾选参考文献。可在左栏勾选至少一份文献，再针对「" + prompt + "」展开基于文献的探究。";
  }
  const bullets = checkedSources.slice(0, 3).map((s, idx) => `${idx + 1}. 据《${s.title}》：${s.excerpt}`);
  return `围绕「${prompt}」，综合已勾选的 ${checkedSources.length} 份参考文献如下：\n${bullets.join("\n")}`;
}

export function buildLocalArtifact(
  notebook: Notebook,
  skill: StudioSkill,
  checkedSources: NotebookSource[],
  seedText?: string,
  customTitle?: string,
): StudioArtifact {
  const srcList = checkedSources.length > 0
    ? checkedSources.map((s) => `- ${s.title}：${s.excerpt}`).join("\n")
    : "- 尚未勾选参考文献，可在左栏补充后深化。";
  const focusNote = seedText?.trim() ? `\n\n## 探究焦点\n${seedText.trim().slice(0, 260)}` : "";

  let content = `## 文献依据\n${srcList}${focusNote}\n\n## 精华提炼\n- 围绕《${notebook.title}》抽丝剥茧沉淀核心结论。`;
  if (skill.kind === "broadcast") {
    content = `## 逐句稿\nHost A: Let's unpack the essence of ${notebook.title} based on ${Math.max(1, checkedSources.length)} selected references.\nHost B: The core takeaway is how each piece connects into one clear mental model.\nHost A: Right — let's walk through the strongest evidence first.\n\n## 重点词\n- essence 核心精华\n- grounded 有据可查\n- mental model 心智模型\n\n## 播客素材\n${srcList}`;
  } else if (skill.kind === "slides") {
    content = `## 第 1 页 · ${notebook.title}\n- 基于 ${checkedSources.length} 份参考文献浓缩提炼\n- 聚焦核心问题与关键洞察\n\n## 第 2 页 · 关键文献依据\n${srcList}\n\n## 第 3 页 · 核心结论\n- ${seedText?.trim().slice(0, 90) || notebook.summary}\n\n## 第 4 页 · 下一步行动\n- 将开放问题转入本书待办持续验证`;
  } else if (skill.kind === "reading") {
    content = `## 核心脉络\n${srcList}\n\n## Quiz 1\nWhich statement best captures "${notebook.title}"?\n- A. Unverified opinion without sources\n- B. Grounded synthesis distilled from references\n- C. Random unrelated notes\n\n## Quiz 2\nWhat is the recommended workflow for deep study?\n- A. Read first, explore deeply, then distill\n- B. Generate blindly without reading\n- C. Skip all references\n\n## 答案\n1. B\n2. A`;
  } else if (skill.kind === "vocabulary") {
    content = `## Synthesis\n综合提炼：将多份参考文献交叉印证为结构化论点。\n- Grounded synthesis turns raw reading into clarity.\n- 记忆提示：合而为一。\n\n## Distillation\n抽丝剥茧：去粗取精，只保留最凝练的精华。\n- Distillation keeps only the timeless core.\n- 记忆提示：蒸馏提纯。\n\n## 复习建议\n- 阅读后当天回顾 1 次`;
  } else if (skill.kind === "speaking") {
    content = `## 当前版本\nIn "${notebook.title}", I synthesized ${Math.max(1, checkedSources.length)} references into clear takeaways.\n\n## 更自然的说法\nI distilled ${Math.max(1, checkedSources.length)} key references into a crisp narrative for "${notebook.title}".\n\n## 评分\nfluency 8 · accuracy 8 · naturalness 9`;
  } else if (skill.kind === "image") {
    content = `## 封面视觉\ncalm archival editorial illustration for ${notebook.title}, crisp geometry, subtle paper texture\n\n## 配色\n#E7E9F5 · #A8B4F0 · #5566C9`;
  } else if (skill.kind === "board") {
    content = `## 结构草图\n<View class="flex flex-col gap-3 p-4">\n  <Text>${notebook.title}</Text>\n</View>`;
  } else if (skill.kind === "video") {
    content = `## 场景 1 · 开场\n画面：打开《${notebook.title}》核心文献\n\n## 场景 2 · 论点展开\n${srcList}`;
  }

  const palettes: Record<ArtifactKind, string[]> = {
    broadcast: ["#E8EDF5", "#A9BEDF", "#3C639E"],
    paper: ["#E7E9F5", "#A8B4F0", "#5566C9"],
    vocabulary: ["#F5F1E5", "#E0CE93", "#9A822A"],
    reading: ["#E7E9F5", "#A8B4F0", "#5566C9"],
    speaking: ["#E6F3EE", "#9AD5BC", "#2F8A66"],
    slides: ["#E8EDF5", "#A9BEDF", "#3C639E"],
    video: ["#F5E9EF", "#E3A8C0", "#A23462"],
    image: ["#E6F3EE", "#9AD5BC", "#2F8A66"],
    board: ["#E7E9F5", "#A8B4F0", "#5566C9"],
  };

  return {
    id: `a-${Date.now()}`,
    notebookId: notebook.id,
    skillId: skill.id,
    category: skill.category,
    kind: skill.kind,
    title: customTitle?.trim() || `${notebook.title} · ${skill.name}`,
    summary: `基于 ${checkedSources.length} 份参考文献浓缩`,
    content,
    tags: [skill.shortName],
    owner: skill.roles[0]?.name ?? "目录",
    status: "done",
    updatedAt: nowTime(),
    sourceCount: checkedSources.length,
    colors: palettes[skill.kind],
  };
}
