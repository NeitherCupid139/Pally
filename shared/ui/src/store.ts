// 本地持久化：直接用 `nsh` 0.3 的 `Storage`（按 key 存字符串、跨启动保留、
// 上限 5 MB、调用按序执行）。边界没变（ARCHITECTURE §2.6）：持久化的实现
// 仍在引擎/宿主侧，TSX 沙箱里只有这份 API 封装——2026-10-27 人工拍板采用。
//
// **接口是异步的**（Promise，`Storage` 的原口径）：读不能在启动时同步拿到，
// 调用方先渲染默认值、读到存量后异步回填（见 `App.tsx` 的 onboarded、
// `Home.tsx` 的布局信号）。写入建议 `void setItem(...).catch(() => {})`——
// 唯一的拒绝路径是写满 5 MB，这几个 key 都是小字符串。

import { Storage } from "nsgo"

export function getItem(key: string): Promise<string | null> {
  return Storage.getItem(key)
}

export function setItem(key: string, value: string): Promise<void> {
  return Storage.setItem(key, value)
}

export function removeItem(key: string): Promise<void> {
  return Storage.removeItem(key)
}
