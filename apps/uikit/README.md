# apps/uikit —— HeroUI 组件的 NSH（nsh.dev）复刻

[heroui.com/en/docs/react/components](https://heroui.com/en/docs/react/components) 的
**70 个组件**在这里用 NSH TSX 重做了一遍，并带一个可在
「移动端 / 平板 / 网页端 / 桌面端」四种宽度下查看的预览器。零业务逻辑，不含任何
Pally 的产品语义——它只是一套设计系统实现 + 组件画廊。

```
apps/uikit
├── App.tsx                  入口：预览外壳（顶栏 / 视口切换 / 侧栏 / 示例页）
├── nsh.json                 主题：HeroUI 的 token 表（明/暗两套）+ Tailwind 扩展
├── src/theme.ts             非 token 常量：圆角阶梯、缓动、阴影（按外观取）
├── src/lib.ts               cn / sx / 断点
├── src/viewport.tsx         视口模拟与画框、明暗切换
├── src/components/          复刻的 HeroUI 组件（按上游的 *.css 分文件）
│   ├── Icon.tsx             58 个 24×24 描边图标（Canvas + Path2D）
│   ├── Button.tsx           Button / ButtonWithIcon
│   ├── Display.tsx          Surface Card Alert Chip Badge Avatar(Kbd…)…
│   ├── Forms.tsx            Input TextField TextArea Checkbox Radio Switch …
│   ├── Toast.tsx            Toast + Toaster（生命周期）
│   └── …
├── src/gallery/             每个组件的示例页（对应文档站的组件页）
│   ├── Page.tsx             Page / Example / Row 版式
│   ├── Shell.tsx            预览外壳（导航 / 顶栏 / 画框）
│   └── index.ts             70 个组件的索引（分组与文档站一致）
├── scripts/derive-theme.py  HeroUI 变量表 → nsh.json 的 token 表
└── App.test.tsx             一个"每页都能渲染"的冒烟测试（4 种视口 × 每页）
```

## 跑起来

```bash
nsh check apps/uikit                 # 类型检查（TS 7）
nsh test  apps/uikit                 # 7 个冒烟测试：索引齐全 + 每页在 4 种视口/深色下都能渲染
nsh run   apps/uikit --target macos  # 桌面端（AppKit 窗口）
nsh run   apps/uikit --target web    # 网页端（浏览器；开发服务器同一端口）
nsh run   apps/uikit --target ios    # 移动端（iOS 模拟器，iPhone 画框）
nsh run   apps/uikit --target android # 移动端（Android 模拟器/真机）
nsh package apps/uikit --target web  # 静态站产物
```

`nsh` 版本锁 **0.2.0**（与 `shared/ui`、`apps/desktop` 一致），见
`docs/SPEC-TECH-STACK.md` §7。

## 三种"显示效果"是怎么给的

两层，缺一不可：

1. **应用内视口切换**（顶栏）。选「移动端 390 / 平板 768 / 网页端 1280 /
   桌面端 1512 / 自适应」后，示例页被装进对应宽度的画框里**按该宽度真实重排**
   （不是缩放）。每个示例的响应式判断读 `frameWidth()`（`src/viewport.tsx`），
   所以窄画框里表单变一列、工具条折成竖排、表头换短文案。
2. **三种真机**。上面的命令各跑一遍：macOS 窗口 / 浏览器 / iOS 模拟器。
   同一条 `nsh run` 换成 target 就是另一端的原生控件与交互。

## 主题是怎么来的（重要）

HeroUI 的组件 CSS 全读 CSS 自定义属性，且用 `oklch()` 与
`color-mix(in oklab, …)` 现算派生色。NSH 没有 CSS 变量，`color-mix` 也没有，
但每个 **theme token** 都要一个具体值。所以：

1. `scripts/derive-theme.py` 从上游
   `packages/styles/themes/default/variables.css`（v3 分支）解析 `:root` /
   `.light` / `.dark` 三张变量表；
2. 按 CSS Color 4/5 的定义求值：`var()` 递归、`color-mix()` 的**预乘 alpha**
   插值、oklch → sRGB；
3. 结果写进 `nsh.json` 的 `theme.cssVars.theme` / `.dark`，明暗各 66 个 token。

于是 `bg-surface`、`text-accent-soft-foreground`、`rounded-(--radius)` 这类类名
在两个外观下自动取各自的值（不用写 `dark:`），Canvas 里用 `token("accent")`
也拿到同一个颜色。上游改色后重跑脚本即可：

```bash
curl -fsSL https://raw.githubusercontent.com/heroui-inc/heroui/v3/packages/styles/themes/default/variables.css -o /tmp/hv.css
python3 scripts/derive-theme.py /tmp/hv.css > /tmp/theme.json
# 把 light / dark 两个对象拷进 nsh.json 的 theme.cssVars
```

阴影不属于 token（NSH 的 theme 只存颜色/长度/字体），放在 `src/theme.ts`，
按 `colorScheme()` 在明暗两组之间切。

## 组件清单（70）

与 HeroUI 文档侧边栏一一对应（Typography / Link 两个排版组件不在本 kit 里）。
下表里 ✔ 表示该组件有示例页并已通过冒烟测试。

| 分组 | 组件 |
| --- | --- |
| 按钮 | Button ✔ · ButtonGroup ✔ · ToggleButton ✔ · ToggleButtonGroup ✔ · Toolbar ✔ |
| 展示 | Surface ✔ · Card ✔ · Alert ✔ · Chip ✔ · Badge ✔ · Avatar ✔ · AvatarGroup ✔ · Separator ✔ · Kbd ✔ · CloseButton ✔ · Skeleton ✔ · Spinner ✔ · ScrollShadow ✔ |
| 表单 | Input ✔ · TextField ✔ · TextArea ✔ · InputGroup ✔ · InputOTP ✔ · SearchField ✔ · NumberField ✔ · Checkbox ✔ · CheckboxGroup ✔ · RadioGroup ✔ · Switch ✔ · Select ✔ · Label ✔ · Description ✔ · FieldError ✔ · Fieldset ✔ · Form ✔ |
| 导航 | Tabs ✔ · Accordion ✔ · Disclosure ✔ · DisclosureGroup ✔ · Breadcrumbs ✔ · Pagination ✔ |
| 浮层 | Modal ✔ · AlertDialog ✔ · Drawer ✔ · Sheet ✔ · Dropdown ✔ · Popover ✔ · Tooltip ✔ · Toast ✔ |
| 数据 | Table ✔ · ProgressBar ✔ · ProgressCircle ✔ · Meter ✔ |
| 日期 | Calendar ✔ · RangeCalendar ✔ · DateField ✔ · DatePicker ✔ · DateRangePicker ✔ · TimeField ✔ |
| 颜色 | ColorPicker ✔ · ColorArea ✔ · ColorSlider ✔ · ColorField ✔ · ColorSwatch ✔ · ColorSwatchPicker ✔ |
| 集合 | ListBox ✔ · TagGroup ✔ · Slider ✔ · Autocomplete ✔ · ComboBox ✔ |

## 边界（inherited 自仓库约定）

1. **零业务逻辑**：这里只画界面。没有任务状态机、没有策略判定、不碰 IPC。
2. **不复用 `shared/ui`**：那是 Pally 自己的界面；本 kit 是独立 app（自己的
   `nsh.json` id：`dev.pally.uikit`），两者只共享 nsh 版本。
3. **不联网**：没有 `capabilities` 声明，所有示例用本地素材与首字母头像。
4. **不做视觉验证**：仓库约定视觉由人工确认（`AGENTS.md`）。这里只保证
   `nsh check` / `nsh test` 通过；具体观感请照上面四条 `nsh run` 亲自看。

## 与 HeroUI 的差异

逐条记在 [`COMPAT.md`](COMPAT.md)：从"CSS 变量怎么变成 token"到"哪个组件少了
React Aria 的国际化引擎"。每条都标了影响范围与是否可接受。
