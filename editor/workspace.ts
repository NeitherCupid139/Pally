// [INPUT]: 依赖 ./data/notes 的 NOTE_FOLDERS/NOTE_ENTRIES，无其他运行时依赖
// [OUTPUT]: 导出 VSCODE_WORKSPACE、WorkspaceFile/WorkspaceFolder/Workspace/ExtensionInfo、languageLabelOf、languageColorOf、VSCODE_EXTENSIONS、VSCODE_TERMINAL_LINES
// [POS]: editor/ 的工作区数据层。把 data/notes 的笔记映射为 Markdown 文件树，并补充示例代码文件、扩展列表与终端输出。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { NOTE_FOLDERS, NOTE_ENTRIES } from "./data/notes";

export interface WorkspaceFile {
  id: string;
  name: string;
  language: string;
  content: string;
}

export interface WorkspaceFolder {
  id: string;
  name: string;
  fileIds: string[];
  folderIds: string[];
}

export interface Workspace {
  rootName: string;
  rootFileIds: string[];
  rootFolderIds: string[];
  folders: Record<string, WorkspaceFolder>;
  files: Record<string, WorkspaceFile>;
}

const lines = (...rows: string[]) => rows.join("\n");

const TS_MAIN = lines(
  'import { renderApp } from "./app";',
  'import { createStore } from "./store";',
  "",
  'const store = createStore({ theme: "dark", files: [] });',
  "",
  "export function boot(): void {",
  '  const root = document.getElementById("root");',
  "  if (!root) {",
  '    throw new Error("missing #root element");',
  "  }",
  "  renderApp(root, store);",
  "}",
  "",
  "boot();",
);

const TS_APP = lines(
  'import type { Store } from "./store";',
  "",
  "interface FileItem {",
  "  path: string;",
  "  dirty: boolean;",
  "}",
  "",
  "export function renderApp(root: HTMLElement, store: Store): void {",
  '  root.innerHTML = "<main class=\\"editor-shell\\"></main>";',
  "  const shell = root.firstElementChild as HTMLElement;",
  "  store.subscribe((state) => {",
  "    const files = state.files as FileItem[];",
  '    shell.textContent = files.map((f) => f.path).join(", ");',
  "  });",
  "}",
);

const GO_SERVER = lines(
  "package main",
  "",
  "import (",
  '  "encoding/json"',
  '  "net/http"',
  ")",
  "",
  "type health struct {",
  '  Status string `json:"status"`',
  "}",
  "",
  "func main() {",
  "  mux := http.NewServeMux()",
  '  mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {',
  '    w.Header().Set("Content-Type", "application/json")',
  '    _ = json.NewEncoder(w).Encode(health{Status: "ok"})',
  "  })",
  '  _ = http.ListenAndServe(":8080", mux)',
  "}",
);

const CSS_INDEX = lines(
  ":root {",
  "  color-scheme: dark;",
  "  font-family: Inter, system-ui, sans-serif;",
  "}",
  "",
  ".editor-shell {",
  "  display: flex;",
  "  min-height: 100vh;",
  "  background: #1e1e1e;",
  "  color: #d4d4d4;",
  "}",
);

const PACKAGE_JSON = lines(
  "{",
  '  "name": "pally-workspace",',
  '  "version": "0.1.0",',
  '  "private": true,',
  '  "scripts": {',
  '    "dev": "vite",',
  '    "build": "vite build"',
  "  }",
  "}",
);

const README = lines(
  "# Pally Workspace",
  "",
  "一个在 NSGo 里运行的 VS Code 风格代码编辑器。",
  "",
  "## 使用",
  "",
  "- 左侧资源管理器打开文件",
  "- 顶部标签页切换已打开的文件",
  "- 编辑内容会自动标记为未保存",
  "- 底部状态栏显示光标位置与文件语言",
);

const SRC_FILES: WorkspaceFile[] = [
  { id: "src/main.ts", name: "main.ts", language: "typescript", content: TS_MAIN },
  { id: "src/app.tsx", name: "app.tsx", language: "typescript", content: TS_APP },
  { id: "src/server.go", name: "server.go", language: "go", content: GO_SERVER },
  { id: "src/index.css", name: "index.css", language: "css", content: CSS_INDEX },
];

const ROOT_FILES: WorkspaceFile[] = [
  { id: "package.json", name: "package.json", language: "json", content: PACKAGE_JSON },
  { id: "README.md", name: "README.md", language: "markdown", content: README },
];

function buildWorkspace(): Workspace {
  const folders: Record<string, WorkspaceFolder> = {};
  const files: Record<string, WorkspaceFile> = {};
  const rootFolderIds: string[] = [];

  for (const file of [...SRC_FILES, ...ROOT_FILES]) {
    files[file.id] = file;
  }

  folders["src"] = {
    id: "src",
    name: "src",
    fileIds: SRC_FILES.map((f) => f.id),
    folderIds: [],
  };
  rootFolderIds.push("src");

  for (const folder of NOTE_FOLDERS) {
    const folderId = `notes-${folder.id}`;
    const folderFiles: WorkspaceFile[] = NOTE_ENTRIES.filter((n) => n.folderId === folder.id).map((note) => ({
      id: `note-${note.id}`,
      name: `${note.title}.md`,
      language: "markdown",
      content: note.markdown,
    }));
    for (const file of folderFiles) files[file.id] = file;
    folders[folderId] = {
      id: folderId,
      name: folder.name,
      fileIds: folderFiles.map((f) => f.id),
      folderIds: [],
    };
    rootFolderIds.push(folderId);
  }

  return {
    rootName: "PALLY-WORKSPACE",
    rootFileIds: ROOT_FILES.map((f) => f.id),
    rootFolderIds,
    folders,
    files,
  };
}

export const VSCODE_WORKSPACE: Workspace = buildWorkspace();

export function languageLabelOf(language: string): string {
  switch (language) {
    case "typescript":
      return "TypeScript";
    case "go":
      return "Go";
    case "css":
      return "CSS";
    case "json":
      return "JSON";
    case "markdown":
      return "Markdown";
    case "settings":
      return "设置";
    case "git":
      return "Git";
    case "ai":
      return "AI 对话";
    default:
      return "Plain Text";
  }
}

export function languageColorOf(language: string): string {
  switch (language) {
    case "typescript":
      return "#519aba";
    case "go":
      return "#00add8";
    case "css":
      return "#42a5f5";
    case "json":
      return "#cbaf56";
    case "markdown":
      return "#519aba";
    default:
      return "#c5c5c5";
  }
}

export interface ExtensionInfo {
  id: string;
  name: string;
  desc: string;
  publisher: string;
  installed: boolean;
}

export const VSCODE_EXTENSIONS: ExtensionInfo[] = [
  { id: "typescript", name: "TypeScript", desc: "TypeScript 语言支持与智能补全", publisher: "Microsoft", installed: true },
  { id: "go", name: "Go", desc: "Go 语言支持、调试与测试", publisher: "Go Team", installed: true },
  { id: "markdown", name: "Markdown All in One", desc: "Markdown 快捷键、目录与预览", publisher: "Yu Zhang", installed: true },
  { id: "prettier", name: "Prettier", desc: "代码格式化工具", publisher: "Prettier", installed: true },
  { id: "gitlens", name: "GitLens", desc: "Git 历史与行内追溯", publisher: "GitKraken", installed: false },
];

export const VSCODE_TERMINAL_LINES: { prompt: boolean; text: string }[] = [
  { prompt: true, text: "npm run dev" },
  { prompt: false, text: "" },
  { prompt: false, text: "> pally-workspace@0.1.0 dev" },
  { prompt: false, text: "> vite" },
  { prompt: false, text: "" },
  { prompt: false, text: "  VITE v6.0.7  ready in 312 ms" },
  { prompt: false, text: "" },
  { prompt: false, text: "  ➜  Local:   http://localhost:5173/" },
  { prompt: false, text: "  ➜  Network: use --host to expose" },
  { prompt: true, text: "" },
];
