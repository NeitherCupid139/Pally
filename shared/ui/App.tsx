// 生产入口：只装配真实 AppView，不引入 UI 预览用的模拟桥。
import { mount } from "nsh"
import { AppView } from "./src/AppView"

mount(AppView)
