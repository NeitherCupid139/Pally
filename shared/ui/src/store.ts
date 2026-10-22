// 轻量本地状态：只在本次运行内保留（NSH 0.1.1 未导出 `nsh/storage`）。
//
// 架构上这是**正确**的位置划分（ARCHITECTURE §2.3 / §2.6）：
// 跨启动持久化属于 **Platform Host Adapter**（宿主原生代码 + `pally` CLI），
// 不属于 TSX 沙箱。这里提供同签名接口，宿主接入后替换实现即可。

const mem = new Map<string, string>()

export function getItem(key: string): string | null {
  return mem.has(key) ? (mem.get(key) as string) : null
}

export function setItem(key: string, value: string): void {
  mem.set(key, value)
}

export function removeItem(key: string): void {
  mem.delete(key)
}
