// 画廊里的 SoftIcon 活示例（全套圆润高饱和矢量图标 + 尺寸档切换）。

import { Text, View, signal } from "nsh";
import { DemoBlock, T } from "../../../shared/components/src/kit/kit";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import {
	SOFT_ICON_LABELS,
	SOFT_ICON_NAMES,
	SoftIcon,
	type SoftIconName,
} from "../../../shared/components/src/kit/kit-soft-icons";

const SIZES = [24, 30, 48, 64] as const;

/** 画廊不展示天气图标（天气卡自己用，不在图标清单里露出）。 */
const GALLERY_ICONS = SOFT_ICON_NAMES.filter((name) => !name.startsWith("weather-"));

export function SoftIconsDemo() {
	const sizeIdx = signal(2);
	const picked = signal<SoftIconName>("assistant");
	const iconSize = () => SIZES[sizeIdx()] ?? 48;

	return (
		<View style={{ gap: 20 }}>
			<DemoBlock title={`全套图标（${GALLERY_ICONS.length} 枚）`}>
				<View style={{ gap: 14 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
						<Tabs
							tabs={SIZES.map((s) => `${s}px`)}
							active={() => sizeIdx()}
							onChange={(i) => sizeIdx.set(i)}
						/>
						<Text style={{ fontSize: 12.5, color: T.muted }}>
							{`当前选中：${picked()}（${SOFT_ICON_LABELS[picked()]}）`}
						</Text>
					</View>

					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
						{GALLERY_ICONS.map((name) => {
							const active = () => picked() === name;
							return (
								<View
									role="button"
									accessibilityLabel={SOFT_ICON_LABELS[name]}
									onPress={() => picked.set(name)}
									style={{
										width: 112,
										paddingVertical: 14,
										paddingHorizontal: 10,
										borderRadius: 16,
										alignItems: "center",
										gap: 8,
										backgroundColor: active() ? T.defaultBg : T.surface,
										borderWidth: 1,
										borderColor: active() ? T.accent : T.border,
										cursor: "pointer",
									}}
								>
									<View style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
										<SoftIcon name={name} size={iconSize()} />
									</View>
									<Text style={{ fontSize: 12.5, fontWeight: "600", color: T.foreground }}>
										{SOFT_ICON_LABELS[name]}
									</Text>
									<Text style={{ fontSize: 11, color: T.muted, fontFamily: "monospace" }}>
										{name}
									</Text>
								</View>
							);
						})}
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}
