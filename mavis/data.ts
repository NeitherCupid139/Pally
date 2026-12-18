// [INPUT]: 无外部依赖
// [OUTPUT]: 导出 SessionItem、SESSIONS、NAV_ITEMS、USER_FILE、USER_TEXT、CHAT_BLOCKS 等会话演示数据
// [POS]: mavis/ 的数据层。内容逐字取自参考页面（侧栏任务列表、上传的 PDF 文件卡片与助手回复的要点），供界面组件渲染。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export interface SessionItem {
  id: string;
  title: string;
  icon: "dot" | "coder" | "general";
}

export const SESSIONS: SessionItem[] = [
  { id: "blue-clothes", title: "蓝色衣服替换", icon: "dot" },
  { id: "need-summary", title: "Need summary", icon: "dot" },
  { id: "chat-coder", title: "和 Coder 的聊天记录", icon: "coder" },
  { id: "chat-general", title: "和 General 的聊天记录", icon: "general" },
  { id: "chat-mavis-1", title: "和 Mavis 的聊天记录", icon: "dot" },
  { id: "chat-mavis-2", title: "和 Mavis 的聊天记录", icon: "dot" },
];

export const NAV_ITEMS: { icon: string; label: string }[] = [
  { icon: "plugin", label: "插件・技能" },
  { icon: "clock", label: "定时" },
  { icon: "library", label: "资料空间" },
  { icon: "remote", label: "远程" },
];

export const MORE_ITEMS: { icon: string; label: string }[] = [
  { icon: "more", label: "MaxHermes" },
  { icon: "more", label: "MaxClaw" },
];

export const USER_FILE = {
  name: "中化（舟山）兴海建设有限公司2026年“安全生产月”活动方案.pdf",
  kind: "PDF",
};

export const USER_TEXT = "tl;dr";

export const ASSISTANT_TEXT_1 = "这个PDF看起来是中文文档，字体编码有问题直接读不到内容。让我用工具转换一下：";

export type Part =
  | { k: "t"; s: string }
  | { k: "b"; s: string }
  | { k: "c"; s: string };

export const INTRO: Part[] = [
  { k: "t", s: "这是一份" },
  { k: "b", s: '中化（舟山）兴海建设有限公司2026年"安全生产月"活动方案' },
  { k: "t", s: "，核心要点：" },
];

export const THEME: Part[] = [
  { k: "b", s: "主题" },
  { k: "t", s: "：" },
  { k: "c", s: "人人讲安全、个个会应急——排查整治风险隐患" },
];

export const PERIOD: Part[] = [
  { k: "b", s: "时间" },
  { k: "t", s: "：2026年6月1日-30日" },
];

export const SECTIONS_HEAD: Part[] = [
  { k: "b", s: "六大板块" },
  { k: "t", s: "：" },
];

export const LIST_ITEMS: { head: string; body: string }[] = [
  {
    head: "学习安全论述",
    body: " — 学习贯彻习近平总书记关于安全生产的重要指示，通过部门例会、早班会、专题会等形式持续宣贯",
  },
  {
    head: "隐患排查整治",
    body: ' — 全员参与隐患排查，开展"隐患排查擂台赛"，公司领导带队排查分管领域风险',
  },
  {
    head: "重点领域治理",
    body: " — 对标《危化品安全法》开展合规性自查自纠，主要负责人讲授安全领导力专题课",
  },
  {
    head: "消防安全",
    body: ' — "拉网式"排查消防隐患，确保重点岗位人员"四懂四会"',
  },
  {
    head: "应急演练",
    body: " — 开展综合应急演练+全员急救培训（CPR、AED、海姆立克急救法）",
  },
  {
    head: "安全文化宣传",
    body: ' — 6月16日"安全宣传咨询日"，推进安全宣传"五进"（进企业、进项目、进班组等）',
  },
];

export const REQUIREMENT: Part[] = [
  { k: "b", s: "要求" },
  { k: "t", s: "：各部门/项目部每周四向QHSE部报告进展，活动总结由QHSE部汇总编制。" },
];

export const FOLLOW_UP: Part[] = [
  { k: "t", s: "要我把这个做成什么格式吗？比如PPT、思维导图、或者精简版文档？" },
];
