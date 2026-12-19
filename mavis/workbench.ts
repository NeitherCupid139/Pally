// [INPUT]: 依赖 nsgo 的 signal
// [OUTPUT]: 导出 InputMode/VoiceState/RightDrawerTab 类型与 createWorkbench（管理右栏提词抽屉、语音/文字双模切换与语音状态）
// [POS]: mavis/ 的对话工作台共享状态层。供 MavisApp、VoiceChatStage、TopBar 与 RightSidebar 同源持有。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsgo";

export type InputMode = "voice" | "text";
export type VoiceState = "idle" | "listening" | "speaking";
export type RightDrawerTab = "subtitles" | "vocab" | "rewrite";

export function createWorkbench() {
  const rightOpen = signal(false);
  const rightTab = signal<RightDrawerTab>("subtitles");
  const rightWidth = signal(320);

  const inputMode = signal<InputMode>("voice");
  const voiceState = signal<VoiceState>("idle");

  const toggleInputMode = () => {
    inputMode.set(inputMode() === "voice" ? "text" : "voice");
    voiceState.set("idle");
  };

  const openRightTab = (tab: RightDrawerTab) => {
    rightTab.set(tab);
    rightOpen.set(true);
  };

  return {
    rightOpen,
    rightTab,
    rightWidth,
    inputMode,
    voiceState,
    toggleInputMode,
    openRightTab,
  };
}

export type Workbench = ReturnType<typeof createWorkbench>;
