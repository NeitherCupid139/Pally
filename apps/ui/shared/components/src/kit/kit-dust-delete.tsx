// kit-dust-delete.tsx —— Dust Delete（尘埃消散删除容器 + 复刻演示）。
//
// 复刻 DesignBookmark 的 Dust Delete（https://designbookmark.com/motion#db-dust-delete）：
// - 删除（mode = 0）：从右向左逐粒瓦解为保留原像素色彩的细沙颗粒，向左上方吹散、
//   伴随轻微水平飘动与重力下坠并渐隐；
// - 撤销（mode = 1）：从左向右将每颗尘埃沿带弧度的缓出轨道吸回原位，还原为清晰原件；
// - 空闲态（active = false）不挂载 ShaderEffect，子树原样渲染零 GPU 开销；
// - 无 GPU 或开启系统「减少动态效果」（reduceMotion）时平滑降级为轻移淡出/淡入。

import {
	ShaderEffect,
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type AnimatedValue,
	type JSX,
	type ViewStyle,
} from "nsgo";
import { shadersAvailable } from "../../../../stubs/nsgo-compat";
import { Button } from "nsgo/base";
import { FOCUS_RING, MOTION_FEEDBACK, TEase } from "./motion";

/** 删除吹散动画总时长（ms）。 */
export const DUST_DELETE_DURATION_MS = 1150;
/** 撤销聚拢动画总时长（ms）。 */
export const DUST_UNDO_DURATION_MS = 920;

const DUST_DELETE_WGSL = /* wgsl */ `
struct Uniforms {
  mode: f32,
  snapProgress: f32,
};

fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(127.1, 311.7));
  let r = q + dot(q, q + 34.53);
  return fract(r.x * r.y);
}

fn hash22(p: vec2f) -> vec2f {
  return vec2f(hash21(p), hash21(p + vec2f(19.37, 47.13)));
}

fn deleteDelay(origUv: vec2f, r1: f32) -> f32 {
  // 从右向左推进的起始延迟（对齐原版 (x0+w-hx)/w*0.56 + rand*0.16 + 纵向微差）
  return (1.0 - origUv.x) * 0.42 + r1 * 0.14 + abs(origUv.y - 0.5) * 0.06;
}

fn undoDelay(origUv: vec2f, r1: f32) -> f32 {
  // 撤销时从左向右聚拢的起始延迟
  return origUv.x * 0.36 + r1 * 0.12;
}

fn deleteOffset(age: f32, r1: f32, r2: vec2f) -> vec2f {
  let tSec = age * 1.15;
  let vx = -(50.0 + r2.x * 150.0);
  let vy = -(25.0 + r2.y * 75.0);
  let dx = vx * tSec + sin(tSec * 4.0 + r1 * 25.0) * 10.0 * tSec;
  let dy = vy * tSec + 60.0 * tSec * tSec;
  return vec2f(dx, dy);
}

fn shade(uv: vec2f) -> vec4f {
  let p = clamp(nsh.progress, 0.0, 1.0);
  let isUndo = uniforms.mode > 0.5;
  let size = max(nsh.size, vec2f(1.0, 1.0));
  let px = uv * size;
  let cellSize = 2.5;

  if (!isUndo) {
    if (p <= 0.001) {
      return sample_content(uv);
    }
    if (p >= 0.999) {
      return vec4f(0.0, 0.0, 0.0, 0.0);
    }
  } else {
    if (p >= 0.999) {
      return sample_content(uv);
    }
  }

  // 尚未开始解体（删除态）或已完全归位（撤销态）的区域直接输出清晰原图
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    let curCell = floor(px / cellSize);
    let curOrigUv = ((curCell + vec2f(0.5, 0.5)) * cellSize) / size;
    let curR1 = hash21(curCell);
    if (!isUndo) {
      let dl = deleteDelay(curOrigUv, curR1);
      if (p <= dl) {
        return sample_content(uv);
      }
    } else {
      let d2 = undoDelay(curOrigUv, curR1);
      let uHere = clamp((p - d2) / 0.52, 0.0, 1.0);
      if (uHere >= 1.0) {
        return sample_content(uv);
      }
    }
  }

  // 反向追踪吹向当前像素的尘埃颗粒：按慢/中/快三档水平风速各查 3x3 邻域，
  // 让慢粒紧贴边缘、快粒向左侧长距离拖尾，同时保持低着色器开销。
  var accRgb = vec3f(0.0, 0.0, 0.0);
  var accA = 0.0;

  let approxAge = select(
    clamp((p - (1.0 - clamp(uv.x, 0.0, 1.0)) * 0.36) / 0.41, 0.02, 0.96),
    clamp((uniforms.snapProgress - (1.0 - clamp(uv.x, 0.0, 1.0)) * 0.36) / 0.41, 0.02, 0.96),
    isUndo
  );
  let approxU = clamp((p - clamp(uv.x, 0.0, 1.0) * 0.36) / 0.52, 0.0, 1.0);
  let approxRemain = select(1.0, pow(1.0 - approxU, 3.0), isUndo);
  let approxSec = approxAge * 1.15;

  for (var band = 0; band < 3; band = band + 1) {
    let vFactor = select(select(0.18, 0.50, band == 1), 0.84, band == 2);
    let estDx = -(50.0 + vFactor * 150.0) * approxSec * approxRemain;
    let estDy = (-60.0 * approxSec + 60.0 * approxSec * approxSec) * approxRemain;
    let approxOrigPx = px - vec2f(estDx, estDy);
    let baseCell = floor(approxOrigPx / cellSize);

    for (var oy = -1; oy <= 1; oy = oy + 1) {
      for (var ox = -1; ox <= 1; ox = ox + 1) {
        let c = baseCell + vec2f(f32(ox), f32(oy));
        let origCenter = (c + vec2f(0.5, 0.5)) * cellSize;
        let origUv = origCenter / size;
        if (origUv.x < 0.0 || origUv.x > 1.0 || origUv.y < 0.0 || origUv.y > 1.0) {
          continue;
        }

        let r1 = hash21(c);
        let r2 = hash22(c);
        var partPos = origCenter;
        var fade = 0.0;

        if (!isUndo) {
          let dl = deleteDelay(origUv, r1);
          let age = (p - dl) / 0.41;
          if (age <= 0.0 || age >= 1.0) {
            continue;
          }
          partPos = origCenter + deleteOffset(age, r1, r2);
          fade = 1.0 - age;
        } else {
          let d2 = undoDelay(origUv, r1);
          let u = clamp((p - d2) / 0.52, 0.0, 1.0);
          if (u <= 0.0 || u >= 1.0) {
            continue;
          }
          let e = 1.0 - pow(1.0 - u, 3.0);
          let snapDl = deleteDelay(origUv, r1);
          let snapAge = clamp((uniforms.snapProgress - snapDl) / 0.41, 0.0, 1.0);
          let startOff = select(vec2f(0.0, 0.0), deleteOffset(snapAge, r1, r2), snapAge > 0.0);
          let r3 = hash21(c + vec2f(41.7, 19.3));
          let arcLift = sin(u * 3.14159265) * 18.0 * r3;
          partPos = origCenter + startOff * (1.0 - e) + vec2f(0.0, -arcLift);
          fade = min(1.0, 0.15 + u * 1.6);
        }

        let diff = abs(px - partPos);
        let halfSz = cellSize * 0.58;
        let mask = (1.0 - smoothstep(halfSz * 0.55, halfSz, diff.x)) * (1.0 - smoothstep(halfSz * 0.55, halfSz, diff.y));
        if (mask <= 0.01) {
          continue;
        }

        let src = sample_content(origUv);
        if (src.a <= 0.05) {
          continue;
        }

        let a = src.a * mask * fade;
        if (a > accA) {
          accRgb = src.rgb;
          accA = a;
        }
      }
    }
  }

  return vec4f(accRgb, clamp(accA, 0.0, 1.0));
}
`;

/** 尘埃消散容器：包裹任意气泡或卡片，删除时自右向左化尘吹散，支持撤销自左向右聚拢还原。 */
export function DustDissolve(props: {
	/** 是否处于消散 / 还原动画中；为 false 时不挂载 ShaderEffect，零性能开销。 */
	active: () => boolean;
	/** 动画进度（0 → 1，由原生 AnimatedValue 驱动）。 */
	progress: AnimatedValue;
	/** "delete" = 删除吹散（默认）；"undo" = 撤销聚拢。 */
	mode?: () => "delete" | "undo";
	/** 触发撤销时已进行到的删除进度（0..1），用于让每颗尘埃从当前位置飞回原位。 */
	snapProgress?: () => number;
	/** 尘埃向左侧飞出容器的额外绘制余量（pt），默认 120。 */
	maxSampleOffset?: number;
	style?: ViewStyle;
	children: JSX.Element | JSX.Element[];
}): JSX.Element {
	const mode = () => props.mode?.() ?? "delete";
	const useShader = () => props.active() && shadersAvailable() && !reduceMotion();

	const delOpacity = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [1, 0],
	});
	const undoOpacity = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [0, 1],
	});
	const delX = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [0, -18],
	});
	const undoX = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [-18, 0],
	});

	return (
		<If
			when={useShader()}
			else={
				<View style={props.style}>
					<View
						style={{
							opacity: props.active() ? (mode() === "undo" ? undoOpacity : delOpacity) : 1,
							transform:
								props.active() && !reduceMotion()
									? [{ translateX: mode() === "undo" ? undoX : delX }]
									: undefined,
						}}
					>
						{props.children}
					</View>
				</View>
			}
		>
			<ShaderEffect
				source={DUST_DELETE_WGSL}
				progress={props.progress}
				uniforms={{
					mode: mode() === "undo" ? 1 : 0,
					snapProgress: props.snapProgress?.() ?? 0.72,
				}}
				maxSampleOffset={props.maxSampleOffset ?? 120}
				style={props.style}
			>
				{props.children}
			</ShaderEffect>
		</If>
	);
}

/** 复刻 DesignBookmark 的 Dust Delete 独立演示组件（消息卡 + Delete 按钮 + Message deleted / Undo 浮条）。 */
export function DustDeleteDemo() {
	const state = signal<"card" | "dust" | "gone" | "back">("card");
	const progress = createAnimatedValue(0);
	const snapProgress = signal(0.72);
	const cardEnter = createMotion({
		initial: { opacity: 1, translateY: 0 },
	});

	let dustStartAt = 0;
	let expireTimer: ReturnType<typeof setTimeout> | null = null;
	let settleTimer: ReturnType<typeof setTimeout> | null = null;

	const clearTimers = () => {
		if (expireTimer !== null) {
			clearTimeout(expireTimer);
			expireTimer = null;
		}
		if (settleTimer !== null) {
			clearTimeout(settleTimer);
			settleTimer = null;
		}
	};

	effect(() => () => clearTimers());

	const fresh = () => {
		clearTimers();
		state.set("card");
		progress.set(0);
		if (!reduceMotion()) {
			void cardEnter.play({
				duration: 420,
				easing: TEase.smoothOut,
				keyframes: { opacity: [0, 1], translateY: [-28, 0] },
			});
		}
	};

	const triggerDelete = () => {
		if (state() !== "card") return;
		clearTimers();
		const dur = reduceMotion() ? 220 : DUST_DELETE_DURATION_MS;
		dustStartAt = Date.now();
		state.set("dust");
		progress.set(0);
		void progress.timing(1, { duration: dur, easing: "linear" });
		settleTimer = setTimeout(() => {
			settleTimer = null;
			if (state() === "dust") state.set("gone");
		}, dur);
		expireTimer = setTimeout(() => {
			expireTimer = null;
			fresh();
		}, 4600);
	};

	const triggerUndo = () => {
		const cur = state();
		if (cur !== "dust" && cur !== "gone") return;
		clearTimers();
		const elapsed = cur === "gone" ? 1 : Math.min(1, Math.max(0.18, (Date.now() - dustStartAt) / DUST_DELETE_DURATION_MS));
		snapProgress.set(elapsed);
		const dur = reduceMotion() ? 220 : DUST_UNDO_DURATION_MS;
		state.set("back");
		progress.set(0);
		void progress.timing(1, { duration: dur, easing: "linear" });
		settleTimer = setTimeout(() => {
			settleTimer = null;
			if (state() === "back") {
				state.set("card");
				progress.set(0);
			}
		}, dur);
	};

	const active = () => state() === "dust" || state() === "gone" || state() === "back";
	const mode = (): "delete" | "undo" => (state() === "back" ? "undo" : "delete");
	const showToast = () => state() === "dust" || state() === "gone";

	return (
		<View
			style={{
				width: 440,
				maxWidth: "100%",
				height: 300,
				borderRadius: 28,
				backgroundColor: "#171717",
				position: "relative",
				alignItems: "center",
				justifyContent: "center",
				overflow: "hidden",
				paddingBottom: 56,
			}}
		>
			<View style={cardEnter.style}>
				<DustDissolve
					active={active}
					progress={progress}
					mode={mode}
					snapProgress={() => snapProgress()}
					maxSampleOffset={140}
				>
					<View
						style={{
							width: 312,
							height: 104,
							borderRadius: 20,
							backgroundColor: "#262626",
							padding: 18,
							flexDirection: "row",
							alignItems: "flex-start",
							gap: 12,
						}}
					>
						<View
							style={{
								width: 40,
								height: 40,
								borderRadius: 20,
								flexShrink: 0,
								backgroundImage: "linear-gradient(135deg, #3ec9ff 0%, #c69bff 100%)",
							}}
						/>
						<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
							<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
								<Text style={{ fontSize: 15, fontWeight: "600", color: "#FFFFFF" }}>
									Maya Chen
								</Text>
								<Text style={{ fontSize: 13, fontWeight: "500", color: "#9A9A9A", fontVariant: ["tabular-nums"] }}>
									9:41
								</Text>
							</View>
							<Text style={{ fontSize: 14, lineHeight: 20, color: "rgba(255,255,255,0.78)" }}>
								Can you send the final deck before the call? Thanks!
							</Text>
						</View>
					</View>
				</DustDissolve>
			</View>

			{/* 底部 Delete 胶囊钮：删除后向下滑出隐藏 */}
			<View
				style={{
					position: "absolute",
					bottom: 24,
					left: 0,
					right: 0,
					alignItems: "center",
					pointerEvents: showToast() ? "none" : "box-none",
				}}
			>
				<View
					style={{
						opacity: showToast() ? 0 : 1,
						transform: [{ translateY: showToast() ? 48 : 0 }],
						transitionProperty: "transform, opacity",
						transitionDuration: 360,
						transitionTimingFunction: "cubic-bezier(0.3, 1.35, 0.5, 1)",
					}}
				>
					<Button
						accessibilityLabel="Delete"
						onPress={triggerDelete}
						style={{
							height: 44,
							paddingHorizontal: 22,
							borderRadius: 999,
							backgroundColor: "#2C2C2C",
							alignItems: "center",
							justifyContent: "center",
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{ backgroundColor: "#383838" }}
						activeStyle={{ transform: [{ scale: 0.94 }] }}
						focusStyle={{ boxShadow: FOCUS_RING }}
					>
						<Text style={{ fontSize: 14, fontWeight: "600", color: "#FFFFFF", letterSpacing: -0.14 }}>
							Delete
						</Text>
					</Button>
				</View>
			</View>

			{/* 底部 Toast（Message deleted + Undo）：删除后自底部弹起 */}
			<View
				style={{
					position: "absolute",
					bottom: 22,
					left: 0,
					right: 0,
					alignItems: "center",
					pointerEvents: showToast() ? "box-none" : "none",
				}}
			>
				<View
					style={{
						height: 48,
						paddingLeft: 18,
						paddingRight: 6,
						borderRadius: 999,
						backgroundColor: "#262626",
						flexDirection: "row",
						alignItems: "center",
						gap: 14,
						opacity: showToast() ? 1 : 0,
						transform: [{ translateY: showToast() ? 0 : 64 }],
						transitionProperty: "transform, opacity",
						transitionDuration: 420,
						transitionTimingFunction: "cubic-bezier(0.3, 1.35, 0.5, 1)",
					}}
				>
					<Text style={{ fontSize: 14, fontWeight: "500", color: "#FFFFFF" }}>
						Message deleted
					</Text>
					<Button
						accessibilityLabel="Undo"
						onPress={triggerUndo}
						style={{
							height: 36,
							paddingHorizontal: 14,
							borderRadius: 999,
							backgroundColor: "#FFFFFF",
							alignItems: "center",
							justifyContent: "center",
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{ backgroundColor: "#E8E8E8" }}
						activeStyle={{ transform: [{ scale: 0.94 }] }}
						focusStyle={{ boxShadow: FOCUS_RING }}
					>
						<Text style={{ fontSize: 13, fontWeight: "600", color: "#000000" }}>
							Undo
						</Text>
					</Button>
				</View>
			</View>
		</View>
	);
}
