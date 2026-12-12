// 静态门禁（无依赖，node 直接跑）：空回调 + 弹层动画完整性 + 弹层禁布局过渡 + 画廊侧栏结构。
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

if (findings.length > 0) {
  console.error(`静态门禁失败，共 ${findings.length} 条：`);
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}
console.log("静态门禁通过：无空回调、弹层进出场配平、无弹层布局过渡与半套过渡、画廊侧栏结构合规、组件目录对称、页面侧边栏合规、设置选项真实切换。");
