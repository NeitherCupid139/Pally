// [INPUT]: 依赖 Go 桥模块 pally/native 的 detectAgents/runExternalAgent 与 ./assets 的 AVATAR_URI
// [OUTPUT]: 导出 Collaborator、ProjectOption、TaskContext、TaskDispatchResult、SELF_COLLABORATOR、DEFAULT_PROJECTS、formatTaskPrompt、dispatchTask
// [POS]: mavis/ 的任务提交与执行桥接层。将 Composer 的模式、模型与项目/分支打包为统一 TaskContext，优先调度本机可用 Agent CLI，不可用时返回结构化回执，供 MavisApp 与画廊新建任务页共用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { detectAgents, runExternalAgent } from "pally/native";
import { AVATAR_URI } from "./assets";

export interface Collaborator {
  id: string;
  name: string;
  avatar?: string;
}

export interface ProjectOption {
  id: string;
  name: string;
  branches: string[];
  collaborators?: Collaborator[];
}

export interface TaskContext {
  prompt: string;
  projectId: string;
  projectName: string;
  branch: string;
  mode: string;
  model: string;
}

export interface TaskDispatchResult {
  agent: string;
  reply: string;
}

interface NativeAgentInfo {
  id: string;
  name: string;
  available: boolean;
}

export const SELF_COLLABORATOR: Collaborator = {
  id: "me",
  name: "强风吹拂",
  avatar: AVATAR_URI,
};

export const DEFAULT_PROJECTS: ProjectOption[] = [
  { id: "33", name: "33", branches: ["main", "feat/new-task", "fix/sidebar"], collaborators: [] },
  {
    id: "pally",
    name: "Pally",
    branches: ["main", "feat/gallery", "dev"],
    collaborators: [
      SELF_COLLABORATOR,
      { id: "linyu", name: "林语" },
      { id: "chenche", name: "陈澈" },
    ],
  },
  {
    id: "minimax",
    name: "MiniMaxCode",
    branches: ["main", "release/v3.1", "hotfix/composer"],
    collaborators: [SELF_COLLABORATOR, { id: "zhouzhou", name: "周舟" }],
  },
];

export function formatTaskPrompt(ctx: TaskContext): string {
  return `[project=${ctx.projectName} branch=${ctx.branch} mode=${ctx.mode} model=${ctx.model}]\n${ctx.prompt}`;
}

export async function dispatchTask(ctx: TaskContext): Promise<TaskDispatchResult> {
  try {
    const raw = await detectAgents();
    const list = JSON.parse(raw) as NativeAgentInfo[];
    const agent = Array.isArray(list) ? list.find((a) => a.available) : undefined;
    if (agent) {
      const reply = await runExternalAgent(agent.id, formatTaskPrompt(ctx));
      return { agent: agent.name, reply: reply.trim() || "（已执行，无文本输出）" };
    }
  } catch {
    // 无本机 Agent 或运行环境未配置 CLI 时回退到结构化本地回执
  }
  return {
    agent: ctx.model,
    reply: `已提交任务（${ctx.projectName} · ${ctx.branch} · ${ctx.mode} · ${ctx.model}）：${ctx.prompt}`,
  };
}
