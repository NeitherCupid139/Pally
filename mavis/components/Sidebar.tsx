// [INPUT]: 依赖 nsgo 的 signal、components/ui 的 Sidebar（别名 UiSidebar）、./SettingsDialog、../assets 的头像/代理图标、../data 的练习导航与语音会话数据
// [OUTPUT]: 导出 Sidebar（开始对话 + 练习组 场景/词本/复盘 + 按时间分组对话记录 + 语音设置弹窗）
// [POS]: 应用侧边栏唯一装配层。复用 UiSidebar 骨架与设计令牌，顶置“开始对话”，中段组织口语练习入口，下段按 今天/昨天/更早 折叠历史对话，被 MavisApp、gallery/demos-overlay 与 gallery/pages 直接复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsgo";
import { Sidebar as UiSidebar, type SidebarGroup, type SidebarItem } from "../../components/ui/sidebar";
import { AGENT_AVATAR_CODER, AGENT_AVATAR_GENERAL, AVATAR_URI } from "../assets";
import {
  PRACTICE_NAV_ITEMS,
  SESSION_GROUP_LABELS,
  SESSIONS,
  type SessionGroupKey,
  type SessionItem,
} from "../data";
import { SettingsDialog } from "./SettingsDialog";

const GROUP_ORDER: SessionGroupKey[] = ["today", "yesterday", "earlier"];

function toSessionItem(session: SessionItem, activeId: string, onSelect: (id: string) => void): SidebarItem {
  const base: SidebarItem = {
    key: session.id,
    label: session.title,
    active: session.id === activeId,
    onPress: () => onSelect(session.id),
    accessibilityLabel: session.duration ? `${session.title}，时长 ${session.duration}` : session.title,
  };
  if (session.icon === "voice") {
    return { ...base, icon: "audio-lines" };
  }
  if (session.icon === "dot") {
    return { ...base, leading: "dot" };
  }
  return {
    ...base,
    leading: "avatar",
    avatar: session.icon === "coder" ? AGENT_AVATAR_CODER : AGENT_AVATAR_GENERAL,
  };
}

export function Sidebar(props: {
  open: boolean;
  onCollapse: () => void;
  onSearch?: () => void;
  onNewTask?: () => void;
  onBell?: () => void;
  onSettings?: () => void;
  sessions?: SessionItem[];
  activeId: string;
  onSelect: (id: string) => void;
  dragRegion?: boolean;
  borderless?: boolean;
  headerPaddingLeft?: number;
  width?: number;
}) {
  const groupOpen = signal<Record<SessionGroupKey, boolean>>({
    today: true,
    yesterday: true,
    earlier: false,
  });
  const settingsOpen = signal(false);

  const toggleGroup = (key: SessionGroupKey) => {
    const current = groupOpen();
    groupOpen.set({ ...current, [key]: !current[key] });
  };

  const primary = (): SidebarItem[] => [
    {
      key: "new-task",
      label: "开始对话",
      icon: "mic",
      active: props.activeId === "new-task",
      onPress: () => props.onNewTask?.(),
    },
  ];

  const groups = (): SidebarGroup[] => {
    const sessions = props.sessions ?? SESSIONS;
    const buckets: Record<SessionGroupKey, SessionItem[]> = {
      today: [],
      yesterday: [],
      earlier: [],
    };
    for (const session of sessions) {
      const bucketKey: SessionGroupKey = session.group ?? "today";
      buckets[bucketKey].push(session);
    }

    const practiceGroup: SidebarGroup = {
      key: "practice",
      label: "练习",
      items: PRACTICE_NAV_ITEMS.map((item) => ({
        key: item.key,
        label: item.label,
        icon: item.icon,
        active: props.activeId === item.key,
        onPress: () => props.onSelect(item.key),
      })),
    };

    const historyGroups: SidebarGroup[] = [];
    for (const key of GROUP_ORDER) {
      const list = buckets[key];
      if (list.length === 0) continue;
      const expanded = groupOpen()[key];
      historyGroups.push({
        key: `history-${key}`,
        label: SESSION_GROUP_LABELS[key],
        expanded,
        onLabelPress: () => toggleGroup(key),
        items: expanded ? list.map((s) => toSessionItem(s, props.activeId, props.onSelect)) : [],
      });
    }

    return [practiceGroup, ...historyGroups];
  };

  return (
    <>
      <UiSidebar
        open={props.open}
        width={props.width}
        borderless={props.borderless}
        headerPaddingLeft={props.headerPaddingLeft}
        dragRegion={props.dragRegion}
        onSearch={props.onSearch}
        onCollapse={props.onCollapse}
        primary={primary()}
        groups={groups()}
        footer={{
          name: "强风吹拂",
          avatarSrc: AVATAR_URI,
          unread: true,
          bellLabel: "连续练习提醒",
          onBell: props.onBell ?? (() => props.onSelect("nav:inbox")),
          settingsLabel: "语音设置",
          onSettings: props.onSettings ?? (() => settingsOpen.set(true)),
        }}
      />
      <SettingsDialog open={settingsOpen()} onOpenChange={(o) => settingsOpen.set(o)} />
    </>
  );
}
