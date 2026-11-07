// Onboarding —— 引导流程（SpaceXSI Accounts 架构复刻；各步内容拆在 onboarding/ 子目录）。
//
// 步骤设计（5 步）：
// 1. 你好！我是Pally（概览 + 登录方式 + 使用方式 1-2-3）
// 2. 连接你的应用
// 3. 选择套餐（Free / Go / Plus / Max）
// 4. 接入你的模型（一键导入本机 pi / OpenCode / Codex）
// 5. 创建您的助理（3D 翻转工牌 + 条款勾选与最终确认）

import { Text, View, effect, signal, LayoutAnimation, createAnimatedValue } from "nsh"
import { Input } from "nsh/base"
import type { AppId, Look } from "../data"
import { APPS, COLORS, TEMPLATES, INITIAL_CONNECTIONS } from "../data"
import {
  accountError,
  accountLogin,
  accountLoginCancel,
  accountLoginPending,
  accountLoginPrompt,
  accountLogout,
  accountReopenLogin,
  applyModelImport,
  bridgeOnline,
  liveAccount,
  modelImportState,
  bridgeReady,
  modelImports,
  requestModelImportScan,
} from "../bridge"
import { sleep, useIsDesktop } from "../lib"
import { StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import Avatar from "./Avatar"
import EntityPicker from "./EntityPicker"
import { CustomColorPicker } from "./CustomColorPicker"
import { Icons } from "../../../components/src/Icons"
import {
  DEFAULT_APPS,
  STEPS,
  type TierId,
  TIERS,
  DEFAULT_ASSISTANT,
} from "./onboarding/tiers"
import type { OnboardingResult } from "./onboarding/tiers"
export type { OnboardingResult } from "./onboarding/tiers"
import { PROVIDER_NAME, SIGN_IN_PROVIDERS, type SignInProviderId } from "./onboarding/badge-card"
import { StepL1, StepR1 } from "./onboarding/step1-welcome"
import { StepL2, StepR2 } from "./onboarding/step2-connect"
import { StepL3, StepR3 } from "./onboarding/step3-plan"
import { StepL4, StepR4 } from "./onboarding/step4-model"
import { StepL5, StepR5 } from "./onboarding/step5-assistant"

export default function Onboarding(props: {
  onFinish: (r: OnboardingResult) => void
}) {
  const desktop = useIsDesktop()
  const step = signal(0)
  const maxStep = signal(0)
  // 换步入场：两栏步骤内容共用一个值，每次换步从 0 弹回 1（淡入 + 轻微上浮）
  const enterAnim = createAnimatedValue(1)
  const enterOpacity = enterAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] })
  const enterRise = enterAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] })
  const apps = signal<AppId[]>(DEFAULT_APPS)
  // 付费档位需要登录：未登录默认 Free，登录后由用户自己选（不自动跳付费档）
  const selectedTierId = signal<TierId>("free")
  const billingInterval = signal<"monthly" | "yearly">("monthly")

  // 助理自定义：最后一步左栏的卡片（不再是 popover）

  // 登录（第 1 步）：账户状态来自 CLI `/v1/account/session`（Better Auth），
  // 模块只显示事实，不做任何登录判定。
  const signIn = signal<{ provider: SignInProviderId | null; email: string } | null>(null)
  const awaitingLogin = signal(false)
  const accountEmail = () => signIn()?.email ?? "未登录"
  const signInNote = () => {
    const s = signIn()
    if (!s) return ""
    return s.provider ? `已通过 ${PROVIDER_NAME[s.provider]} 登录` : `已登录：${s.email}`
  }
  const signInWith = (id: SignInProviderId) => {
    if (accountLoginPending()) return
    awaitingLogin.set(true)
    accountLogin(id)
  }
  const signOut = () => {
    accountLogout()
    signIn.set(null)
    awaitingLogin.set(false)
    maxStep.set(0)
    goStep(0)
  }

  // 登录完成（CLI 后台轮询到批准）→ 更新本地展示；只推进一次。
  effect(() => {
    const a = liveAccount()
    if (a?.authenticated && a.email) {
      const wasAwaiting = awaitingLogin()
      signIn.set({ provider: null, email: a.email })
      if (wasAwaiting) {
        awaitingLogin.set(false)
        goStep(1)
      }
    } else if (!a?.authenticated && signIn() !== null) {
      signIn.set(null)
    }
  })

  // 未登录只能停在 Free（登出 / 授权失效都会把付费档位收回）
  effect(() => {
    if (!signIn() && selectedTierId() !== "free") selectedTierId.set("free")
  })

  // 右栏视口高度（onLayout 实测）——第 1 步的「使用方式」整块在视口里垂直居中，
  // 不再贴顶留一大片空白（走实测像素，不用百分比：Scroll 内容层没有固定高）
  const paneH = signal(0)
  const panePadV = () => (desktop ? 40 : 24)

  // 接入模型：本机扫到的配置只选一份——apply 会把它设成当前使用的模型，多选没有意义
  const pickedImport = signal<string | null>(null)
  const pickedCandidate = () => modelImports().find((c) => c.id === pickedImport()) ?? null
  const importLabel = () => {
    if (modelImportState().busy) return "导入中…"
    const c = pickedCandidate()
    return c ? `导入 ${c.source} 的配置` : "选择一份配置导入"
  }
  // 导入成功后宿主会把该条从待选里摘掉，选中态随之失效
  effect(() => {
    const id = pickedImport()
    if (id && !modelImports().some((c) => c.id === id)) pickedImport.set(null)
  })

  // 助理属性：与订阅档解绑——套餐只决定额度与权益，助理是用户自己的那一个。
  const name = signal(DEFAULT_ASSISTANT.name)
  const desc = signal(DEFAULT_ASSISTANT.desc)
  const lk = signal<Look>(DEFAULT_ASSISTANT.look)

  // 最后一步交互条款勾选（SpaceXSI 经典 3 项）
  const agreeTerms = signal(true)
  const agreeThirdParty = signal(true)
  const agreeUpdates = signal(true)

  // 状态
  const finalizing = signal(false)

  // 自动扫描本机模型配置：**桥 ref 与在线状态都就绪**才发（见 `bridgeReady`）。
  effect(() => {
    if (bridgeReady() && bridgeOnline()) {
      void requestModelImportScan()
    }
  })

  const pickTier = (id: TierId) => {
    // 付费档必须先登录（账号归属与扣费都挂在账户上）：未登录时把人送回第 1 步登录
    if (id !== "free" && !signIn()) {
      goStep(0)
      return
    }
    selectedTierId.set(id)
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
    look: lk(),
  })

  /** 步进：先声明下一次提交的 frame 变化由宿主原生动画（进度药丸的宽度就靠它），
   *  步骤内容同时归零再弹回入场。 */
  const goStep = (n: number) => {
    enterAnim.set(0)
    void enterAnim.spring(1, { stiffness: 210, damping: 24 })
    LayoutAnimation.configureNext(LayoutAnimation.create(320, "spring"))
    const target = Math.max(0, Math.min(STEPS - 1, n))
    maxStep.update((m) => Math.max(m, target))
    step.set(target)
  }

  const handleNext = () => {
    if (step() < STEPS - 1) {
      goStep(step() + 1)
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

  const skip = () => props.onFinish({ apps: apps() })

  const currentTier = () => TIERS.find((t) => t.id === selectedTierId()) ?? TIERS[0]

  const primaryLabel = () => {
    const s = step()
    if (s === 0) return signIn() ? "开始" : "跳过登录，继续"
    if (s === 1) return apps().length ? `使用 ${apps().length} 个账户继续` : "跳过，不连应用"
    if (s === 2) return `继续使用 ${currentTier().title}`
    if (s === 3) return modelImportState().appliedId ? "完成导入，继续" : "继续"
    return finalizing() ? "正在启动…" : "开始使用"
  }

  const canProceed = () => {
    if (step() === 0) return agreeTerms() && agreeThirdParty()
    return true
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* 顶部全局导航栏（SpaceXSI 经典：左「返回」、中「第 X 步，共 5 步」、右「跳过」）
          桌面端左侧预留 96pt 留白，返回按钮与 macOS 原生红绿灯（x≈70）之间留出呼吸距离 */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: desktop ? 56 : 50,
          backgroundColor: "#fff",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: desktop ? 96 : 16,
          paddingRight: desktop ? 24 : 16,
          position: "relative",
          zIndex: 20,
        }}
      >
        {/* 左侧：返回按钮（避开红绿灯区域，第 1 步隐藏但保留占位） */}
        <View style={{ width: 88, alignItems: "flex-start", zIndex: 2 }}>
          <If when={step() > 0}>
            <StyledButton
              label="返回"
              icon="chevron-left"
              variant={3}
              size="sm"
              onPress={() => goStep(step() - 1)}
            />
          </If>
        </View>

        {/* 中间：进度药丸 + 圆点（视觉居中：与右侧内容大画幅对齐，非全窗口绝对居中） */}
        <View
          style={{
            position: "absolute",
            left: desktop ? 400 : 0,
            right: 0,
            top: 0,
            bottom: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              position: "relative",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              height: 24,
            }}
          >
            {/* 蓝色药丸：宽度 = 已到达的最后一个点，步进时宿主原生 spring 增长 */}
            <View
              style={{
                position: "absolute",
                left: 1,
                top: 6,
                height: 12,
                width: step() * 18 + 12,
                borderRadius: 999,
                backgroundColor: "#0890ff",
                pointerEvents: "none",
              }}
            />
            {Array.from({ length: STEPS }).map((_, i) => {
              const canGo = () => i <= Math.max(step(), maxStep())
              return (
                <View
                  onPress={() => {
                    if (canGo()) goStep(i)
                  }}
                  role="button"
                  accessibilityLabel={`第 ${i + 1} 步`}
                  style={{
                    width: 14,
                    height: 24,
                    alignItems: "center",
                    justifyContent: "center",
                    // 当前步的点常驻放大，换步时随 transform 过渡弹到新位置
                    transform: [{ scale: i === step() ? 1.3 : 1 }],
                    transitionProperty: "transform",
                    transitionDuration: 180,
                    transitionTimingFunction: "ease",
                  }}
                  hoverStyle={canGo() ? { transform: [{ scale: 1.35 }] } : {}}
                  activeStyle={canGo() ? { transform: [{ scale: 0.9 }] } : {}}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: i <= step() ? "#fff" : "#d4d4d4",
                      transitionProperty: "backgroundColor",
                      transitionDuration: 200,
                    }}
                  />
                </View>
              )
            })}
          </View>
        </View>

        {/* 右侧：跳过按钮（到「接入你的模型」那一步就不再给——继续本身就是「不导入，用内置默认模型」） */}
        <View style={{ width: 88, alignItems: "flex-end", zIndex: 2 }}>
          <If when={step() < 3}>
            <StyledButton label="跳过" variant={4} size="sm" onPress={skip} />
          </If>
        </View>
      </View>

      {/* 主体工作区：桌面端 400px 左侧固定信息栏 + 右侧大画幅交互区 */}
      <View style={{ flex: 1, flexDirection: desktop ? "row" : "column", minHeight: 0 }}>
        {/* ===================== 左侧固定信息操作栏 ===================== */}
        <View
          style={{
            width: desktop ? 400 : "100%",
            flexShrink: 0,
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
          {/* 上半段：标题与阶段信息（换步入场动画） */}
          <View style={{ flex: 1, gap: 12, opacity: enterOpacity, transform: [{ translateY: enterRise }] }}>
{step() === 0 && (
              <StepL1
                accountEmail={() => accountEmail()}
                desktop={desktop}
                signIn={signIn}
                signInWith={signInWith}
                pending={() => accountLoginPending()}
                error={() => accountError()}
                prompt={() => accountLoginPrompt()}
                onReopen={accountReopenLogin}
                onCancel={accountLoginCancel}
              />
            )}

{step() === 1 && (
              <StepL2 accountEmail={() => accountEmail()} apps={() => apps()} desktop={desktop} signIn={signIn} signInNote={() => signInNote()} signOut={signOut} />
            )}

{step() === 2 && (
              <StepL3 billingInterval={billingInterval} currentTier={() => currentTier()} desktop={desktop} lk={lk} name={name} />
            )}

{step() === 3 && (
              <StepL4 desktop={desktop} />
            )}

{step() === 4 && (
              <StepL5 desc={desc} desktop={desktop} lk={lk} name={name} />
            )}
          </View>

          {/* 下半段：自定义助理卡片 + 主操作按钮 + 免责条款（SpaceXSI 标志性底栏） */}
          <View style={{ marginTop: 24, gap: 12 }}>
            {/* 最后一步：助理自定义卡片就摊在「开始使用」上方，不走浮层 */}
            <If when={step() === STEPS - 1}>
              <View
                style={{
                  padding: 14,
                  borderRadius: 16,
                  backgroundColor: "#F7F7F6",
                  borderWidth: 1,
                  borderColor: "rgba(0,0,0,0.05)",
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Avatar look={lk()} size={34} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: "#050505" }}>
                      {name().trim() || "未命名助理"}
                    </Text>
                    <Text style={{ numberOfLines: 1, fontSize: 12, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
                      {desc().trim() || "还没有写职能职责"}
                    </Text>
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>助理名称</Text>
                  <Input
                    value={name()}
                    onChange={({ value }: { value: string }) => name.set(value)}
                    placeholder="例如：Alex"
                    style={{
                      height: 36,
                      borderRadius: 10,
                      backgroundColor: "#fff",
                      paddingHorizontal: 12,
                      fontSize: 14,
                      placeholderColor: "rgba(0,0,0,0.35)",
                    }}
                  />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>职能职责</Text>
                  <Input
                    multiline
                    value={desc()}
                    onChange={({ value }: { value: string }) => desc.set(value)}
                    placeholder="例如：日程与邮件管家 · 梳理待办并主动提醒"
                    style={{
                      height: 58,
                      paddingTop: 8,
                      paddingBottom: 8,
                      paddingHorizontal: 12,
                      borderRadius: 10,
                      backgroundColor: "#fff",
                      fontSize: 14,
                      lineHeight: 20,
                      placeholderColor: "rgba(0,0,0,0.35)",
                    }}
                  />
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>形象</Text>
                  <EntityPicker
                    entity={() => lk().entity}
                    accent={() => lk().color}
                    onChange={(next) => lk.update((l) => ({ ...l, entity: next }))}
                    size={38}
                  />
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>氛围色</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    {COLORS.map((c) => (
                      <View
                        onPress={() => lk.update((l) => ({ ...l, color: c }))}
                        role="button"
                        accessibilityLabel={`颜色 ${c}`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          backgroundColor: c,
                          borderWidth: c === lk().color ? 2 : 0,
                          borderColor: "#050505",
                          ...MOTION_FEEDBACK,
                        }}
                        hoverStyle={{ transform: [{ scale: 1.04 }] }}
                        activeStyle={{ transform: [{ scale: 0.92 }] }}
                        focusStyle={{ boxShadow: FOCUS_RING }}
                      />
                    ))}
                    <CustomColorPicker
                      color={() => lk().color}
                      onChange={(c) => lk.update((l) => ({ ...l, color: c }))}
                      size={22}
                      activeShadow="0 0 0 2px #fff, 0 0 0 4px #050505"
                    />
                  </View>
                </View>
              </View>
            </If>

            <StyledButton
              label={primaryLabel()}
              variant={0}
              size="lg"
              stretch
              disabled={() => !canProceed()}
              onPress={handleNext}
            />

            <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.45)" }}>
              {step() === 0 &&
                "继续即表示您允许 Pally 将您的信息与本地安全沙箱共享，用于识别您的账户。"}
              {step() === 1 &&
                "为了设置和管理统一计划，智能体在本地安全沙箱中处理必要信息。无需单独设置。账户关联是永久性的，结账后关联的账户无法取消关联或替换。"}
              {step() === 2 &&
                "显示的价格不包含适用的税费。第三方模型使用量按实际调用由提供商单独计费。新的月度和年度订阅将在您取消之前自动续订，可随时在订阅平台管理。"}
              {step() === 3 &&
                "从本机配置导入的密钥只写入 macOS 钥匙串，不落日志、不上传；不导入则使用内置默认模型，随时可在设置里替换。"}
              {step() === 4 &&
                "点「开始使用」即完成订阅并为这份订阅创建好你的助理。你的数据始终归你所有；任何向外部产生副作用的操作都会先请你授权。"}
            </Text>
          </View>
        </View>

        {/* ===================== 右侧大画幅交互区 ===================== */}
        <View
          style={{
            flex: 1,
            minWidth: 0,
            backgroundColor: "#FAF9F6",
            borderTopLeftRadius: desktop ? 18 : 0,
            overflow: "hidden",
          }}
          onLayout={({ bounds }) => paneH.set(bounds.size.height)}
        >
          {/* 1px 描边：`borderTopWidth` / `borderLeftWidth` 只画直线、圆角处那道弧是空的（人工报「圆角这块边框没显示」），
              所以改成 inset 描边环；环往右/下各外扑 2pt，被父级 overflow 裁掉，视觉上只剩顶边、左边与左上弧 */}
          <If when={desktop}>
            <View
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                right: -2,
                bottom: -2,
                borderTopLeftRadius: 18,
                boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.06)",
                pointerEvents: "none",
              }}
            />
          </If>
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
            {/* 换步入场动画（与左栏共用 enterAnim） */}
            <View style={{ opacity: enterOpacity, transform: [{ translateY: enterRise }] }}>
            {/* ----------------- 第 1 步：使用方式 1-2-3 ----------------- */}
{step() === 0 && (
              <StepR1 agreeTerms={agreeTerms} agreeThirdParty={agreeThirdParty} agreeUpdates={agreeUpdates} name={name} paneH={paneH} panePadV={panePadV} />
            )}

            {/* ----------------- 第 2 步：连接你的应用 ----------------- */}
{step() === 1 && (
              <StepR2 accountEmail={() => accountEmail()} apps={() => apps()} name={name} toggleApp={toggleApp} />
            )}

            {/* ----------------- 第 3 步：选择套餐 ----------------- */}
{step() === 2 && (
              <StepR3 billingInterval={billingInterval} desktop={desktop} name={name} pickTier={pickTier} selectedTierId={selectedTierId} signedIn={() => signIn() !== null} />
            )}

            {/* ----------------- 第 4 步：接入你的模型（导入本机 Agent 配置） ----------------- */}
{step() === 3 && (
              <StepR4 importLabel={importLabel} name={name} pickedCandidate={pickedCandidate} pickedImport={pickedImport} />
            )}

            {/* ----------------- 第 5 步：创建您的助理与 3D 翻转工牌 ----------------- */}
{step() === 4 && (
              <StepR5 accountEmail={() => accountEmail()} apps={() => apps()} bot={bot} currentTier={() => currentTier()} desktop={desktop} />
            )}
            </View>
          </ScrollShadow>
        </View>
      </View>
    </View>
  )
}
