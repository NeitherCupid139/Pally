// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Icon/Input、../theme 与 ../workspace
// [OUTPUT]: 导出 Sidebar（文件树 + 大纲/搜索/源代码管理/扩展视图）
// [POS]: editor/components 的侧栏。文件树递归渲染工作区文件并在下方展示当前文件大纲，搜索对文件内容做真实过滤，其余视图展示工作区状态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { VS, type SidebarView } from "../theme";
import {
  languageColorOf,
  VSCODE_EXTENSIONS,
  type WorkspaceFile,
  type Workspace,
} from "../workspace";

export interface SearchHit {
  fileId: string;
  fileName: string;
  line: number;
  preview: string;
}

export interface OutlineItem {
  text: string;
  level: number;
  line: number;
}

export function Sidebar(props: {
  view: SidebarView;
  workspace: Workspace;
  contents: Record<string, string>;
  dirty: Record<string, boolean>;
  activeId: string;
  expanded: Record<string, boolean>;
  query: string;
  onToggleFolder: (id: string) => void;
  onOpenFile: (id: string) => void;
  onQuery: (text: string) => void;
}) {
  const fileRow = (file: WorkspaceFile, depth: number) => {
    const active = props.activeId === file.id;
    return (
      <View
        role="button"
        accessibilityLabel={`文件 ${file.name}`}
        onPress={() => props.onOpenFile(file.id)}
        class="flex flex-row items-center"
        style={{
          height: 24,
          paddingLeft: 8 + depth * 12,
          paddingRight: 8,
          gap: 5,
          backgroundColor: active ? VS.selection : "transparent",
        }}
        hoverStyle={{ backgroundColor: active ? VS.selection : VS.hover }}
      >
        <Icon name="file-code" size={14} color={languageColorOf(file.language)} />
        <Text
          style={{
            flex: 1,
            fontSize: 13,
            lineHeight: 18,
            color: active ? VS.textBright : VS.text,
            fontFamily: "system-ui",
            numberOfLines: 1,
          }}
        >
          {file.name}
        </Text>
        {props.dirty[file.id] ? (
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: VS.text }} />
        ) : null}
      </View>
    );
  };

  const folderBlock = (folderId: string, depth: number) => {
    const folder = props.workspace.folders[folderId];
    if (!folder) return null;
    const open = Boolean(props.expanded[folderId]);
    return (
      <View class="flex flex-col">
        <View
          role="button"
          accessibilityLabel={`文件夹 ${folder.name}`}
          onPress={() => props.onToggleFolder(folderId)}
          class="flex flex-row items-center"
          style={{ height: 24, paddingLeft: 4 + depth * 12, paddingRight: 8, gap: 2 }}
          hoverStyle={{ backgroundColor: VS.hover }}
        >
          <Icon name={open ? "chevron-down" : "chevron-right"} size={13} color={VS.icon} />
          <Icon name={open ? "folder-open" : "folder"} size={15} color="#dcb67a" />
          <Text
            style={{
              flex: 1,
              fontSize: 13,
              lineHeight: 18,
              color: VS.text,
              fontFamily: "system-ui",
              numberOfLines: 1,
            }}
          >
            {folder.name}
          </Text>
        </View>
        {open ? (
          <View class="flex flex-col">
            {folder.folderIds.map((child) => folderBlock(child, depth + 1))}
            {folder.fileIds.map((fileId) => {
              const file = props.workspace.files[fileId];
              return file ? fileRow(file, depth + 1) : null;
            })}
          </View>
        ) : null}
      </View>
    );
  };

  const outlineItems = (): OutlineItem[] => {
    const file = props.workspace.files[props.activeId];
    if (!file) return [];
    const content = props.contents[file.id] ?? file.content;
    const rows = content.split("\n");
    const items: OutlineItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const heading = /^(#{1,6})\s+(.+)$/.exec(row.trim());
      if (heading) {
        items.push({ text: heading[2].trim(), level: heading[1].length - 1, line: i + 1 });
        continue;
      }
      if (file.language === "markdown") continue;
      const code = /^\s*(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|var|func|struct)\s+([A-Za-z0-9_]+)/.exec(row);
      if (code) {
        items.push({ text: code[1], level: 0, line: i + 1 });
        continue;
      }
      const css = /^([.#][A-Za-z0-9_-]+)\s*\{/.exec(row.trim());
      if (css) items.push({ text: css[1], level: 0, line: i + 1 });
    }
    return items.slice(0, 80);
  };

  const outlinePanel = () => {
    const items = outlineItems();
    const activeName = props.workspace.files[props.activeId]?.name;
    return (
      <View
        class="flex shrink-0 flex-col"
        style={{ height: 230, borderTopWidth: 1, borderTopColor: VS.border, backgroundColor: VS.sidebar }}
      >
        <View class="flex shrink-0 flex-row items-center" style={{ height: 28, paddingLeft: 10, paddingRight: 10, gap: 5 }}>
          <Icon name="chevron-down" size={13} color={VS.icon} />
          <Text style={{ flex: 1, fontSize: 11, fontWeight: "700", letterSpacing: 0.4, color: "#bbbbbb", fontFamily: "system-ui" }}>
            大纲
          </Text>
          {activeName ? (
            <Text style={{ fontSize: 11, color: VS.dim, fontFamily: "system-ui", numberOfLines: 1 }}>{activeName}</Text>
          ) : null}
        </View>
        <Scroll class="min-h-0 flex-1" contentStyle={{ paddingBottom: 8, paddingLeft: 8, paddingRight: 8 }}>
          {items.length === 0 ? (
            <Text style={{ fontSize: 12, lineHeight: 18, color: VS.muted, fontFamily: "system-ui", paddingLeft: 8 }}>
              没有可显示的大纲
            </Text>
          ) : (
            items.map((item) => (
              <View
                class="flex flex-row items-center"
                style={{ height: 22, paddingLeft: 8 + item.level * 10, paddingRight: 6, gap: 5 }}
                hoverStyle={{ backgroundColor: VS.hover }}
              >
                <Icon name="code" size={12} color={VS.blue} />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12,
                    lineHeight: 17,
                    color: item.level === 0 ? VS.text : VS.muted,
                    fontFamily: "system-ui",
                    numberOfLines: 1,
                  }}
                >
                  {item.text}
                </Text>
                <Text style={{ fontSize: 10, color: VS.dim, fontFamily: "Menlo" }}>{String(item.line)}</Text>
              </View>
            ))
          )}
        </Scroll>
      </View>
    );
  };

  const explorer = () => {
    const rootOpen = props.expanded["__root__"] !== false;
    return (
      <View class="flex min-h-0 flex-1 flex-col">
      <Scroll class="min-h-0 flex-1" contentStyle={{ paddingBottom: 12 }}>
        <View
          role="button"
          accessibilityLabel="工作区根目录"
          onPress={() => props.onToggleFolder("__root__")}
          class="flex flex-row items-center"
          style={{ height: 24, paddingLeft: 6, paddingRight: 8, gap: 2 }}
          hoverStyle={{ backgroundColor: VS.hover }}
        >
          <Icon name={rootOpen ? "chevron-down" : "chevron-right"} size={13} color={VS.icon} />
          <Text
            style={{
              flex: 1,
              fontSize: 11,
              lineHeight: 16,
              fontWeight: "700",
              letterSpacing: 0.4,
              color: "#bbbbbb",
              fontFamily: "system-ui",
              numberOfLines: 1,
            }}
          >
            {props.workspace.rootName}
          </Text>
        </View>
        {rootOpen ? (
          <View class="flex flex-col">
            {props.workspace.rootFolderIds.map((folderId) => folderBlock(folderId, 0))}
            {props.workspace.rootFileIds.map((fileId) => {
              const file = props.workspace.files[fileId];
              return file ? fileRow(file, 0) : null;
            })}
          </View>
        ) : null}
      </Scroll>
      {outlinePanel()}
      </View>
    );
  };

  const searchHits = (): SearchHit[] => {
    const raw = props.query.trim().toLowerCase();
    if (!raw) return [];
    const hits: SearchHit[] = [];
    for (const file of Object.values(props.workspace.files)) {
      const content = props.contents[file.id] ?? file.content;
      const rows = content.split("\n");
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].toLowerCase().includes(raw)) {
          hits.push({
            fileId: file.id,
            fileName: file.name,
            line: i + 1,
            preview: rows[i].trim().slice(0, 90),
          });
          if (hits.length >= 80) return hits;
        }
      }
    }
    return hits;
  };

  const search = () => {
    const hits = searchHits();
    return (
      <View class="flex min-h-0 flex-1 flex-col">
        <View style={{ paddingLeft: 12, paddingRight: 12, paddingBottom: 8 }}>
          <Input
            autoFocus
            placeholder="搜索"
            value={props.query}
            onChange={props.onQuery}
          />
        </View>
        <Scroll class="min-h-0 flex-1" contentStyle={{ paddingBottom: 12, paddingLeft: 8, paddingRight: 8 }}>
          {props.query.trim() === "" ? (
            <Text style={{ fontSize: 12, lineHeight: 18, color: VS.muted, fontFamily: "system-ui", padding: 6 }}>
              输入关键字搜索工作区中的文件内容。
            </Text>
          ) : hits.length === 0 ? (
            <Text style={{ fontSize: 12, lineHeight: 18, color: VS.muted, fontFamily: "system-ui", padding: 6 }}>
              未找到匹配结果。
            </Text>
          ) : (
            <View class="flex flex-col" style={{ gap: 1 }}>
              <Text style={{ fontSize: 11, color: VS.muted, fontFamily: "system-ui", padding: 4 }}>
                {`${hits.length} 个结果`}
              </Text>
              {hits.map((hit) => (
                <View
                  role="button"
                  accessibilityLabel={`打开 ${hit.fileName} 第 ${hit.line} 行`}
                  onPress={() => props.onOpenFile(hit.fileId)}
                  class="flex flex-col rounded"
                  style={{ paddingTop: 5, paddingBottom: 5, paddingLeft: 6, paddingRight: 6, gap: 2 }}
                  hoverStyle={{ backgroundColor: VS.hover }}
                >
                  <View class="flex flex-row items-center" style={{ gap: 5 }}>
                    <Icon name="file-code" size={13} color="#519aba" />
                    <Text style={{ flex: 1, fontSize: 12, color: VS.text, fontFamily: "system-ui", numberOfLines: 1 }}>
                      {hit.fileName}
                    </Text>
                    <Text style={{ fontSize: 11, color: VS.dim, fontFamily: "Menlo" }}>{`:${hit.line}`}</Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 11,
                      lineHeight: 16,
                      color: VS.muted,
                      fontFamily: "Menlo",
                      numberOfLines: 1,
                      paddingLeft: 18,
                    }}
                  >
                    {hit.preview}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Scroll>
      </View>
    );
  };

  const scm = () => {
    const changed = Object.keys(props.dirty).filter((id) => props.dirty[id] && props.workspace.files[id]);
    return (
      <Scroll class="min-h-0 flex-1" contentStyle={{ paddingBottom: 12 }}>
        <View class="flex flex-row items-center" style={{ height: 24, paddingLeft: 12, paddingRight: 8, gap: 6 }}>
          <Icon name="chevron-down" size={13} color={VS.icon} />
          <Text style={{ flex: 1, fontSize: 11, fontWeight: "700", color: "#bbbbbb", fontFamily: "system-ui" }}>
            {`更改 ${changed.length}`}
          </Text>
        </View>
        {changed.length === 0 ? (
          <Text
            style={{
              fontSize: 12,
              lineHeight: 18,
              color: VS.muted,
              fontFamily: "system-ui",
              paddingLeft: 20,
              paddingRight: 12,
              paddingTop: 6,
            }}
          >
            没有检测到更改。在工作区中编辑文件后会显示在这里。
          </Text>
        ) : (
          changed.map((id) => {
            const file = props.workspace.files[id];
            return (
              <View
                role="button"
                accessibilityLabel={`打开已更改文件 ${file.name}`}
                onPress={() => props.onOpenFile(id)}
                class="flex flex-row items-center"
                style={{
                  height: 24,
                  paddingLeft: 26,
                  paddingRight: 8,
                  gap: 6,
                  backgroundColor: props.activeId === id ? VS.selection : "transparent",
                }}
                hoverStyle={{ backgroundColor: VS.hover }}
              >
                <Text style={{ fontSize: 12, color: "#e2c08d", fontFamily: "Menlo" }}>M</Text>
                <Text style={{ flex: 1, fontSize: 13, color: VS.text, fontFamily: "system-ui", numberOfLines: 1 }}>
                  {file.name}
                </Text>
              </View>
            );
          })
        )}
        <View style={{ height: 1, backgroundColor: "#333333", marginTop: 10, marginBottom: 10 }} />
        <View class="flex flex-row items-center" style={{ height: 24, paddingLeft: 12, paddingRight: 8, gap: 6 }}>
          <Icon name="chevron-down" size={13} color={VS.icon} />
          <Text style={{ flex: 1, fontSize: 11, fontWeight: "700", color: "#bbbbbb", fontFamily: "system-ui" }}>
            存储库
          </Text>
        </View>
        <Text
          style={{
            fontSize: 12,
            lineHeight: 18,
            color: VS.muted,
            fontFamily: "system-ui",
            paddingLeft: 20,
            paddingRight: 12,
            paddingTop: 6,
          }}
        >
          pally-workspace · main
        </Text>
      </Scroll>
    );
  };

  const extensions = () => (
    <Scroll class="min-h-0 flex-1" contentStyle={{ paddingLeft: 10, paddingRight: 10, paddingBottom: 12, gap: 6 }}>
      {VSCODE_EXTENSIONS.map((ext) => (
        <View
          class="flex flex-col rounded"
          style={{ padding: 8, gap: 3 }}
        >
          <View class="flex flex-row items-center" style={{ gap: 8 }}>
            <View
              class="items-center justify-center rounded"
              style={{ width: 32, height: 32, backgroundColor: "#3c3c3c" }}
            >
              <Icon name="puzzle" size={18} color={ext.installed ? VS.blue : VS.muted} />
            </View>
            <View class="min-w-0 flex-1 flex-col">
              <Text style={{ fontSize: 13, fontWeight: "600", color: VS.text, fontFamily: "system-ui", numberOfLines: 1 }}>
                {ext.name}
              </Text>
              <Text style={{ fontSize: 11, color: VS.muted, fontFamily: "system-ui", numberOfLines: 1 }}>
                {ext.publisher}
              </Text>
            </View>
            {ext.installed ? <Icon name="check" size={14} color={VS.green} /> : null}
          </View>
          <Text style={{ fontSize: 12, lineHeight: 17, color: VS.muted, fontFamily: "system-ui", numberOfLines: 2 }}>
            {ext.desc}
          </Text>
        </View>
      ))}
    </Scroll>
  );

  return (
    <View
      class="flex min-h-0 shrink-0 flex-col"
      style={{ width: 264, backgroundColor: VS.sidebar }}
    >
      {props.view === "explorer" ? explorer() : null}
      {props.view === "search" ? search() : null}
      {props.view === "scm" ? scm() : null}
      {props.view === "extensions" ? extensions() : null}
    </View>
  );
}
