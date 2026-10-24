// Pally UI Kit —— HeroUI（heroui.com/en/docs/react/components）的 nsh 复刻。
//
// 结构：
//   App.tsx            入口（挂载）+ 预览外壳
//   src/components/    复刻的 HeroUI 组件（每个文件对应上游的一组 *.css）
//   src/gallery/       每个组件的示例页（对应文档站的组件页）
//   src/theme.ts       HeroUI CSS 变量 → nsh theme token 的说明与非 token 常量
//   nsh.json           `theme.cssVars`：由 scripts/derive-theme.py 从上游
//                      variables.css 离线求值出来的 token 表（明/暗两套）
//
// 三档视口：顶栏切「移动端 390 / 平板 768 / 网页端 1280 / 桌面端 1512 / 自适应」，
// 示例按所选宽度真实重排。真机三端：见 README 的三条 `nsh run` 命令。

import { mount, signal, Text, View } from "nsh"
import { token } from "nsh"
import { GROUPS } from "./src/gallery"
import { NavList, Stage, TopBar, ViewportBar } from "./src/gallery/Shell"
import { hostWidth } from "./src/viewport"
import { Icon } from "./src/components/Icon"
import { Toaster } from "./src/components/Toast"

const tc = (n: string) => token(n as never)

/** 当前选中的组件（默认落第一个）。 */
const picked = signal(GROUPS[0]?.entries[0]?.name ?? "")
/** 窄窗口下侧栏折叠成覆盖层。 */
const navOpen = signal(false)

/** 侧栏在窄窗口里是否折叠（< 900pt 就折起来，给示例让位置）。 */
const navCollapsed = () => hostWidth() < 900

function currentPage() {
  for (const g of GROUPS) {
    for (const e of g.entries) {
      if (e.name === picked()) return e
    }
  }
  return GROUPS[0]?.entries[0]
}

function App() {
  return (
    <View style={{ flex: 1, backgroundColor: tc("background") }}>
      <TopBar />
      <ViewportBar
        navOpen={navOpen()}
        onToggleNav={navCollapsed() ? () => navOpen.update((v) => !v) : undefined}
      />
      <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
        {/* 宽窗口：常驻侧栏。窄窗口：按需覆盖在示例上方。 */}
        <If when={!navCollapsed()}>
          <View
            style={{
              flexGrow: 0,
              flexShrink: 0,
              minHeight: 0,
              borderRightWidth: 1,
              borderRightColor: tc("border"),
            }}
          >
            <NavList
              groups={GROUPS}
              current={picked()}
              onPick={(name) => {
                picked.set(name)
                navOpen.set(false)
              }}
            />
          </View>
        </If>
        <Stage>
          <View style={{ flex: 1, backgroundColor: tc("background") }}>
            {renderCurrent()}
          </View>
        </Stage>
      </View>

      {/* 窄窗口的抽屉导航 */}
      <If when={navCollapsed() && navOpen()}>
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            minHeight: 0,
            backgroundColor: tc("background"),
            boxShadow: "0 10px 40px rgba(0,0,0,0.2)",
          }}
        >
          <NavList
            groups={GROUPS}
            current={picked()}
            onPick={(name) => {
              picked.set(name)
              navOpen.set(false)
            }}
          />
        </View>
      </If>
      <Toaster />
    </View>
  )
}

/**
 * 渲染当前选中的示例页。
 *
 * 注意：这里必须把 `currentPage()` 读在 **JSX 表达式里**——它是响应式的，写在
 * 组件体里只会求值一次（切换组件时页面不跟着变，踩过一次）。
 */
function renderCurrent() {
  const page = currentPage()
  if (!page) return <Empty />
  return page.render()
}

function Empty() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}>
      <Icon name="search" size={24} color={tc("muted")} />
      <Text style={{ fontSize: 14, color: tc("muted") }}>没有这个组件</Text>
    </View>
  )
}

mount(App)
