// [INPUT]: 依赖 nsgo/ui 的 Toasts，依赖 nsgo 的 signal，依赖 ./utils
// [OUTPUT]: 导出 ToastProvider 与 toastManager 单例
// [POS]: components/ui 的通知门面。Provider 挂载全局栈；相同内容复用同一 ID，重复触发原地刷新而不排队。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, View, type JSX } from "nsgo";
import { Toasts, type ToastsRef } from "nsgo/ui";

export type ToastType = "plain" | "info" | "success" | "warning" | "error" | "loading";

export interface ToastOptions {
  id?: string;
  title: string;
  description?: string;
  type?: ToastType;
  actionLabel?: string;
  duration?: number;
}

export type ToastPosition = "bottom-right" | "bottom-left" | "top-right" | "top-left" | "bottom-center" | "top-center";

const refSignal = signal<ToastsRef | null>(null);
const ids = new Map<string, string>();
const MAX_TRACKED_IDS = 64;
let counter = 0;

function keyOf(options: ToastOptions): string {
  return options.id ?? [options.type ?? "plain", options.title, options.description ?? "", options.actionLabel ?? ""].join("\u0000");
}

class ToastManager {
  async add(options: ToastOptions): Promise<string> {
    const key = keyOf(options);
    let id = ids.get(key);
    if (!id) {
      counter += 1;
      id = `pally-toast-${counter}`;
      ids.set(key, id);
      if (ids.size > MAX_TRACKED_IDS) {
        const oldest = ids.keys().next().value;
        if (oldest !== undefined) ids.delete(oldest);
      }
    }
    const show = refSignal()?.show;
    if (!show) return id;
    const shownId = await show({
      id,
      type: options.type ?? "plain",
      title: options.title,
      description: options.description ?? "",
      action: options.actionLabel ?? "",
      duration: options.duration ?? 5000,
    } as never);
    return shownId || id;
  }
  close(id: string) {
    refSignal()?.dismiss(id);
  }
  closeAll() {
    refSignal()?.dismissAll();
  }
  success(title: string, description?: string) {
    return this.add({ title, description, type: "success" });
  }
  error(title: string, description?: string) {
    return this.add({ title, description, type: "error" });
  }
  info(title: string, description?: string) {
    return this.add({ title, description, type: "info" });
  }
  warning(title: string, description?: string) {
    return this.add({ title, description, type: "warning" });
  }
  loading(title: string, description?: string) {
    return this.add({ title, description, type: "loading", duration: 0 });
  }
}

export const toastManager = new ToastManager();

const PLACEMENT: Record<ToastPosition, string> = {
  "bottom-right": "bottomEnd",
  "bottom-left": "bottomStart",
  "top-right": "topEnd",
  "top-left": "topStart",
  "bottom-center": "bottomCenter",
  "top-center": "topCenter",
};

export function ToastProvider(props: { position?: ToastPosition; children?: JSX.Element }) {
  return (
    <View class="flex-1">
      {props.children}
      <Toasts
        ref={(r: ToastsRef | null) => refSignal.set(r)}
        placement={(PLACEMENT[props.position ?? "bottom-right"] ?? "bottomEnd") as never}
        closeAccessibilityLabel="关闭通知"
      />
    </View>
  );
}
