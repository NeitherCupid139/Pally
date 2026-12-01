// Icons 的底座 —— `createIcons(table)` 造一个图标组件，表由调用方给。
//
// 为什么拆出工厂：全量 lucide（1908 个，约 320KB）只有画廊的 Icons 页需要；
// 主 app（`shared/ui`）与画廊套件加起来用到的名字百来个，没必要每个包都驮
// 全量。所以「画法」（本文件：Canvas + Path2D / SF Symbol 分流 / 实心 / 描边）
// 只写一份，**数据表由入口模块给**：
//
// - `shared/components/src/Icons.tsx` → `icons-used.ts`（生成物：两个 app 里
//   真的出现过的名字）；
// - `apps/gallery/src/demos-icons.tsx` → 自己 `createIcons(ICONS)` 造一份全量
//   的，只服务这页的字形总表。
//
// 两条路的尺寸 / 颜色由调用方给同一组值，换宿主不跳版。

import { Canvas, Path2D, type CanvasRenderingContext2D, type ViewStyle } from "nsgo";
import { nativeComponent } from "nsgo";
import { hasNative } from "./native";
import { BRAND, type BrandName } from "./icons-brand";
import { SF_SYMBOL } from "./sf-symbols";

/** 宿主原生 SF Symbol（`apps/desktop/src/chrome.rs` / `apps/mobile/Pally/PallyGlassComponents.swift`）。 */
const SFSymbol = nativeComponent<
	{ name: string; color: string; pointSize: number; weight: string },
	{}
>("PallySFSymbol", { props: ["name", "color", "pointSize", "weight"] });

/** 需要**填充**（不描边）的字形：收藏星、媒体控件、省略号。lucide 原版是描边，
 *  Pally 的这套界面从第一版就画实心（2026-11 统一到全量表时保留观感）。 */
const SOLID = new Set<string>(["star", "play", "pause", "ellipsis"]);

export interface IconsProps<N extends string> {
	/** 表里的图标名（lucide 原名 kebab）或品牌标名（`github`）。 */
	name: N | BrandName;
	/** 边长（正方形），默认 18。 */
	size?: number;
	/** 前景色，默认 `#141414`。 */
	color?: string;
	/** 线宽（24 视框单位），默认 1.75。 */
	weight?: number;
	/** 线宽的旧名（产品侧沿用），`weight` 优先。 */
	strokeWidth?: number;
	/** 苹果平台的符号粗细；默认 `regular`。 */
	symbolWeight?: "regular" | "medium" | "semibold" | "bold";
	style?: ViewStyle;
}

interface CachedSubpath {
	path: Path2D;
	filled: boolean;
}

/** SVG 路径缓存：避免每次组件绘制/滚动/悬停重绘时重复进行字符串分割与 Path2D 构造 */
const PATH_CACHE = new Map<string, CachedSubpath[]>();

function getCachedSubpaths(d: string, solid: boolean): CachedSubpath[] {
	const key = solid ? `s:${d}` : `o:${d}`;
	let cached = PATH_CACHE.get(key);
	if (!cached) {
		cached = d.split("|").map((part) => {
			const filled = solid || part.startsWith("*");
			const path = new Path2D(filled ? part.replace(/^\*/, "") : part);
			return { path, filled };
		});
		PATH_CACHE.set(key, cached);
	}
	return cached;
}

const BRAND_PATH_CACHE = new Map<string, Path2D>();

function getBrandPath(mark: string): Path2D {
	let cached = BRAND_PATH_CACHE.get(mark);
	if (!cached) {
		cached = new Path2D(mark);
		BRAND_PATH_CACHE.set(mark, cached);
	}
	return cached;
}

/**
 * 画一个 lucide 图标。
 * 子图形按 `|` 分隔；前置 `*` 的子图形是 lucide 里带 `fill` 的那类（点、箭头），
 * 照 lucide 自己的渲染方式「描边 + 填充」同色。
 */
function paint(
	ctx: CanvasRenderingContext2D,
	d: string,
	color: string,
	lineWidth: number,
	solid: boolean,
) {
	const subpaths = getCachedSubpaths(d, solid);
	for (let i = 0; i < subpaths.length; i++) {
		const sp = subpaths[i];
		if (sp.filled) {
			ctx.fillStyle = color;
			ctx.fill(sp.path);
		}
		if (!solid) {
			ctx.lineWidth = lineWidth;
			ctx.strokeStyle = color;
			ctx.stroke(sp.path);
		}
	}
}

/** 造一个图标组件：`name` 只认 `table` 的键（外加品牌标）。 */
export function createIcons<N extends string>(table: Record<N, string>) {
	const tableOf = table as Record<string, string | undefined>;

	return function Icons(props: IconsProps<N>) {
		const size = () => props.size ?? 18;
		const color = () => props.color ?? "#141414";
		const weight = () => props.weight ?? props.strokeWidth ?? 1.75;
		const brand = () => (BRAND as Record<string, string>)[props.name];
		/** SF Symbol 名：品牌标没有（照画路径），lucide 只认白名单里的。 */
		const symbol = () =>
			brand() ? undefined : (SF_SYMBOL as Record<string, string | undefined>)[props.name];

		const canvas = (
			<Canvas
				style={{ width: size(), height: size(), ...props.style }}
				draw={(ctx) => {
					ctx.save();
					ctx.scale(size() / 24, size() / 24);
					ctx.lineCap = "round";
					ctx.lineJoin = "round";
					const mark = brand();
					if (mark) {
						// 品牌标：`fill=currentColor` 的实心图形，不描边。
						ctx.fillStyle = color();
						ctx.fill(getBrandPath(mark));
					} else {
						// 名字不在表里（老数据 / 宿主传来的动态名）就不画，绝不让 undefined 进循环。
						const d = tableOf[props.name];
						if (d) paint(ctx, d, color(), weight(), SOLID.has(props.name as string));
					}
					ctx.restore();
				}}
			/>
		);

		// 原生 SF Symbol 未注册时直接走 Canvas，省去为每个图标构建空 If 节点与分支监听
		if (!hasNative("PallySFSymbol")) {
			return canvas;
		}

		return (
			<If when={!!symbol()} else={canvas}>
				<SFSymbol
					name={symbol() ?? ""}
					color={color()}
					pointSize={size()}
					weight={props.symbolWeight ?? "regular"}
					style={{ width: size(), height: size(), ...props.style }}
				/>
			</If>
		);
	};
}