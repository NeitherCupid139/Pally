# ADR-0023: Bot 头像采用几何 3D 预烘焙管线

| | |
| --- | --- |
| 文档编号 | ADR-0023 |
| 状态 | 已生效 |
| 负责 | bot 头像的视觉管线（烘焙脚本、烘焙数据、运行时画笔）、Look 数据模型 |
| 不负责 | 头像在各页面的摆放布局、应用图标瓷片（AppTile）、模型/任务业务 |
| 上游 | [oneworks-ai/avatar](https://github.com/oneworks-ai/avatar)（MIT） |
| 下游 | `shared/ui/src/avatars/`（data.ts / painter.tsx）、`Avatar.tsx`、`EntityPicker.tsx`、COMPAT C-62 |

## 决策

1. **bot 头像从平面 blob 换成几何 3D 动物**，渲染数据来自 oneworks-ai/avatar
   的 SDF 几何管线（MIT），在构建期**预烘焙**成紧凑绘制数据（SVG path `d` 串 +
   平色材质），运行时只用 Canvas 2D 平色填充与裁剪重绘。
2. **不移植引擎**。完整几何编译（每只动物 30–225ms、闭包 ~800KB TS）只跑在
   Node 侧烘焙脚本里；NSH 模块（QuickJS）不携带引擎，只携带产物（约 300KB）。
3. **Look 模型**：`{ color, shape, face }` → `{ entity, color }`。动物决定形象
   （自然毛色跟动物走），`color` 降级为**氛围色**（头像底板混色、工牌光晕等点缀）。
4. **轻动效走原生通道**：烘焙三姿势（idle / blink / thinking）；眨眼是闭眼姿势
   层的 opacity 关键帧、思考是偏头姿势 + 轻浮动，全部 AnimatedValue 原生重放，
   不跑 JS 帧循环。消息流等密集位置保持静态（`animated` 只在侧栏与 typing 行开）。
5. 旧存量数据迁移：读入 `pally.bots` 时按 `shape/face/color` 确定性映射到动物并
   归一化写回；映射函数在 `data.ts`（`legacyLookEntity`），同一份旧数据永远落同一只。

## 理由

- 上游渲染输出天然就是「per-part 可见轮廓 path + 平色」——没有渐变、没有
  per-primitive 滤镜（唯一整身 feDropShadow 有 Canvas 原生等价），`new Path2D(d)`
  可直接消化，Canvas 2D 重绘保真度高。
- 编译贵而投影便宜：mesh 每只只编一次；眨眼/思考只是投影期参数（faceStyle +
  pose），零重编译——最适合「离线烘焙、在线重绘」。
- QuickJS 上跑 30ms+ 的几何编译不可行；逐帧动画序列（上游 221 张帧图）体积不可
  接受。预烘焙是两侧的下确界。
- 位姿矩阵（raster→stage × 场景取景）在烘焙期仿射进路径坐标，运行时只剩
  `scale(size/420)`，裁剪链（owner 轮廓 / 眼形）统一一个坐标空间。

## 落点

- `shared/ui/scripts/avatar-bake/bake.ts`：烘焙脚本（bun 运行），产出
  `src/avatars/data.ts`（生成物，勿手改）+ `/tmp/ow-preview` 构图自检图。
- `shared/ui/scripts/avatar-bake/vendor/`：上游最小闭包（14 文件）+ MIT LICENSE。
- `shared/ui/src/avatars/painter.tsx`：运行时画笔与 `OwAvatar` 组件。
- `shared/ui/src/components/Avatar.tsx`：对外签名 `<Avatar look size animated pose>`，
  18 处调用点零改动；`EntityPicker`（NewBotDialog 与 Onboarding 共用）。

## 后果

- 新增动物 = 烘焙脚本 `ENTITIES` 加一行 + 重跑（约 100ms/只），OwEntity 随之扩展。
- 烘焙数据是生成物：改 `data.ts` 必须改 `bake.ts` 再生成。
- 头像底板为深色圆角瓷片（场景底 × 氛围色混合），白毛动物（猫/鸭）依赖底板对比。
- 上游为 MIT：vendor 目录保留版权与许可文件；产品 UI 文案不出现上游名称。
