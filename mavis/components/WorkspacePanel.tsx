// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/View、components/ui 的 Icon、../../editor/git 的 fetchGitStatus、./Icon、../theme 的 C/FONT
// [OUTPUT]: 导出 WorkspacePanel（右侧 288px 浮层：上方嵌套待办卡片 + 下方当前 Git 分支与待提交计数胶囊）、TodoStatus/TodoStep/TodoGroup 类型
// [POS]: mavis/components 的右侧工作区浮层。浮在对话画布右上方，待办下方常驻分支状态胶囊，点击可直达右侧 Git 视图。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { Icon as UiIcon } from "../../components/ui/icon";
import { fetchGitStatus } from "../../editor/git";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";

export type TodoStatus = "pending" | "active" | "done" | "failed" | "skipped";

export interface TodoStep {
  id: string;
  label: string;
  status: TodoStatus;
}

export interface TodoGroup {
  id: string;
  label: string;
  open: boolean;
  steps: TodoStep[];
}

const AP = {
  fg: "#1a1a1a",
  subtle: "#a1a1a1",
  muted: "#a1a1a1",
  success: "#15a06a",
  bad: "#dc2626",
  card: "#ffffff",
  hover: "#fafafa",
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

function groupStatusOf(steps: TodoStep[]): TodoStatus {
  if (steps.length === 0) return "pending";
  if (steps.some((s) => s.status === "failed")) return "failed";
  if (steps.some((s) => s.status === "active")) return "active";
  if (steps.every((s) => s.status === "done" || s.status === "skipped")) return "done";
  if (steps.some((s) => s.status === "done")) return "active";
  return "pending";
}

function completedCount(steps: TodoStep[]): number {
  return steps.filter((s) => s.status === "done" || s.status === "skipped").length;
}

function nextStatus(cur: TodoStatus): TodoStatus {
  if (cur === "done") return "pending";
  if (cur === "pending") return "active";
  return "done";
}

function statusGlyph(status: TodoStatus): { icon: string; color: string } {
  switch (status) {
    case "done":
      return { icon: "todoDone", color: AP.subtle };
    case "active":
      return { icon: "todoActive", color: AP.fg };
    case "failed":
      return { icon: "todoFailed", color: AP.bad };
    case "skipped":
      return { icon: "todoSkipped", color: AP.subtle };
    default:
      return { icon: "todoPending", color: AP.subtle };
  }
}

export function WorkspacePanel(props: {
  title?: string;
  branch?: string;
  initialGroups?: TodoGroup[];
  onOpenGit?: () => void;
}) {
  const cardOpen = signal(true);
  const headHover = signal(false);
  const hoveredGroup = signal<string | null>(null);
  const groups = signal<TodoGroup[]>(props.initialGroups ?? DEFAULT_GROUPS);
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

  const doneGroupCount = () => groups().filter((g) => groupStatusOf(g.steps) === "done").length;
  const allDone = () => {
    const list = groups();
    return list.length > 0 && doneGroupCount() === list.length;
  };

  const toggleGroup = (id: string) => {
    groups.update((list) => list.map((g) => (g.id === id ? { ...g, open: !g.open } : g)));
  };

  const cycleStep = (groupId: string, stepId: string) => {
    groups.update((list) =>
      list.map((g) =>
        g.id === groupId
          ? {
              ...g,
              steps: g.steps.map((s) => (s.id === stepId ? { ...s, status: nextStatus(s.status) } : s)),
            }
          : g,
      ),
    );
  };

  const title = props.title ?? "To-dos";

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
      <Scroll
        style={{ maxHeight: 460 }}
        contentStyle={{ padding: 2, paddingBottom: 4, flexDirection: "column" }}
      >
        <View
          accessibilityLabel={title}
          style={{
            borderRadius: 8,
            backgroundColor: AP.card,
            paddingTop: 6,
            paddingLeft: 12,
            paddingRight: 12,
            paddingBottom: cardOpen() ? 12 : 6,
            boxShadow: AP.shadow,
            flexDirection: "column",
          }}
        >
          <View
            role="button"
            accessibilityLabel={`Toggle ${title}`}
            onPress={() => cardOpen.set(!cardOpen())}
            onMouseEnter={() => headHover.set(true)}
            onMouseLeave={() => headHover.set(false)}
            style={{
              width: "100%",
              minHeight: 22,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              borderRadius: 6,
              cursor: "pointer",
            }}
          >
            <View
              style={{
                width: 16,
                height: 16,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {headHover() ? (
                <Icon
                  name="todoChevron"
                  size={13}
                  color={AP.subtle}
                  style={{ rotate: cardOpen() ? "0deg" : "-90deg" }}
                />
              ) : allDone() ? (
                <Icon name="todoCheckSolid" size={16} color={AP.success} />
              ) : (
                <Icon name="todoList" size={13} color={AP.subtle} />
              )}
            </View>
            <Text
              style={{
                fontFamily: FONT,
                fontSize: 13,
                lineHeight: 20,
                fontWeight: "500",
                color: AP.fg,
                numberOfLines: 1,
              }}
            >
              {title}
            </Text>
            <View style={{ flex: 1 }} />
            <Text
              style={{
                fontFamily: FONT,
                fontSize: 13,
                lineHeight: 20,
                color: AP.subtle,
                fontVariant: ["tabular-nums"],
              }}
            >
              {`${doneGroupCount()}/${groups().length}`}
            </Text>
          </View>

          {cardOpen() ? (
            <View style={{ flexDirection: "column", gap: 6, marginTop: 8 }}>
              <Each of={groups()} key={(g) => g.id}>
                {(g) => {
                  const status = () => groupStatusOf(g().steps);
                  const glyph = () => statusGlyph(status());
                  const isDone = () => status() === "done";
                  const isHovered = () => hoveredGroup() === g().id;
                  return (
                    <View style={{ flexDirection: "column" }}>
                      <View
                        role="button"
                        accessibilityLabel={g().label}
                        onPress={() => toggleGroup(g().id)}
                        onMouseEnter={() => hoveredGroup.set(g().id)}
                        onMouseLeave={() => {
                          if (hoveredGroup() === g().id) hoveredGroup.set(null);
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "flex-start",
                          gap: 9,
                          marginLeft: -6,
                          marginRight: -6,
                          paddingTop: 3,
                          paddingBottom: 3,
                          paddingLeft: 6,
                          paddingRight: 6,
                          borderRadius: 6,
                          backgroundColor: isHovered() ? AP.hover : "transparent",
                          cursor: "pointer",
                        }}
                      >
                        <View
                          style={{
                            width: 16,
                            height: 16,
                            marginTop: 1,
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Icon name={glyph().icon} size={16} color={glyph().color} />
                        </View>
                        <Text
                          style={{
                            fontFamily: FONT,
                            flex: 1,
                            minWidth: 0,
                            fontSize: 13,
                            lineHeight: 18,
                            color: isDone() ? AP.muted : AP.fg,
                            textDecorationLine: isDone() ? "line-through" : "none",
                          }}
                        >
                          {g().label}
                        </Text>
                        <Text
                          style={{
                            fontFamily: FONT,
                            fontSize: 13,
                            lineHeight: 18,
                            color: AP.subtle,
                            fontVariant: ["tabular-nums"],
                            flexShrink: 0,
                          }}
                        >
                          {`${completedCount(g().steps)}/${g().steps.length}`}
                        </Text>
                        <View
                          style={{
                            width: 13,
                            height: 18,
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Icon
                            name="todoChevron"
                            size={13}
                            color={isHovered() ? AP.fg : AP.subtle}
                            style={{ rotate: g().open ? "0deg" : "-90deg" }}
                          />
                        </View>
                      </View>

                      {g().open ? (
                        <View
                          style={{
                            flexDirection: "column",
                            gap: 8,
                            paddingTop: 5,
                            paddingBottom: 3,
                            paddingLeft: 25,
                          }}
                        >
                          <Each of={g().steps} key={(s) => s.id}>
                            {(s) => {
                              const stepGlyph = () => statusGlyph(s().status);
                              const stepDone = () => s().status === "done";
                              return (
                                <View
                                  role="button"
                                  accessibilityLabel={s().label}
                                  onPress={() => cycleStep(g().id, s().id)}
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "flex-start",
                                    gap: 9,
                                    cursor: "pointer",
                                  }}
                                >
                                  <View
                                    style={{
                                      width: 16,
                                      height: 16,
                                      marginTop: 1,
                                      alignItems: "center",
                                      justifyContent: "center",
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Icon name={stepGlyph().icon} size={16} color={stepGlyph().color} />
                                  </View>
                                  <Text
                                    style={{
                                      fontFamily: FONT,
                                      flex: 1,
                                      minWidth: 0,
                                      fontSize: 13,
                                      lineHeight: 18,
                                      color: stepDone() ? AP.muted : s().status === "active" ? AP.fg : AP.subtle,
                                      textDecorationLine: stepDone() ? "line-through" : "none",
                                    }}
                                  >
                                    {s().label}
                                  </Text>
                                </View>
                              );
                            }}
                          </Each>
                        </View>
                      ) : null}
                    </View>
                  );
                }}
              </Each>
            </View>
          ) : null}
        </View>
      </Scroll>

      {/* 待办下方常驻 Git 分支与待提交计数 */}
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
