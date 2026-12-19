// [INPUT]: 依赖 nsgo 的 colorScheme/Scroll/setColorScheme/signal/Text/View、components/ui 的 Dialog/DialogPopup/Slider/Switch/Tabs/TabsList/TabsTab/toastManager、./WorkspaceViews 的 PluginsView、../theme 的 C/FONT
// [OUTPUT]: 导出 SettingsDialog（独立语音设置弹窗：顶部切换「语音设置 / 插件・技能」，已完全脱离 editor/）
// [POS]: mavis/components 的全局设置弹窗。由侧栏底部设置按钮触发弹出，配置音色、语速、英韩混搭、汉字词注记、实时字幕与明暗外观。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Scroll, setColorScheme, signal, Text, View } from "nsgo";
import { Dialog, DialogPopup } from "../../components/ui/dialog";
import { Slider } from "../../components/ui/slider";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import { C, FONT } from "../theme";
import { PluginsView } from "./WorkspaceViews";

const VOICES = [
  { id: "warm", label: "Warm · 温暖自然" },
  { id: "calm", label: "Calm · 沉稳清晰" },
  { id: "bright", label: "Bright · 轻松明快" },
];

export function SettingsDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mode = signal<"voice" | "plugins">("voice");
  const voiceId = signal("warm");
  const speechRate = signal(92);
  const autoTranscript = signal(true);
  const mixKorean = signal(true);
  const hanjaNotes = signal(true);

  const dark = () => colorScheme() === "dark";

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup class="h-[600px] max-w-[760px] overflow-hidden p-0">
        <View class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <View class="flex shrink-0 flex-row items-center justify-between border-b border-border px-4 py-2">
            <Tabs value={mode()} onChange={(v) => mode.set(v as "voice" | "plugins")}>
              <TabsList>
                <TabsTab value="voice">语音设置</TabsTab>
                <TabsTab value="plugins">插件・技能</TabsTab>
              </TabsList>
            </Tabs>
          </View>

          {mode() === "plugins" ? (
            <PluginsView />
          ) : (
            <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 24, gap: 22 }}>
              <View class="flex flex-col gap-2">
                <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "600", color: C.text }}>
                  助手音色
                </Text>
                <View class="flex flex-row flex-wrap gap-2">
                  <Each of={VOICES} key={(v) => v.id}>
                    {(v) => {
                      const active = () => voiceId() === v().id;
                      return (
                        <View
                          role="button"
                          accessibilityLabel={v().label}
                          onPress={() => {
                            voiceId.set(v().id);
                            toastManager.success(`已切换音色：${v().label}`);
                          }}
                          style={{
                            height: 36,
                            paddingLeft: 14,
                            paddingRight: 14,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: active() ? C.accent : C.border,
                            backgroundColor: active() ? C.fill : C.bg,
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                        >
                          <Text
                            style={{
                              fontFamily: FONT,
                              fontSize: 13,
                              fontWeight: active() ? "500" : "400",
                              color: active() ? C.text : C.text2,
                            }}
                          >
                            {v().label}
                          </Text>
                        </View>
                      );
                    }}
                  </Each>
                </View>
              </View>

              <View class="flex flex-col gap-2">
                <View class="flex flex-row items-center justify-between">
                  <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "600", color: C.text }}>
                    朗读语速
                  </Text>
                  <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2, fontVariant: ["tabular-nums"] }}>
                    {`${(speechRate() / 100).toFixed(2)}×`}
                  </Text>
                </View>
                <Slider
                  value={speechRate()}
                  min={75}
                  max={125}
                  step={5}
                  onValueChange={(v) => speechRate.set(Array.isArray(v) ? v[0] : v)}
                />
              </View>

              <View class="flex flex-col gap-4 border-t border-border pt-4">
                <SettingRow
                  title="语音自动转文字"
                  desc="通话时同步显示自己和助手说过的原话，方便回看复习"
                  checked={autoTranscript()}
                  onCheckedChange={(v) => autoTranscript.set(v)}
                />
                <SettingRow
                  title="英韩混搭练习"
                  desc="以简单日常英语为主，每轮自然穿插 1～2 个常用韩语词"
                  checked={mixKorean()}
                  onCheckedChange={(v) => mixKorean.set(v)}
                />
                <SettingRow
                  title="汉字词繁体注记"
                  desc="韩语汉字词后自动标注繁体汉字（如 시간 (時間)、운동 (運動)）"
                  checked={hanjaNotes()}
                  onCheckedChange={(v) => hanjaNotes.set(v)}
                />
                <SettingRow
                  title="深色外观"
                  desc="切换浅色 / 深色界面主题"
                  checked={dark()}
                  onCheckedChange={(v) => setColorScheme(v ? "dark" : "light")}
                />
              </View>
            </Scroll>
          )}
        </View>
      </DialogPopup>
    </Dialog>
  );
}

function SettingRow(props: {
  title: string;
  desc: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <View class="flex flex-row items-center justify-between gap-4">
      <View class="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "500", color: C.text }}>
          {props.title}
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>
          {props.desc}
        </Text>
      </View>
      <Switch checked={props.checked} onCheckedChange={props.onCheckedChange} />
    </View>
  );
}
