// Onboarding —— 4 步全新引导流程（参考 SpaceXSI Accounts 交互与视觉体系）。
//
// 步骤设计（4 步）：
// 1. 概览与使用方式（创建 Pally 空间 / 本地优先沙箱 / 使用方式 1-2-3）
// 2. 连接账户与应用（邮件、日历、提醒事项、备忘等本地应用授权列表）
// 3. 选择助理方案（Lite / Premium [推荐] / Pro / Ultra 四套方案，支持一键导入模型密钥与自定义）
// 4. 查看新配置并就绪（深色就绪卡片、核心权益清单、交互协议勾选与最终确认）
//
// 视觉规范：
// - 桌面端：400px 左侧固定信息栏（Title / Subtitle / 当前状态 / 底部操作主按钮与说明）+ 右侧大画幅工作区
// - 移动端：自适应单列纵排 + 顶部导航条 + 底部固定操作栏
// - 控件：全部使用画廊 Kit `StyledButton`、`ScrollShadow` 与 NSH 原生组件，严守无 DOM API 铁律。

import { Input } from "nsh/base"
import { Text, View, effect, signal, type JSX } from "nsh"
import type { AppId, Look } from "../data"
import {
  APP_SCOPES,
  APPS,
  COLORS,
  INITIAL_CONNECTIONS,
} from "../data"
import {
  applyModelImport,
  bridgeOnline,
  modelImportState,
  modelImports,
  requestModelImportScan,
} from "../bridge"
import { sleep, useIsDesktop } from "../lib"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import Avatar, { AppTile } from "./Avatar"
import { MailProviderDialog, providerLabel, type MailProviderId } from "./MailProviderDialog"
import { CustomColorPicker } from "./CustomColorPicker"
import { Icons } from "../../../components/src/Icons"

export interface OnboardingResult {
  apps: AppId[]
  bot?: Look & { name: string; desc: string }
}

export const CHOICES: AppId[] = [
  "mail",
  "reminders",
  "calendar",
  "photos",
  "home",
  "health",
  "notes",
  "weather",
  "music",
  "maps",
]

const DEFAULT_APPS = CHOICES.filter((a) => INITIAL_CONNECTIONS[a])
const STEPS = 4

export interface AssistantPlan {
  id: "lite" | "premium" | "pro" | "ultra"
  title: string
  badge?: string
  recommended?: boolean
  subtitle: string
  botName: string
  botDesc: string
  look: Look
  modelHint: string
  features: string[]
}

export const PLANS: AssistantPlan[] = [
  {
    id: "lite",
    title: "Lite · 轻量日常",
    badge: "入门",
    subtitle: "日常日程、待办提醒与备忘速记，极低资源占用",
    botName: "Echo",
    botDesc: "日常日程与提醒助手 · 随时记录灵感并梳理今日安排",
    look: { color: "#2DB39A", shape: "round", face: "dots" },
    modelHint: "推荐模型：本地快速小模型 / Faux 离线模式",
    features: [
      "自动读取日历与待办事项，规划空闲时间",
      "极低 CPU 与内存占用，后台常驻零干扰",
      "支持无网离线运行（本地 Faux 模式）",
      "随时速记备忘灵感并分类整理",
    ],
  },
  {
    id: "premium",
    title: "Premium · 工作管家",
    badge: "为你推荐",
    recommended: true,
    subtitle: "全能型日常与办公智能体，主动汇总、日程调解与邮件决策",
    botName: "Nova",
    botDesc: "工作日程与邮件管家 · 梳理待办、撰写草稿并主动提醒重要变动",
    look: { color: "#1F6FF2", shape: "drop", face: "dash" },
    modelHint: "推荐模型：Claude Sonnet / GPT-4o / Grok",
    features: [
      "深度解析未读邮件，主动提取重点并拟写回复草稿",
      "智能检测会议冲突，安排最适日程并提供出行建议",
      "后台静默排队处理长任务，完成即发本地通知",
      "支持接入主流高智商大模型进行多步复杂推理",
    ],
  },
  {
    id: "pro",
    title: "Pro · 深度研发",
    badge: "专业研发",
    subtitle: "代码审查、终端脚本辅助、多步规划与长上下文推理",
    botName: "Alex",
    botDesc: "研发与终端助手 · 审查代码、编写自动化脚本并协助项目调试",
    look: { color: "#8B5CF6", shape: "drop", face: "dash" },
    modelHint: "推荐模型：Claude Sonnet / Codex / DeepSeek-Coder",
    features: [
      "终端命令沙箱执行与全程安全审计机制",
      "本地代码仓库审查、重构与排障建议",
      "跨文件超长上下文代码库理解与生成",
      "一键复用本机已有 pi / OpenCode / Codex 密钥",
    ],
  },
  {
    id: "ultra",
    title: "Ultra · 终极协同",
    badge: "旗舰协同",
    subtitle: "全应用跨边界协同调度、多助理自编排与专属桌面托管",
    botName: "Leo",
    botDesc: "高级统筹协调官 · 跨多应用联动、多步骤任务编排与全权专属托管",
    look: { color: "#E8467C", shape: "blob", face: "dots" },
    modelHint: "推荐模型：Claude Opus / o1 / 前沿思考旗舰",
    features: [
      "跨系统应用深度协同，无缝联动日历、邮件与备忘",
      "最强长思维链思考模型支持，应对高难度系统工程",
      "复杂任务自主分解与自动重试自愈机制",
      "零保留隐私策略与确定性 Policy Engine 保护",
    ],
  },
]

export default function Onboarding(props: {
  onFinish: (r: OnboardingResult) => void
}) {
  const desktop = useIsDesktop()
  const step = signal(0)
  const apps = signal<AppId[]>(DEFAULT_APPS)
  const selectedPlanId = signal<"lite" | "premium" | "pro" | "ultra">("premium")
  const customMode = signal(false)

  // 助理属性
  const name = signal(PLANS[1].botName)
  const desc = signal(PLANS[1].botDesc)
  const lk = signal<Look>(PLANS[1].look)

  // 条款勾选（第 4 步）
  const agreePrivacy = signal(true)
  const agreeTerms = signal(true)
  const agreeUpdates = signal(true)

  // 状态
  const finalizing = signal(false)
  const mailModalOpen = signal(false)
  const selectedMailProvider = signal<MailProviderId>("gmail")

  // 模型扫描
  effect(() => {
    if (bridgeOnline()) {
      void requestModelImportScan()
    }
  })

  const pickPlan = (id: "lite" | "premium" | "pro" | "ultra") => {
    selectedPlanId.set(id)
    const p = PLANS.find((item) => item.id === id)
    if (p) {
      name.set(p.botName)
      desc.set(p.botDesc)
      lk.set(p.look)
    }
  }

  const toggleApp = (id: AppId) => {
    if (apps().includes(id)) {
      apps.update((list) => list.filter((a) => a !== id))
    } else {
      apps.update((list) => [...list, id])
    }
  }

  const bot = () => ({
    name: name().trim() || "Pally 助理",
    desc: desc().trim() || "本地个人智能体",
    ...lk(),
  })

  const handleNext = () => {
    if (step() < STEPS - 1) {
      step.update((s) => s + 1)
    } else {
      handleFinish()
    }
  }

  const handleFinish = async () => {
    if (finalizing()) return
    finalizing.set(true)
    await sleep(350)
    props.onFinish({
      apps: apps(),
      bot: bot(),
    })
  }

  // 顶部导航与跳过
  const skip = () => props.onFinish({ apps: apps() })

  // 各步主按钮文案与状态
  const primaryLabel = () => {
    const s = step()
    if (s === 0) return "开始"
    if (s === 1) return apps().length ? `使用 ${apps().length} 个账户继续` : "跳过，不连应用"
    if (s === 2) {
      const cur = PLANS.find((p) => p.id === selectedPlanId())
      return `继续使用 ${cur ? cur.title.split(" · ")[0] : "当前方案"}`
    }
    return finalizing() ? "正在启动智能体…" : "确认并统一空间"
  }

  const canProceed = () => {
    if (step() === 3) {
      return agreePrivacy() && agreeTerms() && !finalizing()
    }
    return true
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 顶部全局导航栏（SpaceXSI 风格：左「返回」、中「第 X 步，共 4 步」、右操作） */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: desktop ? 56 : 50,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(0,0,0,0.06)",
          backgroundColor: "#fff",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: desktop ? 24 : 16,
          zIndex: 20,
        }}
      >
        {/* 左侧：返回按钮（首步不可见，但占位） */}
        <View style={{ width: 88, alignItems: "flex-start" }}>
          <If when={step() > 0}>
            <StyledButton
              label="返回"
              icon="chevron-left"
              variant={3}
              size="sm"
              onPress={() => step.update((s) => Math.max(0, s - 1))}
            />
          </If>
        </View>

        {/* 中间：第 X 步，共 4 步 + 药丸指示条 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text
            style={{
              fontSize: 13,
              fontWeight: "500",
              color: "rgba(0,0,0,0.6)",
              fontVariant: ["tabular-nums"],
            }}
          >
            第 {step() + 1} 步，共 {STEPS} 步
          </Text>
          <View style={{ width: 64, height: 4, flexDirection: "row", gap: 4, alignItems: "center" }}>
            {Array.from({ length: STEPS }).map((_, i) => (
              <View
                style={{
                  flex: 1,
                  height: 3,
                  borderRadius: 999,
                  backgroundColor: i <= step() ? "#050505" : "rgba(0,0,0,0.12)",
                }}
              />
            ))}
          </View>
        </View>

        {/* 右侧：跳过按钮 */}
        <View style={{ width: 88, alignItems: "flex-end" }}>
          <If when={step() < STEPS - 1}>
            <StyledButton label="跳过" variant={4} size="sm" onPress={skip} />
          </If>
        </View>
      </View>

      {/* 主体工作区：桌面两列（400px 左侧栏 + 伸缩内容区），移动端单列 */}
      <View style={{ flex: 1, flexDirection: desktop ? "row" : "column", minHeight: 0 }}>
        {/* ===================== 左侧固定信息栏 ===================== */}
        <View
          style={{
            width: desktop ? 400 : "100%",
            flexShrink: 0,
            borderRightWidth: desktop ? 1 : 0,
            borderRightColor: "rgba(0,0,0,0.06)",
            backgroundColor: "#fff",
            flexDirection: "column",
            justifyContent: "space-between",
            paddingHorizontal: desktop ? 36 : 20,
            paddingTop: desktop ? 36 : 20,
            paddingBottom: desktop ? 32 : 16,
            borderBottomWidth: desktop ? 0 : 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
          }}
        >
          {/* 上半段：标题与阶段引导 */}
          <View style={{ gap: 12 }}>
            {step() === 0 && (
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    fontSize: desktop ? 30 : 24,
                    fontWeight: "600",
                    lineHeight: desktop ? 36 : 30,
                    letterSpacing: -0.8,
                    color: "#050505",
                  }}
                >
                  创建你的 Pally 空间
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  一个方案，畅享整套个人智能体：本地助理、自动化与安全沙箱。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    当前登录环境
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#22A355" }} />
                    <Text style={{ fontSize: 14, fontWeight: "600", color: "#050505" }}>
                      本地安全沙箱 · 钥匙串就绪
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {step() === 1 && (
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    fontSize: desktop ? 30 : 24,
                    fontWeight: "600",
                    lineHeight: desktop ? 36 : 30,
                    letterSpacing: -0.8,
                    color: "#050505",
                  }}
                >
                  登录你的账户
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  关联所有适用的系统与办公账户。我们将为您推荐最佳的助理协作计划。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    已选应用与账户
                  </Text>
                  <Text style={{ fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                    {apps().length}{" "}
                    <Text style={{ fontSize: 13, fontWeight: "normal", color: "rgba(0,0,0,0.45)" }}>
                      / {CHOICES.length} 个本地应用已就绪
                    </Text>
                  </Text>
                </View>
              </View>
            )}

            {step() === 2 && (
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    fontSize: desktop ? 30 : 24,
                    fontWeight: "600",
                    lineHeight: desktop ? 36 : 30,
                    letterSpacing: -0.8,
                    color: "#050505",
                  }}
                >
                  选择套餐
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  选择新方案将定义助理的核心工作策略。您可以随时在设置中切换。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 10,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    当前计划
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Avatar look={lk()} size={36} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 14, fontWeight: "600" }}>{name()}</Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                        {PLANS.find((p) => p.id === selectedPlanId())?.title}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {step() === 3 && (
              <View style={{ gap: 8 }}>
                <Text
                  style={{
                    fontSize: desktop ? 30 : 24,
                    fontWeight: "600",
                    lineHeight: desktop ? 36 : 30,
                    letterSpacing: -0.8,
                    color: "#050505",
                  }}
                >
                  查看您的新计划
                </Text>
                <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
                  同意以下条款以完成设置并即刻统一您的智能体空间。
                </Text>
                <View
                  style={{
                    marginTop: 14,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: "#F7F7F6",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.05)",
                    gap: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    空间就绪状态
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: "#22A355" }}>
                    ✓ 核心数据保护与沙箱已配置
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* 下半段：主操作按钮 + 条款免责说明（SpaceXSI 标志性底栏布局） */}
          <View style={{ marginTop: 24, gap: 12 }}>
            <StyledButton
              label={primaryLabel()}
              variant={0}
              size="lg"
              stretch
              disabled={() => !canProceed()}
              onPress={handleNext}
            />

            <If when={step() === 2}>
              <StyledButton
                label={customMode() ? "返回推荐方案" : "自定义助理名称与外观"}
                variant={4}
                size="md"
                onPress={() => customMode.update((c) => !c)}
              />
            </If>

            <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.45)" }}>
              {step() === 0 &&
                "继续即表示您允许 Pally 在本机创建智能体安全沙箱。完成流程后，所有模型 Key 与个人数据默认不出本机，您可以在启动前审核所有配置。"}
              {step() === 1 &&
                "为了设置与管理统一计划，智能体在本地安全沙箱中读写必要数据。无需复杂配置，登录凭据受系统钥匙串永久保护，绝不上传云端。"}
              {step() === 2 &&
                "所有方案均在本地完全运行。第三方大模型用量由对应服务商直接提供，Pally 本身永久免费、绝不收取任何中介费用。"}
              {step() === 3 &&
                "点击完成即统一本地助理空间。数据与密钥始终归你所有，任何向外部产生副作用的操作必先提请您最终授权。"}
            </Text>
          </View>
        </View>

        {/* ===================== 右侧大画幅交互区 ===================== */}
        <View style={{ flex: 1, minWidth: 0, backgroundColor: "#FAF9F6" }}>
          <ScrollShadow
            style={{ flex: 1 }}
            contentStyle={{
              paddingHorizontal: desktop ? 48 : 20,
              paddingVertical: desktop ? 40 : 24,
              maxWidth: 920,
              width: "100%",
              alignSelf: "center",
            }}
          >
            {/* ----------------- 第 1 步：使用方式 1-2-3 ----------------- */}
            {step() === 0 && (
              <View style={{ gap: 24 }}>
                <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                  使用方式
                </Text>

                <View style={{ gap: 14 }}>
                  {/* Step Card 1 */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 16,
                      borderRadius: 18,
                      backgroundColor: "#fff",
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.08)",
                      padding: 20,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        backgroundColor: "#050505",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>1</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
                        登录以连接你的所有账户
                      </Text>
                      <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
                        关联你的系统邮件、日历、提醒事项与便签，让助理在本地安全沙箱中掌握上下文。
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {["邮件", "日历", "提醒事项", "便签", "照片"].map((t) => (
                          <View
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: "#F4F4F1",
                            }}
                          >
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* Step Card 2 */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 16,
                      borderRadius: 18,
                      backgroundColor: "#fff",
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.08)",
                      padding: 20,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        backgroundColor: "#050505",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>2</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
                        选择新的策略方案与模型
                      </Text>
                      <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
                        你可以将其与当前方案进行比较，查看专属权益，并一键导入本机已有 pi、OpenCode 或 Codex 密钥。
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {["轻量日常", "工作管家", "深度研发", "密钥复用"].map((t) => (
                          <View
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: "#F4F4F1",
                            }}
                          >
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>

                  {/* Step Card 3 */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 16,
                      borderRadius: 18,
                      backgroundColor: "#fff",
                      borderWidth: 1,
                      borderColor: "rgba(0,0,0,0.08)",
                      padding: 20,
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 999,
                        backgroundColor: "#050505",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>3</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
                        即刻使用全套智能体体验
                      </Text>
                      <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
                        一个控制台、一个统一空间，即可使用终极 AI 桌面中的所有专属功能与自动化。
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                        {["零越权沙箱", "钥匙串加密", "桌面杂活托管", "决定权在手"].map((t) => (
                          <View
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: "#F4F4F1",
                            }}
                          >
                            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {/* ----------------- 第 2 步：登录以连接账户 ----------------- */}
            {step() === 1 && (
              <View style={{ gap: 20 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                    登录以连接账户
                  </Text>
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                    已关联 {apps().length} 项应用
                  </Text>
                </View>

                {/* 应用卡片清单 */}
                <View style={{ gap: 10 }}>
                  {CHOICES.map((id) => {
                    const isConn = () => apps().includes(id)
                    return (
                      <View
                        onPress={() => toggleApp(id)}
                        role="button"
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 16,
                          borderRadius: 16,
                          backgroundColor: "#fff",
                          borderWidth: 1,
                          borderColor: isConn() ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.06)",
                          paddingHorizontal: 18,
                          paddingVertical: 14,
                        }}
                      >
                        <AppTile app={id} size={42} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                            <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                              {APPS[id].name}
                            </Text>
                            {id === "mail" && (
                              <View
                                onPress={() => mailModalOpen.set(true)}
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 6,
                                  backgroundColor: "#F4F4F1",
                                }}
                              >
                                <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.55)" }}>
                                  {providerLabel(selectedMailProvider())} ▾
                                </Text>
                              </View>
                            )}
                          </View>
                          <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                            {APP_SCOPES[id]}
                          </Text>
                        </View>

                        {/* SpaceXSI 风格胶囊状态按钮 */}
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 5,
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 999,
                            backgroundColor: isConn() ? "#050505" : "transparent",
                            borderWidth: isConn() ? 0 : 1,
                            borderColor: "rgba(0,0,0,0.12)",
                          }}
                        >
                          {isConn() ? (
                            <>
                              <Icons name="check" size={13} color="#fff" strokeWidth={2.4} />
                              <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>已连接</Text>
                            </>
                          ) : (
                            <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                              + 连接
                            </Text>
                          )}
                        </View>
                      </View>
                    )
                  })}
                </View>

                {/* 底部钥匙串安全提示 */}
                <View style={{ marginTop: 8, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <Icons name="lock" size={15} color="rgba(0,0,0,0.45)" />
                  <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
                    bot 在自己的电脑上登录应用，你的密码与 Token 永远不出这台机器，均由系统级 Keychain 加密保护。
                  </Text>
                </View>
              </View>
            )}

            {/* ----------------- 第 3 步：选择套餐 / 方案 ----------------- */}
            {step() === 2 && (
              <View style={{ gap: 24 }}>
                <If when={!customMode()}>
                  <>
                    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                        选择助理套餐方案
                      </Text>
                      <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                        全部方案均在本地完全运行
                      </Text>
                    </View>

                    {/* 4 套餐卡片横向网格 */}
                    <View
                      style={{
                        display: "grid",
                        gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
                        gap: 16,
                      }}
                    >
                      {PLANS.map((p) => {
                        const isSel = () => selectedPlanId() === p.id
                        return (
                          <View
                            onPress={() => pickPlan(p.id)}
                            role="button"
                            style={{
                              borderRadius: 20,
                              backgroundColor: "#fff",
                              borderWidth: isSel() ? 2 : 1,
                              borderColor: isSel() ? "#0890ff" : "rgba(0,0,0,0.08)",
                              padding: 22,
                              gap: 14,
                              boxShadow: isSel()
                                ? "0 4px 16px rgba(8,144,255,0.08)"
                                : "0 1px 3px rgba(0,0,0,0.02)",
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                              <Text style={{ fontSize: 17, fontWeight: "600", color: "#050505" }}>
                                {p.title}
                              </Text>
                              {p.recommended && (
                                <View
                                  style={{
                                    paddingHorizontal: 8,
                                    paddingVertical: 3,
                                    borderRadius: 999,
                                    backgroundColor: "#0890ff",
                                  }}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: "600", color: "#fff" }}>
                                    为你推荐
                                  </Text>
                                </View>
                              )}
                            </View>

                            <Text style={{ fontSize: 13.5, lineHeight: 19, color: "rgba(0,0,0,0.55)" }}>
                              {p.subtitle}
                            </Text>

                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 10,
                                padding: 10,
                                borderRadius: 12,
                                backgroundColor: "#F7F7F6",
                              }}
                            >
                              <Avatar look={p.look} size={28} />
                              <Text style={{ fontSize: 13, fontWeight: "500", color: "#050505" }}>
                                默认助理：{p.botName}
                              </Text>
                            </View>

                            <View style={{ height: 1, backgroundColor: "rgba(0,0,0,0.06)" }} />

                            <View style={{ gap: 8 }}>
                              {p.features.map((f) => (
                                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                                  <View style={{ marginTop: 2 }}>
                                    <Icons name="check" size={13} color="#0890ff" strokeWidth={2.4} />
                                  </View>
                                  <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.65)" }}>
                                    {f}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        )
                      })}
                    </View>

                    {/* 一键导入本机模型配置（pi / OpenCode / Codex） */}
                    <View
                      style={{
                        marginTop: 12,
                        borderRadius: 18,
                        backgroundColor: "#fff",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.08)",
                        padding: 20,
                        gap: 12,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <Icons name="sparkles" size={18} color="#0890ff" />
                        <Text style={{ flex: 1, fontSize: 15, fontWeight: "600", color: "#050505" }}>
                          带上你自己的密钥（一键导入本机配置）
                        </Text>
                        {!bridgeOnline() && (
                          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
                            需连接本机 pally
                          </Text>
                        )}
                      </View>
                      <Text style={{ fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.55)" }}>
                        已经在用 pi、OpenCode 或 Codex？直接复用它们在本地配置的模型端点与密钥，密钥直入 macOS 钥匙串，一个字都不用重敲。
                      </Text>

                      {modelImports().length === 0 ? (
                        <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.4)" }}>
                          {bridgeOnline()
                            ? "未检测到已有的 CLI 模型配置，使用内置默认模型即可。"
                            : "启动本机 pally serve 后即可自动识别已有模型。"}
                        </Text>
                      ) : (
                        <View style={{ gap: 8 }}>
                          {modelImports().map((c) => (
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 12,
                                borderRadius: 12,
                                backgroundColor: "#F7F7F6",
                                paddingHorizontal: 14,
                                paddingVertical: 10,
                              }}
                            >
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "600" }}>
                                  {c.source} · {c.provider}
                                </Text>
                                <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                                  {c.model || "默认模型"} · {c.base_url}
                                </Text>
                              </View>
                              {c.has_key ? (
                                <StyledButton
                                  label={modelImportState().busy ? "导入中…" : "一键导入"}
                                  icon={modelImportState().busy ? "loader-circle" : "check"}
                                  variant={0}
                                  size="sm"
                                  onPress={() => applyModelImport(c.id)}
                                />
                              ) : (
                                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>无密钥</Text>
                              )}
                            </View>
                          ))}
                          {modelImportState().appliedId && (
                            <Text style={{ fontSize: 13, color: "#22A355" }}>
                              ✓ 模型与密钥已成功导入本机钥匙串，立即生效
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                  </>
                </If>

                {/* 自定义模式 */}
                <If when={customMode()}>
                  <View style={{ gap: 20 }}>
                    <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                      自定义助理名称与形象
                    </Text>

                    <View
                      style={{
                        borderRadius: 20,
                        backgroundColor: "#fff",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.08)",
                        padding: 24,
                        gap: 20,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
                        <Avatar look={lk()} size={64} />
                        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                          <Text style={{ fontSize: 16, fontWeight: "600" }}>预览助理形象</Text>
                          <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                            在对话、时间线和通知中将代表这位助理
                          </Text>
                        </View>
                      </View>

                      <View style={{ gap: 6 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                          助理名称
                        </Text>
                        <Input
                          value={name()}
                          onChange={name.set}
                          placeholder="例如：Alex"
                          style={{
                            height: 44,
                            borderRadius: 12,
                            backgroundColor: "#F7F7F6",
                            paddingHorizontal: 14,
                            fontSize: 15,
                            placeholderColor: "rgba(0,0,0,0.35)",
                          }}
                        />
                      </View>

                      <View style={{ gap: 6 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                          职能职责描述
                        </Text>
                        <Input
                          multiline
                          value={desc()}
                          onChange={desc.set}
                          placeholder="例如：工作日程与邮件管家 · 梳理待办并主动提醒"
                          style={{
                            height: 68,
                            paddingTop: 10,
                            paddingBottom: 10,
                            paddingHorizontal: 14,
                            borderRadius: 12,
                            backgroundColor: "#F7F7F6",
                            fontSize: 15,
                            lineHeight: 22,
                            placeholderColor: "rgba(0,0,0,0.35)",
                          }}
                        />
                      </View>

                      <View style={{ gap: 8 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                          形象主题色
                        </Text>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                          {COLORS.map((c) => (
                            <View
                              onPress={() => lk.update((l) => ({ ...l, color: c }))}
                              role="button"
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 999,
                                backgroundColor: c,
                                borderWidth: c === lk().color ? 2 : 0,
                                borderColor: "#050505",
                              }}
                            />
                          ))}
                          <CustomColorPicker
                            color={() => lk().color}
                            onChange={(c) => lk.update((l) => ({ ...l, color: c }))}
                            size={28}
                            activeShadow="0 0 0 2px #fff, 0 0 0 4px #050505"
                          />
                        </View>
                      </View>
                    </View>
                  </View>
                </If>
              </View>
            )}

            {/* ----------------- 第 4 步：查看新计划与就绪 ----------------- */}
            {step() === 3 && (
              <View style={{ gap: 24 }}>
                <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
                  查看您的新计划
                </Text>

                {/* SpaceXSI 标志性深色就绪大卡片 */}
                <View
                  style={{
                    borderRadius: 24,
                    backgroundColor: "#050505",
                    padding: 28,
                    gap: 20,
                    boxShadow: "0 12px 32px -8px rgba(0,0,0,0.25)",
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                      <Avatar look={lk()} size={52} />
                      <View>
                        <Text style={{ fontSize: 19, fontWeight: "600", color: "#fff" }}>
                          {bot().name}
                        </Text>
                        <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 2 }}>
                          终极 AI 桌面订阅 · 个人智能体
                        </Text>
                      </View>
                    </View>
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: "rgba(255,255,255,0.12)",
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "500", color: "#fff" }}>
                        免费 · 本地就绪
                      </Text>
                    </View>
                  </View>

                  <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(255,255,255,0.75)" }}>
                    {bot().desc}
                  </Text>

                  <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.12)" }} />

                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>已授权应用：</Text>
                      <View style={{ flexDirection: "row", gap: 6 }}>
                        {apps().slice(0, 5).map((a) => (
                          <AppTile app={a} size={22} />
                        ))}
                      </View>
                      <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.8)" }}>
                        等共 {apps().length} 项
                      </Text>
                    </View>
                    <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>
                      独立安全沙箱
                    </Text>
                  </View>
                </View>

                {/* 核心权益特性清单（SpaceXSI 风格 Bullet 清单） */}
                <View
                  style={{
                    borderRadius: 20,
                    backgroundColor: "#fff",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.08)",
                    padding: 24,
                    gap: 16,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        backgroundColor: "#F4F4F1",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Icons name="circle-check" size={16} color="#0890ff" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                        一个控制台畅享全部助理能力
                      </Text>
                      <Text style={{ fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.55)" }}>
                        将日常日程、邮件草稿与桌面杂活放手交出去，决定权始终留在您手中。
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        backgroundColor: "#F4F4F1",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Icons name="lock" size={16} color="#0890ff" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                        您的数据始终归您所有
                      </Text>
                      <Text style={{ fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.55)" }}>
                        所有对话、敏感历史与钥匙串凭证均保留在本地沙箱，绝不出这台机器。
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        backgroundColor: "#F4F4F1",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Icons name="shield" size={16} color="#0890ff" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                        任何重要副作用行动先经你批准
                      </Text>
                      <Text style={{ fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.55)" }}>
                        确定性的 Policy Engine，越权网络请求或文件修改必先提请授权。
                      </Text>
                    </View>
                  </View>
                </View>

                {/* 交互条款 Checkboxes */}
                <View
                  style={{
                    borderRadius: 20,
                    backgroundColor: "#fff",
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.08)",
                    padding: 24,
                    gap: 16,
                  }}
                >
                  <View
                    onPress={() => agreePrivacy.update((v) => !v)}
                    role="checkbox"
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                  >
                    <View
                      style={{
                        marginTop: 2,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        backgroundColor: agreePrivacy() ? "#050505" : "#fff",
                        borderWidth: agreePrivacy() ? 0 : 1.5,
                        borderColor: "rgba(0,0,0,0.25)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {agreePrivacy() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                    </View>
                    <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
                      我同意 Pally 本地隐私保护原则与使用条款，核心密码与敏感数据由系统钥匙串保管。
                    </Text>
                  </View>

                  <View
                    onPress={() => agreeTerms.update((v) => !v)}
                    role="checkbox"
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                  >
                    <View
                      style={{
                        marginTop: 2,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        backgroundColor: agreeTerms() ? "#050505" : "#fff",
                        borderWidth: agreeTerms() ? 0 : 1.5,
                        borderColor: "rgba(0,0,0,0.25)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {agreeTerms() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                    </View>
                    <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
                      我了解智能体由自备 API Key 或本地模型支持，第三方模型使用将由对应服务商计费。
                    </Text>
                  </View>

                  <View
                    onPress={() => agreeUpdates.update((v) => !v)}
                    role="checkbox"
                    style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
                  >
                    <View
                      style={{
                        marginTop: 2,
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        backgroundColor: agreeUpdates() ? "#050505" : "#fff",
                        borderWidth: agreeUpdates() ? 0 : 1.5,
                        borderColor: "rgba(0,0,0,0.25)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {agreeUpdates() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
                    </View>
                    <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
                      接收有关 Pally 新功能与智能体能力更新的本地桌面通知。
                    </Text>
                  </View>
                </View>

                {/* SpaceXSI 原版隐私声明段落复刻 */}
                <View
                  style={{
                    borderRadius: 16,
                    backgroundColor: "#F7F7F6",
                    padding: 16,
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.5)" }}>
                    Your privacy settings after unifying
                  </Text>
                  <Text style={{ fontSize: 12, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
                    Pally keeps honoring local-first (zero retention): no training and no storage of personal data in any third-party cloud. Keys are securely sealed in macOS Keychain. Zero data retention applies natively.
                  </Text>
                </View>
              </View>
            )}
          </ScrollShadow>
        </View>
      </View>

      {/* 邮件提供商弹窗 */}
      <MailProviderDialog
        open={() => mailModalOpen()}
        onClose={() => mailModalOpen.set(false)}
        currentProvider={() => selectedMailProvider()}
        onSelect={(prov) => {
          selectedMailProvider.set(prov)
          if (!apps().includes("mail")) {
            apps.update((list) => [...list, "mail"])
          }
        }}
      />
    </View>
  )
}
