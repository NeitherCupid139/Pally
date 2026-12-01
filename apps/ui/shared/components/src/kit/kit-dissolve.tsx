// kit-dissolve.tsx —— 粒子消散容器（ParticleDissolve）。
//
// 用于引导流收尾等「清空旧内容进入新阶段」的场景：
// - GPU 可用且未开启减弱动态效果时，通过 NSH 原生 `<ShaderEffect>` 读取子树真实像素
//   `sample_content(uv)`，将气泡与卡片拆成细粒向上飘散并逐渐消融。
// - 空闲态（active = false）不传 `source`，子树零开销原样渲染、交互完全不受影响。
// - 无 GPU（headless 测试等）或开启 `reduceMotion()` 时，平滑降级为透明淡出。

import {
	ShaderEffect,
	View,
	reduceMotion,
	type AnimatedValue,
	type JSX,
	type ViewStyle,
} from "nsgo";
import { shadersAvailable } from "../../../../stubs/nsgo-compat";

const PARTICLE_DISSOLVE_WGSL = /* wgsl */ `
fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(123.34, 456.21));
  let r = q + dot(q, q + 45.32);
  return fract(r.x * r.y);
}

fn hash22(p: vec2f) -> vec2f {
  let a = hash21(p);
  let b = hash21(p + vec2f(17.13, 31.71));
  return vec2f(a, b);
}

fn shade(uv: vec2f) -> vec4f {
  let p = clamp(nsh.progress, 0.0, 1.0);
  if (p <= 0.001) {
    return sample_content(uv);
  }
  if (p >= 0.999) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }

  let size = max(nsh.size, vec2f(1.0, 1.0));
  let px = uv * size;
  let cellSize = 4.0;

  // 当前像素所在格子的消散进度：从底部向顶部略带斜向波前推进（0.24 + 0.08 + 0.20 + 0.48 = 1.00，确保 p = 1 时所有粒子完全淡出无跳变）
  let curCell = floor(px / cellSize);
  let curRand = hash21(curCell);
  let curWave = (1.0 - uv.y) * 0.24 + uv.x * 0.08;
  let curT = clamp((p - (curWave + curRand * 0.20)) / 0.48, 0.0, 1.0);
  if (curT <= 0.0) {
    return sample_content(uv);
  }

  // 反向追踪漂移到当前像素附近的粒子（3×3 邻域），让原 UI 像素真正拆成向上散开的粒子
  let approxOrigPx = px + vec2f(0.0, 38.0 * curT * curT);
  let baseCell = floor(approxOrigPx / cellSize);

  var accRgb = vec3f(0.0, 0.0, 0.0);
  var accA = 0.0;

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
      let cWave = (1.0 - origUv.y) * 0.24 + origUv.x * 0.08;
      let ct = clamp((p - (cWave + r1 * 0.20)) / 0.48, 0.0, 1.0);
      if (ct <= 0.0 || ct >= 1.0) {
        continue;
      }

      let driftX = (r2.x - 0.5) * 34.0 * ct + sin(ct * 5.2 + r2.y * 6.28318) * 5.0 * ct;
      let driftY = -(18.0 + r2.y * 54.0) * ct * ct;
      let partPos = origCenter + vec2f(driftX, driftY);

      let dist = length(px - partPos);
      let rad = cellSize * (0.64 * (1.0 - ct * 0.62));
      let mask = 1.0 - smoothstep(rad * 0.4, rad, dist);
      if (mask <= 0.01) {
        continue;
      }

      let src = sample_content(origUv);
      if (src.a <= 0.01) {
        continue;
      }
      let fade = 1.0 - smoothstep(0.32, 1.0, ct);
      let a = src.a * mask * fade;
      if (a > accA) {
        accRgb = src.rgb;
        accA = a;
      }
    }
  }

  return vec4f(accRgb, clamp(accA, 0.0, 1.0));
}
`;

export function ParticleDissolve(props: {
	/** 是否处于消散动画中；为 false 时不启用着色器，子树原样渲染。 */
	active: () => boolean;
	/** 消散进度（0 → 1，由原生 AnimatedValue 驱动）。 */
	progress: AnimatedValue;
	/** 粒子向上飘出容器边界的额外绘制余量（pt），默认 72。 */
	maxSampleOffset?: number;
	style?: ViewStyle;
	children: JSX.Element | JSX.Element[];
}): JSX.Element {
	const useShader = () => props.active() && shadersAvailable() && !reduceMotion();
	const fallbackOpacity = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [1, 0],
	});
	const fallbackY = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [0, -14],
	});

	return (
		<ShaderEffect
			source={useShader() ? PARTICLE_DISSOLVE_WGSL : undefined}
			progress={props.progress}
			maxSampleOffset={props.maxSampleOffset ?? 72}
			style={props.style}
		>
			<View
				style={
					props.active() && !useShader()
						? {
								opacity: fallbackOpacity,
								transform: reduceMotion() ? undefined : [{ translateY: fallbackY }],
							}
						: undefined
				}
			>
				{props.children}
			</View>
		</ShaderEffect>
	);
}

// ---------------------------------------------------------------------------
// FlameBurn —— 火焰焚烧消散容器（自下而上点燃、焦化并化作火焰与火星消散）
// ---------------------------------------------------------------------------

const FLAME_BURN_WGSL = /* wgsl */ `
struct Uniforms {
  minUvY: f32,
};

fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(127.1, 311.7));
  let r = q + dot(q, q + 34.53);
  return fract(r.x * r.y);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i + vec2f(0.0, 0.0));
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm(p_in: vec2f) -> f32 {
  var p = p_in;
  var v = 0.0;
  var amp = 0.52;
  for (var i = 0; i < 4; i = i + 1) {
    v = v + amp * vnoise(p);
    p = p * 2.04 + vec2f(13.7, 29.3);
    amp = amp * 0.5;
  }
  return v;
}

fn firePalette(heat: f32) -> vec3f {
  let h = clamp(heat, 0.0, 1.0);
  let soot = vec3f(0.18, 0.03, 0.01);
  let crimson = vec3f(0.76, 0.11, 0.02);
  let orange = vec3f(0.99, 0.42, 0.04);
  let gold = vec3f(1.0, 0.80, 0.18);
  let core = vec3f(1.0, 0.97, 0.84);

  if (h < 0.22) {
    return mix(soot, crimson, h / 0.22);
  }
  if (h < 0.52) {
    return mix(crimson, orange, (h - 0.22) / 0.30);
  }
  if (h < 0.80) {
    return mix(orange, gold, (h - 0.52) / 0.28);
  }
  return mix(gold, core, (h - 0.80) / 0.20);
}

fn shade(uv: vec2f) -> vec4f {
  let p = clamp(nsh.progress, 0.0, 1.0);
  if (p <= 0.001) {
    return sample_content(uv);
  }
  if (p >= 0.999) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }

  let size = max(nsh.size, vec2f(1.0, 1.0));
  let px = uv * size;
  let t = nsh.time;

  // 将可见区 [minUvY, 1.0] 归一化为 [0.0, 1.0]，避免超长滚动内容在屏外空烧
  let minY = clamp(uniforms.minUvY, 0.0, 0.95);
  let yNorm = (uv.y - minY) / max(1.0 - minY, 0.05);

  // 火焰波前自下而上横扫：从底边外 (1.20) 烧过顶边 (-0.28)
  let front = mix(1.20, -0.28, p);

  // 像素空间多倍频噪声：保证不同高度容器下火舌尺度一致
  let baseWave = fbm(vec2f(px.x / 105.0, px.y / 120.0 + t * 1.6));
  let lickWave = fbm(vec2f(px.x / 38.0, px.y / 62.0 + t * 3.8));
  let fineWave = fbm(vec2f(px.x / 18.0 + 4.2, px.y / 28.0 + t * 5.6));

  // dist < 0：未烧到（火焰上方）；dist ≈ 0：正在燃烧的边缘；dist > 0：已烧过的火舌与余烬区
  let ragged = (baseWave - 0.5) * 0.18 + (lickWave - 0.5) * 0.11 + (fineWave - 0.5) * 0.04;
  let dist = yNorm - (front + ragged);

  // 火焰前缘的热浪扭曲：逼近燃烧线时 UI 微微受热晃动
  let heatZone = smoothstep(-0.15, 0.0, dist) * (1.0 - smoothstep(0.0, 0.04, dist));
  let shimmer = vec2f(
    sin(px.y * 0.11 + t * 16.0) * 3.5,
    cos(px.x * 0.08 + t * 13.0) * 2.5
  ) * heatZone;
  let sampleUv = clamp(uv + shimmer / size, vec2f(0.0, 0.0), vec2f(1.0, 1.0));
  let src = sample_content(sampleUv);

  // 原 UI 像素：临近火线时先焦化变暗、边缘泛起炽热橘红余烬，越过火线后燃尽消失
  let uiMask = 1.0 - smoothstep(-0.016, 0.016, dist);
  let scorch = smoothstep(-0.095, -0.004, dist);
  let charColor = vec3f(0.11, 0.035, 0.015);
  let emberEdge = smoothstep(-0.042, -0.005, dist) * (1.0 - smoothstep(-0.005, 0.018, dist));
  let uiRgb = mix(src.rgb, charColor, scorch * 0.86) + vec3f(1.0, 0.44, 0.06) * emberEdge * 1.15;
  let uiA = src.a * uiMask;

  // 起止包络：p 接近 0 时火势渐起，p 接近 1 时余焰干净熄灭
  let flameEnv = smoothstep(0.0, 0.07, p) * (1.0 - smoothstep(0.84, 1.0, p));

  // 升腾火墙与跃动火舌：覆盖燃烧前缘到其后方的拖尾区域
  let flameTail = 0.22 + 0.18 * lickWave + 0.08 * fineWave;
  let inFront = smoothstep(-0.045, 0.012, dist);
  let outTail = 1.0 - smoothstep(0.03, flameTail, dist);
  let flameShape = inFront * outTail;

  // 火焰内部热量分布：前缘核心炽白金黄，向尾部衰减为亮橙与深红
  let coreD = (dist - 0.022) / 0.055;
  let coreBand = exp(-(coreD * coreD));
  let turb = 0.45 * lickWave + 0.55 * fineWave;
  let heat = clamp(flameShape * (0.55 + 0.72 * turb) + coreBand * 0.45, 0.0, 1.0);
  let flameRgb = firePalette(heat);

  // 适度提高火焰不透明度并在低热区保留深红衬底，确保在纯白背景上依然鲜明有力
  let flameA = clamp(flameShape * (0.42 + 0.75 * turb) * flameEnv, 0.0, 0.96);

  // 向上飘散的火星余烬（分布在火焰拖尾区）
  let sparkGrid = vec2f(px.x / 22.0, (px.y + t * 150.0) / 22.0);
  let sparkCell = floor(sparkGrid);
  let sparkLocal = fract(sparkGrid) - vec2f(0.5, 0.5);
  let sparkRnd = hash21(sparkCell);
  let sparkJitter = vec2f(hash21(sparkCell + vec2f(7.1, 3.3)) - 0.5, hash21(sparkCell + vec2f(19.4, 11.2)) - 0.5) * 0.65;
  let sparkDist = length(sparkLocal - sparkJitter);
  let sparkMask = (1.0 - smoothstep(0.04, 0.16, sparkDist)) * step(0.76, sparkRnd);
  let sparkZone = smoothstep(0.02, 0.09, dist) * (1.0 - smoothstep(0.16, 0.42, dist));
  let sparkA = clamp(sparkMask * sparkZone * flameEnv * 0.95, 0.0, 1.0);
  let sparkRgb = mix(vec3f(1.0, 0.48, 0.08), vec3f(1.0, 0.92, 0.48), fract(sparkRnd * 13.7));

  // 合并火焰与火星
  let fireA = clamp(flameA + sparkA * (1.0 - flameA), 0.0, 1.0);
  let fireRgb = (flameRgb * flameA + sparkRgb * sparkA * (1.0 - flameA)) / max(fireA, 0.0001);

  // 将火焰层按 straight-alpha source-over 叠在焦化后的原 UI 之上
  let outA = fireA + uiA * (1.0 - fireA);
  if (outA <= 0.001) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let outRgb = (fireRgb * fireA + uiRgb * uiA * (1.0 - fireA)) / outA;
  return vec4f(clamp(outRgb, vec3f(0.0, 0.0, 0.0), vec3f(1.0, 1.0, 1.0)), clamp(outA, 0.0, 1.0));
}
`;

/** 火焰焚烧消散容器：用单层原生 WGSL 着色器将整块子树自下而上点燃、焦化并化作火焰与火星燃尽。 */
export function FlameBurn(props: {
	/** 是否处于焚烧动画中；为 false 时不启用着色器，子树原样渲染。 */
	active: () => boolean;
	/** 焚烧进度（0 → 1，由原生 AnimatedValue 驱动）。 */
	progress: AnimatedValue;
	/** 可见区域顶部对应的归一化 Y（0..0.95），用于超长滚动容器只烧可见区。 */
	minUvY?: () => number;
	/** 火焰与火星超出容器边缘的额外绘制余量（pt），默认 48。 */
	maxSampleOffset?: number;
	style?: ViewStyle;
	children: JSX.Element | JSX.Element[];
}): JSX.Element {
	const useShader = () => props.active() && shadersAvailable() && !reduceMotion();
	const fallbackOpacity = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [1, 0],
	});
	const fallbackY = props.progress.interpolate({
		inputRange: [0, 1],
		outputRange: [0, -14],
	});

	// 无 GPU / 减少动态效果时不挂载空 ShaderEffect，只走普通视图的渐隐兜底。
	if (!useShader()) {
		return (
			<View style={props.style}>
				<View
					style={
						props.active()
							? {
									opacity: fallbackOpacity,
									transform: reduceMotion() ? undefined : [{ translateY: fallbackY }],
								}
							: undefined
					}
				>
					{props.children}
				</View>
			</View>
		);
	}

	return (
		<ShaderEffect
			source={FLAME_BURN_WGSL}
			progress={props.progress}
			uniforms={{ minUvY: props.minUvY?.() ?? 0 }}
			maxSampleOffset={props.maxSampleOffset ?? 48}
			style={props.style}
		>
			{props.children}
		</ShaderEffect>
	);
}
