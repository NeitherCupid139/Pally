// [INPUT]: 依赖 ./types 的书籍工作台契约
// [OUTPUT]: 导出 OUTPUT_CATEGORIES、SKILLS、INITIAL_NOTEBOOKS、INITIAL_CHAPTERS、INITIAL_SESSIONS、INITIAL_SOURCES、INITIAL_MESSAGES、INITIAL_ARTIFACTS、INITIAL_IDEAS、INITIAL_TODOS、SOURCE_KIND_META、nowTime、synthesizeLocalAnswer、evaluateVoiceReply、buildLocalArtifact
// [POS]: 初始数据与本地综合层。提供四本主题书籍的富媒体文稿目录（内含插画、视频与音频块）、右侧探究消息、右侧生成成果列表（PPT/播客/视频/简报）以及语音评分引擎。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type {
  ArtifactKind,
  BookChapter,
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
  VoiceScore,
} from "./types";

export const OUTPUT_CATEGORIES: { id: OutputCategory; name: string; icon: string }[] = [
  { id: "doc", name: "文稿", icon: "file-text" },
  { id: "media", name: "音视", icon: "headphones" },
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
    id: "paper", name: "精华简报", shortName: "简报", category: "doc", slashKey: "简报", description: "提炼核心论点、结构与结论。", icon: "file-text", kind: "paper",
    roles: [
      { id: "author", name: "研究员", title: "结构提炼", initials: "R" },
      { id: "critic", name: "审稿人", title: "逻辑校对", initials: "C" },
    ],
    templates: [
      { id: "summary", name: "深度简报", description: "背景、核心论证、结论与边界。" },
      { id: "outline", name: "全书脉络", description: "按篇章节梳理结构大纲。" },
    ],
    accept: ["pdf", "link", "text"],
    systemPrompt: "你是研究简报作者。结合当前书籍章节提炼结构清晰、精炼的 Markdown 简报。",
  },
  {
    id: "broadcast", name: "音频播客", shortName: "播客", category: "media", slashKey: "播客", description: "双人播客逐句稿与音频播放。", icon: "headphones", kind: "broadcast",
    roles: [{ id: "host", name: "播客主播", title: "双人对谈", initials: "H" }],
    templates: [
      { id: "podcast", name: "双人音频概览", description: "3 分钟双人对谈讲清重点。" },
      { id: "listen", name: "精听逐句稿", description: "逐句文本、重点词与连读。" },
    ],
    accept: ["audio", "pdf", "link"],
    systemPrompt: "你是双人播客策划。基于当前书籍撰写自然流畅的双人对谈逐句稿与重点词。",
  },
  {
    id: "video", name: "导读视频", shortName: "视频", category: "media", slashKey: "视频", description: "分镜、旁白与字幕节奏。", icon: "video", kind: "video",
    roles: [{ id: "director", name: "编导", title: "分镜脚本", initials: "D" }],
    templates: [{ id: "brief", name: "60 秒导读视频", description: "开场钩子、论证与收束。" }],
    accept: ["video", "text"],
    systemPrompt: "你是视频编导。输出分场画面、旁白与字幕脚本。",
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
    systemPrompt: "你是信息设计师。输出结构草图、配色与原型片段。",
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
    id: "nb-english",
    title: "英语口语练习",
    icon: "book",
    spaceId: "language",
    summary: "按真实生活与职场场景编排的口语书。左栏目录全是场景文稿（内含插图与示范音视频），底部悬浮框可直接语音开口练习并即时评分。",
    prompts: [
      "请先给我示范一段更地道的开场表达",
      "帮我把刚才的回答改写得更自然流畅",
      "基于当前场景生成一份双人精听播客",
    ],
    updatedAt: "10:12",
  },
  {
    id: "nb-transformer",
    title: "Transformer 原理与演进",
    icon: "book-open",
    spaceId: "research",
    summary: "围绕自注意力机制、RoPE 与 FlashAttention 编排的图文专题书，底部随时追问并在右侧沉淀播客与演示 PPT。",
    prompts: [
      "对比自注意力与 RNN 在长距离依赖上的核心差异",
      "拆解 FlashAttention 如何在不丢精度的前提下压低 HBM 读写",
      "把这一章总结成一版 4 页汇报 PPT",
    ],
    updatedAt: "09:42",
  },
  {
    id: "nb-urban",
    title: "步行城市与街区尺度",
    icon: "globe",
    spaceId: "research",
    summary: "聚焦步行友好街区健康收益与混合用地规划争议，正文含街区插图与实地导览视频。",
    prompts: [
      "总结步行街区对社区健康与商业活力的双重影响",
      "混合用地改造在落地时最常遇到哪些阻力？",
      "基于当前章节生成一份 4 页城市更新汇报 PPT",
    ],
    updatedAt: "10:35",
  },
  {
    id: "nb-pally",
    title: "Pally 产品架构手记",
    icon: "notebook",
    spaceId: "product",
    summary: "像一本书一样组织知识：左栏纯文稿目录、中间图文音视正文 + 底部悬浮提问框、右下角按需展开右侧栏查看探究与生成成果。",
    prompts: [
      "讲清左栏纯文稿目录 + 底部悬浮提问框 + 右侧生成栏的体验优势",
      "如何把语音评分自然融入悬浮输入框而不是拆成独立演练页？",
      "把这套架构总结成一版 4 页内部宣讲 PPT",
    ],
    updatedAt: "11:20",
  },
];

export const INITIAL_CHAPTERS: BookChapter[] = [
  {
    id: "ch-en-1",
    notebookId: "nb-english",
    title: "第 1 节 · 机场值机与过关",
    summary: "值机选座、托运行李与登机口确认",
    practicePrompt: "Hi, I'd like to check in for my flight to London and get a window seat if possible.",
    media: [
      {
        id: "m-en-1a",
        kind: "illustration",
        title: "场景插画 · 国际出发值机柜台",
        caption: "值机柜台、登机牌与靠窗选座手势示意",
        colors: ["#E6F3EE", "#9AD5BC", "#2F8A66"],
      },
      {
        id: "m-en-1b",
        kind: "audio",
        title: "原生示范语音 · 值机对话实录",
        caption: "英式自然语速，注意 if possible 的句尾降调",
        duration: "00:48",
      },
    ],
    content: "## 场景背景\n你正在国际机场值机柜台办理飞往伦敦的登机手续，希望托运一件行李并优先选择靠窗座位。\n\n## 核心示范句\n- Hi, I'd like to check in for my flight to London and get a window seat if possible.\n- I just have this one bag to check in.\n- Could you tell me which gate it boards from?\n\n## 进阶地道表达\n- Could I have a window seat, if one's available?\n- Is the flight on schedule today?",
    updatedAt: "10:02",
  },
  {
    id: "ch-en-2",
    notebookId: "nb-english",
    title: "第 2 节 · 咖啡馆点单与寒暄",
    summary: "定制饮品、换燕麦奶与堂食外带",
    practicePrompt: "Could I get a medium iced latte with oat milk, less ice, to go please?",
    media: [
      {
        id: "m-en-2a",
        kind: "illustration",
        title: "场景插图 · 伦敦街角咖啡馆",
        caption: "点单黑板菜单与常见奶基底词汇对照",
        colors: ["#F5F1E5", "#E0CE93", "#9A822A"],
      },
    ],
    content: "## 场景背景\n早晨在街角咖啡馆点一杯中杯燕麦拿铁，少冰外带，并顺口问一下今天的甜点推荐。\n\n## 核心示范句\n- Could I get a medium iced latte with oat milk, less ice, to go please?\n- Do you have any freshly baked pastries today?\n- I'll pay by card, thanks.\n\n## 连读与节奏\n- Could I get → Could-I-get（轻读连贯）\n- to go please → 结尾语调微升更友好",
    updatedAt: "10:06",
  },
  {
    id: "ch-en-3",
    notebookId: "nb-english",
    title: "第 3 节 · 英文自我介绍与评审",
    summary: "30 秒凝练开场与观点阐述",
    practicePrompt: "I design systems that help teams ship clear interfaces with less guesswork.",
    media: [
      {
        id: "m-en-3a",
        kind: "video",
        title: "示例短片 · 跨国团队 30 秒开场白",
        caption: "观察演讲者如何在关键动词处停顿提气",
        duration: "01:15",
      },
    ],
    content: "## 场景背景\n跨国团队周会开场，用 30 秒简洁介绍你的角色与本周推进的设计系统工作。\n\n## 核心示范句\n- I design systems that help teams ship clear interfaces with less guesswork.\n- This week, we simplified the navigation layout so users can stay focused on reading.\n\n## 替换表达\n- less guesswork ↔ more consistency\n- stay focused on ↔ immerse themselves in",
    updatedAt: "10:10",
  },
  {
    id: "ch-tr-1",
    notebookId: "nb-transformer",
    title: "第 1 章 · 自注意力与并行计算",
    summary: "为什么 Transformer 能摆脱 RNN 串行瓶颈",
    media: [
      {
        id: "m-tr-1a",
        kind: "illustration",
        title: "结构插图 · 多头自注意力投影图解",
        caption: "Query / Key / Value 在多子空间并行点积再拼接",
        colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
      },
    ],
    content: "## 序列建模的串行瓶颈\n传统循环神经网络（RNN/LSTM）沿时间步逐一更新隐状态，顺序依赖阻碍了样本内部的并行计算。\n\n## 缩放点积与多头机制\n自注意力通过 Query、Key、Value 三组线性投影，在 O(1) 路径长度内直接建立任意词元两两相关性；除以 sqrt(d_k) 避免点积过大落入 softmax 梯度饱和区。",
    updatedAt: "09:30",
  },
  {
    id: "ch-tr-2",
    notebookId: "nb-transformer",
    title: "第 2 章 · 旋转位置编码 RoPE",
    summary: "复数旋转如何把相对距离注入点积注意力",
    content: "## 从绝对编码到相对内积\n对第 m 个位置的 Query 施加角度 mθ 旋转，对第 n 个位置的 Key 施加角度 nθ 旋转，二者点积仅依赖角度差 (m-n)θ。\n\n## 长文外推特性\n- 兼得绝对编码的实现简洁与相对编码的泛化能力\n- 内积天然呈现远程衰减，契合语言局部相关性",
    updatedAt: "09:36",
  },
  {
    id: "ch-tr-3",
    notebookId: "nb-transformer",
    title: "第 3 章 · FlashAttention 与显存 IO",
    summary: "分块 Tiling 与在线 Softmax 的硬件级加速",
    media: [
      {
        id: "m-tr-3a",
        kind: "video",
        title: "原理动画 · HBM 与片上 SRAM 数据流",
        caption: "直观演示为何避免物化 N×N 矩阵可带来数倍提速",
        duration: "02:30",
      },
    ],
    content: "## 真正的瓶颈在搬运而非算力\n现代 GPU 的片上 SRAM 带宽比高带宽显存 HBM 快一个数量级以上，但容量仅有几十 MB。标准注意力反复把 N×N 矩阵写回 HBM，让算力单元空转等待。\n\n## 分块计算与在线 Softmax\nFlashAttention 将 Q、K、V 切成适配 SRAM 的瓦片逐块载入，动态维护块级最大值与归一化因子，全程不写回完整注意力矩阵，精确等价且大幅提速。",
    updatedAt: "09:42",
  },
  {
    id: "ch-ur-1",
    notebookId: "nb-urban",
    title: "第 1 章 · 步行友好街区与公共健康",
    summary: "14 座城市样本与最后 400 米可达性",
    media: [
      {
        id: "m-ur-1a",
        kind: "illustration",
        title: "街区插图 · 400 米等时圈生活设施分布",
        caption: "底商连续性、过街时长与日均步行转化关系",
        colors: ["#E6F3EE", "#9AD5BC", "#2F8A66"],
      },
      {
        id: "m-ur-1b",
        kind: "video",
        title: "实地街拍 · 巴塞罗那超级街区步行体验",
        caption: "早高峰行人优先街区的商业与社交活力实景",
        duration: "01:52",
      },
    ],
    content: "## 步行友好度与健康指标\n对比高连通度老城混合街区与单一居住郊区，前者居民日均步行时长平均高出 34%，心血管慢性病风险与邻里孤独感同步显著下降。\n\n## 混合用地与最后 400 米\n仅有大型城市绿道并不足以驱动日常步行；底商连续性、过街等待时间短于 45 秒以及 400 米内满足生鲜、咖啡与站点需求，才是决定步行习惯的关键。",
    updatedAt: "10:25",
  },
  {
    id: "ch-ur-2",
    notebookId: "nb-urban",
    title: "第 2 章 · 15 分钟生活圈落地阻力",
    summary: "权属冲突、停车位博弈与微循环接驳",
    content: "## 既有城区改造的三大现实阻力\n- 临街商户对卸货通道减少的担忧\n- 存量车主对路侧停车位取消的抵触\n- 不同地块权属主体难以协同开放底层公共空间",
    updatedAt: "10:32",
  },
  {
    id: "ch-pa-1",
    notebookId: "nb-pally",
    title: "第 1 章 · 像一本书一样组织知识",
    summary: "左目录文稿 · 中图文正文与悬浮提问 · 右侧探究与生成物",
    media: [
      {
        id: "m-pa-1a",
        kind: "illustration",
        title: "空间布局插图 · 三区心流模型",
        caption: "左栏纯目录、中栏沉浸正文 + 悬浮输入框、右侧按需展开生成物与探究",
        colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
      },
    ],
    content: "## 为什么目录只放文稿章节\n翻开一本书，左侧目录就是章节索引；正文内部自然承载插图、视频与示范音频，不被杂乱的分类标签割裂。\n\n## 底部悬浮输入框与右侧边栏\n阅读中随时在底部悬浮框提问或开口语音练习；点右下角按钮展开右侧边栏，集中查看探究对话与所有生成的 PPT、播客、视频和简报。",
    updatedAt: "11:18",
  },
];

export const INITIAL_SESSIONS: BookSession[] = [
  { id: "ses-en-1", notebookId: "nb-english", title: "机场值机口语评分", updatedAt: "10:12" },
  { id: "ses-en-2", notebookId: "nb-english", title: "咖啡馆点单连读练习", updatedAt: "09:55" },
  { id: "ses-tr-1", notebookId: "nb-transformer", title: "自注意力机制探究", updatedAt: "09:42" },
  { id: "ses-tr-2", notebookId: "nb-transformer", title: "FlashAttention 显存 IO 拆解", updatedAt: "09:18" },
  { id: "ses-ur-1", notebookId: "nb-urban", title: "步行街区规划探究", updatedAt: "10:35" },
  { id: "ses-pa-1", notebookId: "nb-pally", title: "三区心流架构推演", updatedAt: "11:20" },
];

export const INITIAL_SOURCES: NotebookSource[] = [
  {
    id: "s-attn-pdf",
    notebookId: "nb-transformer",
    title: "Attention Is All You Need.pdf",
    kind: "pdf",
    meta: "PDF · 15 页 · 2.1 MB",
    excerpt: "完全抛弃循环与卷积，仅以多头自注意力与位置编码建模序列依赖。",
    overview: ["提出完全基于自注意力的 Transformer 架构。"],
    sections: [{ id: "sec-attn-1", heading: "1. 研究背景", body: "传统 RNN 沿时间步串行更新，自注意力实现 O(1) 路径并行。" }],
    checked: true,
    addedAt: "09:15",
  },
  {
    id: "s-bbc-audio",
    notebookId: "nb-english",
    title: "BBC 6 Minute English · Public Transit.mp3",
    kind: "audio",
    meta: "音频 · 06:12",
    excerpt: "The government has announced a new plan to expand public transit and reduce congestion in major cities.",
    overview: ["围绕大城市公共交通扩建提案展开 6 分钟慢速新闻对话。"],
    sections: [{ id: "sec-bbc-1", heading: "原文节选", body: "The government has announced a new plan to expand public transit." }],
    checked: true,
    addedAt: "09:50",
  },
  {
    id: "s-global-inbox",
    notebookId: null,
    title: "How to Take Smart Notes 读书摘录（未归书）",
    kind: "note",
    meta: "全局摘录 · 待归档",
    excerpt: "卡片盒笔记法的核心是先用自己的话消化内容，再将原子洞见编织进主题脉络。",
    overview: ["区分闪念笔记、文献笔记与永久笔记三层沉淀结构。"],
    sections: [{ id: "sec-global-1", heading: "三层边界", body: "临时灵感应先落入无约束收集箱，避免打断阅读心流。" }],
    checked: true,
    addedAt: "11:15",
  },
];

export const INITIAL_MESSAGES: NotebookMessage[] = [
  {
    id: "nm-en-1",
    notebookId: "nb-english",
    sessionId: "ses-en-1",
    side: "user",
    text: "Hi, I'd like to check in for my flight to London and get a window seat if possible.",
    time: "10:08",
    isVoice: true,
  },
  {
    id: "nm-en-2",
    notebookId: "nb-english",
    sessionId: "ses-en-1",
    side: "assistant",
    text: "语音评估完成：语速自然、礼貌度到位。\n- 亮点：\"if possible\" 收尾非常符合英语母语者习惯。\n- 进阶表达：可以说 \"Could I have a window seat, if one's available?\"，连读更顺滑。",
    time: "10:08",
    voiceScore: { overall: 89, fluency: 88, accuracy: 92, naturalness: 87 },
  },
  {
    id: "nm-tr-1",
    notebookId: "nb-transformer",
    sessionId: "ses-tr-1",
    side: "user",
    text: "用三句话讲清 Transformer 为什么比 RNN 更适合并行训练，以及长上下文的代价在哪？",
    time: "09:32",
  },
  {
    id: "nm-tr-2",
    notebookId: "nb-transformer",
    sessionId: "ses-tr-1",
    side: "assistant",
    text: "1. 自注意力让任意两个词元在 O(1) 路径内直接交互，消除了 RNN 串行等待瓶颈。\n2. 多头注意力把表示投影到多个子空间并行捕获语义，再用 RoPE 注入相对位置。\n3. 代价是标准注意力矩阵随序列长度呈 O(n^2) 增长，需要 FlashAttention 的 SRAM 分块计算压低显存 IO。",
    time: "09:32",
    artifactId: "a-tr-slides",
  },
  {
    id: "nm-ur-1",
    notebookId: "nb-urban",
    sessionId: "ses-ur-1",
    side: "user",
    text: "步行友好城市最核心的正面收益与现实阻力分别是什么？",
    time: "10:28",
  },
  {
    id: "nm-ur-2",
    notebookId: "nb-urban",
    sessionId: "ses-ur-1",
    side: "assistant",
    text: "收益侧：混合用地与高连通度街区可把日均步行时长拉升约 34%，同步改善心血管健康与社区社交频率。\n阻力侧：老城改造常面临土地权属冲突、路侧停车位缩减阻力与最后一公里接驳缺口。",
    time: "10:28",
  },
  {
    id: "nm-pa-1",
    notebookId: "nb-pally",
    sessionId: "ses-pa-1",
    side: "user",
    text: "帮我把第 1 章浓缩成一版 3 页内部宣讲 PPT。",
    time: "11:18",
  },
  {
    id: "nm-pa-2",
    notebookId: "nb-pally",
    sessionId: "ses-pa-1",
    side: "assistant",
    text: "已为你生成《Pally 书籍工作台 3 页 PPT》，可在右侧「生成物」列表或下方卡片随时打开翻页预览。",
    time: "11:18",
    artifactId: "a-pally-slides",
  },
];

export const INITIAL_ARTIFACTS: StudioArtifact[] = [
  {
    id: "a-en-podcast", notebookId: "nb-english", skillId: "broadcast", category: "media", kind: "broadcast", title: "双人精听播客 · 机场与咖啡馆实景", summary: "03:20 双人对谈逐句稿与连读提示", status: "done", owner: "播客主播", updatedAt: "10:12", sourceCount: 2,
    content: "## 逐句稿\nHost A: Checking in at the airport is all about keeping your request polite and concise.\nHost B: Right — \"get a window seat if possible\" sounds much more natural than a rigid textbook sentence.\n\n## 重点词\n- check in 办理登机\n- on schedule 准点\n- to go 外带",
    tags: ["播客"], colors: ["#E8EDF5", "#A9BEDF", "#3C639E"],
  },
  {
    id: "a-en-slides", notebookId: "nb-english", skillId: "slides", category: "visual", kind: "slides", title: "高频出行口语速记 3 页 PPT", summary: "机场 / 咖啡馆 / 自我介绍句型卡片", status: "done", owner: "演示策划", updatedAt: "10:15", sourceCount: 3,
    content: "## 第 1 页 · 机场值机三句搞定\n- Check in & window seat request\n- Baggage drop confirmation\n- Boarding gate double-check\n\n## 第 2 页 · 咖啡馆自然点单\n- Size + temperature + milk + to go\n- Asking for freshly baked pastries\n\n## 第 3 页 · 30 秒职场开场\n- 角色 + 核心价值 + 本周成果",
    tags: ["PPT"], colors: ["#E6F3EE", "#9AD5BC", "#2F8A66"],
  },
  {
    id: "a-tr-paper", notebookId: "nb-transformer", skillId: "paper", category: "doc", kind: "paper", title: "自注意力与 IO 优化精华简报", summary: "三章核心公式与工程边界浓缩", status: "done", owner: "研究员", updatedAt: "09:35", sourceCount: 3,
    content: "## 核心机制\n- 缩放点积与多头投影并行捕获子空间语义\n- RoPE 以复数旋转注入相对距离\n- FlashAttention 以 SRAM 分块压低 HBM 读写\n\n## 开放边界\n- 超长上下文的 KV Cache 显存占用仍待压缩",
    tags: ["简报"], colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
  },
  {
    id: "a-tr-podcast", notebookId: "nb-transformer", skillId: "broadcast", category: "media", kind: "broadcast", title: "双人播客 · 读懂 FlashAttention", summary: "03:20 双人对谈逐句稿", status: "done", owner: "播客主播", updatedAt: "09:42", sourceCount: 2,
    content: "## 逐句稿\nHost A: Most people think attention is slow because of matrix math, right?\nHost B: Exactly — FlashAttention showed the real bottleneck is shuttling huge matrices between HBM and SRAM.\nHost A: By tiling blocks on-chip with online softmax, it stays exact and runs multiple times faster.\n\n## 重点词\n- bottleneck 瓶颈\n- tiling 分块计算\n- exact 精确等价",
    tags: ["播客"], colors: ["#E8EDF5", "#A9BEDF", "#3C639E"],
  },
  {
    id: "a-tr-slides", notebookId: "nb-transformer", skillId: "slides", category: "visual", kind: "slides", title: "Transformer 演进 4 页 PPT", summary: "从 Attention 到 FlashAttention", status: "done", owner: "演示策划", updatedAt: "09:45", sourceCount: 3,
    content: "## 第 1 页 · 从串行到并行\n- RNN 按时间步等待，无法充分利用并行算力\n- 自注意力将任意两词交互路径压缩至 O(1)\n- 多头投影同时捕获句法与语义依赖\n\n## 第 2 页 · 相对位置与 RoPE\n- 通过复数旋转矩阵编码位置差 (m-n)θ\n- 不改变点积注意力结构，具备优良长文外推\n\n## 第 3 页 · 真正的瓶颈在 IO\n- 片上 SRAM 带宽远高于 HBM，但容量极小\n- FlashAttention 分块计算 + 在线 Softmax 避免物化 N×N 矩阵\n\n## 第 4 页 · 下一步研究焦点\n- KV Cache 量化与稀疏注意力协同\n- 百万级上下文下的推理延迟实测",
    tags: ["PPT"], colors: ["#E8EDF5", "#A9BEDF", "#3C639E"],
  },
  {
    id: "a-urban-video", notebookId: "nb-urban", skillId: "video", category: "media", kind: "video", title: "15 分钟生活圈 60 秒导读脚本", summary: "短视频分镜与旁白节奏", status: "done", owner: "编导", updatedAt: "10:32", sourceCount: 2,
    content: "## 场景 1 · 开场钩子（0-15s）\n画面：俯拍欧洲超级街区步行人群与咖啡外摆。\n旁白：为什么有的街区让人走上瘾，有的却只想开车离开？\n\n## 场景 2 · 核心机制（15-45s）\n画面：400 米等时圈叠加生鲜、站点与底商热力图。\n旁白：决定步行习惯的不是宏大绿道，而是家门口 400 米的连续体验。",
    tags: ["视频"], colors: ["#F5E9EF", "#E3A8C0", "#A23462"],
  },
  {
    id: "a-pally-slides", notebookId: "nb-pally", skillId: "slides", category: "visual", kind: "slides", title: "Pally 书籍工作台 3 页 PPT", summary: "左纯目录 · 中正文悬浮问 · 右探究与生成物", status: "done", owner: "演示策划", updatedAt: "11:18", sourceCount: 1,
    content: "## 第 1 页 · 左栏只留书籍文稿目录\n- 每一条都是本书的文稿章节\n- 正文内部自然嵌入插画、视频与示范音频\n\n## 第 2 页 · 底部悬浮输入框随时开问\n- 阅读不中断，直接文字提问或语音开口评分\n- 支持一键生成 PPT、播客、视频与简报\n\n## 第 3 页 · 右侧边栏按需展开\n- 默认收起保持书页纯净，点右下角按钮展开\n- 集中查看探究对话与本书全部生成成果",
    tags: ["PPT"], colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
  },
];

export const INITIAL_IDEAS: KnowledgeIdea[] = [
  {
    id: "idea-1",
    notebookId: "nb-transformer",
    title: "IO 感知比纯算力更决定长上下文速度",
    content: "FlashAttention 证明真正的瓶颈往往在 HBM 与 SRAM 之间的数据搬运，而非 FLOPs 本身。",
    sourceTitle: "第 3 章 · FlashAttention 与显存 IO",
    tags: ["架构", "性能"],
    updatedAt: "09:38",
  },
  {
    id: "idea-2",
    notebookId: "nb-english",
    title: "用动词短语压缩英文自我介绍",
    content: "把 \"work on design systems and enjoy turning messy ideas into clear interfaces\" 改写为 \"design systems that help teams ship clear interfaces with less guesswork\"。",
    sourceTitle: "第 3 节 · 英文自我介绍与评审",
    tags: ["表达", "精炼"],
    updatedAt: "10:05",
  },
  {
    id: "idea-global-1",
    notebookId: null,
    title: "散装随想：好的阅读工具应该像安静的书房",
    content: "左栏目录、中间图文正文 + 底部悬浮提问框、右下角按需展开右侧生成物与探究。",
    tags: ["随想", "未归书"],
    updatedAt: "11:22",
  },
];

export const INITIAL_TODOS: ResearchTodo[] = [
  { id: "t1", notebookId: "nb-transformer", title: "补读 FlashAttention-2 分块并行章节", detail: "核对序列维度并行相比头并行的利用率差异", status: "planned", tag: "精读", owner: "Casey" },
  { id: "t2", notebookId: "nb-urban", title: "整理 3 个欧洲步行街区改造案例", detail: "补充巴塞罗那超级街区的商业营业额数据", status: "planned", tag: "案例", owner: "Mara" },
  { id: "t3", notebookId: "nb-english", title: "完成机场值机与咖啡点单语音练习", detail: "在底部悬浮输入框点击语音完成两段场景对话", status: "doing", tag: "口语", owner: "Casey" },
  { id: "t-global-1", notebookId: null, title: "整理本周待读 PDF 清单（未归书）", detail: "从桌面筛选值得新建书籍精读的 3 篇论文", status: "planned", tag: "收集", owner: "Casey" },
];

export function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function synthesizeLocalAnswer(prompt: string, chapterTitle?: string): string {
  const scope = chapterTitle ? `结合当前章节《${chapterTitle}》` : "结合本书内容";
  return `${scope}，针对「${prompt}」整理要点如下：\n1. 核心抓手：先明确当前章节的主线问题与边界条件。\n2. 沉淀建议：可直接点击下方「转为…」把这段探究生成为 PPT、播客、视频或简报，收录在右侧「生成物」中随时查看。`;
}

export function evaluateVoiceReply(spoken: string, target?: string): { reply: string; voiceScore: VoiceScore } {
  const wordsOf = (text: string) =>
    text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5\s]/g, " ").split(/\s+/).filter((w) => w.length > 0);
  const gotWords = wordsOf(spoken);
  let accuracy = 84;
  if (target && target.trim() !== "") {
    const expected = wordsOf(target);
    if (expected.length > 0) {
      const gotSet = new Set(gotWords);
      const hits = expected.filter((w) => gotSet.has(w)).length;
      accuracy = Math.max(55, Math.min(98, Math.round((hits / expected.length) * 100)));
    }
  }
  const fluency = Math.max(68, Math.min(96, 72 + Math.min(24, gotWords.length * 2)));
  const naturalness = Math.max(65, Math.min(96, Math.round(accuracy * 0.55 + fluency * 0.45)));
  const overall = Math.round((fluency + accuracy + naturalness) / 3);
  const voiceScore: VoiceScore = { overall, fluency, accuracy, naturalness };

  const tip = target
    ? `参考目标句：「${target}」\n- 表达准确度 ${accuracy} 分，语流完整度 ${fluency} 分。\n- 建议放慢关键重音词并注意句尾语调收束，可以再点语音重说一遍冲刺 95+。`
    : `已收到你的语音表达（${gotWords.length} 词）。\n- 表达清晰自然，可尝试补充一个具体细节让句式更丰满。`;

  return { reply: tip, voiceScore };
}

export function buildLocalArtifact(
  notebook: Notebook,
  skill: StudioSkill,
  seedText?: string,
  customTitle?: string,
): StudioArtifact {
  const focusNote = seedText?.trim() ? `\n\n## 探究焦点\n${seedText.trim().slice(0, 260)}` : "";

  let content = `## 核心脉络\n- 围绕《${notebook.title}》提炼结构化简报。${focusNote}\n\n## 关键结论\n- 已保存在右侧「生成物」列表，可随时预览或深化。`;
  if (skill.kind === "broadcast") {
    content = `## 逐句稿\nHost A: Welcome back! Today we're diving into ${notebook.title}.\nHost B: Let's break down the key ideas into clear, memorable takeaways.\nHost A: Right — let's walk through the first highlight together.\n\n## 重点词\n- takeaway 核心收获\n- highlight 亮点\n- memorable 令人印象深刻`;
  } else if (skill.kind === "slides") {
    content = `## 第 1 页 · ${notebook.title}\n- 主题定位与核心问题\n- 本书关键脉络总览\n\n## 第 2 页 · 核心拆解\n- ${seedText?.trim().slice(0, 90) || notebook.summary}\n\n## 第 3 页 · 实践应用\n- 落地场景与典型案例\n- 下一步深化方向`;
  } else if (skill.kind === "image") {
    content = `## 封面视觉\ncalm archival editorial illustration for ${notebook.title}, crisp geometry, subtle paper texture\n\n## 配色\n#E7E9F5 · #A8B4F0 · #5566C9`;
  } else if (skill.kind === "board") {
    content = `## 结构草图\n<View class="flex flex-col gap-3 p-4">\n  <Text>${notebook.title}</Text>\n</View>`;
  } else if (skill.kind === "video") {
    content = `## 场景 1 · 开场\n画面：翻开《${notebook.title}》核心章节与配图\n\n## 场景 2 · 核心展开\n旁白：${seedText?.trim().slice(0, 120) || notebook.summary}`;
  }

  const palettes: Record<ArtifactKind, string[]> = {
    broadcast: ["#E8EDF5", "#A9BEDF", "#3C639E"],
    paper: ["#E7E9F5", "#A8B4F0", "#5566C9"],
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
    summary: `生成自《${notebook.title}》`,
    content,
    tags: [skill.shortName],
    owner: skill.roles[0]?.name ?? "生成物",
    status: "done",
    updatedAt: nowTime(),
    sourceCount: 1,
    colors: palettes[skill.kind],
  };
}
