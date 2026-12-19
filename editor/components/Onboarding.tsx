// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/Secrets、组件库 Button/Badge/Card/Icon/Input/Kbd/RadioGroup/Radio/Select/Separator/Switch、../theme 与 ../settings、../git
// [OUTPUT]: 导出 Onboarding（首次启动五步引导：欢迎、连接工作区、外观、模型接入、完成）
// [POS]: editor/components 的整页引导页。铺满窗口替换编辑器壳；复刻 Pally 对话式引导的五步结构并接入真实设置：模块开关、主题/字体、AI 配置与 API Key 写入钥匙串；完成后写入完成标记进入编辑器。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Secrets, signal, Text, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardPanel } from "../../components/ui/card";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Kbd } from "../../components/ui/kbd";
import { Radio, RadioGroup } from "../../components/ui/radio-group";
import { Select } from "../../components/ui/select";
import { Separator } from "../../components/ui/separator";
import { Switch } from "../../components/ui/switch";
import { workspaceRootOf } from "../git";
import {
  F,
  MONO_FONT_OPTIONS,
  UI_FONT_OPTIONS,
  V,
  type SettingsSection,
} from "../theme";
import type { EditorSettings } from "../settings";

const STEPS = ["欢迎", "连接工作区", "外观", "模型", "完成"] as const;

const PROVIDERS = [
  { value: "未配置", title: "暂不配置" },
  { value: "OpenAI", title: "OpenAI" },
  { value: "Anthropic", title: "Anthropic" },
  { value: "Ollama", title: "Ollama（本地）" },
  { value: "兼容端点", title: "OpenAI 兼容端点" },
];

const MODULE_ROWS: { key: keyof EditorSettings["modules"]; name: string; desc: string; icon: string }[] = [
  { key: "terminal", name: "Ghostty 终端", desc: "基于 libghostty-vt 的真实终端会话", icon: "terminal" },
  { key: "git", name: "Git 变更与历史", desc: "读取真实仓库的更改、提交历史与 Diff", icon: "git-branch" },
  { key: "search", name: "工作区搜索", desc: "全文检索当前工作区文件内容", icon: "search" },
  { key: "extensions", name: "扩展与插件", desc: "语言支持与工具扩展管理", icon: "puzzle" },
  { key: "ai", name: "AI 助手配置", desc: "保存模型提供方与默认模型", icon: "sparkles" },
];

export function Onboarding(props: {
  settings: EditorSettings;
  onChange: (next: EditorSettings) => void;
  onFinish: () => void;
  onOpenSection: (section: SettingsSection) => void;
}) {
  const step = signal(0);
  const savedKey = signal(false);
  const apiKey = signal("");
  const root = workspaceRootOf();

  const update = (patch: Partial<EditorSettings>) => props.onChange({ ...props.settings, ...patch });
  const updateModules = (key: keyof EditorSettings["modules"], value: boolean) =>
    update({ modules: { ...props.settings.modules, [key]: value } });
  const updateTerminal = (patch: Partial<EditorSettings["terminal"]>) =>
    update({ terminal: { ...props.settings.terminal, ...patch } });
  const updateEditor = (patch: Partial<EditorSettings["editor"]>) =>
    update({ editor: { ...props.settings.editor, ...patch } });
  const updateAppearance = (patch: Partial<EditorSettings["appearance"]>) =>
    update({ appearance: { ...props.settings.appearance, ...patch } });
  const updateAi = (patch: Partial<EditorSettings["ai"]>) =>
    update({ ai: { ...props.settings.ai, ...patch } });

  const next = () => {
    if (step() === 3 && apiKey().trim()) {
      Secrets.set("pally.ai.apiKey", apiKey().trim())
        .then(() => savedKey.set(true))
        .catch(() => savedKey.set(false));
    }
    if (step() >= STEPS.length - 1) props.onFinish();
    else step.set(step() + 1);
  };
  const prev = () => {
    if (step() > 0) step.set(step() - 1);
  };

  const moduleCount = () => MODULE_ROWS.filter((m) => props.settings.modules[m.key]).length;

  const stepBadge = (i: number) => {
    const active = step() === i;
    const done = step() > i;
    return (
      <View class="flex flex-row items-center" style={{ gap: 5 }}>
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: active ? V().accent : done ? V().green : V().inputBg,
          }}
        >
          {done ? (
            <Icon name="check" size={12} color="#ffffff" />
          ) : (
            <Text style={{ fontSize: 10, fontWeight: "700", color: active ? "#ffffff" : V().muted, fontFamily: F() }}>
              {String(i + 1)}
            </Text>
          )}
        </View>
        <Text style={{ fontSize: 11, color: active ? V().textBright : V().muted, fontFamily: F() }}>
          {STEPS[i]}
        </Text>
      </View>
    );
  };

  const renderStep = () => {
    if (step() === 0) {
      return (
        <View class="flex flex-col items-center" style={{ gap: 16, paddingTop: 12, paddingBottom: 12 }}>
          <View
            class="items-center justify-center rounded-2xl"
            style={{ width: 84, height: 84, backgroundColor: V().selection }}
          >
            <Icon name="code-sparkle" size={42} color={V().accent} />
          </View>
          <Text style={{ fontSize: 28, lineHeight: 36, fontWeight: "700", color: V().textBright, fontFamily: F() }}>
            你好！我是 Pally
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 22, color: V().muted, fontFamily: F() }}>
            一个原生 macOS 的 VS Code 风格代码编辑器。先让我认识一下你的偏好，不愿意的话跳过就行。
          </Text>
          <View class="flex flex-row flex-wrap items-center justify-center" style={{ gap: 8 }}>
            <Badge variant="info" size="sm">真实 Ghostty 终端</Badge>
            <Badge variant="success" size="sm">Git 变更与历史</Badge>
            <Badge variant="warning" size="sm">浅色 / 深色主题</Badge>
            <Badge variant="secondary" size="sm">12 类设置</Badge>
          </View>
          <View class="flex flex-row items-center" style={{ gap: 8 }}>
            <Kbd>⌘S</Kbd>
            <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>保存</Text>
            <Kbd>⌘B</Kbd>
            <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>侧栏</Text>
            <Kbd>⌘J</Kbd>
            <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>面板</Text>
          </View>
        </View>
      );
    }
    if (step() === 1) {
      return (
        <View class="flex flex-col" style={{ gap: 12 }}>
          <Text style={{ fontSize: 22, lineHeight: 30, fontWeight: "700", color: V().textBright, fontFamily: F() }}>
            连接你的工作区
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 20, color: V().muted, fontFamily: F() }}>
            Pally 已在真实仓库上运行，终端和 Git 功能会直接使用它。选择要启用的模块，之后可在设置里随时调整。
          </Text>
          <View
            class="flex flex-row items-center rounded-xl"
            style={{ gap: 8, padding: 12, backgroundColor: V().sidebar, borderWidth: 1, borderColor: V().line }}
          >
            <Icon name="folder" size={16} color={V().yellow} />
            <View class="min-w-0 flex flex-1 flex-col">
              <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>当前仓库</Text>
              <Text style={{ fontSize: 11, color: V().muted, fontFamily: "Menlo", numberOfLines: 1 }}>
                {root || "未找到 git 仓库"}
              </Text>
            </View>
            <Badge variant="outline" size="sm">{`${moduleCount()} 个模块已开启`}</Badge>
          </View>
          <View class="flex flex-col" style={{ gap: 2 }}>
            {MODULE_ROWS.map((m) => (
              <View
                class="flex flex-row items-center justify-between rounded-lg"
                style={{ paddingTop: 8, paddingBottom: 8, paddingLeft: 10, paddingRight: 10, gap: 12 }}
                hoverStyle={{ backgroundColor: V().hover }}
              >
                <View class="flex min-w-0 flex flex-1 flex-row items-center" style={{ gap: 10 }}>
                  <Icon name={m.icon} size={16} color={V().blue} />
                  <View class="flex min-w-0 flex-col" style={{ gap: 1 }}>
                    <Text style={{ fontSize: 13, color: V().text, fontFamily: F() }}>{m.name}</Text>
                    <Text style={{ fontSize: 11, color: V().muted, fontFamily: F() }}>{m.desc}</Text>
                  </View>
                </View>
                <Switch
                  checked={props.settings.modules[m.key]}
                  accessibilityLabel={m.name}
                  onChange={(v) => updateModules(m.key, v)}
                />
              </View>
            ))}
          </View>
        </View>
      );
    }
    if (step() === 2) {
      return (
        <View class="flex flex-col" style={{ gap: 12 }}>
          <Text style={{ fontSize: 22, lineHeight: 30, fontWeight: "700", color: V().textBright, fontFamily: F() }}>
            选择你的工作台
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 20, color: V().muted, fontFamily: F() }}>
            选一套配色与字体，右侧预览会即时生效，也可以在设置·外观里继续微调。
          </Text>
          <View class="flex flex-row" style={{ gap: 16 }}>
            <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 10 }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>外观主题</Text>
              <RadioGroup
                value={props.settings.appearance.theme}
                onChange={(v) => {
                  if (v === "light" || v === "dark" || v === "system") updateAppearance({ theme: v });
                }}
              >
                <Radio value="system" label="跟随系统" />
                <Radio value="light" label="浅色 · Light+" />
                <Radio value="dark" label="深色 · Dark+" />
              </RadioGroup>
              <Separator />
              <View class="flex flex-col" style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>界面字体</Text>
                <Select
                  items={UI_FONT_OPTIONS}
                  value={props.settings.appearance.uiFont}
                  onChange={(v) => {
                    if (v) updateAppearance({ uiFont: v });
                  }}
                />
              </View>
              <View class="flex flex-col" style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>编辑器字体</Text>
                <Select
                  items={MONO_FONT_OPTIONS}
                  value={props.settings.editor.fontFamily}
                  onChange={(v) => {
                    if (v) updateEditor({ fontFamily: v });
                  }}
                />
              </View>
            </View>
            <View
              class="flex min-w-0 flex-1 flex-col rounded-xl"
              style={{ backgroundColor: V().sidebar, borderWidth: 1, borderColor: V().line, overflow: "hidden" }}
            >
              <View class="flex flex-row items-center" style={{ height: 28, paddingLeft: 10, gap: 6, backgroundColor: V().tabBar }}>
                <Icon name="file-code" size={13} color={V().blue} />
                <Text style={{ fontSize: 11, color: V().text, fontFamily: "Menlo" }}>main.ts</Text>
              </View>
              <View class="flex flex-col" style={{ padding: 14, gap: 4 }}>
                {[
                  ['import { boot } from "./app";', 0],
                  ["const theme = \"" + props.settings.appearance.theme + "\";", 0],
                  ["export function main() {", 0],
                  ["  boot({ theme, font: \"" + props.settings.editor.fontFamily + "\" });", 1],
                  ["}", 0],
                ].map(([line]) => (
                  <Text style={{ fontSize: 12, lineHeight: 19, color: V().editor.content, fontFamily: props.settings.editor.fontFamily, numberOfLines: 1 }}>
                    {String(line)}
                  </Text>
                ))}
              </View>
              <View style={{ borderTopWidth: 1, borderTopColor: V().line, padding: 10, backgroundColor: V().bg }}>
                <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>
                  当前：{props.settings.appearance.theme === "dark" ? "深色" : props.settings.appearance.theme === "light" ? "浅色" : "跟随系统"} · {props.settings.editor.fontFamily}
                </Text>
              </View>
            </View>
          </View>
        </View>
      );
    }
    if (step() === 3) {
      return (
        <View class="flex flex-col" style={{ gap: 12 }}>
          <Text style={{ fontSize: 22, lineHeight: 30, fontWeight: "700", color: V().textBright, fontFamily: F() }}>
            接入你的模型
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 20, color: V().muted, fontFamily: F() }}>
            用你自己的密钥，或直接用本机模型。密钥只写入系统钥匙串，不落盘到设置文件；不配置也可以继续。
          </Text>
          <View class="flex flex-row items-center" style={{ gap: 12 }}>
            <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>提供方</Text>
              <Select
                items={PROVIDERS}
                value={props.settings.ai.provider}
                onChange={(v) => {
                  if (!v) return;
                  updateAi({ provider: v });
                }}
              />
            </View>
            <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>默认模型</Text>
              <Input
                placeholder="例如 gpt-5、claude-sonnet、qwen3"
                value={props.settings.ai.model}
                onChange={(v) => updateAi({ model: v })}
              />
            </View>
          </View>
          <View class="flex flex-col" style={{ gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F() }}>API Key（写入钥匙串）</Text>
            <Input
              masked
              placeholder="sk-…（可留空）"
              value={apiKey()}
              onChange={(v) => {
                apiKey.set(v);
                savedKey.set(false);
              }}
            />
          </View>
          <View class="flex flex-row items-center justify-between">
            <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>在编辑器中启用 AI 模块</Text>
            <Switch checked={props.settings.ai.enabled} onChange={(v) => updateAi({ enabled: v })} />
          </View>
          {savedKey() ? (
            <View class="flex flex-row items-center" style={{ gap: 6 }}>
              <Icon name="circle-check" size={14} color={V().green} />
              <Text style={{ fontSize: 12, color: V().green, fontFamily: F() }}>密钥已安全写入系统钥匙串</Text>
            </View>
          ) : null}
        </View>
      );
    }
    return (
      <View class="flex flex-col items-center" style={{ gap: 14, paddingTop: 12, paddingBottom: 12 }}>
        <View
          class="items-center justify-center rounded-2xl"
          style={{ width: 72, height: 72, backgroundColor: V().selection }}
        >
          <Icon name="circle-check" size={38} color={V().green} />
        </View>
        <Text style={{ fontSize: 24, lineHeight: 32, fontWeight: "700", color: V().textBright, fontFamily: F() }}>
          工作台已准备好
        </Text>
        <Card class="w-full max-w-[520px]">
          <CardHeader>
            <View class="flex flex-col" style={{ gap: 2 }}>
              <CardTitle>Pally Code 启动摘要</CardTitle>
              <CardDescription>下面的设置会立即生效，并保存在本机。</CardDescription>
            </View>
          </CardHeader>
          <CardPanel>
            <View class="flex flex-row items-center justify-between" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>主题</Text>
              <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>
                {props.settings.appearance.theme === "dark" ? "深色 · Dark+" : props.settings.appearance.theme === "light" ? "浅色 · Light+" : "跟随系统"}
              </Text>
            </View>
            <View class="flex flex-row items-center justify-between" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>编辑器字体</Text>
              <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>
                {props.settings.editor.fontFamily} · {props.settings.editor.fontSize}px
              </Text>
            </View>
            <View class="flex flex-row items-center justify-between" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>已开启模块</Text>
              <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>
                {MODULE_ROWS.filter((m) => props.settings.modules[m.key]).map((m) => m.name).join("、") || "无"}
              </Text>
            </View>
            <View class="flex flex-row items-center justify-between" style={{ paddingTop: 4, paddingBottom: 4 }}>
              <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>模型</Text>
              <Text style={{ fontSize: 12, color: V().text, fontFamily: F() }}>
                {props.settings.ai.provider}{props.settings.ai.model ? ` · ${props.settings.ai.model}` : ""}
              </Text>
            </View>
          </CardPanel>
        </Card>
      </View>
    );
  };

  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: V().bg }}>
      <View
        class="flex shrink-0 flex-row items-center justify-between"
        style={{ paddingLeft: 24, paddingRight: 24, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: V().line }}
      >
        <View class="flex flex-row items-center" style={{ gap: 8 }}>
          <Icon name="code" size={20} color={V().accent} />
          <Text style={{ fontSize: 14, fontWeight: "700", color: V().textBright, fontFamily: F() }}>Pally Code</Text>
          <Badge variant="outline" size="sm">Onboarding</Badge>
        </View>
        <View class="flex flex-row items-center" style={{ gap: 14 }}>
          {STEPS.map((_, i) => stepBadge(i))}
        </View>
      </View>

      <Scroll class="min-h-0 flex-1" contentStyle={{ alignItems: "center", paddingTop: 28, paddingBottom: 28, paddingLeft: 24, paddingRight: 24 }}>
        <View style={{ width: 760, maxWidth: "100%" }}>
          <Card class="w-full">
            <CardPanel>{renderStep()}</CardPanel>
          </Card>
        </View>
      </Scroll>

      <View
        class="flex shrink-0 flex-row items-center justify-between"
        style={{ paddingLeft: 24, paddingRight: 24, paddingTop: 12, paddingBottom: 16, borderTopWidth: 1, borderTopColor: V().line }}
      >
        <Button variant="ghost" size="sm" onPress={props.onFinish}>跳过引导</Button>
        <View class="flex flex-row items-center" style={{ gap: 8 }}>
          {step() > 0 ? (
            <Button variant="outline" size="sm" icon="arrow-left" onPress={prev}>上一步</Button>
          ) : null}
          <Button variant="default" size="sm" icon={step() >= STEPS.length - 1 ? "check" : "arrow-right"} onPress={next}>
            {step() >= STEPS.length - 1 ? "进入编辑器" : step() === 0 ? "开始设置" : "下一步"}
          </Button>
        </View>
      </View>
    </View>
  );
}
