// im-providers.ts —— IM 通道（飞书 / 钉钉 / 微信）的共享数据层。
//
// 绑定模型（2026-11-15 人工指示）：通讯页连接后绑定到**当前选中的助理**
// （`im.bind { provider, bot_id }`，CLI 落 im.json 的 bindings 表）；绑定后
// 该通道的入站消息由助理自动回复（CLI 侧走同一条聊天管线），面板里只剩
// 查看 / 手动补发。灵动岛与侧栏的 IM 徽标从这里读：`imProvidersForBot`。
// 凭据不经过这里（只进 CLI 的 Keychain）；`im.status` 经宿主桥原样透传，
// `bot_id` 是 CLI 的加法字段。

import { signal } from "nsgo";
import { settingsCall } from "./bridge";

export type ImProviderId = "feishu" | "lark" | "dingtalk" | "wechat" | "telegram" | "slack";

/** IM 连接状态（`GET /v1/im/status` 的 `data`；无 secret）。 */
export interface ImAccount {
  app_id: string;
  /** 飞书 / Lark 域名：feishu.cn 大陆 / larksuite 国际。其余为 null。 */
  domain?: "feishu" | "lark" | null;
  added_at: number;
}

/** 单 provider 连接状态（status.providers 数组元素）。 */
export interface ImProviderStatus {
  provider: ImProviderId;
  connected: boolean;
  account?: ImAccount | null;
  /** 绑定的助理 id（CLI 契约加法）；null = 未绑定（面板手动模式）。 */
  bot_id?: string | null;
}

export interface ImStatus {
  /** legacy 飞书口径（老字段保留）；完整清单看 providers。 */
  provider: string;
  connected: boolean;
  account?: ImAccount | null;
  providers?: ImProviderStatus[];
}

/** 各 provider 的界面文案与凭据口径；连接逻辑共用一套。 */
export const IM_PROVIDERS: Record<
  ImProviderId,
  {
    label: string;
    /** 品牌主色（真实 SVG 图标由 appIcon(provider) 提供，此处用于占位兜底与高亮）。 */
    brand: string;
    glyph: string;
    /** 未连接时卡片上的副标题。 */
    subtitle: string;
    /** 微信只有扫码一条路（bot_token 必须由 iLink 登录换取）。 */
    manual: boolean;
    /** 是否支持扫码一键创建：Telegram / Slack 只能手填 token。 */
    supportsScan: boolean;
    /** 主凭据字段的界面名（缺省「App Secret」；Telegram / Slack 是 token）。 */
    secretLabel: string;
    /** 第二凭据字段（Slack 的 xapp- app-level token）；缺省 = 只有一枚凭据。 */
    secret2Label?: string;
    /** 机器人身份由 CLI 自动解析回填（getMe / auth.test）→ 表单不出现 id 字段。 */
    idAuto: boolean;
    scanCta: string;
    scanTitle: string;
    scanHint: string;
    manualHint: string;
    idLabel: string;
    idPlaceholder: string;
    listFetch: string;
    listEmpty: string;
    threadFetch: string;
    threadEmpty: string;
  }
> = {
  feishu: {
    label: "飞书",
    brand: "#3370FF",
    glyph: "飞",
    subtitle: "国内版飞书，扫码或手填凭据接入机器人",
    manual: true,
    supportsScan: true,
    secretLabel: "App Secret",
    idAuto: false,
    scanCta: "扫码连接飞书",
    scanTitle: "扫码连接飞书",
    scanHint: "用手机飞书扫码，在飞书里确认创建机器人应用；完成后这里会自动进入已连接。",
    manualHint:
      "手动路径：在飞书开放平台（open.feishu.cn）创建企业自建应用，启用机器人，并开通消息与会话权限。",
    idLabel: "App ID",
    idPlaceholder: "cli_xxxxxxxxxxxxxxxx",
    listFetch: "从飞书拉取机器人所在的会话。",
    listEmpty: "把机器人拉进一个群，或在飞书里给它发消息，然后点刷新。",
    threadFetch: "从飞书拉取这个会话的历史消息。",
    threadEmpty: "在飞书里发一条消息，或从这里发送第一条。",
  },
  lark: {
    label: "Lark（国际版）",
    brand: "#00B8D9",
    glyph: "L",
    subtitle: "飞书国际版，扫码或手填凭据接入机器人",
    manual: true,
    supportsScan: true,
    secretLabel: "App Secret",
    idAuto: false,
    scanCta: "扫码连接 Lark",
    scanTitle: "扫码连接 Lark（国际版）",
    scanHint: "用手机 Lark 扫码，在 Lark 里确认创建机器人应用；完成后这里会自动进入已连接。",
    manualHint:
      "手动路径：在 Lark 开放平台（open.larksuite.com）创建企业自建应用，启用机器人，并开通消息与会话权限。",
    idLabel: "App ID",
    idPlaceholder: "cli_xxxxxxxxxxxxxxxx",
    listFetch: "从 Lark 拉取机器人所在的会话。",
    listEmpty: "把机器人拉进一个群，或在 Lark 里给它发消息，然后点刷新。",
    threadFetch: "从 Lark 拉取这个会话的历史消息。",
    threadEmpty: "在 Lark 里发一条消息，或从这里发送第一条。",
  },
  dingtalk: {
    label: "钉钉",
    brand: "#1E6FFF",
    glyph: "钉",
    subtitle: "扫码 / 手填凭据，单聊与群聊 @机器人",
    manual: true,
    supportsScan: true,
    secretLabel: "App Secret",
    idAuto: false,
    scanCta: "扫码创建钉钉应用",
    scanTitle: "扫码连接钉钉",
    // 钉钉侧限制：授权页模板钉在其服务端注册的 source（现仅 openClaw），
    // 扫出的页面挂 openClaw 品牌；功能不受影响。
    scanHint:
      "用手机钉钉扫码并确认，会自动创建机器人应用。授权页可能显示 openClaw 品牌（钉钉侧限制，不影响功能）。",
    manualHint:
      "手动路径：在钉钉开放平台创建企业内部应用并启用机器人，拿 AppKey / App Secret（robotCode 与 AppKey 同值）。",
    idLabel: "AppKey",
    idPlaceholder: "dingxxxxxxxxxxxxxxxx",
    listFetch: "会话来自机器人已收到的消息（钉钉无列表 API），重启后清空。",
    listEmpty: "还没有会话：在钉钉里给机器人发一条消息（群里需 @机器人），会话会自动出现在这里。",
    threadFetch: "读取这个会话已收到的消息。",
    threadEmpty: "在钉钉里发一条消息，或从这里发送第一条。",
  },
  wechat: {
    label: "微信",
    brand: "#07C160",
    glyph: "微",
    subtitle: "扫码接入个人微信（微信 ClawBot 官方插件通道）",
    manual: false,
    supportsScan: true,
    secretLabel: "App Secret",
    idAuto: false,
    scanCta: "扫码连接微信",
    scanTitle: "扫码连接微信",
    scanHint:
      "用手机微信扫码并确认，把 Pally 接入个人微信（微信 ClawBot 官方插件通道）。完成后微信里会出现「微信 ClawBot」联系人；仅支持和它单聊。",
    manualHint: "",
    idLabel: "",
    idPlaceholder: "",
    listFetch: "会话来自已收到的微信消息（仅私信），重启后恢复最近的会话。",
    listEmpty: "在微信里给「微信 ClawBot」发一条消息，会话会出现在这里。",
    threadFetch: "读取这个会话已收到的消息。",
    threadEmpty: "在微信里发一条消息，或从这里发送第一条。",
  },
  telegram: {
    label: "Telegram",
    brand: "#229ED9",
    glyph: "T",
    subtitle: "填 Bot Token（@BotFather 签发），私聊直接回，群里 @机器人 才回",
    manual: true,
    supportsScan: false,
    secretLabel: "Bot Token",
    idAuto: true,
    scanCta: "",
    scanTitle: "",
    scanHint: "",
    manualHint: "在 Telegram 找 @BotFather 发 /newbot 拿 Bot Token，粘贴到这里；机器人 @username 自动解析。",
    idLabel: "",
    idPlaceholder: "",
    listFetch: "会话来自已收到的消息（Bot API 无列表），重启后恢复最近的会话。",
    listEmpty: "在 Telegram 里给你的 bot 发一条消息，会话会出现在这里。",
    threadFetch: "读取这个会话已收到的消息。",
    threadEmpty: "在 Telegram 里发一条消息，或从这里发送第一条。",
  },
  slack: {
    label: "Slack",
    brand: "#611f69",
    glyph: "S",
    subtitle: "填 Bot Token (xoxb-) + App-Level Token (xapp-)，DM 直接回，频道 @ 才回",
    manual: true,
    supportsScan: false,
    secretLabel: "Bot Token (xoxb-)",
    secret2Label: "App-Level Token (xapp-)",
    idAuto: true,
    scanCta: "",
    scanTitle: "",
    scanHint: "",
    manualHint:
      "在 Slack 建一个 App：开 Socket Mode（拿 xapp- App-Level Token）+ Event Subscriptions 订阅 message.im 与 app_mention，把 bot 装进工作区。",
    idLabel: "",
    idPlaceholder: "",
    listFetch: "会话来自已收到的事件（无列表 API），重启后清空。",
    listEmpty: "在 Slack 里给你的 bot 发一条 DM（或频道里 @ 它），会话会出现在这里。",
    threadFetch: "读取这个会话已收到的事件。",
    threadEmpty: "在 Slack 里发一条 DM，或从这里发送第一条。",
  },
};

/** 卡片与扫描弹窗用的固定顺序。 */
export const IM_PROVIDER_ORDER: ImProviderId[] = [
  "feishu",
  "lark",
  "dingtalk",
  "wechat",
  "telegram",
  "slack",
];

/** 共享连接 / 绑定状态：通讯页与绑定动作刷新它，灵动岛 / 侧栏徽标读它。 */
export const imStatus = signal<ImStatus | null>(null);

/** 拉一次 im.status 并写进共享信号；失败返回 null（徽标保持旧值，不弹错）。 */
export async function refreshImStatus(): Promise<ImStatus | null> {
  const r = await settingsCall("im.status");
  if (!r.ok) return null;
  const next = r.data as ImStatus;
  imStatus.set(next);
  return next;
}

/** 该助理绑定的 IM 通道（按固定顺序；未绑定 = 空数组，不画徽标）。 */
export function imProvidersForBot(botId: string): ImProviderId[] {
  const status = imStatus();
  if (!status?.providers || !botId) return [];
  return IM_PROVIDER_ORDER.filter((p) =>
    status.providers?.some((x) => x.provider === p && x.bot_id === botId),
  );
}
