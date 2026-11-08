# ADR-0025：动物头像改 Canvas 2D 手绘（取代 ADR-0023）

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0025 |
| 状态 | 已采纳 |
| 关联 | ADR-0023（3D 烘焙管线，被本 ADR 取代）；`shared/ui/src/avatars/species.ts`、`avatars/painter.tsx`；`shared/ui/src/data.ts`（Look/迁移语义不变）；`apps/gallery/src/OwAvatarDemo.tsx` |

## 背景

ADR-0023 把 bot 头像换成 oneworks-ai/avatar（MIT）的几何 3D 动物：离线烘焙成 path 数据、运行时平色填充。跑通后暴露的问题依次是：烘焙体积（29 只 ≈ 1.4MB）、五官在强 yaw 下投影走形（狐狸验收被点名重做）、以及根本性的——**用户不要 3D 形象**：明确要求「用 canvas 或者 lottie 去帮我画」。

Lottie 不可行是事实约束：NSH 模块环境无 DOM、无第三方 JS 运行时（铁律 7），lottie-web 类库跑不起来；仓库也零 Lottie 资产。Canvas 2D + AnimatedValue 原生动画是唯一且等效的通道。

## 决策

### D1 Canvas 2D 正脸扁平头像

- 画法：圆形瓷片底板（氛围色混入，沿用「毛色跟动物走、color 只作氛围」的语义）→ 圆脸 → 耳朵 → 物种特征 → 点眼（瞳孔微朝右，保留「看右边」的灵动）→ 鼻嘴 → 腮红。坐标系 0×100 按 size 缩放；路径全部 Canvas 原语（arc / ellipse / quadraticCurveTo——`ctx.roundRect` 不在 NSH 通路，圆角用曲线拼）。
- **参数化物种表**（`avatars/species.ts`）：每只一份 `{ fur, dark, light, ears, nose?, mouth?, blush?, plate?, extras? }`，`OwEntity` 由表 key 派生——加动物 = 加一行，中文名仍走 `ENTITY_LABELS` 单一真源。专属特征（鹿角 / 狮鬃 / 虎纹 / 刺猬刺 / 鸟喙 / 猪鼻 / 奶牛斑 / 企鹅白脸等 23 个钩子）分「头后 / 头前」两层绘制。
- **对外 API 不变**：`OwAvatar({ entity, accent?, size, pose?, animated?, tiled? })` + `OW_ENTITIES`——Avatar / EntityPicker / 引导页 / 画廊演示零改动。

### D2 动效走原生通道（不引第三方）

眨眼 = 双层 Canvas + opacity 关键帧（闭眼弧线层周期盖上）；thinking = translateY 浮动 + 瞳孔上偏 + 平嘴。与 3D 版同构，平台逐帧重放、不跑 JS 帧循环；只在「活」位置开（侧栏 / typing 行），消息流静态。

### D3 彻底删除 3D 烘焙管线

删 `scripts/avatar-bake/`（bake.ts + vendor 14 文件 ≈ 800KB）与 `avatars/data.ts`（1.4MB），模块瘦身 ≈ 2.2MB；`tsconfig.json` 的 `scripts` 排除项随之移除。回溯走 git 历史。

## 备选与否决

- **Lottie**：无运行时（见背景），否决。
- **保留 3D 文件不用**：data.ts 不排除就会进 bundle，排除配置又多一处易腐开关；用户明确「不需要」，直接删除。否决。
- **侧面朝右**：延续「看右边」的 3D 期口径，但 2D 侧脸 29 种难以保持可爱与一致；正脸 + 瞳孔右偏两全。否决侧脸。

## 后果

- 观感是手绘参数的产物：29 只 v1 会有需要逐只微调的个体（比例 / 配色），物种表纯数据、一行级改动。
- 形体复杂度上限低于 3D（无光影 / 透视），换来零烘焙、零体积、特征可控。
- 加动效（如摇尾巴）需在 painter 内用 AnimatedValue 扩展，遵守「不跑 JS 帧循环」红线。
