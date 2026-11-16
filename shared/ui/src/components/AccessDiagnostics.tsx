import { Clipboard, Text, View, platform, signal, type JSX } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { Card as KitCard } from "../../../components/src/kit/kit-display"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { APPS, connectorApps, type AppId } from "../data"
import {
  bridgeCommand,
  bridgeReady,
  connectConnectorViaBrowser,
  settingsCall,
  type DiagnosticCheckView,
  type DiagnosticsView,
  type PermissionDeviceView,
  type PermissionRuleView,
  type PermissionRulesView,
} from "../bridge"
import { AppTile } from "./Avatar"
import type { SettingsProps } from "./Settings"

function CardSection(props: { title: string; footer?: string; children: JSX.Element | JSX.Element[] }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ paddingHorizontal: 4, fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.48)" }}>
        {props.title}
      </Text>
      <KitCard padding={0} gap={0} style={{ alignSelf: "stretch", overflow: "hidden" }}>
        {props.children}
      </KitCard>
      {props.footer && (
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
          {props.footer}
        </Text>
      )}
    </View>
  )
}

function AccessRow(props: {
  title: string
  subtitle: string
  icon?: JSX.Element
  action?: JSX.Element
  divider?: boolean
}) {
  return (
    <View style={{ borderTopWidth: props.divider === false ? 0 : 1, borderTopColor: "rgba(0,0,0,0.06)" }}>
      <View style={{ minHeight: 58, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
        {props.icon}
        <View style={{ minWidth: 0, flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 14.5, fontWeight: "500", numberOfLines: 1 }}>{props.title}</Text>
          <Text style={{ fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.52)", numberOfLines: 2 }}>{props.subtitle}</Text>
        </View>
        {props.action}
      </View>
    </View>
  )
}

const requestMeta = (intent: string, sequence: number) => ({
  schema_version: 2,
  idempotency_key: `permissions-${intent}-${Date.now()}-${sequence}`,
  client: platform.os === "ios" ? "ios" : "desktop",
})

function timeLabel(value: number | null | undefined): string {
  return value ? new Date(value).toLocaleString() : "暂无记录"
}

export function PermissionsCenter(props: SettingsProps) {
  const devices = signal<PermissionDeviceView[]>([])
  const rules = signal<PermissionRuleView[]>([])
  const loading = signal(true)
  const notice = signal("")
  const disconnecting = signal<AppId | null>(null)
  const revokingDevice = signal<PermissionDeviceView | null>(null)
  const revokingRule = signal<PermissionRuleView | null>(null)
  let mutationSequence = 0

  const refresh = async () => {
    loading.set(true)
    const [deviceResult, ruleResult] = await Promise.all([
      settingsCall("permissions.devices"),
      settingsCall("permissions.rules"),
    ])
    const errors: string[] = []
    if (deviceResult.ok && Array.isArray(deviceResult.data)) {
      devices.set(deviceResult.data as PermissionDeviceView[])
    } else {
      errors.push(deviceResult.error || "设备列表暂不可用")
    }
    const ruleData = ruleResult.data as PermissionRulesView | undefined
    if (ruleResult.ok && ruleData && Array.isArray(ruleData.rules)) {
      rules.set(ruleData.rules)
    } else {
      errors.push(ruleResult.error || "共享规则暂不可用")
    }
    notice.set(errors.join("；"))
    loading.set(false)
  }

  const activeDevices = () => devices().filter((device) => device.revoked_at === null)
  const activeRules = () => rules().filter((rule) => rule.revoked_at === null && rule.expires_at > Date.now())
  const connectedApps = () => connectorApps(platform.os).filter((app) => props.connections()[app])

  const revokeDevice = async (device: PermissionDeviceView) => {
    mutationSequence += 1
    const result = await settingsCall("permissions.device.revoke", {
      ...requestMeta("device", mutationSequence),
      device_id: device.id,
    })
    revokingDevice.set(null)
    if (!result.ok) {
      notice.set(result.error || "撤销设备授权失败")
      return
    }
    notice.set("")
    void refresh()
  }

  const revokeRule = async (rule: PermissionRuleView) => {
    mutationSequence += 1
    const result = await settingsCall("permissions.rule.revoke", {
      ...requestMeta("rule", mutationSequence),
      id: rule.id,
    })
    revokingRule.set(null)
    if (!result.ok) {
      notice.set(result.error || "撤销共享规则失败")
      return
    }
    notice.set("")
    void refresh()
  }

  void refresh()

  return (
    <>
      <CardSection title="已连接应用" footer="只列出当前真实连接的应用；断开后，助理将无法继续通过该连接器读取数据。">
        <Each of={connectedApps()} key={(app) => app}>
          {(app) => (
            <AccessRow
              icon={<AppTile app={app()} size={30} />}
              title={APPS[app()].name}
              subtitle="当前已授权"
              action={<StyledButton label="撤销" variant={2} size="sm" onPress={() => disconnecting.set(app())} />}
            />
          )}
        </Each>
        <If when={connectedApps().length === 0}>
          <AccessRow title="没有已连接应用" subtitle="连接器设置中完成授权后，会显示在这里。" divider={false} />
        </If>
      </CardSection>

      <CardSection title="已配对设备" footer="撤销会立即阻止该设备后续请求；它需要重新配对才能再次连接。">
        <If when={loading()}>
          <AccessRow title="读取设备列表…" subtitle="正在读取本机已保存的配对状态。" divider={false} />
        </If>
        <Each of={activeDevices()} key={(device) => device.id}>
          {(device) => (
            <AccessRow
              title={device().name}
              subtitle={`最近活动：${timeLabel(device().last_seen)}`}
              action={<StyledButton label="撤销" variant={2} size="sm" onPress={() => revokingDevice.set(device())} />}
            />
          )}
        </Each>
        <If when={!loading() && activeDevices().length === 0}>
          <AccessRow title="没有已配对设备" subtitle="尚无可撤销的设备授权。" divider={false} />
        </If>
      </CardSection>

      <CardSection title="Bot 持续共享规则" footer="仅显示未撤销且未过期的已存规则。撤销会阻止后续共享，但不能远程删除对方已经合法接收的数据。">
        <If when={loading()}>
          <AccessRow title="读取共享规则…" subtitle="正在读取本机持久化规则。" divider={false} />
        </If>
        <Each of={activeRules()} key={(rule) => rule.id}>
          {(rule) => (
            <AccessRow
              title={`接收方 ${rule().peer}`}
              subtitle={`字段：${rule().fields.join("、") || "无"} · 到期：${timeLabel(rule().expires_at)}`}
              action={<StyledButton label="撤销" variant={2} size="sm" onPress={() => revokingRule.set(rule())} />}
            />
          )}
        </Each>
        <If when={!loading() && activeRules().length === 0}>
          <AccessRow title="没有有效的共享规则" subtitle="当前无未撤销且未过期的 Bot 共享规则。" divider={false} />
        </If>
      </CardSection>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, lineHeight: 18, color: "#B42318" }}>{notice()}</Text>
      </If>

      <AlertDialog
        open={() => disconnecting() !== null}
        onOpenChange={(open) => { if (!open) disconnecting.set(null) }}
        heading="撤销这个应用的连接？"
        body="断开后，Pally 助理将无法再通过该连接器读取数据；之后可以从连接器设置重新授权。"
        cancel="取消"
        confirm="撤销连接"
        confirmVariant={5}
        status="danger"
        onConfirm={() => {
          const app = disconnecting()
          if (app) props.setConnection(app, false)
          disconnecting.set(null)
        }}
      />
      <AlertDialog
        open={() => revokingDevice() !== null}
        onOpenChange={(open) => { if (!open) revokingDevice.set(null) }}
        heading="撤销这个设备的配对？"
        body="该设备后续请求会立即失效；若要再次使用，需要重新配对。"
        cancel="取消"
        confirm="撤销设备"
        confirmVariant={5}
        status="danger"
        onConfirm={() => {
          const device = revokingDevice()
          if (device) void revokeDevice(device)
        }}
      />
      <AlertDialog
        open={() => revokingRule() !== null}
        onOpenChange={(open) => { if (!open) revokingRule.set(null) }}
        heading="撤销这个 Bot 共享规则？"
        body="撤销后它不再授权后续共享；对方已经合法接收的数据无法远程删除。"
        cancel="取消"
        confirm="撤销规则"
        confirmVariant={5}
        status="danger"
        onConfirm={() => {
          const rule = revokingRule()
          if (rule) void revokeRule(rule)
        }}
      />
    </>
  )
}

function statusLabel(status: DiagnosticCheckView["status"]): string {
  switch (status) {
    case "ok": return "正常"
    case "warning": return "需处理"
    case "not_configured": return "未配置"
    case "unknown": return "未知"
    case "not_applicable": return "不适用"
  }
}

export function DiagnosticsSection(props: SettingsProps) {
  const result = signal<DiagnosticsView | null>(null)
  const running = signal(false)
  const copyState = signal<"idle" | "done" | "failed">("idle")

  const visibleChecks = () => {
    const report = result()
    if (!report) return []
    const checks = [...report.checks]
    if (platform.os === "ios") {
      const connected = props.connections().health
      checks.push({
        id: "connector:health",
        label: "Apple 健康",
        status: connected ? "ok" : "not_configured",
        summary: connected ? "HealthKit 当前已授权" : "HealthKit 尚未连接",
        recovery: connected ? undefined : "需要健康数据时，可在连接器设置中完成系统授权。",
        action: connected ? undefined : "connect_connector",
        resource_id: "health",
      })
    }
    // 位置（ADR-0043）：两端壳都读系统定位，开关在连接器设置里。
    const locationOn = props.connections().location
    checks.push({
      id: "connector:location",
      label: "位置",
      status: locationOn ? "ok" : "not_configured",
      summary: locationOn ? "定位已开启（助理问了才取一次）" : "定位尚未开启",
      recovery: locationOn
        ? undefined
        : "助理需要位置时，可在连接器设置里开启「位置」并完成系统授权。",
      action: locationOn ? undefined : "connect_connector",
      resource_id: "location",
    })
    return checks
  }

  const run = async () => {
    if (!bridgeReady()) {
      result.set({
        generated_at: Date.now(),
        checks: [{
          id: "local_service",
          label: "本机服务",
          status: "warning",
          summary: "本机 Pally 服务未连接，无法开始诊断",
          recovery: "启动本机服务后再运行诊断。",
        }],
      })
      return
    }
    running.set(true)
    copyState.set("idle")
    const response = await settingsCall("diagnostics.run")
    running.set(false)
    if (response.ok) {
      const data = response.data as DiagnosticsView | undefined
      if (data && Array.isArray(data.checks)) {
        result.set(data)
        return
      }
    }
    result.set({
      generated_at: Date.now(),
      checks: [{
        id: "local_service",
        label: "本机服务",
        status: "warning",
        summary: "诊断接口未能返回结果",
        recovery: "确认本机服务已启动，并更新到支持诊断的版本后重试。",
      }],
    })
  }

  const reportText = () => {
    const data = result()
    if (!data) return ""
    const lines = [
      "Pally 诊断报告",
      `生成时间：${new Date(data.generated_at).toISOString()}`,
      ...visibleChecks().map((check) => {
        const recovery = check.recovery ? `；建议：${check.recovery}` : ""
        return `${check.label}：${statusLabel(check.status)} — ${check.summary}${recovery}`
      }),
    ]
    return lines.join("\n")
  }

  const repair = (check: DiagnosticCheckView) => {
    if (check.action === "pair_device") {
      if (platform.os === "macos") bridgeCommand("openDevicePairing")
      return
    }
    if (check.action !== "connect_connector" || !check.resource_id) return
    const id = check.resource_id
    if (id === "gmail" || id === "outlook") connectConnectorViaBrowser(id)
    else if (connectorApps(platform.os).includes(id as AppId)) props.setConnection(id as AppId, true)
    else if (id === "health" && platform.os === "ios") props.setConnection("health", true)
  }

  return (
    <>
      <CardSection title="一键诊断" footer="检查本机服务、Relay、已配对设备、连接器授权和桌面系统权限。连接器检查会尝试一次轻量读取；报告不包含密钥、账号详情或消息正文。">
        <AccessRow
          title="运行 Pally 诊断"
          subtitle="按需读取当前状态，并给出可执行的安全恢复建议。"
          divider={false}
          action={<StyledButton label={running() ? "检查中…" : "开始检查"} variant={0} size="sm" disabled={() => running()} onPress={() => void run()} />}
        />
      </CardSection>

      <If when={result() !== null}>
        <CardSection title="检查结果">
          <Each of={visibleChecks()} key={(check) => check.id}>
            {(check) => (
              <AccessRow
                title={`${check().label} · ${statusLabel(check().status)}`}
                subtitle={check().recovery ? `${check().summary}。${check().recovery}` : check().summary}
                action={
                  <If when={check().action !== undefined && (check().action !== "pair_device" || platform.os === "macos")}>
                    <StyledButton
                      label={check().action === "pair_device" ? "配对设备" : check().status === "not_configured" ? "授权连接" : "重新连接"}
                      variant={2}
                      size="sm"
                      onPress={() => repair(check())}
                    />
                  </If>
                }
              />
            )}
          </Each>
          <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end", padding: 12, borderTopWidth: 1, borderTopColor: "rgba(0,0,0,0.06)" }}>
            <StyledButton label={copyState() === "done" ? "已复制" : copyState() === "failed" ? "复制失败，重试" : "复制脱敏报告"} variant={2} size="sm" onPress={() => {
              void Clipboard.writeText(reportText()).then(() => {
                copyState.set("done")
                setTimeout(() => copyState.set("idle"), 1800)
              }).catch(() => copyState.set("failed"))
            }} />
            <StyledButton label="重新检查" variant={0} size="sm" disabled={() => running()} onPress={() => void run()} />
          </View>
        </CardSection>
      </If>
      <If when={copyState() === "done"}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>诊断报告已复制。</Text>
      </If>
    </>
  )
}
