// Icons —— 画廊与主 app 共用的图标组件（表 = 两个 app 里真的用到的名字）。
//
// 表不进这个文件：`icons-used.ts` 是生成物（`gen-icons.mjs --used` 扫
// `shared/ui/src` 与 `apps/gallery/src` 里出现的图标名，从 lucide 全量里摘出来）。
// 需要「全部 1908 个」的只有画廊的 Icons 页，它自己 `createIcons(ICONS)` 造一份
// （见 `apps/gallery/src/demos-icons.tsx`），这样主 app 的包里不必驮全量表。
//
// 名字是 `IconName` 联合类型：拼错在 `nsh check` 就报；运行时再兜一层空表。

import { createIcons } from "./icon-base";
import { BRAND, type BrandName } from "./icons-brand";
import { USED, type UsedName } from "./icons-used";

export const Icons = createIcons(USED);

export type IconsName = UsedName | BrandName;
export type { IconsProps } from "./icon-base";
export { BRAND, type BrandName };