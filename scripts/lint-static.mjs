// 静态门禁（无依赖，node 直接跑）：空回调 + 弹层动画完整性 + 弹层禁布局过渡 + 画廊侧栏结构 + 组件目录对称 + 启动入口。
// 规则：
//   1. empty-handler：onPress/onSelect/onChange/onSubmit/onQueryChange/onOpenChange 的空回调 `() => {}` 判失败（演示面假交互）。
//   2. popup-motion-pair：components/ui 内每文件的 StartingClass 出现次数须等于 EndingClass（弹层进场须配出场）。
//   3. popup-transition-all：popupClass/backdropClass 行含 transition-all 判失败（弹层过渡一律普通 transition + MOTION 档时长类）。
//   4. partial-transition-style：popupStyle/style 只带 transitionTimingFunction 判失败（缓动须与 transitionProperty/transitionDuration 同对象给出）。
//   5. gallery-sidebar-structure：画廊侧栏图标段禁搜索 Input；页面段禁首页行；页面条目只用英文名。
//   6. overlay-token：components/ui 内锚定弹层的 offset/margin 禁数字字面量、placement/align 禁方向字面量，一律引 ./overlay 令牌组。
//   7. catalog-mount：画廊目录与 components/ui 组件文件一一对称。
//   8. pages-use-sidebar：画廊页面必须以 Sidebar 搭侧边栏壳。
//  9. entry-points：默认 App.tsx 挂载 EditorApp，画廊仅由 :gallery 源码项目启动。
//  10. workspace-root-height：Dialog 根开放 class，画廊页面舞台完整承接高度。
//  11. composer-unified：ui/Composer 保持换行自适应与聚焦无环。
//  12. claude-counts：根 CLAUDE.md 的目录计数句与磁盘实况一致（mavis/editor 界面组件数、components/ui 组件与文件数、画廊分册数、scripts 文件数）。
//  13. ui-l2-coverage：components/ui/CLAUDE.md 成员清单与目录内 ts/tsx 文件一一对称。
//  14. motion-token：components/ui 代码行禁硬编码时长（duration-数字类、transitionDuration/animationDuration 字面量、AnimatedValue duration 数字），一律引 ./motion 令牌。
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

for (const dir of ["components", "gallery"]) {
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
  const headerStart = text.indexOf("headerLeft={");
  const headerEnd = text.indexOf("onSearch=", headerStart);
  const headerRegion = headerStart >= 0 && headerEnd > headerStart ? text.slice(headerStart, headerEnd) : "";
  if (!text.includes("<Sidebar")) {
    findings.push(`${rel} gallery-sidebar-structure 未使用 Sidebar 搭侧栏`);
  }
  if (text.includes("搜索图标")) {
    findings.push(`${rel} gallery-icons-search 图标段侧栏禁搜索框：删除图标搜索 Input（过滤由图标行点击驱动）`);
  }
  if (!headerRegion) {
    findings.push(`${rel} gallery-icons-search 未定位到 Sidebar headerLeft 区域，门禁失效`);
  } else if (headerRegion.includes("<Input") && !headerRegion.includes('section() !== "icons"')) {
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
  for (const id of uiIds) {
    if (!catalogIds.has(id) && !UI_EXEMPT.has(id)) {
      findings.push(`components/ui/${id}.tsx catalog-mount 组件未挂画廊目录：到 gallery/catalog.tsx 增加 ${id} 条目并提供演示`);
    }
  }
  for (const id of catalogIds) {
    if (!uiIds.has(id)) {
      findings.push(`gallery/catalog.tsx catalog-mount 死条目 ${id} 无对应组件文件：删除条目`);
    }
  }
}

// 页面模式侧边栏门禁：画廊页面必须用 Sidebar 搭侧边栏壳。
{
  const rel = "gallery/pages.tsx";
  const text = readFileSync(fromRoot(rel), "utf8");
  if (!text.includes("<Sidebar")) {
    findings.push(`${rel} pages-use-sidebar 页面必须用 Sidebar 搭侧边栏壳`);
  }
}


// 启动入口门禁：默认挂载 MavisApp，画廊由仓库根 main.go 以 PALLY_GALLERY=1 + 字面量入口挂载以保证原生 TSX 热更新。
{
  const app = readFileSync(fromRoot("App.tsx"), "utf8");
  if (!app.includes("mount(MavisApp)") || app.includes("mount(GalleryApp)")) {
    findings.push("App.tsx entry-points 默认入口必须挂载 MavisApp，不得挂载 GalleryApp");
  }
  const galleryEntry = readFileSync(fromRoot("Gallery.tsx"), "utf8");
  if (!galleryEntry.includes("mount(GalleryApp)")) {
    findings.push("Gallery.tsx entry-points 画廊入口未挂载 GalleryApp");
  }
  const mainGo = readFileSync(fromRoot("main.go"), "utf8");
  if (!mainGo.includes('compiler.App(src, "Gallery.tsx")')) {
    findings.push('main.go entry-points 画廊入口须为根目录字面量 compiler.App(src, "Gallery.tsx") 以加载 theme.yaml 并启用 TSX 热更新');
  }
  const galleryScript = readFileSync(fromRoot("scripts/dev-gallery.sh"), "utf8");
  if (!galleryScript.includes("PALLY_GALLERY=1 nsgo dev")) {
    findings.push("scripts/dev-gallery.sh entry-points 必须从仓库根以 PALLY_GALLERY=1 nsgo dev 启动画廊");
  }
}

// 工作区根高度门禁：Dialog 根 View 可接 class，画廊页面舞台必须完整承接宿主高度。
{
  const dialog = readFileSync(fromRoot("components/ui/dialog.tsx"), "utf8");
  if (!dialog.includes("class?: string") || !dialog.includes("class={props.class}")) {
    findings.push("components/ui/dialog.tsx chat-root-height Dialog 根 View 未开放 class");
  }
  const stage = readFileSync(fromRoot("gallery/GalleryApp.tsx"), "utf8");
  const pageStage = stage.slice(stage.indexOf("function PageStage"), stage.indexOf("const ACCENTS"));
  if (!pageStage.includes("flex min-h-0 flex-1 flex-col p-4") || !pageStage.includes("flex min-h-0 flex-1 flex-col overflow-hidden")) {
    findings.push("gallery/GalleryApp.tsx chat-root-height PageStage 缺 flex/col 高度链");
  }
}

// Composer 形态门禁：components/ui/composer 保持首页同源卡片形态与聚焦无环。
{
  const uiPath = "components/ui/composer.tsx";
  const ui = readFileSync(fromRoot(uiPath), "utf8");
  if (ui.includes("focus-within:ring")) {
    findings.push(`${uiPath} composer-unified 聚焦禁加环，只保留光标`);
  }
  for (const marker of ["rounded-[20px]", "multiline", "showScrollButton", 'role="button"']) {
    if (!ui.includes(marker)) {
      findings.push(`${uiPath} composer-unified 缺结构：${marker}`);
    }
  }
}

// 根地图计数门禁：CLAUDE.md 手写计数与目录实况一致。
{
  const rel = "CLAUDE.md";
  const text = readFileSync(fromRoot(rel), "utf8");
  const filesIn = (dir) => readdirSync(fromRoot(dir)).filter((n) => statSync(join(fromRoot(dir), n)).isFile());
  const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const checks = [
    {
      name: "mavis 界面组件",
      re: /mavis\/:[^\n]*components\/ (\d+) 个界面组件/,
      actual: () => filesIn("mavis/components").filter((n) => n.endsWith(".tsx")).length,
    },
    {
      name: "components/ui coss 组件",
      re: /components\/ui\/:[^\n]*（(\d+) 个 coss 组件 \+ DatePicker\/Icon）/,
      actual: () => filesIn("components/ui").filter((n) => n.endsWith(".tsx") && n !== "date-picker.tsx" && n !== "icon.tsx").length,
    },
    {
      name: "components/ui tsx 文件",
      re: /components\/ui\/:[^\n]*?(\d+) 个 tsx 文件/,
      actual: () => filesIn("components/ui").filter((n) => n.endsWith(".tsx")).length,
    },
    {
      name: "gallery 演示分册",
      re: /gallery\/:[^\n]*演示分册([一二三四五六七八九十])册/,
      parse: (m) => CN_NUM[m[1]],
      actual: () => filesIn("gallery").filter((n) => /^demos-.+\.tsx$/.test(n) && n !== "demos-all.tsx").length,
    },
    {
      name: "editor 界面组件",
      re: /editor\/:[^\n]*components\/ (\d+) 个界面组件/,
      actual: () => filesIn("editor/components").filter((n) => n.endsWith(".tsx")).length,
    },
    {
      name: "scripts 文件",
      re: /scripts\/:[^\n]*，(\d+) 个文件/,
      actual: () => filesIn("scripts").length,
    },
  ];
  for (const check of checks) {
    const m = text.match(check.re);
    if (!m) {
      findings.push(`${rel} claude-counts 未找到「${check.name}」计数句，门禁失效`);
      continue;
    }
    const claimed = check.parse ? check.parse(m) : Number(m[1]);
    const actual = check.actual();
    if (claimed !== actual) {
      findings.push(`${rel} claude-counts ${check.name} 计数 ${claimed} ≠ 实况 ${actual}`);
    }
  }
  const tsMatch = text.match(/components\/ui\/:[^\n]*\+ ([a-z/-]+) (\d+) 个 ts 文件/);
  if (!tsMatch) {
    findings.push(`${rel} claude-counts 未找到「components/ui ts 文件」计数句，门禁失效`);
  } else {
    const claimedNames = tsMatch[1].split("/").sort().join("/");
    const claimedCount = Number(tsMatch[2]);
    const actualNames = filesIn("components/ui").filter((n) => n.endsWith(".ts")).map((n) => n.slice(0, -3)).sort();
    if (claimedCount !== actualNames.length || claimedNames !== actualNames.join("/")) {
      findings.push(`${rel} claude-counts components/ui ts 文件清单 ${tsMatch[1]}（${claimedCount}）≠ 实况 ${actualNames.join("/")}（${actualNames.length}）`);
    }
  }
}

// 组件库 L2 覆盖门禁：成员清单与目录内 ts/tsx 文件一一对称。
{
  const rel = "components/ui/CLAUDE.md";
  const text = readFileSync(fromRoot(rel), "utf8");
  const listed = new Set([...text.matchAll(/^  ([A-Za-z0-9._-]+\.(?:tsx|ts)):/gm)].map((m) => m[1]));
  const actual = new Set(readdirSync(fromRoot("components/ui")).filter((n) => /\.(tsx|ts)$/.test(n)));
  for (const n of actual) {
    if (!listed.has(n)) findings.push(`${rel} ui-l2-coverage 缺成员条目：${n}`);
  }
  for (const n of listed) {
    if (!actual.has(n)) findings.push(`${rel} ui-l2-coverage 死成员条目：${n}`);
  }
}

// 动效令牌门禁：components/ui 代码行禁硬编码时长，一律引 ./motion 的 MOTION / MOTION_LOOP。
{
  for (const file of walk(fromRoot("components/ui"))) {
    const rel = relative(root, file);
    if (rel === "components/ui/motion.ts") continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      const code = line.trim();
      if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*")) return;
      if (/\bduration-\d+\b/.test(code)) {
        findings.push(`${rel}:${i + 1} motion-token 类名时长硬编码（引 MOTION.*.className）：${code}`);
      }
      if (/\b(transitionDuration|animationDuration):\s*["']?\d/.test(code)) {
        findings.push(`${rel}:${i + 1} motion-token 内联时长硬编码（引 MOTION.*.ms/value 或 MOTION_LOOP）：${code}`);
      }
      if (rel !== "components/ui/toast.tsx" && /\bduration:\s*\d+/.test(code)) {
        findings.push(`${rel}:${i + 1} motion-token AnimatedValue 时长硬编码（引 MOTION.*.value）：${code}`);
      }
    });
  }
}

if (findings.length > 0) {
  console.error(`静态门禁失败，共 ${findings.length} 条：`);
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}
console.log("静态门禁通过：无空回调、弹层进出场配平、无弹层布局过渡与半套过渡、画廊侧栏结构合规、组件目录对称、页面侧边栏合规、启动入口合规、工作区根高度合规、卡片式 AI 输入框合规、根地图计数一致、组件 L2 覆盖完整、动效令牌统一。");
