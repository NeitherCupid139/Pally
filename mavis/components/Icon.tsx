// [INPUT]: 依赖 nsgo 的 Image 与 ../assets 的 iconUri
// [OUTPUT]: 导出 Icon（按名称与前景色渲染参考页面的原始 SVG 图标）
// [POS]: mavis/components 的图标层。图标路径取自参考页面，保留 1:1 形状，仅替换 currentColor。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Image } from "nsgo";
import { iconUri } from "../assets";

export function Icon(props: {
  name: string;
  size?: number;
  color?: string;
  style?: Record<string, unknown>;
}) {
  const size = props.size ?? 18;
  return (
    <Image
      src={iconUri(props.name, props.color ?? "#171717")}
      alt=""
      style={{ width: size, height: size, flexShrink: 0, ...(props.style ?? {}) }}
    />
  );
}
