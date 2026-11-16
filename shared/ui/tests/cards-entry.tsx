// 卡片一览页的测试入口：把 CardsPage 单独挂上，问一问回显成一行横幅，
// 供 ui.test.tsx 断言「点了问一问 → onAsk 收到示例问题」。

import { Text, View, mount, signal } from "nsh"
import CardsPage from "../src/components/CardsGallery"

const asked = signal("")

function Entry() {
  return (
    <View style={{ flex: 1, paddingTop: 16, backgroundColor: "#FAFAF9" }}>
      <CardsPage onAsk={(text) => asked.set(text)} />
      <If when={asked() !== ""}>
        <View testID="asked-echo" style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
          <Text>{`已问：${asked()}`}</Text>
        </View>
      </If>
    </View>
  )
}

mount(Entry)
