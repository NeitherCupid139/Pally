// 静态门禁（无依赖，node 直接跑）：空回调 + 弹层动画完整性 + 弹层禁布局过渡 + 画廊侧栏结构 + Chat 侧栏搜索双挂。
// 规则：
//   1. empty-handler：onPress/onSelect/onChange/onSubmit/onQueryChange/onOpenChange 的空回调 `() => {}` 判失败（演示面假交互）；
//      行内含 loading 的豁免——Button loading 态被 disabledOf 锁死永不触发，属静态展示件（SpinnerDemo 处理中钮）。
//   2. popup-motion-pair：components/ui 内每文件的 StartingClass 出现次数须等于 EndingClass（弹层进场须配出场，
//      含 popup/backdrop 变体子串）；只进不出或只出不进判失败。
//   3. popup-transition-all：popupClass/backdropClass 行含 transition-all 判失败（布局过渡会插值宽高，弹层错位与卡顿源头），
//      弹层过渡一律普通 transition（opacity/transform 等）+ MOTION 档时长类。
//   4. partial-transition-style：popupStyle/style 只带 transitionTimingFunction 判失败——Style.Merge 对 Transition 整结构体替换，
//      半套过渡会冲掉类里的时长与属性面令动画归零；缓动只能与 transitionProperty/transitionDuration 同对象给出（内联完整三件套），
//      弹层缓动不设、回落主题默认曲线。
//   5. gallery-sidebar-structure：画廊侧栏三段结构——图标段 SidebarHeader 禁搜索 Input（须以 section() !== "icons" 排除，过滤由图标行点击驱动）；
//      页面段禁首页行（kind: "home"）；页面条目只用英文名（label: p.name，分支禁拼 p.zh 中文名）。
//   6. overlay-token：components/ui 内锚定弹层的 offset/margin 禁数字字面量、placement/align 禁方向字面量，一律引 ./overlay 令牌组
//      （OVERLAY_DROPDOWN/DATE_PICKER/POPUP/TOOLTIP，间距 GAP 8px、边距 EDGE 8px），令牌源文件自身豁免。
//   7. catalog-mount：画廊目录与组件文件必须一一对称——components/ui 每个 .tsx 组件文件在 gallery/catalog.tsx 须有同名条目，
//      每条目录条目须有对应组件文件；豁免必须在门禁内显式登记并注明原因（icon 由图标段独立页承载、chat 单独成卡、
//      sidebar-user-menu 为 sidebar.tsx 子组件单独立条）。纯令牌/数据 .ts（motion/overlay/utils/icons-data）不是组件文件，不入目录。
//   8. pages-use-sidebar：画廊页面模式的整页（gallery/pages.tsx 的 SettingsPage、chat/ChatApp.tsx 的 ChatApp）必须以 Sidebar 组件搭侧边栏壳
//      （SidebarProvider + Sidebar 缺一判失败），禁止手搓左导航或无侧边栏整页。
//   9. settings-tabs-real：设置页四选项须有真实内容分支——profile/notify/security 三段显式 tab() === "<id>" 分支，
//      appearance 为末段 else 且必须接线 setColorScheme；禁只高亮不切页。新增设置选项须同步补分支与本规则清单。
//  10. chat-sidebar-search：ChatApp 侧栏头部搜索按钮须接线并与顶栏共用 CommandPalette；禁抢画廊 ⌘K。
//  11. acp-bridge-contract：pally/agent.askAgent 走 ACP stdio，支持四后端，禁 HTTP 与密钥入库。
//  12. todo-drag-edit：待办页须支持触摸拖动换列与弹窗编辑，列布局测量和编辑保存缺一判失败。
//  13. notebook-tri-pane：ChatApp 首屏为探索主页，书架每本书下直接展开章节目录且可进独立「全部书籍」页（BookshelfPage）切换网格/列表；翻书进入左悬浮历史会话（BookSessionsPanel）· 中正面舞台（ArtifactStage）· 顶栏右侧按钮按需展开右栏探究（ExploreDrawer）。
//  14. composer-unified：Composer 须换行自适应、图标发送钮、附件常驻且无聚焦环。
//  15. studio-core：三类内容形态（文稿/音视/展示，禁拆独立演练分类），书架承接章节目录，书内左浮层承接历史 Session 筛选与切换，生成入口由悬浮输入框 `/` 指令、生成菜单与右侧探究转为…承担。
//  16. studio-loops：须有系统文件导入、输入框原生语音识别（Speech.start）与对话内语音评分（evaluateVoiceReply / voiceScore）。
//  17. chat-root-height：ChatApp、页面与书内左右侧栏根容器必须承接宿主高度，避免底部空白。
// 用法：node scripts/lint-static.mjs（仓库根执行；有违例退出码 1 并逐条打印 文件:行号）。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function fromRoot(p) {
  return join(root, p);
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(p);
  }
  return out;
}

const findings = [];
const EMPTY = /on(Press|Select|Change|Submit|QueryChange|OpenChange|ValueChange)=\{\(\) => \{\}\}/g;
const PARTIAL_TRANSITION = /(popupStyle|style)=\{\{ transitionTimingFunction:/;
const OVERLAY_NUM = /\b(offset|margin)=\{\d/;
const OVERLAY_DIR = /\b(placement|align)="/;

for (const dir of ["components", "gallery", "chat"]) {
  for (const file of walk(fromRoot(dir))) {
    const rel = relative(root, file);
    const text = readFileSync(file, "utf8");
    const lines = text.split("\n");

    lines.forEach((line, i) => {
      if (EMPTY.test(line)) {
        EMPTY.lastIndex = 0;
        if (!line.includes("loading")) {
          findings.push(`${rel}:${i + 1} empty-handler 空回调：${line.trim()}`);
        }
      }
      if ((line.includes("popupClass") || line.includes("backdropClass")) && line.includes("transition-all")) {
        findings.push(`${rel}:${i + 1} popup-transition-all 弹层禁布局过渡（改普通 transition + MOTION 档）：${line.trim()}`);
      }
      if (PARTIAL_TRANSITION.test(line)) {
        findings.push(`${rel}:${i + 1} partial-transition-style 半套过渡冲掉类过渡（删此行或三件套同给）：${line.trim()}`);
      }
      if (rel.startsWith("components/ui/") && rel !== "components/ui/overlay.ts") {
        if (OVERLAY_NUM.test(line)) {
          findings.push(`${rel}:${i + 1} overlay-token 定位间距禁数字字面量（引 ./overlay 的 OVERLAY_GAP/OVERLAY_EDGE）：${line.trim()}`);
        }
        if (OVERLAY_DIR.test(line)) {
          findings.push(`${rel}:${i + 1} overlay-token 定位方向禁字面量（引 ./overlay 令牌组）：${line.trim()}`);
        }
      }
    });

    if (rel.startsWith("components/ui/")) {
      const starting = (text.match(/StartingClass/g) ?? []).length;
      const ending = (text.match(/EndingClass/g) ?? []).length;
      if (starting !== ending) {
        findings.push(`${rel} popup-motion-pair 进出场类不配平：StartingClass ×${starting} ≠ EndingClass ×${ending}`);
      }
    }
  }
}

// 画廊侧栏结构门禁：图标段无搜索框、页面段无首页行、页面条目英文名。
{
  const rel = "gallery/GalleryApp.tsx";
  const text = readFileSync(fromRoot(rel), "utf8");
  const headerStart = text.indexOf("<SidebarHeader>");
  const headerEnd = text.indexOf("</SidebarHeader>", headerStart);
  const headerRegion = headerStart >= 0 && headerEnd > headerStart ? text.slice(headerStart, headerEnd) : "";
  if (text.includes("搜索图标")) {
    findings.push(`${rel} gallery-icons-search 图标段侧栏禁搜索框：删除图标搜索 Input（过滤由图标行点击驱动）`);
  }
  if (headerRegion.includes("<Input") && !headerRegion.includes('section() !== "icons"')) {
    findings.push(`${rel} gallery-icons-search 侧栏头部搜索 Input 须排除图标段（searching() && section() !== "icons"）`);
  }
  const pagesStart = text.indexOf('if (section() === "pages")');
  const iconsStart = text.indexOf('if (section() === "icons")', pagesStart);
  const pagesBranch = pagesStart >= 0 && iconsStart > pagesStart ? text.slice(pagesStart, iconsStart) : "";
  if (!pagesBranch) {
    findings.push(`${rel} gallery-sidebar-structure 未定位到页面段分支，门禁失效`);
  } else {
    if (pagesBranch.includes('kind: "home"')) {
      findings.push(`${rel} gallery-pages-home 页面段侧栏禁首页行：删除 pages 分支的 home 行`);
    }
    if (pagesBranch.includes("p.zh")) {
      findings.push(`${rel} gallery-sidebar-english 页面条目只用英文名（label: p.name）：侧栏禁拼中文名`);
    }
  }
}

// 组件目录对称门禁：新组件文件未挂画廊目录、或目录留死条目，均拦截。
{
  const uiIds = new Set(
    readdirSync(fromRoot("components/ui"))
      .filter((n) => n.endsWith(".tsx"))
      .map((n) => n.slice(0, -".tsx".length)),
  );
  const catalogText = readFileSync(fromRoot("gallery/catalog.tsx"), "utf8");
  const catalogIds = new Set([...catalogText.matchAll(/\be\("([a-z0-9-]+)"/g)].map((m) => m[1]));
  const UI_EXEMPT = new Map([["icon", "icon.tsx 由画廊图标段独立页承载，不入组件目录"]]);
  const CATALOG_EXTRA = new Map([
    ["chat", "chat 会话页入口单独成卡，非 components/ui 组件文件"],
    ["sidebar-user-menu", "sidebar.tsx 子组件 SidebarUserMenu 单独立条，见其条目 blocks 说明"],
  ]);
  for (const id of uiIds) {
    if (!catalogIds.has(id) && !UI_EXEMPT.has(id)) {
      findings.push(`components/ui/${id}.tsx catalog-mount 组件未挂画廊目录：到 gallery/catalog.tsx 增加 ${id} 条目并提供演示`);
    }
  }
  for (const id of catalogIds) {
    if (!uiIds.has(id) && !CATALOG_EXTRA.has(id)) {
      findings.push(`gallery/catalog.tsx catalog-mount 死条目 ${id} 无对应组件文件：删除条目或在此登记豁免并注明原因`);
    }
  }
}

// 页面模式侧边栏门禁：SettingsPage 与 ChatApp 必须用 Sidebar 组件。
for (const rel of ["gallery/pages.tsx", "chat/ChatApp.tsx"]) {
  const text = readFileSync(fromRoot(rel), "utf8");
  if (!text.includes("<SidebarProvider") || !text.includes("<Sidebar ") || !text.includes("<SidebarInset")) {
    findings.push(`${rel} pages-use-sidebar 页面必须用 Sidebar 组件搭侧边栏壳（SidebarProvider + Sidebar + SidebarInset）`);
  }
}

// Chat 侧栏搜索门禁：搜索入口双挂顶栏与侧栏，共用命令面板且不抢画廊 ⌘K。
{
  const rel = "chat/ChatApp.tsx";
  const text = readFileSync(fromRoot(rel), "utf8");
  const sidebarAt = text.indexOf("function WorkspaceSidebar");
  const headerStart = text.indexOf("<SidebarHeader", sidebarAt);
  const headerEnd = text.indexOf("</SidebarHeader>", headerStart);
  const headerRegion = headerStart >= 0 && headerEnd > headerStart ? text.slice(headerStart, headerEnd) : "";
  if (!headerRegion.includes('name="search"') || !headerRegion.includes("props.onSearch")) {
    findings.push(`${rel} chat-sidebar-search 侧栏头部搜索按钮缺失或未接线：补 Button 并 onPress={props.onSearch}`);
  }
  if ((text.match(/paletteOpen\.set\(true\)/g) ?? []).length < 2) {
    findings.push(`${rel} chat-sidebar-search 搜索入口未双挂：顶栏与侧栏须共用 paletteOpen 打开命令面板`);
  }
  if (!text.includes("<CommandPalette")) {
    findings.push(`${rel} chat-sidebar-search 命令面板缺失：搜索按钮须打开 CommandPalette`);
  }
  if (!text.includes("shortcut={false}")) {
    findings.push(`${rel} chat-sidebar-search 命令面板禁抢画廊 ⌘K：须显式 shortcut={false}`);
  }
}

// ACP 桥门禁：走 stdio 驱动四后端，禁止 HTTP 与密钥入库。
{
  const bridge = readFileSync(fromRoot("bridge/agent_bridge.go"), "utf8");
  if (!bridge.includes('RegisterFunctions("pally/agent"')) {
    findings.push("bridge/agent_bridge.go acp-bridge-contract 未注册 pally/agent.askAgent ACP 桥");
  }
  if (bridge.includes("net/http")) {
    findings.push("bridge/agent_bridge.go acp-bridge-contract 禁 HTTP 后端：改走 ACP stdio");
  }
  for (const marker of ["acp.NewClientSideConnection", "acp.ProtocolVersionNumber", "_ACP_CMD", "StackDescription", "\"code\""]) {
    if (!bridge.includes(marker)) {
      findings.push(`bridge/agent_bridge.go acp-bridge-contract 缺 ACP 契约：${marker}`);
    }
  }
  for (const backend of ["pi", "opencode", "claude", "codex"]) {
    if (!bridge.includes(`case "${backend}"`)) {
      findings.push(`bridge/agent_bridge.go acp-bridge-contract 缺 Agent 后端 ${backend}`);
    }
  }
  if (/sk-[A-Za-z0-9_-]{12,}/.test(bridge)) {
    findings.push("bridge/agent_bridge.go acp-bridge-contract 禁止写入 API Key：只从环境变量读取");
  }
}

// 书籍工作台门禁：书架展开章节目录 + 独立全部书籍网格/列表页（BookshelfPage）· 书内左悬浮历史会话（BookSessionsPanel）· 中正文与底部绝对定位悬浮框（ArtifactStage + Composer）· 顶栏右侧按需展开右栏生成物与探究（ExploreDrawer）。
{
  const app = readFileSync(fromRoot("chat/ChatApp.tsx"), "utf8");
  for (const marker of ["<ExploreHomePage", "<StudioApp", "<BookshelfPage", "<ReviewPage", "<SidebarMenuSub", "createWorkspaceStore", "<TodoPage", "<LibraryPage", "<IdeaPage"]) {
    if (!app.includes(marker)) {
      findings.push(`chat/ChatApp.tsx notebook-tri-pane 缺工作区结构：${marker}`);
    }
  }
  const store = readFileSync(fromRoot("chat/workspaceStore.ts"), "utf8");
  if (!store.includes("INITIAL_CHAPTERS") || !store.includes("saveManagedWorkspace")) {
    findings.push("chat/workspaceStore.ts notebook-tri-pane 缺初始章节或托管存储接线");
  }
  const shelf = readFileSync(fromRoot("chat/BookshelfPage.tsx"), "utf8");
  for (const marker of ["layout-grid", "name=\"list\"", "onOpenBook", "onOpenChapter"]) {
    if (!shelf.includes(marker)) {
      findings.push(`chat/BookshelfPage.tsx notebook-tri-pane 缺全部书籍网格/列表切换结构：${marker}`);
    }
  }
  const sessions = readFileSync(fromRoot("chat/studio/BookSessionsPanel.tsx"), "utf8");
  for (const marker of ["props.sessions", "onSelectSession", "onCreateSession", "筛选 Session"]) {
    if (!sessions.includes(marker)) {
      findings.push(`chat/studio/BookSessionsPanel.tsx notebook-tri-pane 缺左栏历史会话筛选结构：${marker}`);
    }
  }
  const studio = readFileSync(fromRoot("chat/studio/StudioApp.tsx"), "utf8");
  if (!studio.includes("const leftOpen = signal(false);")) {
    findings.push("chat/studio/StudioApp.tsx notebook-tri-pane 历史会话浮层必须默认收起（leftOpen = signal(false)）");
  }
  if (!studio.includes("absolute inset-y-0 left-0 z-20")) {
    findings.push("chat/studio/StudioApp.tsx notebook-tri-pane 历史会话面板必须以绝对定位悬浮遮挡方式呈现");
  }
  if (!studio.includes("const rightOpen = signal(false);")) {
    findings.push("chat/studio/StudioApp.tsx notebook-tri-pane 右侧边栏必须默认收起（rightOpen = signal(false)）");
  }
  if (!studio.includes("absolute bottom-4 left-6 right-6")) {
    findings.push("chat/studio/StudioApp.tsx notebook-tri-pane 正面缺底部绝对定位悬浮输入框");
  }
  if (!studio.includes("flex h-14 shrink-0 flex-row items-center border-b border-border")) {
    findings.push("chat/studio/StudioApp.tsx notebook-tri-pane 书内顶栏高度必须与侧栏头部等高（h-14）");
  }
  if (studio.includes("存灵感") || studio.includes("转待办") || studio.includes("搜索书籍与目录")) {
    findings.push("chat/studio/StudioApp.tsx notebook-tri-pane 书内顶栏右上角禁放存灵感、转待办或搜索按钮");
  }
}

// Studio 语音探究闭环门禁：文件导入、底部悬浮输入框原生语音识别与右侧边栏生成物/语音评分必须齐全。
{
  const studio = readFileSync(fromRoot("chat/studio/StudioApp.tsx"), "utf8");
  for (const marker of ["FilePicker", "Speech.start", "sendVoice", "slashMatches", "<Composer"]) {
    if (!studio.includes(marker)) {
      findings.push(`chat/studio/StudioApp.tsx studio-loops 缺结构：${marker}`);
    }
  }
  const drawer = readFileSync(fromRoot("chat/studio/ExploreDrawer.tsx"), "utf8");
  for (const marker of ["props.artifacts", "voiceScore", "生成物", "探究", "onSelectArtifact"]) {
    if (!drawer.includes(marker)) {
      findings.push(`chat/studio/ExploreDrawer.tsx studio-loops 右侧边栏缺生成物或探究结构：${marker}`);
    }
  }
  const data = readFileSync(fromRoot("chat/studio/data.ts"), "utf8");
  if (!data.includes("evaluateVoiceReply") || !data.includes("INITIAL_CHAPTERS")) {
    findings.push("chat/studio/data.ts studio-loops 缺语音评分引擎 evaluateVoiceReply 或章节数据 INITIAL_CHAPTERS");
  }
  const bridge = readFileSync(fromRoot("bridge/studio_picker_bridge.go"), "utf8");
  if (!bridge.includes("PickFiles") || !bridge.includes('Register("pally/studio"')) {
    findings.push("bridge/studio_picker_bridge.go studio-loops 文件选择器未接系统面板");
  }
}

// Studio 内核门禁：三类生成物形态（文稿/音视/展示，禁独立演练分类）与 ACP 深化链路完整。
{
  const main = readFileSync(fromRoot("main.go"), "utf8");
  if (!main.includes("chat/studio/*.tsx")) {
    findings.push("main.go studio-core embed 缺 chat/studio/*.tsx");
  }
  const studio = readFileSync(fromRoot("chat/studio/StudioApp.tsx"), "utf8");
  for (const marker of ["<BookSessionsPanel", "<ArtifactStage", "<ExploreDrawer", "askAgent(", "implOpen"]) {
    if (!studio.includes(marker)) {
      findings.push(`chat/studio/StudioApp.tsx studio-core 缺结构：${marker}`);
    }
  }
  const data = readFileSync(fromRoot("chat/studio/data.ts"), "utf8");
  if (data.includes('id: "practice"')) {
    findings.push("chat/studio/data.ts studio-core 禁单独拆分演练分类（practice）");
  }
  for (const skill of ["paper", "broadcast", "video", "slides", "image", "board"]) {
    if (!data.includes(`id: "${skill}"`)) {
      findings.push(`chat/studio/data.ts studio-core 缺 Skill ${skill}`);
    }
  }
}

// 工作区根高度门禁：Dialog 根 View 可接 class，页面与书内左右侧栏必须完整承接宿主高度。
{
  const dialog = readFileSync(fromRoot("components/ui/dialog.tsx"), "utf8");
  if (!dialog.includes("class?: string") || !dialog.includes("class={props.class}")) {
    findings.push("components/ui/dialog.tsx chat-root-height Dialog 根 View 未开放 class");
  }
  const drawer = readFileSync(fromRoot("chat/studio/ExploreDrawer.tsx"), "utf8");
  if (!drawer.includes("flex min-h-0 w-96 shrink-0 flex-col border-l") || !drawer.includes("min-h-full w-full flex-col justify-end")) {
    findings.push("chat/studio/ExploreDrawer.tsx chat-root-height 右栏缺满高容器或探究消息流未底部对齐");
  }
  for (const rel of ["chat/ChatApp.tsx", "chat/IdeaPage.tsx", "chat/LibraryPage.tsx", "chat/TodoPage.tsx", "chat/studio/StudioApp.tsx"]) {
    const app = readFileSync(fromRoot(rel), "utf8");
    if (!app.includes("flex min-h-0 flex-1 flex-col")) {
      findings.push(`${rel} chat-root-height 根 Dialog 缺高度承接 class`);
    }
  }
  const sessionsPanel = readFileSync(fromRoot("chat/studio/BookSessionsPanel.tsx"), "utf8");
  if (!sessionsPanel.includes("flex min-h-0 w-72 shrink-0 flex-col") || !sessionsPanel.includes("flex min-h-0 flex-1 flex-col border-r")) {
    findings.push("chat/studio/BookSessionsPanel.tsx chat-root-height 左栏历史会话浮层 Dialog 根缺高度承接 class 或内层缺 flex-1 铺满高度");
  }
  const stage = readFileSync(fromRoot("gallery/GalleryApp.tsx"), "utf8");
  const pageStage = stage.slice(stage.indexOf("function PageStage"), stage.indexOf("const ACCENTS"));
  if (!pageStage.includes("flex min-h-0 flex-1 flex-col p-4") || !pageStage.includes("flex min-h-0 flex-1 flex-col overflow-hidden")) {
    findings.push("gallery/GalleryApp.tsx chat-root-height PageStage 缺 flex/col 高度链");
  }
}

// Composer 形态门禁：ui/Composer 保持自适应；书内输入改为编辑区+工具栏卡片。
{
  const uiPath = "components/ui/composer.tsx";
  const ui = readFileSync(fromRoot(uiPath), "utf8");
  if (ui.includes("focus-within:ring")) {
    findings.push(`${uiPath} composer-unified 聚焦禁加环，只保留光标`);
  }
  for (const marker of ["setWrapped", "rounded-full", "setLeftSlot", "role=\"button\""]) {
    if (!ui.includes(marker)) {
      findings.push(`${uiPath} composer-unified 缺结构：${marker}`);
    }
  }
  const chat = readFileSync(fromRoot("chat/Composer.tsx"), "utf8");
  for (const banned of ["<ComposerActionGroup>", "minRows={"]) {
    if (chat.includes(banned)) {
      findings.push(`chat/Composer.tsx ai-composer-card 禁用旧结构：${banned}`);
    }
  }
  for (const marker of ["rounded-[20px]", "<Textarea", "arrow-up", "canSend", "props.onSubmit?.(text)", "setText(\"\")"]) {
    if (!chat.includes(marker)) {
      findings.push(`chat/Composer.tsx ai-composer-card 缺结构：${marker}`);
    }
  }
  const studio = readFileSync(fromRoot("chat/studio/StudioApp.tsx"), "utf8");
  for (const marker of ["ACP ·", "chevron-down", "pointer-events-none", "rounded-[10px]"]) {
    if (!studio.includes(marker)) {
      findings.push(`chat/studio/StudioApp.tsx ai-composer-card 工具栏缺结构：${marker}`);
    }
  }
}

// 待办拖拽编辑门禁：拖动换列与编辑保存必须同时存在。
{
  const rel = "chat/TodoPage.tsx";
  const text = readFileSync(fromRoot(rel), "utf8");
  for (const marker of ["onTouchStart", "onTouchEnd", "columnNameOf", "onLayout", "DialogPopup", "openEditor", "saveEdit"]) {
    if (!text.includes(marker)) {
      findings.push(`${rel} todo-drag-edit 待办交互缺结构：${marker}`);
    }
  }
}

// 设置页选项门禁：四选项须各有内容分支。
{
  const rel = "gallery/pages.tsx";
  const text = readFileSync(fromRoot(rel), "utf8");
  for (const id of ["profile", "notify", "security"]) {
    if (!text.includes(`tab() === "${id}"`)) {
      findings.push(`${rel} settings-tabs-real 设置选项 ${id} 无内容分支：点击只高亮不切页，须补 tab() === "${id}" 分支`);
    }
  }
  if (!text.includes("setColorScheme")) {
    findings.push(`${rel} settings-tabs-real 外观选项无真实接线：末段分支须调用 setColorScheme`);
  }
}

// 启动入口门禁：默认挂载 ChatApp，画廊仅由 :gallery 源码项目单独启动。
{
  const app = readFileSync(fromRoot("App.tsx"), "utf8");
  if (!app.includes("mount(ChatApp)") || app.includes("mount(GalleryApp)")) {
    findings.push("App.tsx entry-points 默认入口必须挂载 ChatApp，不得挂载 GalleryApp");
  }
  const galleryEntry = readFileSync(fromRoot(":gallery/GalleryApp.tsx"), "utf8");
  if (!galleryEntry.includes("mount(GalleryApp)")) {
    findings.push(":gallery/GalleryApp.tsx entry-points 画廊入口未挂载 GalleryApp");
  }
  const galleryMain = readFileSync(fromRoot(":gallery/main.go"), "utf8");
  if (!galleryMain.includes("os.DirFS") || !galleryMain.includes("var entry")) {
    findings.push(":gallery/main.go entry-points 必须从父目录源码现场编译画廊入口");
  }
  const galleryScript = readFileSync(fromRoot("scripts/dev-gallery.sh"), "utf8");
  if (!galleryScript.includes("exec nsgo dev :gallery")) {
    findings.push("scripts/dev-gallery.sh entry-points 必须转发到 nsgo dev :gallery");
  }
}

// 章节与学习闭环门禁：MDX 双轨编辑（所见即所得 MdxEditor + 源码直写）、右侧页边批注、FSRS 复习队列与托管存储（禁自选目录）。
{
  const stage = readFileSync(fromRoot("chat/studio/ArtifactStage.tsx"), "utf8");
  for (const marker of ["<MdxEditor", "bubbleMenu", "<MarginAnnotations", "docJSONToMdx", "mdxToDocJSON", "switchEditMode", "slashMenu", "citeMenu", "chapterToFullMdx", "morphTypedMdxTagBlocks", "setNodeAttrs", "WYSIWYG_STYLES"]) {
    if (!stage.includes(marker)) {
      findings.push(`chat/studio/ArtifactStage.tsx mdx-margin-editor 缺结构：${marker}`);
    }
  }
  const margin = readFileSync(fromRoot("chat/studio/MarginAnnotations.tsx"), "utf8");
  for (const marker of ["onApplyRewrite", "onConvertToCard", "onAskAI", "页边批注"]) {
    if (!margin.includes(marker)) {
      findings.push(`chat/studio/MarginAnnotations.tsx mdx-margin-editor 右侧页边批注缺结构：${marker}`);
    }
  }
  const review = readFileSync(fromRoot("chat/ReviewPage.tsx"), "utf8");
  for (const marker of ["previewFSRS", "submitFSRSReview", "syncReviewReminder", "generateStudyQuizzes"]) {
    if (!review.includes(marker)) {
      findings.push(`chat/ReviewPage.tsx fsrs-study-loop 复习页缺 FSRS 或提醒接线：${marker}`);
    }
  }
  const storage = readFileSync(fromRoot("bridge/storage_bridge.go"), "utf8");
  if (!storage.includes("managedDataDir") || !storage.includes("pally.sqlite") || !storage.includes(".mdx")) {
    findings.push("bridge/storage_bridge.go managed-storage 托管目录 SQLite + .mdx 落盘不完整");
  }
  if (storage.includes("PickDirectory") || storage.includes("SetDataDir")) {
    findings.push("bridge/storage_bridge.go managed-storage 禁止暴露用户自选数据目录");
  }
  const fsrs = readFileSync(fromRoot("bridge/fsrs_bridge.go"), "utf8");
  if (!fsrs.includes("go-fsrs/v3") || !fsrs.includes('RegisterFunctions("pally/fsrs"')) {
    findings.push("bridge/fsrs_bridge.go fsrs-study-loop 必须复用开源 go-fsrs/v3 并注册 pally/fsrs");
  }
}

// 探索页门禁：首屏只做主题建书，不陈列全书架概览。
{
  const explore = readFileSync(fromRoot("chat/ExploreHomePage.tsx"), "utf8");
  for (const banned of ["onOpenAllBooks", "props.notebooks", "statsOf", "<Each"]) {
    if (explore.includes(banned)) {
      findings.push(`chat/ExploreHomePage.tsx explore-no-bookshelf 禁用结构：${banned}`);
    }
  }
  if (!explore.includes("onCreateFromTopic") || !explore.includes("STARTER_TOPICS")) {
    findings.push("chat/ExploreHomePage.tsx explore-no-bookshelf 缺主题建书入口");
  }
}

if (findings.length > 0) {
  console.error(`静态门禁失败，共 ${findings.length} 条：`);
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}
console.log("静态门禁通过：无空回调、弹层进出场配平、无弹层布局过渡与半套过渡、画廊侧栏结构合规、组件目录对称、页面侧边栏合规、Chat 搜索合规、ACP 桥契约合规、NotebookLM 三栏闭环合规、卡片式 AI 输入框合规、Studio 九类工件与学习闭环合规、工作区根高度合规、待办拖拽编辑合规、设置选项真实切换、启动入口合规、MDX 双轨与右侧页边批注及 FSRS 托管存储闭环合规、探索页无书架块合规。");
