// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/computed/signal、组件库 Button/Icon/Input/ScrollArea/Spinner/Switch/Tabs/Badge、../theme 的 V()、../workspace、../git
// [OUTPUT]: 导出 Sidebar（文件树+大纲、搜索、Git 更改/历史/提交/冲突、扩展管理）
// [POS]: editor/components 的侧栏。大纲与搜索用 computed 缓存；Git 视图读取真实仓库状态，支持提交信息生成、提交、冲突 AI 处理与历史提交 Diff；扩展视图可真实启停插件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { computed, Scroll, signal, Text, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { ScrollArea } from "../../components/ui/scroll-area";
import { Spinner } from "../../components/ui/spinner";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { Textarea } from "../../components/ui/textarea";
import { type GitChange, type GitCommit, type GitConflict } from "../git";
import { V, type SidebarView, F } from "../theme";
import {
  languageColorOf,
  VSCODE_EXTENSIONS,
  type Workspace,
  type WorkspaceFile,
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
  flat?: boolean;
  workspace: Workspace;
  contents: Record<string, string>;
  dirty: Record<string, boolean>;
  activeId: string;
  expanded: Record<string, boolean>;
  query: string;
  compact: boolean;
  outlineDepth: number;
  modules: { search: boolean; git: boolean; extensions: boolean };
  extensionState: Record<string, boolean>;
  gitBranch: string;
  gitError: string;
  gitBusy: boolean;
  gitChanges: GitChange[];
  gitHistory: GitCommit[];
  gitConflicts: GitConflict[];
  commitMessage: string;
  aiBusy: boolean;
  onToggleFolder: (id: string) => void;
  onOpenFile: (id: string) => void;
  onQuery: (text: string) => void;
  onRefreshGit: () => void;
  onOpenCommit: (commit: GitCommit) => void;
  onOpenChange: (change: GitChange) => void;
  onCommitMessage: (text: string) => void;
  onCommit: () => void;
  onGenerateCommit: () => void;
  onResolveConflict: (conflict: GitConflict) => void;
  onToggleExtension: (id: string, on: boolean) => void;
}) {
  const scmTab = signal<"changes" | "history">("changes");
  const rowHeight = (base: number) => (props.compact ? base - 2 : base);

  const fileRow = (file: WorkspaceFile, depth: number) => {
    const active = props.activeId === file.id;
    return (
      <View
        role="button"
        accessibilityLabel={`文件 ${file.name}`}
        onPress={() => props.onOpenFile(file.id)}
        class="flex flex-row items-center"
        style={{
          height: rowHeight(24),
          paddingLeft: 8 + depth * 12,
          paddingRight: 8,
          gap: 5,
          backgroundColor: active ? V().selection : "transparent",
        }}
        hoverStyle={{ backgroundColor: active ? V().selection : V().hover }}
      >
        <Icon name="file-code" size={14} color={languageColorOf(file.language)} />
        <Text
          style={{
            flex: 1,
            fontSize: 13,
            lineHeight: 18,
            color: active ? V().textBright : V().text,
            fontFamily: F(),
            numberOfLines: 1,
          }}
        >
          {file.name}
        </Text>
        {props.dirty[file.id] ? (
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: V().text }} />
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
          style={{ height: rowHeight(24), paddingLeft: 4 + depth * 12, paddingRight: 8, gap: 2 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name={open ? "chevron-down" : "chevron-right"} size={13} color={V().icon} />
          <Icon name={open ? "folder-open" : "folder"} size={15} color="#dcb67a" />
          <Text
            style={{
              flex: 1,
              fontSize: 13,
              lineHeight: 18,
              color: V().text,
              fontFamily: F(),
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

  const outlineItems = computed((): OutlineItem[] => {
    const file = props.workspace.files[props.activeId];
    if (!file) return [];
    const content = props.contents[file.id] ?? file.content;
    const maxDepth = props.outlineDepth;
    const rows = content.split("\n");
    const items: OutlineItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const heading = /^(#{1,6})\s+(.+)$/.exec(row.trim());
      if (heading) {
        if (heading[1].length <= maxDepth) {
          items.push({ text: heading[2].trim(), level: heading[1].length - 1, line: i + 1 });
        }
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
  });

  const outlinePanel = () => {
    const items = outlineItems();
    const activeName = () => props.workspace.files[props.activeId]?.name;
    return (
      <View
        class="flex shrink-0 flex-col"
        style={{
          height: 230,
          borderTopWidth: 1,
          borderTopColor: V().border,
          backgroundColor: props.flat ? "transparent" : V().sidebar,
        }}
      >
        <View class="flex shrink-0 flex-row items-center" style={{ height: 28, paddingLeft: 10, paddingRight: 10, gap: 5 }}>
          <Icon name="chevron-down" size={13} color={V().icon} />
          <Text style={{ flex: 1, fontSize: 11, fontWeight: "700", letterSpacing: 0.4, color: V().muted, fontFamily: F() }}>
            大纲
          </Text>
          {activeName() ? (
            <Text style={{ fontSize: 11, color: V().dim, fontFamily: F(), numberOfLines: 1 }}>{activeName()}</Text>
          ) : null}
        </View>
        <ScrollArea class="min-h-0 flex-1" contentClass="px-2 pb-2">
          {items.length === 0 ? (
            <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F(), paddingLeft: 8 }}>
              没有可显示的大纲
            </Text>
          ) : (
            items.map((item) => (
              <View
                class="flex flex-row items-center"
                style={{ height: 22, paddingLeft: 8 + item.level * 10, paddingRight: 6, gap: 5 }}
                hoverStyle={{ backgroundColor: V().hover }}
              >
                <Icon name="code" size={12} color={V().blue} />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12,
                    lineHeight: 17,
                    color: item.level === 0 ? V().text : V().muted,
                    fontFamily: F(),
                    numberOfLines: 1,
                  }}
                >
                  {item.text}
                </Text>
                <Text style={{ fontSize: 10, color: V().dim, fontFamily: "Menlo" }}>{String(item.line)}</Text>
              </View>
            ))
          )}
        </ScrollArea>
      </View>
    );
  };

  const explorer = () => {
    const rootOpen = props.expanded["__root__"] !== false;
    return (
      <View class="flex min-h-0 flex-1 flex-col">
        <ScrollArea class="min-h-0 flex-1" contentClass="pb-3">
          <View
            role="button"
            accessibilityLabel="工作区根目录"
            onPress={() => props.onToggleFolder("__root__")}
            class="flex flex-row items-center"
            style={{ height: 24, paddingLeft: 6, paddingRight: 8, gap: 2 }}
            hoverStyle={{ backgroundColor: V().hover }}
          >
            <Icon name={rootOpen ? "chevron-down" : "chevron-right"} size={13} color={V().icon} />
            <Text
              style={{
                flex: 1,
                fontSize: 11,
                lineHeight: 16,
                fontWeight: "700",
                letterSpacing: 0.4,
                color: V().muted,
                fontFamily: F(),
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
        </ScrollArea>
        {outlinePanel()}
      </View>
    );
  };

  const searchHits = computed((): SearchHit[] => {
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
  });

  const search = () => (
    <View class="flex min-h-0 flex-1 flex-col">
      <View style={{ paddingLeft: 12, paddingRight: 12, paddingBottom: 8 }}>
        <Input
          autoFocus
          placeholder="搜索"
          value={props.query}
          onChange={props.onQuery}
        />
      </View>
      <ScrollArea class="min-h-0 flex-1" contentClass="px-2 pb-3">
        {props.query.trim() === "" ? (
          <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F(), padding: 6 }}>
            输入关键字搜索工作区中的文件内容。
          </Text>
        ) : searchHits().length === 0 ? (
          <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F(), padding: 6 }}>
            未找到匹配结果。
          </Text>
        ) : (
          <View class="flex flex-col" style={{ gap: 1 }}>
            <Text style={{ fontSize: 11, color: V().muted, fontFamily: F(), padding: 4 }}>
              {`${searchHits().length} 个结果`}
            </Text>
            {searchHits().map((hit) => (
              <View
                role="button"
                accessibilityLabel={`打开 ${hit.fileName} 第 ${hit.line} 行`}
                onPress={() => props.onOpenFile(hit.fileId)}
                class="flex flex-col rounded"
                style={{ paddingTop: 5, paddingBottom: 5, paddingLeft: 6, paddingRight: 6, gap: 2 }}
                hoverStyle={{ backgroundColor: V().hover }}
              >
                <View class="flex flex-row items-center" style={{ gap: 5 }}>
                  <Icon name="file-code" size={13} color="#519aba" />
                  <Text style={{ flex: 1, fontSize: 12, color: V().text, fontFamily: F(), numberOfLines: 1 }}>
                    {hit.fileName}
                  </Text>
                  <Text style={{ fontSize: 11, color: V().dim, fontFamily: "Menlo" }}>{`:${hit.line}`}</Text>
                </View>
                <Text
                  style={{
                    fontSize: 11,
                    lineHeight: 16,
                    color: V().muted,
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
      </ScrollArea>
    </View>
  );

  const changeRow = (change: GitChange) => {
    const codeColor = change.code.includes("?") ? V().green : change.code.includes("D") ? V().red : V().yellow;
    return (
      <View
        role="button"
        accessibilityLabel={`查看更改 ${change.path}`}
        onPress={() => props.onOpenChange(change)}
        class="flex flex-row items-center"
        style={{ height: 24, paddingLeft: 12, paddingRight: 8, gap: 6 }}
        hoverStyle={{ backgroundColor: V().hover }}
      >
        <Text style={{ fontSize: 12, color: codeColor, fontFamily: "Menlo", width: 20 }}>{change.code}</Text>
        <View class="min-w-0 flex flex-1 flex-col">
          <Text style={{ fontSize: 12, color: V().text, fontFamily: F(), numberOfLines: 1 }}>{change.path}</Text>
        </View>
        <Text style={{ fontSize: 10, color: V().muted, fontFamily: F() }}>{change.status}</Text>
      </View>
    );
  };

  const scm = () => {
    const conflicts = props.gitConflicts;
    return (
      <View class="flex min-h-0 flex-1 flex-col">
        <View class="flex shrink-0 flex-row items-center" style={{ paddingLeft: 12, paddingRight: 8, paddingTop: 4, paddingBottom: 6, gap: 6 }}>
          <Icon name="git-branch" size={13} color={V().blue} />
          <Text style={{ flex: 1, fontSize: 12, fontWeight: "600", color: V().text, fontFamily: F(), numberOfLines: 1 }}>
            {props.gitBranch || "仓库"}
          </Text>
          {props.gitBusy ? <Spinner size={12} color={V().muted} /> : null}
          <Button size="icon-xs" variant="ghost" accessibilityLabel="刷新 Git 状态" onPress={props.onRefreshGit}>
            <Icon name="rotate-cw" size={13} color={V().muted} />
          </Button>
        </View>
        {props.gitError ? (
          <Text style={{ fontSize: 11, lineHeight: 16, color: V().red, fontFamily: "Menlo", paddingLeft: 12, paddingRight: 12, paddingBottom: 6 }}>
            {props.gitError}
          </Text>
        ) : null}
        <View style={{ paddingLeft: 10, paddingRight: 10, paddingBottom: 6 }}>
          <Tabs
            value={scmTab()}
            onChange={(v) => {
              if (v === "changes" || v === "history") scmTab.set(v);
            }}
          >
            <TabsList variant="default" size="sm" class="w-full">
              <TabsTab value="changes" class="flex-1">
                {`更改 ${props.gitChanges.length}`}
              </TabsTab>
              <TabsTab value="history" class="flex-1">
                {`历史 ${props.gitHistory.length}`}
              </TabsTab>
            </TabsList>
          </Tabs>
        </View>

        {scmTab() === "changes" ? (
          <View class="flex min-h-0 flex-1 flex-col">
            <ScrollArea class="min-h-0 flex-1" contentClass="pb-2">
              {conflicts.length > 0 ? (
                <View class="flex flex-col" style={{ paddingBottom: 6 }}>
                  <View class="flex flex-row items-center" style={{ height: 22, paddingLeft: 12, gap: 5 }}>
                    <Icon name="triangle-alert" size={12} color={V().red} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: V().red, fontFamily: F() }}>
                      {`合并冲突 ${conflicts.length}`}
                    </Text>
                  </View>
                  {conflicts.map((c) => (
                    <View class="flex flex-row items-center" style={{ paddingLeft: 12, paddingRight: 8, paddingBottom: 4, gap: 6 }}>
                      <Text style={{ flex: 1, fontSize: 12, color: V().text, fontFamily: F(), numberOfLines: 1 }}>{c.path}</Text>
                      <Button size="xs" variant="destructive-outline" loading={props.aiBusy} onPress={() => props.onResolveConflict(c)}>
                        AI 解决
                      </Button>
                    </View>
                  ))}
                </View>
              ) : null}

              {props.gitChanges.length === 0 ? (
                <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F(), paddingLeft: 16, paddingRight: 12, paddingTop: 6 }}>
                  没有检测到更改。Git 工作区是干净的。
                </Text>
              ) : (
                <View class="flex flex-col">
                  <View class="flex flex-row items-center" style={{ height: 22, paddingLeft: 12, gap: 5 }}>
                    <Icon name="chevron-down" size={12} color={V().icon} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: V().muted, fontFamily: F() }}>更改</Text>
                  </View>
                  {props.gitChanges.map((change) => changeRow(change))}
                </View>
              )}
            </ScrollArea>

            <View
              class="flex shrink-0 flex-col"
              style={{ paddingTop: 8, paddingBottom: 10, paddingLeft: 10, paddingRight: 10, gap: 6, borderTopWidth: 1, borderTopColor: V().border }}
            >
              <Textarea
                size="sm"
                value={props.commitMessage}
                placeholder="提交信息（输入或让 AI 生成）"
                onChange={props.onCommitMessage}
                class="min-h-[48px]"
              />
              <View class="flex flex-row items-center" style={{ gap: 6 }}>
                <Button
                  size="xs"
                  variant="outline"
                  icon="sparkles"
                  loading={props.aiBusy}
                  onPress={props.onGenerateCommit}
                  class="flex-1"
                >
                  AI 生成
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  icon="git-commit"
                  loading={props.gitBusy}
                  disabled={props.commitMessage.trim() === ""}
                  onPress={props.onCommit}
                  class="flex-1"
                >
                  提交
                </Button>
              </View>
            </View>
          </View>
        ) : (
          <ScrollArea class="min-h-0 flex-1" contentClass="pb-3">
            {props.gitHistory.length === 0 ? (
              <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F(), paddingLeft: 16, paddingRight: 12, paddingTop: 6 }}>
                暂无提交历史。
              </Text>
            ) : (
              props.gitHistory.map((commit) => (
                <View
                  role="button"
                  accessibilityLabel={`查看提交 ${commit.subject}`}
                  onPress={() => props.onOpenCommit(commit)}
                  class="flex flex-col rounded"
                  style={{ paddingTop: 6, paddingBottom: 6, paddingLeft: 12, paddingRight: 10, gap: 3 }}
                  hoverStyle={{ backgroundColor: V().hover }}
                >
                  <Text style={{ fontSize: 12, lineHeight: 17, color: V().text, fontFamily: F(), numberOfLines: 2 }}>
                    {commit.subject}
                  </Text>
                  <View class="flex flex-row items-center" style={{ gap: 6 }}>
                    <Badge variant="outline" size="sm">{commit.shortHash}</Badge>
                    <Text style={{ flex: 1, fontSize: 10, color: V().muted, fontFamily: F(), numberOfLines: 1 }}>
                      {commit.author} · {commit.date}
                    </Text>
                    {commit.refs ? (
                      <Icon name="git-branch" size={11} color={V().blue} />
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </ScrollArea>
        )}
      </View>
    );
  };

  const extensions = () => (
    <ScrollArea class="min-h-0 flex-1" contentClass="px-2.5 pb-3 gap-1.5">
      {VSCODE_EXTENSIONS.map((ext) => {
        const installed = props.extensionState[ext.id] ?? ext.installed;
        return (
          <View
            class="flex flex-col rounded-lg"
            style={{ padding: 8, gap: 4 }}
            hoverStyle={{ backgroundColor: V().hover }}
          >
            <View class="flex flex-row items-center" style={{ gap: 8 }}>
              <View
                class="items-center justify-center rounded"
                style={{ width: 32, height: 32, backgroundColor: V().inputBg }}
              >
                <Icon name="puzzle" size={18} color={installed ? V().blue : V().muted} />
              </View>
              <View class="min-w-0 flex flex-1 flex-col">
                <Text style={{ fontSize: 13, fontWeight: "600", color: V().text, fontFamily: F(), numberOfLines: 1 }}>
                  {ext.name}
                </Text>
                <Text style={{ fontSize: 11, color: V().muted, fontFamily: F(), numberOfLines: 1 }}>
                  {ext.publisher}
                </Text>
              </View>
              <Switch
                checked={installed}
                accessibilityLabel={`启用 ${ext.name}`}
                onChange={(on) => props.onToggleExtension(ext.id, on)}
              />
            </View>
            <Text style={{ fontSize: 12, lineHeight: 17, color: V().muted, fontFamily: F(), numberOfLines: 2 }}>
              {ext.desc}
            </Text>
          </View>
        );
      })}
    </ScrollArea>
  );

  return (
    <View
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      style={
        props.flat
          ? { backgroundColor: "transparent" }
          : {
              backgroundColor: V().sidebar,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: V().islandBorder,
            }
      }
    >
      {props.view === "explorer" ? explorer() : null}
      {props.view === "search" ? search() : null}
      {props.view === "scm" ? scm() : null}
      {props.view === "extensions" ? extensions() : null}
    </View>
  );
}
