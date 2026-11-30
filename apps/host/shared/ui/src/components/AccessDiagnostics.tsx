import { Clipboard, Text, View, platform, signal, type JSX } from "nsgo"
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
import { t } from "../i18n"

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
  return value ? new Date(value).toLocaleString() : t("diag.noRecord")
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
      errors.push(deviceResult.error || t("diag.devicesUnavail"))
    }
    const ruleData = ruleResult.data as PermissionRulesView | undefined
    if (ruleResult.ok && ruleData && Array.isArray(ruleData.rules)) {
      rules.set(ruleData.rules)
    } else {
      errors.push(ruleResult.error || t("diag.rulesUnavail"))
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
      notice.set(result.error || t("diag.revokeDeviceFailed"))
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
      notice.set(result.error || t("diag.revokeRuleFailed"))
      return
    }
    notice.set("")
    void refresh()
  }

  void refresh()

  return (
    <>
      <CardSection title={t("diag.connectedApps")} footer={t("diag.connectedAppsFooter")}>
        <Each of={connectedApps()} key={(app) => app}>
          {(app) => (
            <AccessRow
              icon={<AppTile app={app()} size={30} />}
              title={APPS[app()].name}
              subtitle={t("diag.authorized")}
              action={<StyledButton label={t("diag.revoke")} variant={2} size="sm" onPress={() => disconnecting.set(app())} />}
            />
          )}
        </Each>
        <If when={connectedApps().length === 0}>
          <AccessRow title={t("diag.noConnectedApps")} subtitle={t("diag.noConnectedAppsSub")} divider={false} />
        </If>
      </CardSection>

      <CardSection title={t("diag.pairedDevices")} footer={t("diag.pairedDevicesFooter")}>
        <If when={loading()}>
          <AccessRow title={t("diag.loadingDevices")} subtitle={t("diag.loadingDevicesSub")} divider={false} />
        </If>
        <Each of={activeDevices()} key={(device) => device.id}>
          {(device) => (
            <AccessRow
              title={device().name}
              subtitle={t("diag.lastActive", { time: timeLabel(device().last_seen) })}
              action={<StyledButton label={t("diag.revoke")} variant={2} size="sm" onPress={() => revokingDevice.set(device())} />}
            />
          )}
        </Each>
        <If when={!loading() && activeDevices().length === 0}>
          <AccessRow title={t("diag.noPairedDevices")} subtitle={t("diag.noPairedDevicesSub")} divider={false} />
        </If>
      </CardSection>

      <CardSection title={t("diag.sharingRules")} footer={t("diag.sharingRulesFooter")}>
        <If when={loading()}>
          <AccessRow title={t("diag.loadingRules")} subtitle={t("diag.loadingRulesSub")} divider={false} />
        </If>
        <Each of={activeRules()} key={(rule) => rule.id}>
          {(rule) => (
            <AccessRow
              title={t("diag.rulePeer", { peer: rule().peer })}
              subtitle={t("diag.ruleSub", { fields: rule().fields.join("、") || t("diag.none"), expires: timeLabel(rule().expires_at) })}
              action={<StyledButton label={t("diag.revoke")} variant={2} size="sm" onPress={() => revokingRule.set(rule())} />}
            />
          )}
        </Each>
        <If when={!loading() && activeRules().length === 0}>
          <AccessRow title={t("diag.noRules")} subtitle={t("diag.noRulesSub")} divider={false} />
        </If>
      </CardSection>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, lineHeight: 18, color: "#B42318" }}>{notice()}</Text>
      </If>

      <AlertDialog
        open={() => disconnecting() !== null}
        onOpenChange={(open) => { if (!open) disconnecting.set(null) }}
        heading={t("diag.revokeAppHeading")}
        body={t("diag.revokeAppBody")}
        cancel={t("common.cancel")}
        confirm={t("diag.revokeAppConfirm")}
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
        heading={t("diag.revokeDeviceHeading")}
        body={t("diag.revokeDeviceBody")}
        cancel={t("common.cancel")}
        confirm={t("diag.revokeDeviceConfirm")}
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
        heading={t("diag.revokeRuleHeading")}
        body={t("diag.revokeRuleBody")}
        cancel={t("common.cancel")}
        confirm={t("diag.revokeRuleConfirm")}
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
    case "ok": return t("diag.statusOk")
    case "warning": return t("diag.statusWarn")
    case "not_configured": return t("diag.statusNotCfg")
    case "unknown": return t("diag.statusUnknown")
    case "not_applicable": return t("diag.statusNA")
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
      <CardSection title={t("diag.oneClickTitle")} footer={t("diag.oneClickFooter")}>
        <AccessRow
          title={t("diag.runTitle")}
          subtitle={t("diag.runSub")}
          divider={false}
          action={<StyledButton label={running() ? t("diag.checking") : t("diag.startCheck")} variant={0} size="sm" disabled={() => running()} onPress={() => void run()} />}
        />
      </CardSection>

      <If when={result() !== null}>
        <CardSection title={t("diag.resultsTitle")}>
          <Each of={visibleChecks()} key={(check) => check.id}>
            {(check) => (
              <AccessRow
                title={`${check().label} · ${statusLabel(check().status)}`}
                subtitle={check().recovery ? `${check().summary}。${check().recovery}` : check().summary}
                action={
                  <If when={check().action !== undefined && (check().action !== "pair_device" || platform.os === "macos")}>
                    <StyledButton
                      label={check().action === "pair_device" ? t("diag.pairDevice") : check().status === "not_configured" ? t("diag.authConnect") : t("diag.reconnect")}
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
            <StyledButton label={copyState() === "done" ? t("msg.copied") : copyState() === "failed" ? t("diag.copyFailedRetry") : t("diag.copyReport")} variant={2} size="sm" onPress={() => {
              void Clipboard.writeText(reportText()).then(() => {
                copyState.set("done")
                setTimeout(() => copyState.set("idle"), 1800)
              }).catch(() => copyState.set("failed"))
            }} />
            <StyledButton label={t("diag.recheck")} variant={0} size="sm" disabled={() => running()} onPress={() => void run()} />
          </View>
        </CardSection>
      </If>
      <If when={copyState() === "done"}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>{t("diag.reportCopied")}</Text>
      </If>
    </>
  )
}
