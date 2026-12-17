// [INPUT]: 依赖 nsgo 的 Storage 与 ./theme 的字体/主题类型、./workspace 的扩展列表
// [OUTPUT]: 导出 EditorSettings、DEFAULT_SETTINGS、mergeSettings、loadSettings、persistSettings、formatSource 与默认内容/设置键
// [POS]: editor/ 的设置与持久化层。设置保存到 NSGo 本地 Storage，按分类（外观/编辑器/文件/Markdown/格式化/Git/终端/插件/AI/模块/快捷键/关于）组织并带真实默认值；formatSource 实现保存时格式化。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Storage } from "nsgo";
import { VSCODE_EXTENSIONS } from "./workspace";

export type ThemeMode = "system" | "light" | "dark";

export interface EditorSettings {
  appearance: {
    theme: ThemeMode;
    uiFont: string;
    compact: boolean;
  };
  editor: {
    fontSize: number;
    lineHeight: number;
    tabSize: number;
    softWrap: boolean;
    lineNumbers: boolean;
    fontFamily: string;
  };
  files: {
    autoSave: boolean;
    trimTrailingWhitespace: boolean;
    insertFinalNewline: boolean;
  };
  markdown: {
    outlineDepth: number;
  };
  format: {
    onSave: boolean;
  };
  git: {
    autoRefresh: boolean;
    historyLimit: number;
    contextLines: number;
  };
  terminal: {
    shell: string;
    fontFamily: string;
    fontSize: number;
    cursorBlink: boolean;
    themeLight: string;
    themeDark: string;
  };
  extensions: Record<string, boolean>;
  ai: {
    provider: string;
    model: string;
    enabled: boolean;
  };
  modules: {
    terminal: boolean;
    git: boolean;
    search: boolean;
    extensions: boolean;
    ai: boolean;
  };
  keybindings: {
    preset: string;
  };
}

function defaultExtensions(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const ext of VSCODE_EXTENSIONS) out[ext.id] = ext.installed;
  return out;
}

export const DEFAULT_SETTINGS: EditorSettings = {
  appearance: { theme: "system", uiFont: "system-ui", compact: false },
  editor: {
    fontSize: 13,
    lineHeight: 21,
    tabSize: 2,
    softWrap: true,
    lineNumbers: true,
    fontFamily: "Menlo",
  },
  files: { autoSave: false, trimTrailingWhitespace: true, insertFinalNewline: true },
  markdown: { outlineDepth: 3 },
  format: { onSave: false },
  git: { autoRefresh: true, historyLimit: 30, contextLines: 3 },
  terminal: {
    shell: "/bin/zsh",
    fontFamily: "Menlo",
    fontSize: 12,
    cursorBlink: true,
    themeLight: "GitHub Light Default",
    themeDark: "GitHub Dark Default",
  },
  extensions: defaultExtensions(),
  ai: { provider: "未配置", model: "", enabled: false },
  modules: { terminal: true, git: true, search: true, extensions: true, ai: true },
  keybindings: { preset: "VS Code" },
};

export const SETTINGS_KEY = "pally.editor.settings.v3";
export const CONTENTS_KEY = "pally.editor.contents.v1";

export function mergeSettings(raw: unknown): EditorSettings {
  if (!raw || typeof raw !== "object") return DEFAULT_SETTINGS;
  const src = raw as Record<string, unknown>;
  const base = DEFAULT_SETTINGS;
  const obj = (key: string) => (src[key] && typeof src[key] === "object" ? (src[key] as Record<string, unknown>) : {});
  const pick = <T,>(value: unknown, fallback: T): T => (value === undefined || value === null ? fallback : (value as T));
  const a = obj("appearance");
  const e = obj("editor");
  const f = obj("files");
  const m = obj("markdown");
  const fm = obj("format");
  const g = obj("git");
  const t = obj("terminal");
  const ai = obj("ai");
  const mod = obj("modules");
  const k = obj("keybindings");
  const ext = obj("extensions");
  const theme = pick(a.theme, base.appearance.theme);
  return {
    appearance: {
      theme: theme === "light" || theme === "dark" ? theme : "system",
      uiFont: pick(a.uiFont, base.appearance.uiFont),
      compact: pick(a.compact, base.appearance.compact),
    },
    editor: {
      fontSize: pick(e.fontSize, base.editor.fontSize),
      lineHeight: pick(e.lineHeight, base.editor.lineHeight),
      tabSize: pick(e.tabSize, base.editor.tabSize),
      softWrap: pick(e.softWrap, base.editor.softWrap),
      lineNumbers: pick(e.lineNumbers, base.editor.lineNumbers),
      fontFamily: pick(e.fontFamily, base.editor.fontFamily),
    },
    files: {
      autoSave: pick(f.autoSave, base.files.autoSave),
      trimTrailingWhitespace: pick(f.trimTrailingWhitespace, base.files.trimTrailingWhitespace),
      insertFinalNewline: pick(f.insertFinalNewline, base.files.insertFinalNewline),
    },
    markdown: { outlineDepth: pick(m.outlineDepth, base.markdown.outlineDepth) },
    format: { onSave: pick(fm.onSave, base.format.onSave) },
    git: {
      autoRefresh: pick(g.autoRefresh, base.git.autoRefresh),
      historyLimit: pick(g.historyLimit, base.git.historyLimit),
      contextLines: pick(g.contextLines, base.git.contextLines),
    },
    terminal: {
      shell: pick(t.shell, base.terminal.shell),
      fontFamily: pick(t.fontFamily, base.terminal.fontFamily),
      fontSize: pick(t.fontSize, base.terminal.fontSize),
      cursorBlink: pick(t.cursorBlink, base.terminal.cursorBlink),
      themeLight: pick(t.themeLight, base.terminal.themeLight),
      themeDark: pick(t.themeDark, base.terminal.themeDark),
    },
    extensions: { ...defaultExtensions(), ...(ext as Record<string, boolean>) },
    ai: {
      provider: pick(ai.provider, base.ai.provider),
      model: pick(ai.model, base.ai.model),
      enabled: pick(ai.enabled, base.ai.enabled),
    },
    modules: {
      terminal: pick(mod.terminal, base.modules.terminal),
      git: pick(mod.git, base.modules.git),
      search: pick(mod.search, base.modules.search),
      extensions: pick(mod.extensions, base.modules.extensions),
      ai: pick(mod.ai, base.modules.ai),
    },
    keybindings: { preset: pick(k.preset, base.keybindings.preset) },
  };
}

export async function loadSettings(): Promise<EditorSettings | null> {
  try {
    const raw = await Storage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    return mergeSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function persistSettings(settings: EditorSettings): Promise<void> {
  try {
    await Storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 存储不可用时保持当前会话设置，不打断编辑。
  }
}

export interface FormatOptions {
  trimTrailingWhitespace: boolean;
  insertFinalNewline: boolean;
  formatJson?: boolean;
}

/** 真实的内容格式化：统一换行、去行尾空白、补末尾换行，JSON 文件按两空格重排。 */
export function formatSource(content: string, language: string, opts: FormatOptions): string {
  let out = content.replace(/\r\n?/g, "\n");
  if (opts.formatJson && language === "json") {
    try {
      out = JSON.stringify(JSON.parse(out), null, 2) + "\n";
    } catch {
      // 非法 JSON 保持原样，只做空白整理。
    }
  }
  if (opts.trimTrailingWhitespace) {
    out = out
      .split("\n")
      .map((line) => line.replace(/[ \t]+$/g, ""))
      .join("\n");
  }
  if (opts.insertFinalNewline && out.length > 0 && !out.endsWith("\n")) out += "\n";
  return out;
}
