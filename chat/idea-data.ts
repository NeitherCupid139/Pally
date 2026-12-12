// [INPUT]: 依赖 ./idea-types 的契约类型
// [OUTPUT]: 导出 MODES、TECH_STACKS、AGENT_BACKENDS、INITIAL_ARTBOARDS、INITIAL_CONVERSATIONS
// [POS]: 灵感工作台的初始数据层。五种模式各自持有独立角色阵容与建议指令；十四种目标技术栈决定 Agent 的实现输出，NSGo 为直接落地档；画板与会话初值按画板 ID 对应。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type { SelectOption } from "../components/ui/select";
import type { IdeaArtboard, IdeaMessage, IdeaMode, IdeaStack } from "./idea-types";

export const TECH_STACKS: IdeaStack[] = [
  { id: "nsgo", name: "NSGo TSX", family: "原生", description: "直接生成可落地的 NSGo TSX 组件与页面。" },
  { id: "react", name: "React + Tailwind", family: "Web", description: "输出函数组件与 Tailwind 类名，仅覆盖 UI 层。" },
  { id: "vue", name: "Vue 3 + Tailwind", family: "Web", description: "输出单文件组件与 Tailwind 类名，仅覆盖 UI 层。" },
  { id: "next", name: "Next.js", family: "Web", description: "输出 App Router 页面组件，仅覆盖 UI 层。" },
  { id: "nuxt", name: "Nuxt 3", family: "Web", description: "输出 Vue 页面与组件，仅覆盖 UI 层。" },
  { id: "svelte", name: "SvelteKit", family: "Web", description: "输出 Svelte 组件与样式，仅覆盖 UI 层。" },
  { id: "angular", name: "Angular", family: "Web", description: "输出独立组件与模板，仅覆盖 UI 层。" },
  { id: "html", name: "HTML/CSS", family: "Web", description: "输出无框架的静态结构与样式。" },
  { id: "flutter", name: "Flutter", family: "跨端", description: "输出 Widget 树与主题色，仅覆盖 UI 层。" },
  { id: "swiftui", name: "SwiftUI", family: "Apple", description: "输出 View 结构体与颜色令牌，仅覆盖 UI 层。" },
  { id: "compose", name: "Jetpack Compose", family: "Android", description: "输出 Composable 与颜色令牌，仅覆盖 UI 层。" },
  { id: "react-native", name: "React Native", family: "跨端", description: "输出 RN 组件与 StyleSheet，仅覆盖 UI 层。" },
  { id: "uniapp", name: "uni-app", family: "小程序", description: "输出 Vue 单文件组件，仅覆盖 UI 层。" },
  { id: "taro", name: "Taro", family: "小程序", description: "输出 React 组件与样式，仅覆盖 UI 层。" },
];

export const AGENT_BACKENDS: SelectOption[] = [
  { value: "pi", title: "Pi" },
  { value: "opencode", title: "OpenCode" },
  { value: "claude", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

export const MODES: IdeaMode[] = [
  {
    id: "design",
    name: "设计",
    description: "产品、设计 H、前端、测试与运维同席创作。",
    roles: [
      { id: "pm", name: "产品经理", title: "需求边界", initials: "P" },
      { id: "design-h", name: "设计 H", title: "视觉主创", initials: "H" },
      { id: "frontend", name: "前端", title: "组件落地", initials: "F" },
      { id: "qa", name: "测试", title: "体验验收", initials: "Q" },
      { id: "ops", name: "运维", title: "发布稳定", initials: "O" },
    ],
    suggestions: ["把主色改成更冷静的蓝", "给首页加一版深色方案", "这版卡片层级太弱"],
  },
  {
    id: "product",
    name: "产品",
    description: "需求、研究、数据、项目与运营协同定义方向。",
    roles: [
      { id: "pm", name: "产品经理", title: "需求定义", initials: "P" },
      { id: "research", name: "用户研究", title: "用户洞察", initials: "R" },
      { id: "data", name: "数据分析", title: "指标验证", initials: "D" },
      { id: "project", name: "项目经理", title: "节奏推进", initials: "M" },
      { id: "growth", name: "运营", title: "增长触达", initials: "G" },
    ],
    suggestions: ["把目标用户收敛到设计团队", "列出三个核心成功指标", "这版流程太长了"],
  },
  {
    id: "engineering",
    name: "研发",
    description: "架构、前端、后端、测试与运维共同出方案。",
    roles: [
      { id: "architect", name: "架构师", title: "系统边界", initials: "A" },
      { id: "frontend", name: "前端", title: "交互实现", initials: "F" },
      { id: "backend", name: "后端", title: "服务与数据", initials: "B" },
      { id: "qa", name: "测试", title: "质量门禁", initials: "Q" },
      { id: "ops", name: "运维", title: "稳定性", initials: "O" },
    ],
    suggestions: ["拆出可复用的卡片组件", "给这个流程加降级方案", "评估这版的并发风险"],
  },
  {
    id: "docs",
    name: "文档",
    description: "主编、编辑、校对、法务与信息架构共同成稿。",
    roles: [
      { id: "editor-in-chief", name: "主编", title: "内容主线", initials: "E" },
      { id: "editor", name: "编辑", title: "正文撰写", initials: "D" },
      { id: "proofreader", name: "校对", title: "字句精度", initials: "C" },
      { id: "legal", name: "法务", title: "合规边界", initials: "L" },
      { id: "ia", name: "信息架构", title: "目录结构", initials: "I" },
    ],
    suggestions: ["把开头改得更短", "重排章节结构", "这段表述有合规风险"],
  },
  {
    id: "script",
    name: "编剧",
    description: "编剧、导演、分镜、配音与制片共同推进故事。",
    roles: [
      { id: "writer", name: "编剧", title: "故事文本", initials: "W" },
      { id: "director", name: "导演", title: "镜头调度", initials: "D" },
      { id: "storyboard", name: "分镜师", title: "画面节奏", initials: "S" },
      { id: "voice", name: "配音导演", title: "声音表演", initials: "V" },
      { id: "producer", name: "制片", title: "资源排期", initials: "P" },
    ],
    suggestions: ["把第二幕冲突提前", "给主角加一句反讽", "这场戏节奏太慢"],
  },
];

export const INITIAL_ARTBOARDS: IdeaArtboard[] = [
  { id: "i1", title: "画廊首页探索", summary: "冷静底色上的组件陈列", colors: ["#E7E9F5", "#A8B4F0", "#5566C9"], tags: ["界面", "首页"], author: "设计 H", likes: 18 },
  { id: "i2", title: "工作台数据卡", summary: "暖灰背景的指标卡片", colors: ["#F2EDE7", "#D8BFA8", "#9A6B45"], tags: ["界面", "数据"], author: "前端", likes: 12 },
  { id: "i3", title: "品牌标识草稿", summary: "绿色系的首轮标识", colors: ["#E6F3EE", "#9AD5BC", "#2F8A66"], tags: ["品牌"], author: "设计 H", likes: 25 },
  { id: "i4", title: "配色情绪板", summary: "粉色系的情绪取样", colors: ["#F5E9EF", "#E3A8C0", "#A23462"], tags: ["品牌", "色彩"], author: "产品经理", likes: 9 },
  { id: "i5", title: "抽屉转场节奏", summary: "蓝色渐变的时间轴", colors: ["#E8EDF5", "#A9BEDF", "#3C639E"], tags: ["动效"], author: "前端", likes: 14 },
  { id: "i6", title: "微交互集", summary: "金色系的状态反馈", colors: ["#F5F1E5", "#E0CE93", "#9A822A"], tags: ["动效", "反馈"], author: "设计 H", likes: 21 },
];

export const INITIAL_CONVERSATIONS: Record<string, IdeaMessage[]> = {
  i1: [{ id: "seed-i1", roleId: "design-h", roleName: "设计 H", text: "首页先按冷静蓝定调，后面随时可以直接改。", time: "09:30" }],
};
