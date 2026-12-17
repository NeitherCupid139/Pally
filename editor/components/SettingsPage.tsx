// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/appInfo/platform/lifecycle/Secrets、组件库 Badge/Button/Icon/Input/Kbd/RadioGroup/Radio/ScrollArea/Select/Separator/Switch、../theme、../settings、../ai、../git
// [OUTPUT]: 导出 SettingsPage（12 分类设置页：外观/编辑器/文件/Markdown/格式化/Git/终端/插件/AI/模块/快捷键/关于）
// [POS]: editor/components 的设置页。每个分类都绑定真实设置项并即时生效：主题与字体、编辑器排版、保存与格式化、Git 历史量、Ghostty 终端、扩展启停、内置/第三方 Agent、模块开关、快捷键与关于信息；AI 密钥写入系统钥匙串。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { appInfo, platform, Secrets, signal, Text, View, type JSX } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Kbd } from "../../components/ui/kbd";
import { Radio, RadioGroup } from "../../components/ui/radio-group";
import { ScrollArea } from "../../components/ui/scroll-area";
import { Select } from "../../components/ui/select";
import { Separator } from "../../components/ui/separator";
import { Switch } from "../../components/ui/switch";
import { type AgentInfo } from "../git";
import { type EditorSettings } from "../settings";
import {
  F,
  MONO_FONT_OPTIONS,
  UI_FONT_OPTIONS,
  V,
  type SettingsSection,
} from "../theme";
import { VSCODE_EXTENSIONS } from "../workspace";

const AI_PROVIDERS = [
  { value: "未配置", title: "暂不配置" },
  { value: "OpenAI", title: "OpenAI" },
  { value: "Anthropic", title: "Anthropic" },
  { value: "Ollama", title: "Ollama（本地 11434）" },
  { value: "兼容端点", title: "OpenAI 兼容端点" },
];

const TERMINAL_LIGHTS = ["GitHub Light Default", "GitHub Light Colorblind", "Atom One Light", "TokyoNight Day"];
const TERMINAL_DARKS = ["GitHub Dark Default", "GitHub Dark Dimmed", "Atom One Dark", "TokyoNight Night"];

const CATEGORIES: { id: SettingsSection; label: string; icon: string; hint: string }[] = [
  { id: "appearance", label: "外观", icon: "palette", hint: "主题、界面字体" },
  { id: "editor", label: "编辑器", icon: "type", hint: "字号、行高、字体" },
  { id: "files", label: "文件", icon: "folder", hint: "自动保存、空白处理" },
  { id: "markdown", label: "Markdown", icon: "file-text", hint: "大纲与笔记" },
  { id: "format", label: "格式化", icon: "braces", hint: "保存时格式化" },
  { id: "git", label: "Git", icon: "git-branch", hint: "历史、Diff、自动刷新" },
  { id: "terminal", label: "终端", icon: "terminal", hint: "Shell、字体、主题" },
  { id: "extensions", label: "插件", icon: "puzzle", hint: "启停扩展" },
  { id: "ai", label: "AI", icon: "sparkles", hint: "内置模型与 CLI Agent" },
  { id: "modules", label: "模块", icon: "blocks", hint: "功能开关" },
  { id: "keybindings", label: "快捷键", icon: "keyboard", hint: "键盘映射表" },
  { id: "about", label: "关于", icon: "info", hint: "版本与引导" },
];

const KEYBINDINGS: { keys: string; label: string }[] = [
  { keys: "⌘S", label: "保存当前文件（可启用保存时格式化）" },
  { keys: "⌥⇧F", label: "格式化当前文件" },
  { keys: "⌘B", label: "切换侧栏" },
  { keys: "⌘J", label: "切换底部面板" },
  { keys: "⌘⇧A", label: "切换右侧 AI 面板" },
  { keys: "⇧⌘F", label: "打开工作区搜索" },
  { keys: "⌘,", label: "打开设置" },
  { keys: "⌘`", label: "切换终端面板" },
  { keys: "⌘W", label: "关闭当前标签页" },
];

export function SettingsPage(props: {
  settings: EditorSettings;
  section: SettingsSection;
  onSection: (section: SettingsSection) => void;
  onChange: (next: EditorSettings) => void;
  workspaceRoot: string;
  runtimeInfo: string;
  agents: AgentInfo[];
  gitBranch: string;
  changedCount: number;
  onFormatActive: () => void;
  onSaveActive: () => void;
  onResetSettings: () => void;
  onRerunOnboarding: () => void;
  onOpenAiPanel: () => void;
  onOpenGit: () => void;
}) {
  const aiKey = signal("");
  const keySaved = signal(false);
  const info = appInfo();

  const update = (patch: Partial<EditorSettings>) => props.onChange({ ...props.settings, ...patch });
  const updateAppearance = (patch: Partial<EditorSettings["appearance"]>) =>
    update({ appearance: { ...props.settings.appearance, ...patch } });
  const updateEditor = (patch: Partial<EditorSettings["editor"]>) =>
    update({ editor: { ...props.settings.editor, ...patch } });
  const updateFiles = (patch: Partial<EditorSettings["files"]>) =>
    update({ files: { ...props.settings.files, ...patch } });
  const updateMarkdown = (patch: Partial<EditorSettings["markdown"]>) =>
    update({ markdown: { ...props.settings.markdown, ...patch } });
  const updateFormat = (patch: Partial<EditorSettings["format"]>) =>
    update({ format: { ...props.settings.format, ...patch } });
  const updateGit = (patch: Partial<EditorSettings["git"]>) =>
    update({ git: { ...props.settings.git, ...patch } });
  const updateTerminal = (patch: Partial<EditorSettings["terminal"]>) =>
    update({ terminal: { ...props.settings.terminal, ...patch } });
  const updateAi = (patch: Partial<EditorSettings["ai"]>) =>
    update({ ai: { ...props.settings.ai, ...patch } });
  const updateModules = (patch: Partial<EditorSettings["modules"]>) =>
    update({ modules: { ...props.settings.modules, ...patch } });

  const saveKey = () => {
    const key = aiKey().trim();
    if (!key) return;
    Secrets.set("pally.ai.apiKey", key)
      .then(() => {
        keySaved.set(true);
        aiKey.set("");
      })
      .catch(() => keySaved.set(false));
  };

  const row = (title: string, desc: string, control: () => JSX.Element) => (
    <View
      class="flex flex-row items-center justify-between"
      style={{
        paddingTop: 11,
        paddingBottom: 11,
        paddingLeft: 4,
        paddingRight: 4,
        gap: 20,
        borderBottomWidth: 1,
        borderBottomColor: V().line,
      }}
    >
      <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 2 }}>
        <Text style={{ fontSize: 13, lineHeight: 19, color: V().text, fontFamily: F() }}>{title}</Text>
        <Text style={{ fontSize: 11, lineHeight: 16, color: V().muted, fontFamily: F() }}>{desc}</Text>
      </View>
      <View style={{ minWidth: 120, alignItems: "flex-end" }}>{control()}</View>
    </View>
  );

  const groupTitle = (title: string) => (
    <Text style={{ fontSize: 13, fontWeight: "700", color: V().textBright, fontFamily: F(), paddingTop: 16, paddingBottom: 4 }}>
      {title}
    </Text>
  );

  const choices = (options: number[], current: number, run: (value: number) => void, suffix?: string) => (
    <View class="flex flex-row items-center" style={{ gap: 5 }}>
      {options.map((value) => {
        const active = current === value;
        return (
          <Button
            size="xs"
            variant={active ? "default" : "outline"}
            onPress={() => run(value)}
          >
            {`${value}${suffix ?? ""}`}
          </Button>
        );
      })}
    </View>
  );

  const selectRow = (
    value: string,
    items: { value: string; title: string }[],
    run: (value: string) => void,
    width?: number,
  ) => (
    <Select
      items={items}
      value={value}
      class={width ? undefined : "w-44"}
      onChange={(next) => {
        if (next) run(next);
      }}
    />
  );


  const renderSection = () => {
    const s = props.settings;
    if (props.section === "appearance") {
      return (
        <View class="flex flex-col">
          {groupTitle("配色主题")}
          {row(
            "Color Theme",
            "切换 VS Code Dark+ / Light+ 配色；跟随系统会随 macOS 外观自动变化。",
            () => (
              <RadioGroup
                value={s.appearance.theme}
                onChange={(v) => {
                  if (v === "light" || v === "dark" || v === "system") updateAppearance({ theme: v });
                }}
              >
                <Radio value="system" label="跟随系统" />
                <Radio value="light" label="Light+ 浅色" />
                <Radio value="dark" label="Dark+ 深色" />
              </RadioGroup>
            ),
          )}
          {row(
            "界面字体",
            "影响侧栏、标签栏、面板与设置页的文字字体，立即生效。",
            () => selectRow(s.appearance.uiFont, UI_FONT_OPTIONS, (v) => updateAppearance({ uiFont: v })),
          )}
          {row(
            "紧凑侧栏",
            "收紧文件树与文件夹行的纵向高度，同一屏显示更多文件。",
            () => (
              <Switch
                checked={s.appearance.compact}
                accessibilityLabel="紧凑侧栏"
                onChange={(v) => updateAppearance({ compact: v })}
              />
            ),
          )}
          <View class="flex flex-row items-center" style={{ gap: 8, paddingTop: 14 }}>
            <Icon name="palette" size={14} color={V().blue} />
            <Text style={{ fontSize: 11, color: V().muted, fontFamily: F() }}>
              当前解析主题：{V().dark ? "深色 Dark+" : "浅色 Light+"} · colorScheme 令牌与组件库同步
            </Text>
          </View>
        </View>
      );
    }
    if (props.section === "editor") {
      return (
        <View class="flex flex-col">
          {groupTitle("文本编辑器")}
          {row("Font Family", "编辑器代码字体；切换后立即应用到当前打开的文件。", () =>
            selectRow(s.editor.fontFamily, MONO_FONT_OPTIONS, (v) => updateEditor({ fontFamily: v })))}
          {row("Font Size", "控制编辑器的字体大小（像素）。", () =>
            choices([11, 12, 13, 14, 16, 18], s.editor.fontSize, (v) => updateEditor({ fontSize: v }), "px"))}
          {row("Line Height", "控制编辑器的行高（像素）。", () =>
            choices([18, 20, 21, 24, 28], s.editor.lineHeight, (v) => updateEditor({ lineHeight: v }), "px"))}
          {row("Tab Size", "一个制表符等于的空格数。", () =>
            choices([2, 4, 8], s.editor.tabSize, (v) => updateEditor({ tabSize: v })))}
          {row("Word Wrap", "控制超长行是否在编辑器宽度内自动换行。", () => (
            <Switch
              checked={s.editor.softWrap}
              accessibilityLabel="自动换行"
              onChange={(v) => updateEditor({ softWrap: v })}
            />
          ))}
          {row("Line Numbers", "控制是否在左侧装订线显示行号。", () => (
            <Switch
              checked={s.editor.lineNumbers}
              accessibilityLabel="显示行号"
              onChange={(v) => updateEditor({ lineNumbers: v })}
            />
          ))}
        </View>
      );
    }
    if (props.section === "files") {
      return (
        <View class="flex flex-col">
          {groupTitle("文件保存")}
          {row("Auto Save", "编辑后 600ms 自动写入本地存储并清除未保存标记。", () => (
            <Switch
              checked={s.files.autoSave}
              accessibilityLabel="自动保存"
              onChange={(v) => updateFiles({ autoSave: v })}
            />
          ))}
          {row("Trim Trailing Whitespace", "格式化或保存时去掉每行行尾的空格与制表符。", () => (
            <Switch
              checked={s.files.trimTrailingWhitespace}
              accessibilityLabel="去行尾空白"
              onChange={(v) => updateFiles({ trimTrailingWhitespace: v })}
            />
          ))}
          {row("Insert Final Newline", "保存时在文件末尾补一个换行符。", () => (
            <Switch
              checked={s.files.insertFinalNewline}
              accessibilityLabel="末尾换行"
              onChange={(v) => updateFiles({ insertFinalNewline: v })}
            />
          ))}
          {row("立即保存当前文件", "把当前编辑内容与设置持久化到本地存储。", () => (
            <Button size="xs" variant="outline" icon="save" onPress={props.onSaveActive}>保存</Button>
          ))}
        </View>
      );
    }
    if (props.section === "markdown") {
      return (
        <View class="flex flex-col">
          {groupTitle("Markdown 笔记")}
          {row("大纲显示级别", "控制左侧大纲栏保留到第几级 Markdown 标题。", () =>
            choices([2, 3, 4, 5, 6], s.markdown.outlineDepth, (v) => updateMarkdown({ outlineDepth: v }), " 级"))}
          {row("自动换行", "Markdown 与其他文件共享编辑器的 Word Wrap 设置。", () => (
            <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>{s.editor.softWrap ? "已开启" : "已关闭"}</Text>
          ))}
          <View style={{ paddingTop: 12 }}>
            <Text style={{ fontSize: 11, lineHeight: 17, color: V().muted, fontFamily: F() }}>
              工作区内置 15 篇 GFM 笔记，编辑器启用 Markdown 语法高亮与标题大纲；修改大纲级别后侧栏立即按新级别过滤。
            </Text>
          </View>
        </View>
      );
    }
    if (props.section === "format") {
      return (
        <View class="flex flex-col">
          {groupTitle("格式化")}
          {row("Format On Save", "保存时执行真实格式化：统一 LF、去行尾空白、补末尾换行，JSON 文件重排缩进。", () => (
            <Switch
              checked={s.format.onSave}
              accessibilityLabel="保存时格式化"
              onChange={(v) => updateFormat({ onSave: v })}
            />
          ))}
          {row("格式化当前文件", "不等保存，立即对当前打开的文件做一次格式化。", () => (
            <Button size="xs" variant="default" icon="braces" onPress={props.onFormatActive}>格式化文档</Button>
          ))}
          <Text style={{ fontSize: 11, lineHeight: 17, color: V().muted, fontFamily: F(), paddingTop: 12 }}>
            当前规则：{s.files.trimTrailingWhitespace ? "去行尾空白" : "保留行尾空白"} ·{" "}
            {s.files.insertFinalNewline ? "补末尾换行" : "不补末尾换行"} · JSON 两空格重排
          </Text>
        </View>
      );
    }
    if (props.section === "git") {
      return (
        <View class="flex flex-col">
          {groupTitle("源代码管理")}
          {row("自动刷新", "打开或切换面板时重新读取真实仓库的 git status 与 log。", () => (
            <Switch
              checked={s.git.autoRefresh}
              accessibilityLabel="Git 自动刷新"
              onChange={(v) => updateGit({ autoRefresh: v })}
            />
          ))}
          {row("历史条数", "侧栏历史标签拉取并保留的提交数量（写入 git log -n）。", () =>
            choices([10, 30, 50, 100], s.git.historyLimit, (v) => updateGit({ historyLimit: v })))}
          {row("Diff 上下文行数", "提交与工作区 Diff 视图默认展开的上下文行数。", () =>
            choices([1, 3, 6, 12], s.git.contextLines, (v) => updateGit({ contextLines: v }), " 行"))}
          {row("仓库状态", "从当前仓库实时读取分支与更改计数。", () => (
            <View class="flex flex-row items-center" style={{ gap: 6 }}>
              <Badge variant="info" size="sm">{props.gitBranch || "main"}</Badge>
              <Badge variant={props.changedCount > 0 ? "warning" : "success"} size="sm">
                {`${props.changedCount} 项更改`}
              </Badge>
            </View>
          ))}
          <View style={{ paddingTop: 12 }}>
            <Button size="sm" variant="outline" icon="git-branch" onPress={props.onOpenGit}>打开 Git 面板</Button>
          </View>
        </View>
      );
    }
    if (props.section === "terminal") {
      return (
        <View class="flex flex-col">
          {groupTitle("Ghostty 终端（libghostty-vt）")}
          {row("Shell", "集成终端启动的登录 Shell；修改会重启终端会话。", () =>
            selectRow(s.terminal.shell, [
              { value: "/bin/zsh", title: "/bin/zsh" },
              { value: "/bin/bash", title: "/bin/bash" },
              { value: "/bin/sh", title: "/bin/sh" },
            ], (v) => updateTerminal({ shell: v })))}
          {row("Font Family", "终端字体族。", () =>
            selectRow(s.terminal.fontFamily, MONO_FONT_OPTIONS, (v) => updateTerminal({ fontFamily: v })))}
          {row("Font Size", "终端字号（pt）。", () =>
            choices([10, 11, 12, 13, 14, 16], s.terminal.fontSize, (v) => updateTerminal({ fontSize: v }), "pt"))}
          {row("Cursor Blink", "光标是否闪烁。", () => (
            <Switch
              checked={s.terminal.cursorBlink}
              accessibilityLabel="终端光标闪烁"
              onChange={(v) => updateTerminal({ cursorBlink: v })}
            />
          ))}
          {row("浅色主题", "系统为浅色时使用的 Ghostty 官方配色。", () =>
            selectRow(s.terminal.themeLight, TERMINAL_LIGHTS.map((n) => ({ value: n, title: n })), (v) => updateTerminal({ themeLight: v })))}
          {row("深色主题", "系统为深色时使用的 Ghostty 官方配色。", () =>
            selectRow(s.terminal.themeDark, TERMINAL_DARKS.map((n) => ({ value: n, title: n })), (v) => updateTerminal({ themeDark: v })))}
        </View>
      );
    }
    if (props.section === "extensions") {
      return (
        <View class="flex flex-col">
          {groupTitle("已安装插件")}
          {VSCODE_EXTENSIONS.map((ext) => {
            const enabled = s.extensions[ext.id] ?? ext.installed;
            return (
              <View
                class="flex flex-row items-center justify-between"
                style={{
                  paddingTop: 10,
                  paddingBottom: 10,
                  paddingLeft: 4,
                  paddingRight: 4,
                  gap: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: V().line,
                }}
              >
                <View class="flex min-w-0 flex-1 flex-row items-center" style={{ gap: 10 }}>
                  <View
                    class="items-center justify-center rounded"
                    style={{ width: 32, height: 32, backgroundColor: V().inputBg }}
                  >
                    <Icon name="puzzle" size={17} color={enabled ? V().blue : V().muted} />
                  </View>
                  <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 1 }}>
                    <View class="flex flex-row items-center" style={{ gap: 6 }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: V().text, fontFamily: F() }}>{ext.name}</Text>
                      <Badge variant={enabled ? "success" : "outline"} size="sm">
                        {enabled ? "已启用" : "已停用"}
                      </Badge>
                    </View>
                    <Text style={{ fontSize: 11, color: V().muted, fontFamily: F() }}>
                      {`${ext.publisher} · ${ext.desc}`}
                    </Text>
                  </View>
                </View>
                <Switch
                  checked={enabled}
                  accessibilityLabel={`启用 ${ext.name}`}
                  onChange={(v) => update({ extensions: { ...s.extensions, [ext.id]: v } })}
                />
              </View>
            );
          })}
        </View>
      );
    }
    if (props.section === "ai") {
      return (
        <View class="flex flex-col">
          {groupTitle("内置模型（Go Agent）")}
          {row("启用 AI 模块", "在右侧 AI 面板与 Git 辅助功能中显示 AI 入口。", () => (
            <Switch
              checked={s.ai.enabled}
              accessibilityLabel="启用 AI 模块"
              onChange={(v) => updateAi({ enabled: v })}
            />
          ))}
          {row("模型提供方", "内置 Agent 调用的端点；Claude Code / Codex 等 CLI 不受此项影响。", () =>
            selectRow(s.ai.provider, AI_PROVIDERS, (v) => updateAi({ provider: v })))}
          {row("默认模型", "例如 gpt-4o-mini、claude-sonnet-4-5、llama3.2。", () => (
            <Input
              placeholder="模型名称"
              value={s.ai.model}
              onChange={(v) => updateAi({ model: v })}
              class="w-44"
            />
          ))}
          {row("API Key", "只写入系统钥匙串（Secrets），不写入设置文件。", () => (
            <View class="flex flex-row items-center" style={{ gap: 6 }}>
              <Input
                masked
                placeholder={keySaved() ? "已保存" : "sk-…"}
                value={aiKey()}
                onChange={(v) => {
                  aiKey.set(v);
                  keySaved.set(false);
                }}
                class="w-36"
              />
              <Button size="xs" variant="outline" onPress={saveKey}>保存</Button>
            </View>
          ))}
          {keySaved() ? (
            <View class="flex flex-row items-center" style={{ gap: 6, paddingTop: 8 }}>
              <Icon name="circle-check" size={13} color={V().green} />
              <Text style={{ fontSize: 11, color: V().green, fontFamily: F() }}>API Key 已写入系统钥匙串</Text>
            </View>
          ) : null}

          {groupTitle("本机第三方 Agent（无需 ACP，直接复用 CLI）")}
          <Text style={{ fontSize: 11, lineHeight: 17, color: V().muted, fontFamily: F(), paddingBottom: 6 }}>
            在右侧 AI 面板新建会话后选择 Agent 即可直接调用本机已登录的 CLI。
          </Text>
          {props.agents.map((a) => (
            <View
              class="flex flex-row items-center justify-between"
              style={{ paddingTop: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: V().line, gap: 10 }}
            >
              <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>{a.name}</Text>
                <Text style={{ fontSize: 11, color: V().muted, fontFamily: F() }}>{a.desc}</Text>
              </View>
              <Badge variant={a.available ? "success" : "outline"} size="sm">
                {a.available ? "已检测到" : "未安装"}
              </Badge>
            </View>
          ))}
          <View style={{ paddingTop: 12 }}>
            <Button size="sm" variant="outline" icon="sparkles" onPress={props.onOpenAiPanel}>打开 AI 面板</Button>
          </View>
        </View>
      );
    }
    if (props.section === "modules") {
      const rows: { key: keyof EditorSettings["modules"]; name: string; desc: string; icon: string }[] = [
        { key: "terminal", name: "终端", desc: "底部面板的 Ghostty 终端会话", icon: "terminal" },
        { key: "git", name: "源代码管理", desc: "Git 更改、历史、提交与 AI 冲突处理", icon: "git-branch" },
        { key: "search", name: "工作区搜索", desc: "侧栏搜索视图与 ⇧⌘F 入口", icon: "search" },
        { key: "extensions", name: "扩展与插件", desc: "侧栏扩展视图与插件启停", icon: "puzzle" },
        { key: "ai", name: "AI 助手", desc: "右侧 AI 面板入口与 Git AI 操作", icon: "sparkles" },
      ];
      return (
        <View class="flex flex-col">
          {groupTitle("功能模块")}
          {rows.map((m) => (
            <View
              class="flex flex-row items-center justify-between"
              style={{ paddingTop: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: V().line, gap: 12 }}
            >
              <View class="flex min-w-0 flex-1 flex-row items-center" style={{ gap: 10 }}>
                <Icon name={m.icon} size={16} color={V().blue} />
                <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 1 }}>
                  <Text style={{ fontSize: 13, color: V().text, fontFamily: F() }}>{m.name}</Text>
                  <Text style={{ fontSize: 11, color: V().muted, fontFamily: F() }}>{m.desc}</Text>
                </View>
              </View>
              <Switch
                checked={s.modules[m.key]}
                accessibilityLabel={m.name}
                onChange={(v) => updateModules({ [m.key]: v })}
              />
            </View>
          ))}
        </View>
      );
    }
    if (props.section === "keybindings") {
      return (
        <View class="flex flex-col">
          {groupTitle("快捷键映射")}
          {row("方案", "当前使用 VS Code 风格键位（与系统菜单栏同步）。", () =>
            selectRow(s.keybindings.preset, [{ value: "VS Code", title: "VS Code" }], (v) => update({ keybindings: { preset: v } })))}
          {KEYBINDINGS.map((k) => (
            <View
              class="flex flex-row items-center justify-between"
              style={{ paddingTop: 9, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: V().line, gap: 12 }}
            >
              <Text style={{ flex: 1, fontSize: 12, color: V().text, fontFamily: F() }}>{k.label}</Text>
              <Kbd>{k.keys}</Kbd>
            </View>
          ))}
        </View>
      );
    }
    return (
      <View class="flex flex-col">
        {groupTitle("关于 Pally Code")}
        {row("应用名称", "当前 NSGo TSX 原生编辑器应用。", () => (
          <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>{info.name ?? "Pally"}</Text>
        ))}
        {row("应用标识", "nsgo.yaml 中声明的应用 ID。", () => (
          <Text style={{ fontSize: 12, color: V().text, fontFamily: "Menlo" }}>{info.id ?? "dev.pally.app"}</Text>
        ))}
        {row("版本", "应用版本与构建通道。", () => (
          <View class="flex flex-row items-center" style={{ gap: 6 }}>
            <Badge variant="info" size="sm">{info.version ?? "0.1.0"}</Badge>
            <Badge variant={info.development ? "warning" : "success"} size="sm">
              {info.development ? "开发构建" : "发布构建"}
            </Badge>
          </View>
        ))}
        {row("平台", "设备平台与系统版本。", () => (
          <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>{`${platform.os} · ${platform.version}`}</Text>
        ))}
        {row("运行时", "Go 运行时与 TSX 桥信息。", () => (
          <Text style={{ fontSize: 12, color: V().text, fontFamily: "Menlo" }}>{props.runtimeInfo || "Go + nsgo-tsx"}</Text>
        ))}
        {row("工作区路径", "真实 Git 仓库与终端会话的工作目录。", () => (
          <Text style={{ fontSize: 11, color: V().text, fontFamily: "Menlo", numberOfLines: 1 }}>
            {props.workspaceRoot || "未找到仓库"}
          </Text>
        ))}
        <View class="flex flex-row items-center" style={{ gap: 8, paddingTop: 16 }}>
          <Button size="sm" variant="outline" icon="book-open" onPress={props.onRerunOnboarding}>
            重新运行引导
          </Button>
          <Button size="sm" variant="destructive-outline" onPress={props.onResetSettings}>
            重置设置
          </Button>
        </View>
      </View>
    );
  };

  const activeCategory = () => CATEGORIES.find((c) => c.id === props.section) ?? CATEGORIES[0];

  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-row" style={{ backgroundColor: V().bg }}>
      <View
        class="flex shrink-0 flex-col"
        style={{
          width: 212,
          paddingLeft: 12,
          paddingRight: 12,
          paddingTop: 14,
          paddingBottom: 12,
          gap: 2,
          borderRightWidth: 1,
          borderRightColor: V().line,
          backgroundColor: V().sidebar,
        }}
      >
        <Text style={{ fontSize: 18, lineHeight: 24, fontWeight: "600", color: V().textBright, fontFamily: F(), paddingLeft: 8, paddingBottom: 8 }}>
          设置
        </Text>
        {CATEGORIES.map((cat) => {
          const active = props.section === cat.id;
          return (
            <View
              role="button"
              accessibilityLabel={`设置分类 ${cat.label}`}
              onPress={() => props.onSection(cat.id)}
              class="flex flex-row items-center rounded-lg"
              style={{
                height: 34,
                paddingLeft: 8,
                paddingRight: 8,
                gap: 8,
                backgroundColor: active ? V().selection : "transparent",
              }}
              hoverStyle={{ backgroundColor: active ? V().selection : V().hover }}
            >
              <Icon name={cat.icon} size={15} color={active ? V().textBright : V().muted} />
              <View class="min-w-0 flex flex-1 flex-col">
                <Text style={{ fontSize: 12, fontWeight: active ? "600" : "400", color: active ? V().textBright : V().text, fontFamily: F(), numberOfLines: 1 }}>
                  {cat.label}
                </Text>
              </View>
              {active ? <View style={{ width: 3, height: 16, borderRadius: 2, backgroundColor: V().accent }} /> : null}
            </View>
          );
        })}
      </View>

      <ScrollArea class="min-h-0 flex-1" contentClass="px-8 pb-12 pt-6">
        <View class="flex flex-col" style={{ maxWidth: 820 }}>
          <View class="flex flex-row items-center" style={{ gap: 8 }}>
            <Icon name={activeCategory().icon} size={20} color={V().blue} />
            <Text style={{ fontSize: 22, lineHeight: 30, color: V().textBright, fontFamily: F(), fontWeight: "600" }}>
              {activeCategory().label}
            </Text>
            <Badge variant="outline" size="sm">{activeCategory().hint}</Badge>
          </View>
          <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F(), paddingTop: 4, paddingBottom: 8 }}>
            所有修改会立即生效并持久化到本地存储，设置保存在当前会话与下次启动中。
          </Text>
          <Separator />
          <View style={{ paddingTop: 8 }}>{renderSection()}</View>
        </View>
      </ScrollArea>
    </View>
  );
}
