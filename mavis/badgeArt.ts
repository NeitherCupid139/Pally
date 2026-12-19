// [INPUT]: 依赖 ./assets 的 encodeSvg
// [OUTPUT]: 导出工牌矢量图元 URI（蓝色鱼纹挂绳与金属夹扣、海岸天空背景、动态表情角色、蓝海豹伙伴、欢呼光线、底部山峰标志/条码/海浪）
// [POS]: mavis/ 的工牌矢量素材层。与 components/AssistantBadge 配合以纯 SVG 渲染高清透明卡套工牌，无外部位图依赖。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { encodeSvg } from "./assets";

/** 蓝色双层鱼纹挂绳 + 金属 D 环 + 银灰卡扣（140×118，底部卡扣咬合卡套冲孔槽） */
export const LANYARD_CLASP_URI = encodeSvg(`<svg viewBox="0 0 140 118" fill="none" xmlns="http://www.w3.org/2000/svg">
  <!-- 后层斜向挂带 -->
  <path d="M74 66 L108 0 L132 0 L84 74 Z" fill="#2f5ab3" stroke="#1f3b7a" stroke-width="2.2" stroke-linejoin="round"/>
  <!-- 前层主挂带 -->
  <path d="M44 0 L76 0 L81 66 L54 66 Z" fill="#4676d8" stroke="#1f3b7a" stroke-width="2.2" stroke-linejoin="round"/>
  <!-- 挂带上的四角星与小鱼印花 -->
  <path d="M60 6 L62.2 11.2 L67.4 13.4 L62.2 15.6 L60 20.8 L57.8 15.6 L52.6 13.4 L57.8 11.2 Z" fill="#c3e0ff"/>
  <g transform="translate(52 28) rotate(-20)">
    <path d="M18 6 C14 1.5 7 1.5 3 6 C7 10.5 14 10.5 18 6 Z" fill="#d2e8ff"/>
    <path d="M3 6 L-1.5 2.5 L-1.5 9.5 Z" fill="#d2e8ff"/>
    <circle cx="13.5" cy="5.5" r="1.1" fill="#3a67c7"/>
  </g>
  <path d="M67 45 L68.8 49.4 L73.2 51.2 L68.8 53 L67 57.4 L65.2 53 L60.8 51.2 L65.2 49.4 Z" fill="#c3e0ff"/>
  <!-- 挂带底部折耳与缝线 -->
  <rect x="52" y="59" width="32" height="15" rx="5" fill="#3561bf" stroke="#1f3b7a" stroke-width="2.2"/>
  <path d="M55 63.5 H81" stroke="#6d99f0" stroke-width="1.4" stroke-linecap="round"/>
  <!-- 金属 D 环 -->
  <path d="M53 67 C48.5 67 48.5 82 55 82 H81 C87.5 82 87.5 67 83 67" stroke="#454a57" stroke-width="6.5" stroke-linecap="round" fill="none"/>
  <path d="M53 67 C48.5 67 48.5 82 55 82 H81 C87.5 82 87.5 67 83 67" stroke="#e4eaf3" stroke-width="3" stroke-linecap="round" fill="none"/>
  <!-- 金属夹扣主体（带立体右侧面） -->
  <rect x="55" y="75" width="26" height="39" rx="5" fill="#b4bdcc" stroke="#424754" stroke-width="2.2"/>
  <rect x="55" y="75" width="20" height="39" rx="4.5" fill="#eef2f8" stroke="#424754" stroke-width="2.2"/>
  <!-- 夹扣高光与底部阴影 -->
  <path d="M58 80 V106" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
  <path d="M56 108 H74" stroke="#9aa5b8" stroke-width="3.5" stroke-linecap="round"/>
  <!-- 右侧铰链小孔 -->
  <rect x="76.5" y="88" width="3" height="8" rx="1.5" fill="#6f788a"/>
</svg>`);

/** 蓝天、云朵、海面、灯塔与空中小白鱼背景（216×174） */
export const SKY_SCENE_URI = encodeSvg(`<svg viewBox="0 0 216 174" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="216" height="174" fill="#77baf8"/>
  <!-- 浅蓝天际渐层条带 -->
  <rect y="58" width="216" height="116" fill="#9cd0fc"/>
  <rect y="114" width="216" height="60" fill="#cce7ff"/>
  <!-- 左上方柔和光斑 -->
  <ellipse cx="44" cy="36" rx="48" ry="28" fill="#95ccfb" opacity="0.55"/>
  <!-- 蓬松白云层 -->
  <path d="M-8 140 Q10 112 34 124 Q52 104 78 122 Q102 108 130 124 Q158 92 188 106 Q208 82 224 94 V174 H-8 Z" fill="#ffffff"/>
  <path d="M-8 148 Q16 132 42 142 Q76 130 116 146 Q156 134 224 140 V174 H-8 Z" fill="#e6f3ff"/>
  <!-- 右侧远处海岸灯塔剪影 -->
  <g fill="#8abae8">
    <path d="M180 124 L185 116 L190 124 Z"/>
    <rect x="181.5" y="124" width="7" height="6" rx="1"/>
    <path d="M181 130 H189 L192 162 H178 Z"/>
    <rect x="174" y="150" width="22" height="16" rx="2"/>
  </g>
  <rect x="183.5" y="125.5" width="3" height="3" rx="0.8" fill="#ffffff"/>
  <!-- 左岸剪影与平静海面 -->
  <path d="M-6 156 Q22 148 48 160 L54 174 H-6 Z" fill="#96c3ef"/>
  <path d="M-6 164 Q60 158 128 164 Q176 168 222 161 V174 H-6 Z" fill="#89c4f7"/>
  <!-- 右上跃起小白鱼 -->
  <g transform="translate(160 18) rotate(-10)">
    <path d="M26 10 C20 2.5 10 2.5 4 10 C10 17.5 20 17.5 26 10 Z" fill="#ffffff"/>
    <path d="M4 10 L-2 4.5 L-1 15.5 Z" fill="#ffffff"/>
    <circle cx="19.5" cy="9" r="1.4" fill="#63aef6"/>
  </g>
</svg>`);

/** 角色头顶左侧三条黄色欢呼光线 */
export const RAYS_URI = encodeSvg(`<svg viewBox="0 0 46 42" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 24 L2 18 L5 11 L15 19 Z" fill="#ffd46b" stroke="#f0a236" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M21 15 L14 3 L22 1 L26 13 Z" fill="#ffd46b" stroke="#f0a236" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M32 15 L31 5 L38 6 L37 16 Z" fill="#ffd46b" stroke="#f0a236" stroke-width="1.6" stroke-linejoin="round"/>
</svg>`);

/** 棕色蓬松头发连帽卫衣 Q 版开发者角色（180×152，支持普通/眨眼/开心三种表情） */
export function chibiCharacterUri(expr: "idle" | "blink" | "happy"): string {
  const eyes =
    expr === "blink"
      ? `<path d="M70 86 Q76 91 82 86" stroke="#3c2a22" stroke-width="3.2" stroke-linecap="round" fill="none"/>
         <path d="M100 86 Q106 91 112 86" stroke="#3c2a22" stroke-width="3.2" stroke-linecap="round" fill="none"/>`
      : expr === "happy"
        ? `<path d="M70 88 Q76 80 82 88" stroke="#3c2a22" stroke-width="3.4" stroke-linecap="round" fill="none"/>
           <path d="M100 88 Q106 80 112 88" stroke="#3c2a22" stroke-width="3.4" stroke-linecap="round" fill="none"/>`
        : `<ellipse cx="76" cy="86" rx="5.6" ry="7.4" fill="#3c2a22"/>
           <circle cx="74" cy="83" r="1.8" fill="#ffffff"/>
           <ellipse cx="106" cy="86" rx="5.6" ry="7.4" fill="#3c2a22"/>
           <circle cx="104" cy="83" r="1.8" fill="#ffffff"/>`;

  const mouth =
    expr === "happy"
      ? `<path d="M84 96 Q91 94 98 96 Q98 107 91 107 Q84 107 84 96 Z" fill="#e57867" stroke="#5a342c" stroke-width="1.8" stroke-linejoin="round"/>
         <path d="M87 103 Q91 100.5 95 103 Q93 106 91 106 Q89 106 87 103 Z" fill="#fca69c"/>`
      : `<path d="M85.5 96.5 Q91 95.5 96.5 96.5 Q96 105 91 105 Q86 105 85.5 96.5 Z" fill="#e57867" stroke="#5a342c" stroke-width="1.7" stroke-linejoin="round"/>
         <path d="M88 102 Q91 100 94 102 Q92.5 104.5 91 104.5 Q89.5 104.5 88 102 Z" fill="#fca69c"/>`;

  return encodeSvg(`<svg viewBox="0 0 180 152" fill="none" xmlns="http://www.w3.org/2000/svg">
    <!-- 浅灰连帽卫衣与深灰内搭 -->
    <path d="M40 152 C42 126 56 116 74 114 H108 C126 116 140 126 142 152 Z" fill="#e4e8f0" stroke="#3f3a40" stroke-width="2.6" stroke-linejoin="round"/>
    <!-- 内搭深灰 T 恤 -->
    <path d="M75 117 H107 L111 152 H71 Z" fill="#3e424c"/>
    <!-- 背包肩带 -->
    <path d="M58 124 L67 122 L63 152 H53 Z" fill="#5e6473" stroke="#3f3a40" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M124 124 L115 122 L119 152 H129 Z" fill="#5e6473" stroke="#3f3a40" stroke-width="2.2" stroke-linejoin="round"/>
    <!-- 卫衣帽领翻折 -->
    <path d="M57 122 C54 110 68 108 77 118 L73 130 C64 128 58 126 57 122 Z" fill="#eef1f7" stroke="#3f3a40" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M125 122 C128 110 114 108 105 118 L109 130 C118 128 124 126 125 122 Z" fill="#eef1f7" stroke="#3f3a40" stroke-width="2.4" stroke-linejoin="round"/>
    <!-- 白色卫衣抽绳 -->
    <path d="M77 128 V146" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M77 128 V146" stroke="#3f3a40" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>
    <path d="M105 128 V146" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M105 128 V146" stroke="#3f3a40" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>
    <!-- 脖子 -->
    <rect x="83" y="106" width="16" height="14" rx="6" fill="#f3c6ac" stroke="#3f3a40" stroke-width="2.2"/>
    <!-- 后脑头发底色 -->
    <path d="M37 82 C30 58 46 28 90 25 C134 28 150 58 143 82 C148 94 134 104 122 100 H58 C46 104 32 94 37 82 Z" fill="#5b473e" stroke="#3c2a22" stroke-width="2.6" stroke-linejoin="round"/>
    <!-- 左右小耳朵 -->
    <circle cx="52" cy="88" r="8.5" fill="#ffe0cc" stroke="#3c2a22" stroke-width="2.4"/>
    <circle cx="130" cy="88" r="8.5" fill="#ffe0cc" stroke="#3c2a22" stroke-width="2.4"/>
    <!-- 圆润脸庞 -->
    <path d="M54 68 C54 46 128 46 128 68 C128 96 114 112 91 112 C68 112 54 96 54 68 Z" fill="#ffe2cf" stroke="#3c2a22" stroke-width="2.5"/>
    <!-- 腮红 -->
    <ellipse cx="66" cy="94" rx="7.5" ry="4.5" fill="#f79f95" opacity="0.55"/>
    <ellipse cx="116" cy="94" rx="7.5" ry="4.5" fill="#f79f95" opacity="0.55"/>
    <!-- 眼睛与嘴巴 -->
    ${eyes}
    ${mouth}
    <!-- 蓬松刘海与翘起呆毛 -->
    <path d="M90 26 C88 18 93 12 99 11 C96 17 97 22 101 25 C119 25 137 36 141 53 C149 55 152 63 145 69 C153 76 146 86 135 84 C132 76 128 69 124 66 C122 73 117 78 111 81 C111 73 108 67 104 63 C100 72 94 79 86 82 C87 74 86 67 83 62 C78 71 71 78 63 80 C64 73 63 67 60 63 C55 69 50 76 47 83 C36 85 30 75 37 68 C31 62 34 54 43 52 C47 36 66 26 90 26 Z" fill="#5f4a41" stroke="#3c2a22" stroke-width="2.6" stroke-linejoin="round"/>
    <!-- 柔和发丝高光 -->
    <path d="M62 46 Q74 39 88 43" stroke="#7c6358" stroke-width="3" stroke-linecap="round"/>
    <path d="M104 44 Q116 42 124 50" stroke="#7c6358" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`);
}

/** 右下探头的小蓝海豹伙伴（68×46） */
export const BUDDY_URI = encodeSvg(`<svg viewBox="0 0 68 46" fill="none" xmlns="http://www.w3.org/2000/svg">
  <!-- 尾巴 -->
  <path d="M52 29 C58 21 66 22 65 30 C64 36 66 41 61 43 C56 44 52 40 50 37 Z" fill="#59a2e4" stroke="#2d4c7a" stroke-width="2.4" stroke-linejoin="round"/>
  <!-- 圆润蓝身 -->
  <path d="M10 46 C10 18 22 6 36 6 C50 6 58 19 58 46 Z" fill="#7fc3f8" stroke="#2d4c7a" stroke-width="2.5" stroke-linejoin="round"/>
  <!-- 白色肚皮 -->
  <path d="M17 46 C17 29 25 22 36 22 C47 22 52 29 52 46 Z" fill="#ffffff"/>
  <!-- 左边伸出的小鳍 -->
  <path d="M3 46 C4 37 11 33 17 37 C19 40 18 44 16 46 Z" fill="#d9eeff" stroke="#2d4c7a" stroke-width="2.2" stroke-linejoin="round"/>
  <!-- 豆豆眼 + 腮红 + :3 小嘴 -->
  <circle cx="27" cy="27" r="2.7" fill="#2b3140"/>
  <circle cx="44" cy="27" r="2.7" fill="#2b3140"/>
  <ellipse cx="22.5" cy="31" rx="3.4" ry="2" fill="#f9a7a0" opacity="0.7"/>
  <ellipse cx="48.5" cy="31" rx="3.4" ry="2" fill="#f9a7a0" opacity="0.7"/>
  <path d="M32 29.5 Q34 33 36 29.5 Q38 33 40 29.5" stroke="#b35147" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
</svg>`);

/** 左下双山峰蓝色徽标 */
export const MOUNTAIN_LOGO_URI = encodeSvg(`<svg viewBox="0 0 36 24" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M2 21 L12.5 4 L21 17 L16 21 Z" fill="#2f6cc5"/>
  <path d="M14 21 L23.5 6.5 L34 21 Z" fill="#4f93e6"/>
  <path d="M23.5 6.5 L28 21 H34 Z" fill="#8dc4fa"/>
</svg>`);

/** 右下浅灰蓝条形码 */
export const BARCODE_URI = encodeSvg(`<svg viewBox="0 0 84 22" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="1" width="3" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="5" y="1" width="1.8" height="20" rx="0.8" fill="#7d8ea8"/>
  <rect x="9" y="1" width="4.5" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="16" y="1" width="2" height="20" rx="0.8" fill="#7d8ea8"/>
  <rect x="21" y="1" width="3" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="27" y="1" width="5" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="34.5" y="1" width="1.8" height="20" rx="0.8" fill="#7d8ea8"/>
  <rect x="38.5" y="1" width="3.5" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="44.5" y="1" width="2" height="20" rx="0.8" fill="#7d8ea8"/>
  <rect x="49" y="1" width="4.5" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="56" y="1" width="2" height="20" rx="0.8" fill="#7d8ea8"/>
  <rect x="61" y="1" width="3" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="66.5" y="1" width="5" height="20" rx="1" fill="#7d8ea8"/>
  <rect x="74" y="1" width="2" height="20" rx="0.8" fill="#7d8ea8"/>
  <rect x="78.5" y="1" width="3.5" height="20" rx="1" fill="#7d8ea8"/>
</svg>`);

/** 卡片底边海浪装饰带 */
export const BOTTOM_WAVE_URI = encodeSvg(`<svg viewBox="0 0 216 18" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M0 9 Q36 1 78 10 Q128 18 172 8 Q196 3 216 9 V18 H0 Z" fill="#9bd0fc"/>
  <path d="M0 12 Q42 5 88 13 Q142 19 216 10 V18 H0 Z" fill="#5da7ef"/>
</svg>`);
