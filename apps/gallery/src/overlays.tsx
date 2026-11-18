// ⌘K 搜索面板。
//
// 行为全交给 `nsh/base`（`Dialog` 的模态层），外观按截图给：白底、12pt 圆角、
// 1px 边框、大阴影。搜索范围是整份组件清单（不按平台分档）。

import { Input } from "nsh/base";
import { Scroll, Text, View  } from "nsh";
import { Button, Dialog } from "nsh/base";
import { color, layout, radius, shadow, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { Kbd } from "./ui";
import { type FlatEntry } from "./nav";

export interface PaletteProps {
	open: () => boolean;
	query: () => string;
	setQuery: (value: string) => void;
	highlight: () => number;
	setHighlight: (value: number) => void;
	onClose: () => void;
	onSelect: (id: string) => void;
	/** 参与搜索的条目（App 给整份清单）。 */
	entries: () => FlatEntry[];
}

function resultsOf(query: string, entries: FlatEntry[]) {
	const all = entries;
	const q = query.trim().toLowerCase();
	if (!q) return all.slice(0, 8);
	return all.filter((entry) => entry.label.toLowerCase().includes(q)).slice(0, 8);
}

export function CommandPalette(props: PaletteProps) {
	return (
		<Dialog
			open={props.open()}
			animation="fade"
			onOpenChange={(next) => {
				if (!next) props.onClose();
			}}
			backdropStyle={{ backgroundColor: color.overlay }}
			style={{
				width: Math.min(640, Math.max(320, layout.paletteWidth)),
				maxWidth: 640,
				marginTop: space.x6 * 4,
				alignSelf: "center",
				backgroundColor: color.popover,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xxl,
				boxShadow: shadow.lg,
				overflow: "hidden",
			}}
		>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x3,
					paddingHorizontal: space.x4,
					paddingVertical: space.x3,
					borderBottomWidth: 1,
					borderColor: color.border,
				}}
			>
				<Icons name="search" size={16} color={color.iconMuted} />
				<Input
					value={props.query()}
					onChange={({ value }) => props.setQuery(value)}
					autoFocus
					accessibilityLabel="搜索文档"
					placeholder="搜索文档…"
					style={{
						flex: 1,
						height: 28,
						fontSize: text.base.size,
						color: color.foreground,
					}}
				/>
				<Kbd>esc</Kbd>
			</View>

			<Scroll style={{ maxHeight: 420 }} contentStyle={{ padding: space.x2 }}>
				<View style={{ gap: space.x0_5 }}>
					<If when={resultsOf(props.query(), props.entries()).length === 0}>
						<View style={{ padding: space.x6, alignItems: "center" }}>
							<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
								{`没有匹配「${props.query()}」的条目`}
							</Text>
						</View>
					</If>
					{resultsOf(props.query(), props.entries()).map((entry, index) => (
						<Button
							onPress={() => props.onSelect(entry.key)}
							accessibilityLabel={entry.label}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x3,
								paddingHorizontal: space.x3,
								paddingVertical: space.x2,
								borderRadius: radius.lg,
								backgroundColor:
									props.highlight() === index ? color.accent : "transparent",
							}}
							hoverStyle={{ backgroundColor: color.accent }}
						>
							<Text
								style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
							>
								{entry.label}
							</Text>
							<If when={!!entry.parent}>
								<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
									{entry.parent ?? ""}
								</Text>
							</If>
						</Button>
					))}
				</View>
			</Scroll>

			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x4,
					paddingHorizontal: space.x4,
					paddingVertical: space.x2,
					borderTopWidth: 1,
					borderColor: color.border,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
					<Kbd>↑</Kbd>
					<Kbd>↓</Kbd>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>选择</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
					<Kbd>↵</Kbd>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>打开</Text>
				</View>
			</View>
		</Dialog>
	);
}
