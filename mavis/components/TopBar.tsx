// [INPUT]: 依赖 nsgo 的 signal/Text/token/View、nsgo/desktop 的 titleBar、components/ui 的 Button/Icon、../../editor/git 的 fetchGitStatus、./Icon、../theme 的 C/FONT
// [OUTPUT]: 导出 TopBar（56px 顶栏：侧栏收起时的展开钮、当前 Git 分支与待提交计数入口、右侧工作区侧边栏开关）
// [POS]: mavis/components 的顶栏。侧栏收起后左侧避让红绿灯并显示展开钮；左上展示当前分支与待提交文件数并可直达右侧 Git 视图，右上控制右侧栏开关。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { Button } from "../../components/ui/button";
import { Icon as UiIcon } from "../../components/ui/icon";
import { fetchGitStatus } from "../../editor/git";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";

export function TopBar(props: {
  branch?: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenGit?: () => void;
  avoidTitleBar?: boolean;
}) {
  const gitBranch = signal(props.branch ?? "");
  const pendingCount = signal<number | null>(null);

  const loadGit = () => {
    void fetchGitStatus().then((st) => {
      if (st.branch) gitBranch.set(st.branch);
      pendingCount.set(st.changes.length);
    });
  };
  loadGit();

  const leftPad = () =>
    props.sidebarOpen ? 8 : (props.avoidTitleBar === false ? 0 : titleBar().left) + 8;

  const branchLabel = () => gitBranch() || props.branch || "main";
  const count = () => pendingCount();

  return (
    <View
      desktop={{ windowDrag: props.avoidTitleBar !== false }}
      style={{
        height: 56,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: leftPad(),
        paddingRight: 8,
        backgroundColor: C.bg,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
        {props.sidebarOpen ? null : (
          <Button size="icon-sm" variant="ghost" accessibilityLabel="展开侧栏" onPress={props.onToggleSidebar}>
            <UiIcon name="panel-left" size={16} color={token("foreground")} />
          </Button>
        )}
        <View
          role="button"
          accessibilityLabel={`当前分支 ${branchLabel()}`}
          onPress={() => {
            loadGit();
            if (props.onOpenGit) props.onOpenGit();
            else props.onTogglePanel();
          }}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            height: 30,
            maxWidth: 320,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingLeft: 8,
            paddingRight: 8,
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <UiIcon name="git-branch" size={14} color={C.text2} />
          <Text
            style={{
              fontFamily: FONT,
              fontSize: 13,
              lineHeight: 18,
              fontWeight: "500",
              color: C.text,
              numberOfLines: 1,
            }}
          >
            {branchLabel()}
          </Text>
          {count() !== null ? (
            <View
              style={{
                height: 20,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                paddingLeft: 6,
                paddingRight: 6,
                borderRadius: 999,
                backgroundColor: (count() ?? 0) > 0 ? C.fill : "transparent",
                borderWidth: (count() ?? 0) > 0 ? 0.5 : 0,
                borderColor: C.border,
              }}
            >
              {(count() ?? 0) > 0 ? (
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent }} />
              ) : null}
              <Text
                style={{
                  fontFamily: FONT,
                  fontSize: 11,
                  lineHeight: 14,
                  fontWeight: "500",
                  color: (count() ?? 0) > 0 ? C.text2 : C.text3,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {(count() ?? 0) > 0 ? `${count()} 待提交` : "已干净"}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {props.panelOpen ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View
            role="button"
            accessibilityLabel="展开右侧栏"
            onPress={props.onTogglePanel}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              width: 30,
              height: 30,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <Icon name="workspace" size={20} color={C.text} />
          </View>
        </View>
      )}
    </View>
  );
}
