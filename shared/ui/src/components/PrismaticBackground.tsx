// PrismaticBackground —— 全息棱镜彩虹丝绸着色器背景（纯 WGSL 着色器）。
//
// 视觉特性（精准复刻提供的全息丝绸光幕图）：
// 1. 高调淡雅粉紫底色（Lavender / Periwinkle）；
// 2. 纵向彩虹色散光柱（左侧细棱镜谱、中间薄荷青蓝带、右侧温桃橙色光晕）；
// 3. 丝绸般的微波动态起伏与微颗粒感；
// 4. 纯 WGSL GPU 着色器实现（运行在 NSH 最新着色器管线上）。

import { View, type JSX, type ViewStyle } from "nsh"
import * as Nsh from "nsh"

/** 全息棱镜 WGSL 着色器源码：符合 NSH 规范 `fn shade(uv: vec2f) -> vec4f` */
export const PRISMATIC_WGSL = /* wgsl */ `
// 整数散列：消除浮点重排差异，输出无缝胶片微颗粒
fn hash(p: vec2f) -> f32 {
  let q = bitcast<vec2u>(vec2i(floor(p)));
  var h = (q.x * 1597334677u) ^ (q.y * 3812015801u);
  h = h * 1664525u + 1013904223u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  h = h ^ (h >> 13u);
  return f32(h >> 8u) / 16777216.0;
}

struct Uniforms {
  speed: f32,
  intensity: f32,
}

fn shade(uv: vec2f) -> vec4f {
  let aspect = nsh.size.x / max(nsh.size.y, 1.0);
  let t = nsh.time * uniforms.speed * 0.35;

  // 1. 丝绸帷幕：垂直双频微浪微动
  let wave = sin(uv.y * 3.5 + t * 0.9) * 0.025 + cos(uv.y * 7.0 - t * 0.6) * 0.015;
  let x = uv.x + wave;

  // 2. 底色：高明度淡粉紫（莫兰迪基调）
  var col = vec3f(0.88, 0.86, 0.95);

  // 3. 左侧细棱镜光谱带（x≈0.18）：红 / 绿 / 蓝光学分色
  col += exp(-pow((x - 0.165) * 40.0, 2.0)) * vec3f(1.0, 0.35, 0.45);
  col += exp(-pow((x - 0.185) * 38.0, 2.0)) * vec3f(0.35, 0.95, 0.65);
  col += exp(-pow((x - 0.210) * 35.0, 2.0)) * vec3f(0.25, 0.75, 1.0);

  // 4. 左中青绿柔光柱（x≈0.33）
  col += exp(-pow((x - 0.33) * 22.0, 2.0)) * vec3f(0.15, 0.85, 0.98) * 0.95;

  // 5. 中间白光透亮带（x≈0.45）
  col += exp(-pow((x - 0.45) * 16.0, 2.0)) * vec3f(0.2, 0.2, 0.25);

  // 6. 右侧暖桃橙晕光（x≈0.58）
  col += exp(-pow((x - 0.58) * 14.0, 2.0)) * vec3f(1.0, 0.62, 0.38) * 1.1;

  // 7. 右侧薰衣草紫光幕（x≈0.78）
  col += exp(-pow((x - 0.78) * 16.0, 2.0)) * vec3f(0.68, 0.65, 0.98) * 0.8;

  // 8. 右下角深天蓝耀斑（x≈0.88, y≈0.92）
  let spot = exp(-dot(vec2f((uv.x - 0.88) * aspect, uv.y - 0.92), vec2f((uv.x - 0.88) * aspect, uv.y - 0.92)) * 20.0);
  col += spot * vec3f(0.0, 0.78, 1.0) * 1.4;

  // 9. 强度与软滚降压制
  col *= uniforms.intensity;
  col = vec3f(1.0) - exp(-col * 1.08);

  // 10. 胶片微颗粒，消除色阶平滑带的断层
  col += vec3f((hash(uv * nsh.size * nsh.scale + 13.0) - 0.5) * 0.025);

  return vec4f(col, 1.0);
}
`

// NSH 原生 WGSL 着色器容器（最新版直接下发 GPU 编译）
const NativeShader = ((Nsh as Record<string, unknown>).Shader ?? View) as unknown as (props: {
  source: string
  uniforms?: Record<string, unknown>
  paused?: boolean
  style?: ViewStyle
  children?: JSX.Element | JSX.Element[]
}) => JSX.Element

/**
 * 全息彩虹棱镜着色器背景组件：纯着色器实现，GPU 逐像素计算光幕流动。
 */
export default function PrismaticBackground(props: {
  style?: ViewStyle
  speed?: number
  intensity?: number
  children?: JSX.Element | JSX.Element[]
}) {
  return (
    <NativeShader
      source={PRISMATIC_WGSL}
      uniforms={{
        speed: props.speed ?? 1.0,
        intensity: props.intensity ?? 1.0,
      }}
      style={{ position: "relative", ...props.style }}
    >
      {props.children}
    </NativeShader>
  )
}
