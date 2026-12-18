// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/signal、组件库 Icon/Input、../theme 的 V()/F()
// [OUTPUT]: 导出 ProjectsSidebar 与 Project 类型（多项目侧边栏：项目列表、切换、添加与移除）
// [POS]: editor/components 的最左侧项目侧栏。展示多个可切换项目，支持输入名称添加项目；项目列表持久化由 EditorApp 负责。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { F, V } from "../theme";

export interface Project {
  id: string;
  name: string;
  path: string;
}

export function ProjectsSidebar(props: {
  projects: Project[];
  activeId: string;
  compact: boolean;
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
  onRemove: (id: string) => void;
}) {
  const adding = signal(false);
  const draft = signal("");
  const submit = () => {
    const name = draft().trim();
    if (!name) return;
    props.onAdd(name);
    draft.set("");
    adding.set(false);
  };

  return (
    <View
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      style={{
        backgroundColor: V().sidebar,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: V().islandBorder,
      }}
    >
      <View
        class="flex shrink-0 flex-row items-center"
        style={{ height: 35, paddingLeft: 12, paddingRight: 8, gap: 6, borderBottomWidth: 1, borderBottomColor: V().line }}
      >
        <Icon name="layers" size={15} color={V().blue} />
        <Text style={{ flex: 1, fontSize: 12, fontWeight: "700", letterSpacing: 0.3, color: V().textBright, fontFamily: F() }}>
          项目
        </Text>
        <Text style={{ fontSize: 10, color: V().dim, fontFamily: F() }}>{String(props.projects.length)}</Text>
        <View
          role="button"
          accessibilityLabel="添加项目"
          onPress={() => adding.set(!adding())}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name={adding() ? "x" : "plus"} size={14} color={V().text} />
        </View>
      </View>

      {adding() ? (
        <View class="flex shrink-0 flex-col" style={{ paddingLeft: 10, paddingRight: 10, paddingTop: 8, paddingBottom: 8, gap: 4 }}>
          <Input
            autoFocus
            size="sm"
            placeholder="项目名称，Enter 确认"
            value={draft()}
            onChange={(text) => draft.set(text)}
            onSubmit={submit}
          />
        </View>
      ) : null}

      <Scroll class="min-h-0 flex-1" contentStyle={{ paddingTop: 6, paddingBottom: 8, paddingLeft: 6, paddingRight: 6, gap: 2 }}>
        {props.projects.map((project) => {
          const active = project.id === props.activeId;
          return (
            <View
              role="button"
              accessibilityLabel={`切换到项目 ${project.name}`}
              onPress={() => props.onSelect(project.id)}
              class="flex flex-row items-center rounded-lg"
              style={{
                height: props.compact ? 36 : 42,
                paddingLeft: 8,
                paddingRight: 4,
                gap: 7,
                backgroundColor: active ? V().selection : "transparent",
              }}
              hoverStyle={{ backgroundColor: active ? V().selection : V().hover }}
            >
              <Icon name={active ? "folder-open" : "folder"} size={15} color={active ? V().blue : "#dcb67a"} />
              <View class="min-w-0 flex-1 flex-col" style={{ gap: 1 }}>
                <Text
                  style={{
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: active ? "600" : "400",
                    color: active ? V().textBright : V().text,
                    fontFamily: F(),
                    numberOfLines: 1,
                  }}
                >
                  {project.name}
                </Text>
                <Text style={{ fontSize: 10, lineHeight: 13, color: V().dim, fontFamily: F(), numberOfLines: 1 }}>
                  {project.path || "本地项目"}
                </Text>
              </View>
              {props.projects.length > 1 && !active ? (
                <View
                  role="button"
                  accessibilityLabel={`移除项目 ${project.name}`}
                  onPress={() => props.onRemove(project.id)}
                  class="items-center justify-center rounded"
                  style={{ width: 20, height: 20 }}
                  hoverStyle={{ backgroundColor: V().hover }}
                >
                  <Icon name="x" size={11} color={V().muted} />
                </View>
              ) : null}
            </View>
          );
        })}
      </Scroll>
    </View>
  );
}
