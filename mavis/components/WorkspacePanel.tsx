// [INPUT]: 依赖 nsgo 的 signal/Text/View、components/ui 的 Icon/TodoList、../../editor/git 的 fetchGitStatus、../theme 的 C/FONT
// [OUTPUT]: 导出 WorkspacePanel（右侧 288px 浮层：复用 components/ui/TodoList + 下方常驻 Git 分支与待提交计数胶囊）、TodoStatus/TodoStep/TodoGroup 类型
// [POS]: mavis/components 的右侧工作区浮层。浮在对话画布右上方，待办直接复用 components/ui/todo-list.tsx，与画廊组件页完全同源。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { Icon as UiIcon } from "../../components/ui/icon";
import { TodoList, type TodoGroup, type TodoStatus, type TodoStep } from "../../components/ui/todo-list";
import { fetchGitStatus } from "../../editor/git";
import { C, FONT } from "../theme";

export type { TodoStatus, TodoStep, TodoGroup };

const AP = {
  fg: "#1a1a1a",
  subtle: "#a1a1a1",
  card: "#ffffff",
  shadow: "0 0 0 0.5px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.05), 0 2px 4px rgba(0,0,0,0.02)",
};

const DEFAULT_GROUPS: TodoGroup[] = [
  {
    id: "auth",
    label: "Harden the auth middleware",
    open: true,
    steps: [
      { id: "auth-1", label: "Find every jwt.verify call site", status: "done" },
      { id: "auth-2", label: "Pin the algorithm to HS256", status: "done" },
      { id: "auth-3", label: "Check issuer and audience claims", status: "done" },
    ],
  },
  {
    id: "tests",
    label: "Cover the fix with tests",
    open: true,
    steps: [
      { id: "tests-1", label: "Reject unsigned tokens", status: "done" },
      { id: "tests-2", label: "Reject expired tokens", status: "done" },
    ],
  },
  {
    id: "ship",
    label: "Prepare the pull request",
    open: true,
    steps: [
      { id: "ship-1", label: "Run the full test suite", status: "done" },
      { id: "ship-2", label: "Write the change summary", status: "done" },
    ],
  },
];

export function WorkspacePanel(props: {
  title?: string;
  branch?: string;
  initialGroups?: TodoGroup[];
  live?: boolean;
  onOpenGit?: () => void;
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

  const branchLabel = () => gitBranch() || props.branch || "main";
  const count = () => pendingCount();

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 8,
        width: 288,
        flexDirection: "column",
      }}
    >
      <TodoList
        title={props.title ?? "To-dos"}
        groups={props.initialGroups ?? DEFAULT_GROUPS}
        live={props.live ?? !props.initialGroups}
      />

      <View
        role="button"
        accessibilityLabel={`当前分支 ${branchLabel()}`}
        onPress={() => {
          loadGit();
          props.onOpenGit?.();
        }}
        hoverStyle={{ backgroundColor: C.hover }}
        style={{
          marginTop: 8,
          height: 30,
          alignSelf: "flex-end",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingLeft: 10,
          paddingRight: 10,
          borderRadius: 999,
          backgroundColor: AP.card,
          boxShadow: AP.shadow,
          cursor: "pointer",
        }}
      >
        <UiIcon name="git-branch" size={13} color={C.text2} />
        <Text
          style={{
            fontFamily: FONT,
            fontSize: 12,
            lineHeight: 16,
            fontWeight: "500",
            color: AP.fg,
            numberOfLines: 1,
          }}
        >
          {branchLabel()}
        </Text>
        {count() !== null ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {(count() ?? 0) > 0 ? (
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent }} />
            ) : null}
            <Text
              style={{
                fontFamily: FONT,
                fontSize: 11,
                lineHeight: 14,
                fontWeight: "500",
                color: (count() ?? 0) > 0 ? C.text2 : AP.subtle,
                fontVariant: ["tabular-nums"],
              }}
            >
              {(count() ?? 0) > 0 ? `${count()} 待提交` : "已干净"}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
