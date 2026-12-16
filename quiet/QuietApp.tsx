// [INPUT]: 依赖 nsgo 的 Clipboard/colorScheme/setColorScheme/signal/Text/View/Scroll，依赖 nsgo/desktop 的 titleBar，依赖 nsgo/base 的 Input，依赖 ../components/ui 的 Button/Icon/Menu/Input，依赖 ./QuietEditor、./quietData、./quietTheme、./quietExtensions
// [OUTPUT]: 导出 QuietApp 独立 Quiet 复刻页（侧栏文件夹树、顶栏面包屑、独立标题、纸面正文、搜索浮层、大纲栏与专注模式）
// [POS]: quiet/ 复刻页的页面壳。只服务 :quiet 独立源码入口，不接入 Pally 主应用数据；视觉对齐 quiet-md 的安静纸面与真实文件夹侧栏。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, setColorScheme, signal, Text, View, Scroll } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { Input as BaseInput } from "nsgo/base";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from "../components/ui/menu";
import { QuietEditor } from "./QuietEditor";
import { QUIET_FOLDERS, QUIET_NOTES, quietTitleOf, type QuietFolder, type QuietNote } from "./quietData";
import { countQuietChars, headingsFromMarkdown } from "./quietExtensions";
import { quietPalette, type QuietPalette } from "./quietTheme";

function timeNow(): string {
  const d = new Date();
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function SidebarView(props: {
  q: () => QuietPalette;
  notes: QuietNote[];
  activeNote: QuietNote;
  openFolders: Record<string, boolean>;
  onToggleFolder: (id: string) => void;
  onSelectNote: (id: string) => void;
  onCollapse: () => void;
  onSettings: () => void;
  onToggleDark: () => void;
  dark: boolean;
}) {
  const q = () => props.q();
  return (
    <View
      class="flex min-h-0 shrink-0 flex-col"
      style={{ width: 280, backgroundColor: q().sidebar, borderRightWidth: 1, borderRightColor: q().sidebarBorder }}
    >
      <View class="flex shrink-0 flex-col">
        <View style={{ height: 38 }} desktop={{ windowDrag: true }} />
        <View
          class="flex flex-row items-center gap-1"
          style={{ height: 38, paddingLeft: 16, paddingRight: 8 }}
          desktop={{ windowDrag: true }}
        >
          <View class="flex min-w-0 flex-1 flex-row items-center gap-1">
            <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: q().sidebarText, numberOfLines: 1 }}>
              Han Meimei
            </Text>
            <Icon name="chevron-down" size={13} color={q().sidebarMuted} />
          </View>
          <Button size="icon-xs" variant="ghost" accessibilityLabel="收起侧栏" onPress={props.onCollapse}>
            <Icon name="sidebar" size={14} color={q().sidebarMuted} />
          </Button>
        </View>
      </View>

      <Scroll class="min-h-0 flex-1" contentStyle={{ paddingLeft: 10, paddingRight: 10, paddingBottom: 16, gap: 1 }}>
        {QUIET_FOLDERS.map((folder: QuietFolder) => {
          const open = Boolean(props.openFolders[folder.id]);
          const folderNotes = props.notes.filter((n) => n.folderId === folder.id);
          return (
            <View class="flex flex-col">
              <View
                role="button"
                accessibilityLabel={`文件夹 ${folder.name}`}
                onPress={() => props.onToggleFolder(folder.id)}
                class="flex flex-row items-center gap-2 rounded-md"
                style={{ height: 30, paddingLeft: 6, paddingRight: 6 }}
                hoverStyle={{ backgroundColor: q().sidebarHover }}
              >
                <Icon name="folder" size={15} color={q().sidebarMuted} />
                <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: q().sidebarText, numberOfLines: 1 }}>
                  {folder.name}
                </Text>
                <Icon name={open ? "chevron-down" : "chevron-right"} size={12} color={q().sidebarMuted} />
              </View>
              {open
                ? folderNotes.map((note) => {
                    const active = note.id === props.activeNote.id;
                    return (
                      <View
                        role="button"
                        accessibilityLabel={`笔记 ${quietTitleOf(note)}`}
                        onPress={() => props.onSelectNote(note.id)}
                        class="flex flex-row items-center gap-2 rounded-md"
                        style={{
                          height: 30,
                          paddingLeft: 28,
                          paddingRight: 6,
                          backgroundColor: active ? q().sidebarSelected : "transparent",
                        }}
                        hoverStyle={{ backgroundColor: active ? q().sidebarSelected : q().sidebarHover }}
                      >
                        <Icon name="file-text" size={13} color={active ? q().sidebarText : q().sidebarMuted} />
                        <Text
                          style={{
                            flex: 1,
                            fontSize: 13,
                            lineHeight: 18,
                            fontWeight: active ? "500" : "400",
                            color: active ? q().sidebarText : q().sidebarMuted,
                            numberOfLines: 1,
                          }}
                        >
                          {quietTitleOf(note)}
                        </Text>
                      </View>
                    );
                  })
                : null}
            </View>
          );
        })}
      </Scroll>

      <View style={{ borderTopWidth: 1, borderTopColor: q().sidebarBorder, paddingTop: 6, paddingBottom: 8, paddingLeft: 10, paddingRight: 10 }}>
        <Menu
          placement="top"
          align="start"
          popupClass="w-44"
          trigger={
            <Button size="sm" variant="ghost" class="w-full justify-start gap-2">
              <Icon name="settings" size={14} color={q().sidebarMuted} />
              <Text style={{ fontSize: 13, color: q().sidebarText }}>设置</Text>
            </Button>
          }
        >
          <MenuItem onSelect={props.onToggleDark}>{props.dark ? "浅色外观" : "深色外观"}</MenuItem>
          <MenuItem onSelect={props.onSettings}>专注模式</MenuItem>
        </Menu>
      </View>
    </View>
  );
}

function TopBarView(props: {
  q: () => QuietPalette;
  folderName: string;
  title: string;
  savedAt: string;
  sidebarOpen: boolean;
  outlineOpen: boolean;
  focusMode: boolean;
  dark: boolean;
  onShowSidebar: () => void;
  onNewNote: () => void;
  onOpenSearch: () => void;
  onToggleOutline: () => void;
  onToggleFocus: () => void;
  onToggleDark: () => void;
  onCopyMarkdown: () => void;
}) {
  const q = () => props.q();
  const tb = titleBar();
  const crumb = (text: string, last?: boolean) => (
    <Text
      style={{
        fontSize: 13,
        lineHeight: 20,
        color: last ? q().ink : q().caption,
        fontWeight: last ? "500" : "400",
        numberOfLines: 1,
        flexShrink: last ? 1 : 0,
      }}
    >
      {text}
    </Text>
  );
  return (
    <View
      class="flex shrink-0 flex-row items-center gap-1"
      style={{
        height: 56,
        paddingLeft: 14,
        paddingRight: Math.max(12, tb.right + 10),
        borderBottomWidth: 1,
        borderBottomColor: q().divider,
        backgroundColor: q().page,
      }}
      desktop={{ windowDrag: true }}
    >
      {!props.sidebarOpen ? (
        <Button size="icon-sm" variant="ghost" accessibilityLabel="展开侧栏" onPress={props.onShowSidebar}>
          <Icon name="sidebar" size={15} color={q().caption} />
        </Button>
      ) : null}
      <View class="flex min-w-0 flex-1 flex-row items-center gap-1.5">
        {crumb("Han Meimei")}
        <Icon name="chevron-right" size={12} color={q().placeholder} />
        {crumb(props.folderName)}
        <Icon name="chevron-right" size={12} color={q().placeholder} />
        {crumb(props.title, true)}
      </View>

      <Text style={{ fontSize: 11, lineHeight: 16, color: q().placeholder, marginRight: 4 }}>已保存 · {props.savedAt}</Text>

      <Button size="icon-sm" variant="ghost" accessibilityLabel="新建笔记" onPress={props.onNewNote}>
        <Icon name="plus" size={16} color={q().caption} />
      </Button>
      <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索笔记" onPress={props.onOpenSearch}>
        <Icon name="search" size={15} color={q().caption} />
      </Button>
      <Button
        size="icon-sm"
        variant={props.outlineOpen ? "secondary" : "ghost"}
        accessibilityLabel="文档信息与目录"
        onPress={props.onToggleOutline}
      >
        <Icon name="message-circle" size={15} color={q().caption} />
      </Button>
      <Menu
        placement="bottom"
        align="end"
        popupClass="w-48"
        trigger={
          <Button size="icon-sm" variant="ghost" accessibilityLabel="更多操作">
            <Icon name="more-horizontal" size={16} color={q().caption} />
          </Button>
        }
      >
        <MenuCheckboxItem checked={props.focusMode} onSelect={props.onToggleFocus}>专注模式</MenuCheckboxItem>
        <MenuCheckboxItem checked={props.outlineOpen} onSelect={props.onToggleOutline}>文档信息与目录</MenuCheckboxItem>
        <MenuCheckboxItem checked={props.dark} onSelect={props.onToggleDark}>深色外观</MenuCheckboxItem>
        <MenuSeparator />
        <MenuItem onSelect={props.onCopyMarkdown}>复制 Markdown</MenuItem>
      </Menu>
    </View>
  );
}

function OutlinePanel(props: {
  q: () => QuietPalette;
  note: QuietNote;
  chars: number;
  onClose: () => void;
}) {
  const q = () => props.q();
  const headings = () => headingsFromMarkdown(props.note.markdown);
  return (
    <View
      class="flex min-h-0 shrink-0 flex-col"
      style={{
        width: 280,
        borderLeftWidth: 1,
        borderLeftColor: q().divider,
        backgroundColor: q().page,
        paddingTop: 18,
        paddingBottom: 18,
        paddingLeft: 16,
        paddingRight: 16,
        gap: 12,
      }}
    >
      <View class="flex flex-row items-center justify-between">
        <Text style={{ fontSize: 12, fontWeight: "600", color: q().caption }}>文档信息</Text>
        <Button size="icon-xs" variant="ghost" accessibilityLabel="关闭文档信息" onPress={props.onClose}>
          <Icon name="x" size={12} color={q().caption} />
        </Button>
      </View>
      <View class="flex flex-col gap-2">
        <View class="flex flex-row items-center justify-between">
          <Text style={{ fontSize: 12, color: q().caption }}>字数</Text>
          <Text style={{ fontSize: 12, color: q().ink }}>{String(props.chars)}</Text>
        </View>
        <View class="flex flex-row items-center justify-between">
          <Text style={{ fontSize: 12, color: q().caption }}>标题</Text>
          <Text style={{ fontSize: 12, color: q().ink }}>{String(headings().length)}</Text>
        </View>
      </View>
      <View style={{ height: 1, backgroundColor: q().divider }} />
      <Text style={{ fontSize: 12, fontWeight: "600", color: q().caption }}>目录</Text>
      <Scroll class="min-h-0 flex-1" contentStyle={{ gap: 2 }}>
        {headings().length === 0 ? (
          <Text style={{ fontSize: 12, color: q().placeholder }}>还没有标题</Text>
        ) : (
          headings().map((h) => (
            <Text
              style={{
                fontSize: 12,
                lineHeight: 20,
                color: h.level <= 2 ? q().ink : q().caption,
                paddingLeft: Math.max(0, (h.level - 1) * 10),
                numberOfLines: 1,
              }}
            >
              {h.text}
            </Text>
          ))
        )}
      </Scroll>
    </View>
  );
}

function SearchOverlay(props: {
  q: () => QuietPalette;
  query: string;
  results: QuietNote[];
  onQuery: (text: string) => void;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const q = () => props.q();
  return (
    <View class="absolute inset-0 z-50">
      <View class="absolute inset-0" role="button" accessibilityLabel="关闭搜索" onPress={props.onClose} />
      <View
        class="absolute flex flex-col rounded-xl border p-3"
        style={{
          top: 62,
          right: 22,
          width: 400,
          maxHeight: 460,
          backgroundColor: q().popover,
          borderColor: q().line,
          boxShadow: q().shadow,
          gap: 8,
        }}
      >
        <Input autoFocus placeholder="搜索标题与正文…" value={props.query} onChange={props.onQuery} />
        <Scroll class="min-h-0 flex-1" contentStyle={{ gap: 2 }}>
          {props.results.length === 0 ? (
            <Text style={{ fontSize: 12, color: q().caption, paddingTop: 12, paddingBottom: 12, textAlign: "center" }}>
              没有找到笔记
            </Text>
          ) : (
            props.results.map((note) => (
              <View
                role="button"
                accessibilityLabel={`打开 ${quietTitleOf(note)}`}
                onPress={() => props.onSelect(note.id)}
                class="flex flex-row items-center gap-2.5 rounded-lg"
                style={{ paddingTop: 7, paddingBottom: 7, paddingLeft: 8, paddingRight: 8 }}
                hoverStyle={{ backgroundColor: q().hover }}
              >
                <Icon name="file-text" size={14} color={q().caption} />
                <View class="min-w-0 flex-1 flex-col">
                  <Text style={{ fontSize: 13, color: q().ink, numberOfLines: 1 }}>{quietTitleOf(note)}</Text>
                  <Text style={{ fontSize: 11, color: q().caption, numberOfLines: 1 }}>
                    {note.updated} · {String(countQuietChars(note.markdown))} 字
                  </Text>
                </View>
              </View>
            ))
          )}
        </Scroll>
      </View>
    </View>
  );
}

export function QuietApp() {
  const notes = signal<QuietNote[]>(QUIET_NOTES);
  const activeId = signal("action-potential");
  const openFolders = signal<Record<string, boolean>>({ signals: true });
  const sidebarOpen = signal(true);
  const outlineOpen = signal(false);
  const focusMode = signal(false);
  const searchOpen = signal(false);
  const searchQuery = signal("");
  const savedAt = signal("09:41");
  const stats = signal({ chars: countQuietChars(QUIET_NOTES[0].markdown), blocks: 0 });

  const dark = () => colorScheme() === "dark";
  const q = () => quietPalette(dark());
  const activeNote = () => notes().find((n) => n.id === activeId()) ?? notes()[0];
  const activeFolder = () => QUIET_FOLDERS.find((f) => f.id === activeNote().folderId) ?? QUIET_FOLDERS[0];

  const patchActive = (patch: Partial<QuietNote>) => {
    const id = activeId();
    notes.set(notes().map((n) => (n.id === id ? { ...n, ...patch } : n)));
    savedAt.set(timeNow());
  };

  const toggleFolder = (id: string) => {
    openFolders.set({ ...openFolders(), [id]: !openFolders()[id] });
  };

  const selectNote = (id: string) => {
    const hit = notes().find((n) => n.id === id);
    if (!hit) return;
    activeId.set(id);
    openFolders.set({ ...openFolders(), [hit.folderId]: true });
    searchOpen.set(false);
    searchQuery.set("");
  };

  const newNote = () => {
    const folderId = activeNote().folderId;
    const id = `note-${Date.now()}`;
    const note: QuietNote = {
      id,
      folderId,
      title: "无标题",
      markdown: "",
      updated: "刚刚",
    };
    notes.set([note, ...notes()]);
    activeId.set(id);
    openFolders.set({ ...openFolders(), [folderId]: true });
    outlineOpen.set(false);
  };

  const onEditorChange = (markdown: string, doc: Record<string, unknown>) => {
    patchActive({ markdown, doc, updated: "刚刚" });
  };

  const toggleDark = () => {
    setColorScheme(dark() ? "light" : "dark");
  };

  const copyMarkdown = () => {
    Clipboard.writeText(activeNote().markdown)
      .then(() => savedAt.set(timeNow()))
      .catch(() => undefined);
  };

  const searchResults = () => {
    const raw = searchQuery().trim().toLowerCase();
    if (!raw) return notes().slice(0, 6);
    return notes()
      .filter((n) => n.title.toLowerCase().includes(raw) || n.markdown.toLowerCase().includes(raw))
      .slice(0, 12);
  };

  const tb = titleBar();

  return (
    <View class="relative flex min-h-0 w-full flex-1 flex-row" style={{ backgroundColor: q().desk }}>
      {sidebarOpen() && !focusMode() ? (
        <SidebarView
          q={q}
          notes={notes()}
          activeNote={activeNote()}
          openFolders={openFolders()}
          onToggleFolder={toggleFolder}
          onSelectNote={selectNote}
          onCollapse={() => sidebarOpen.set(false)}
          onSettings={() => focusMode.set(true)}
          onToggleDark={toggleDark}
          dark={dark()}
        />
      ) : null}

      <View class="relative flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: q().page }}>
        {!focusMode() ? (
          <TopBarView
            q={q}
            folderName={activeFolder().name}
            title={quietTitleOf(activeNote())}
            savedAt={savedAt()}
            sidebarOpen={sidebarOpen()}
            outlineOpen={outlineOpen()}
            focusMode={focusMode()}
            dark={dark()}
            onShowSidebar={() => sidebarOpen.set(true)}
            onNewNote={newNote}
            onOpenSearch={() => searchOpen.set(true)}
            onToggleOutline={() => outlineOpen.set(!outlineOpen())}
            onToggleFocus={() => focusMode.set(!focusMode())}
            onToggleDark={toggleDark}
            onCopyMarkdown={copyMarkdown}
          />
        ) : null}

        <View class="flex min-h-0 min-w-0 flex-1 flex-row">
          <View
            class="mx-auto flex min-h-0 min-w-0 flex-1 flex-col"
            style={{ maxWidth: 940, paddingLeft: 60, paddingRight: 60 }}
          >
            <View style={{ paddingTop: focusMode() ? Math.max(56, tb.height + 16) : 40, paddingBottom: 2 }}>
              <BaseInput
                value={activeNote().title}
                placeholder="无标题"
                onChange={(e) => patchActive({ title: e.value, updated: "刚刚" })}
                class="w-full bg-transparent outline-none"
                style={{
                  height: 58,
                  fontSize: 34,
                  lineHeight: 55.25,
                  fontWeight: "500",
                  color: q().ink,
                  placeholderColor: q().placeholder,
                  caretColor: q().accent,
                  paddingLeft: 0,
                  paddingRight: 0,
                }}
              />
            </View>
            <QuietEditor
              noteId={activeNote().id}
              markdown={activeNote().markdown}
              doc={activeNote().doc}
              dark={dark()}
              onChange={onEditorChange}
              onDoc={(doc) => patchActive({ doc })}
              onStats={(s) => stats.set(s)}
            />
          </View>

          {outlineOpen() && !focusMode() ? (
            <OutlinePanel q={q} note={activeNote()} chars={stats().chars} onClose={() => outlineOpen.set(false)} />
          ) : null}
        </View>

        {focusMode() ? (
          <View class="absolute z-40" style={{ top: 16, right: 20 }}>
            <Button size="xs" variant="outline" onPress={() => focusMode.set(false)}>
              退出专注
            </Button>
          </View>
        ) : null}

        {searchOpen() ? (
          <SearchOverlay
            q={q}
            query={searchQuery()}
            results={searchResults()}
            onQuery={(text) => searchQuery.set(text)}
            onSelect={selectNote}
            onClose={() => {
              searchOpen.set(false);
              searchQuery.set("");
            }}
          />
        ) : null}
      </View>
    </View>
  );
}
