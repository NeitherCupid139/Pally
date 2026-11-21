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
	shadersAvailable,
	type AnimatedValue,
	type JSX,
	type ViewStyle,
} from "nsh";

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
