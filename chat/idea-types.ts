// [INPUT]: 无运行时依赖（纯数据契约）
// [OUTPUT]: 导出 IdeaModeId、IdeaRole、IdeaMode、IdeaArtboard、IdeaMessage、IdeaAgentResult
// [POS]: 灵感工作台的数据契约层。模式决定角色阵容与系统提示，画板承载可改写的标题/摘要/三色/标签，消息按画板隔离并标记等待态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type IdeaModeId = "design" | "product" | "engineering" | "docs" | "script";
export type IdeaStackId =
  | "nsgo"
  | "react"
  | "vue"
  | "next"
  | "nuxt"
  | "svelte"
  | "angular"
  | "html"
  | "flutter"
  | "swiftui"
  | "compose"
  | "react-native"
  | "uniapp"
  | "taro";

export interface IdeaRole {
  id: string;
  name: string;
  title: string;
  initials: string;
}

export interface IdeaStack {
  id: IdeaStackId;
  name: string;
  family: string;
  description: string;
}

export interface IdeaMode {
  id: IdeaModeId;
  name: string;
  description: string;
  roles: IdeaRole[];
  suggestions: string[];
}

export interface IdeaArtboard {
  id: string;
  title: string;
  summary: string;
  colors: string[];
  tags: string[];
  author: string;
  likes: number;
  code?: string;
}

export interface IdeaMessage {
  id: string;
  roleId: string;
  roleName: string;
  text: string;
  time: string;
  pending?: boolean;
}

export interface IdeaAgentResult {
  title: string;
  summary: string;
  reply: string;
  colors: string[];
  tags: string[];
  code: string;
}
