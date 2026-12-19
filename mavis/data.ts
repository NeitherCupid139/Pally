// [INPUT]: 无外部依赖
// [OUTPUT]: 导出 SessionGroupKey、SessionItem、PracticeNavItem、ConversationMessage、ScenarioPreset、VocabCard、ReviewStat、SESSIONS、PRACTICE_NAV_ITEMS、CONVERSATIONS、SCENARIO_PRESETS、VOCAB_CARDS、REVIEW_STATS 等数据
// [POS]: mavis/ 的数据层。定义口语对话语音助手侧栏、聊天记录（含语音转写与文字双模）、场景、词本与复盘种子数据，供界面组件渲染。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type SessionGroupKey = "today" | "yesterday" | "earlier";

export interface SessionItem {
  id: string;
  title: string;
  icon: "dot" | "voice" | "coder" | "general";
  /** 所属时间分组（缺省归入“今天”，保持与既有调用方兼容） */
  group?: SessionGroupKey;
  /** 通话时长（如 "06:18"） */
  duration?: string;
  /** 对话语种（en 纯英语 / en-ko 英韩混搭 / ko 韩语） */
  lang?: "en" | "en-ko" | "ko";
}

export const SESSION_GROUP_LABELS: Record<SessionGroupKey, string> = {
  today: "今天",
  yesterday: "昨天",
  earlier: "更早",
};

export interface PracticeNavItem {
  key: string;
  label: string;
  icon: string;
}

export const PRACTICE_NAV_ITEMS: PracticeNavItem[] = [
  { key: "nav:scenarios", label: "场景", icon: "compass" },
  { key: "nav:vocab", label: "词本", icon: "book-marked" },
  { key: "nav:review", label: "复盘", icon: "chart-bar" },
];

export const SESSIONS: SessionItem[] = [
  { id: "cafe-order", title: "咖啡店点单闲聊", icon: "voice", group: "today", duration: "06:18", lang: "en-ko" },
  { id: "morning-routine", title: "晨间安排 · 시간 (時間)", icon: "dot", group: "today", duration: "04:42", lang: "en-ko" },
  { id: "gym-talk", title: "健身房聊 · 운동 (運動)", icon: "dot", group: "yesterday", duration: "09:15", lang: "en-ko" },
  { id: "subway-ask", title: "问路与换乘表达", icon: "dot", group: "yesterday", duration: "05:06", lang: "en" },
  { id: "weekend-plan", title: "周末计划自由聊", icon: "dot", group: "earlier", duration: "11:30", lang: "en-ko" },
  { id: "weather-smalltalk", title: "天气与日常破冰", icon: "dot", group: "earlier", duration: "03:54", lang: "en" },
];

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  kind: "voice" | "text";
  text: string;
  translation?: string;
  duration?: string;
  time: string;
  rewrite?: {
    original: string;
    better: string;
    note: string;
  };
  vocab?: {
    term: string;
    meaning: string;
  }[];
}

export const CONVERSATIONS: Record<string, ConversationMessage[]> = {
  "cafe-order": [
    {
      id: "c1",
      role: "assistant",
      kind: "voice",
      duration: "0:06",
      time: "21:40",
      text: "Hey! Long time no see. Did you get a chance to grab a coffee yet? In Korean, we call coffee 커피.",
      translation: "嗨！好久不见。你喝到咖啡了吗？韩语里咖啡叫 커피。",
      vocab: [{ term: "커피", meaning: "coffee / 咖啡" }],
    },
    {
      id: "c2",
      role: "user",
      kind: "voice",
      duration: "0:05",
      time: "21:41",
      text: "Not yet, I just finish work, very 累 and want one iced latte.",
      rewrite: {
        original: "I just finish work, very 累",
        better: "I just finished work, so I'm really tired.",
        note: "“累”可以直接说 tired；刚结束用 finished。",
      },
    },
    {
      id: "c3",
      role: "assistant",
      kind: "voice",
      duration: "0:07",
      time: "21:41",
      text: "Oh, you must be tired! You can say, \"I just finished work, so I'm really tired.\" Do you have enough 시간 (時間) to sit down for a drink?",
      translation: "哦，你肯定累坏了！可以说“I just finished work, so I'm really tired.”。你有足够的 시간 (時間) 坐下来喝一杯吗？",
      vocab: [
        { term: "시간 (時間)", meaning: "time / 时间" },
        { term: "tired", meaning: "累、疲倦" },
      ],
    },
    {
      id: "c4",
      role: "user",
      kind: "text",
      time: "21:42",
      text: "Yes, maybe 20 minutes. And less ice please.",
    },
    {
      id: "c5",
      role: "assistant",
      kind: "voice",
      duration: "0:05",
      time: "21:42",
      text: "Nice! \"Less ice, please\" sounds super natural. What kind of food do you like with your 커피?",
      translation: "很棒！“Less ice, please”听起来非常自然。喝 커피 时你喜欢配点什么吃的？",
    },
  ],
  "morning-routine": [
    {
      id: "m1",
      role: "assistant",
      kind: "voice",
      duration: "0:05",
      time: "08:15",
      text: "Good morning! How do you usually spend your 시간 (時間) right after waking up?",
      translation: "早上好！你醒来后通常会怎么度过你的时间？",
      vocab: [{ term: "시간 (時間)", meaning: "time / 时间" }],
    },
    {
      id: "m2",
      role: "user",
      kind: "voice",
      duration: "0:04",
      time: "08:16",
      text: "I drink water and check my phone for ten minutes.",
    },
  ],
  "gym-talk": [
    {
      id: "g1",
      role: "assistant",
      kind: "voice",
      duration: "0:06",
      time: "19:30",
      text: "Ready for some 운동 (運動) today? Are you doing cardio or weights?",
      translation: "今天准备好运动了吗？你打算做有氧还是力量？",
      vocab: [{ term: "운동 (運動)", meaning: "exercise / 运动" }],
    },
    {
      id: "g2",
      role: "user",
      kind: "voice",
      duration: "0:05",
      time: "19:31",
      text: "Just run 30 minutes, easy day today.",
    },
  ],
};

export interface ScenarioPreset {
  id: string;
  title: string;
  subtitle: string;
  lang: "en" | "en-ko";
  icon: string;
  opener: string;
  openerZh: string;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "cafe",
    title: "咖啡店点单闲聊",
    subtitle: "练饮品定制、冰度甜度与轻松寒暄",
    lang: "en-ko",
    icon: "compass",
    opener: "Hey! What kind of 커피 would you like to order today?",
    openerZh: "嗨！今天想点什么咖啡？",
  },
  {
    id: "morning",
    title: "晨间安排与时间",
    subtitle: "练日常作息、计划表达与 시간 (時間)",
    lang: "en-ko",
    icon: "audio-lines",
    opener: "Good morning! How much 시간 (時間) do you have before work?",
    openerZh: "早上好！上班前你还有多少时间？",
  },
  {
    id: "gym",
    title: "健身房轻松聊",
    subtitle: "练运动动作、频率与 운동 (運動)",
    lang: "en-ko",
    icon: "flame",
    opener: "Did you do any 운동 (運動) this week? How did it feel?",
    openerZh: "这周有做运动吗？感觉怎么样？",
  },
  {
    id: "subway",
    title: "问路与换乘表达",
    subtitle: "练地铁站口、方向与打听时间",
    lang: "en",
    icon: "globe",
    opener: "Excuse me, are you heading to the subway station? I can show you the way.",
    openerZh: "你好，你是去地铁站吗？我可以给你指路。",
  },
];

export interface VocabCard {
  id: string;
  term: string;
  kind: "en" | "ko";
  meaning: string;
  example: string;
  sourceTitle: string;
  hits: number;
}

export const VOCAB_CARDS: VocabCard[] = [
  {
    id: "v1",
    term: "시간 (時間)",
    kind: "ko",
    meaning: "time / 时间",
    example: "Do you have enough 시간 (時間) to grab a drink?",
    sourceTitle: "咖啡店点单闲聊",
    hits: 4,
  },
  {
    id: "v2",
    term: "운동 (運動)",
    kind: "ko",
    meaning: "exercise / 运动",
    example: "Ready for some 운동 (運動) after work today?",
    sourceTitle: "健身房聊 · 운동 (運動)",
    hits: 3,
  },
  {
    id: "v3",
    term: "커피",
    kind: "ko",
    meaning: "coffee / 咖啡",
    example: "I usually drink one iced 커피 in the morning.",
    sourceTitle: "咖啡店点单闲聊",
    hits: 5,
  },
  {
    id: "v4",
    term: "I'm really tired",
    kind: "en",
    meaning: "我真的很累（替代 very 累）",
    example: "I just finished work, so I'm really tired.",
    sourceTitle: "咖啡店点单闲聊",
    hits: 2,
  },
  {
    id: "v5",
    term: "Less ice, please",
    kind: "en",
    meaning: "请少冰",
    example: "One iced latte with less ice, please.",
    sourceTitle: "咖啡店点单闲聊",
    hits: 2,
  },
];

export interface ReviewStat {
  label: string;
  value: string;
  note: string;
}

export const REVIEW_STATS: ReviewStat[] = [
  { label: "本周开口时长", value: "41 分钟", note: "比上周多 12 分钟" },
  { label: "累计对话轮次", value: "68 轮", note: "语音占 79% · 文字占 21%" },
  { label: "沉淀高频表达", value: "14 条", note: "英语 9 条 · 韩语 5 条" },
];
