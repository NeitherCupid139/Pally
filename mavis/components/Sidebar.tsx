// [INPUT]: 依赖 nsgo 的 signal、components/ui 的 Sidebar（别名 UiSidebar）、./SettingsDialog、../assets 的头像/代理图标、../data 的导航与任务数据
// [OUTPUT]: 导出 Sidebar（复用 components/ui/Sidebar 原生形态与 kubai 图标，底部设置钮弹出独立 SettingsDialog，Mavis 首页与画廊演示/页面共用）
// [POS]: 应用侧边栏唯一装配层。底层样式与交互全归 components/ui/sidebar.tsx，本文件维护导航/项目/任务/底部用户区与设置弹窗触发，被 MavisApp、gallery/demos-overlay 与 gallery/pages 直接复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsgo";
import { Sidebar as UiSidebar, type SidebarGroup, type SidebarItem } from "../../components/ui/sidebar";
import { AGENT_AVATAR_CODER, AGENT_AVATAR_GENERAL, AVATAR_URI } from "../assets";
import { NAV_ITEMS, SESSIONS, type SessionItem } from "../data";
import { SettingsDialog } from "./SettingsDialog";

const NAV_ROUTE: Record<string, string> = {
  plugin: "nav:plugin",
  clock: "nav:clock",
  library: "nav:library",
  remote: "nav:remote",
};

const NAV_ICON: Record<string, string> = {
  plugin: "puzzle",
  clock: "clock",
  library: "folder",
  remote: "globe",
};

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
  const projectOpen = signal(true);
  const settingsOpen = signal(false);
  const toggleProject = () => projectOpen.set(!projectOpen());
  const primary = (): SidebarItem[] => [
    {
      key: "new-task",
      label: "新建任务",
      icon: "circle-plus",
      active: props.activeId === "new-task",
      onPress: () => props.onNewTask?.(),
    },
  ];

  const groups = (): SidebarGroup[] => {
    const sessions = props.sessions ?? SESSIONS;
    return [
      {
        key: "nav",
        items: NAV_ITEMS.map((item) => {
          const routeId = NAV_ROUTE[item.icon] ?? `nav:${item.icon}`;
          return {
            key: routeId,
            label: item.label,
            icon: NAV_ICON[item.icon] ?? "folder",
            active: props.activeId === routeId,
            onPress: () => props.onSelect(routeId),
          };
        }),
      },
      {
        key: "project",
        label: "项目",
        items: [
          {
            key: "project-33",
            label: "33",
            icon: "folder",
            expanded: projectOpen(),
            active: props.activeId === "33",
            onPress: toggleProject,
          },
          ...(projectOpen()
            ? sessions.map((session) => ({
                key: session.id,
                label: session.title,
                indent: true,
                active: session.id === props.activeId,
                onPress: () => props.onSelect(session.id),
                leading: session.icon === "dot" ? ("dot" as const) : ("avatar" as const),
                avatar: session.icon === "coder" ? AGENT_AVATAR_CODER : AGENT_AVATAR_GENERAL,
              }))
            : []),
        ],
      },
    ];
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
          bellLabel: "站内信，21 条未读消息",
          onBell: props.onBell ?? (() => props.onSelect("nav:inbox")),
          settingsLabel: "设置",
          onSettings: props.onSettings ?? (() => settingsOpen.set(true)),
        }}
      />
      <SettingsDialog open={settingsOpen()} onOpenChange={(o) => settingsOpen.set(o)} />
    </>
  );
}
