# ADR-0027：助理头像改 GrokBot 表情脸（取代 ADR-0025 的动物手绘）

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0027 |
| 状态 | 已采纳（取代 ADR-0025；动物头像管线整体删除） |
| 关联 | ADR-0025（被本 ADR 取代）、ADR-0023（更早的烘焙管线）；`shared/components/src/kit/grok-face*.ts(x)`、`shared/ui/src/components/Avatar.tsx`、`shared/ui/src/components/FacePicker.tsx`、`shared/ui/src/face-assets.ts`、`shared/ui/src/data.ts`；COMPAT C-93 |

## 背景

ADR-0025 的 29 只 Canvas 2D 动物头像已交付，但用户明确要求改为 **GrokBot 风格的「空白脸 + 眼廓表情」**：用真人 / 雕像肖像作底，眼与眉用原站 25 套眼廓之一替换，形成可切换的表情。素材与眼廓数据来自用户提供的 [zhulin025/LaoA-GrokBot](https://github.com/zhulin025/LaoA-GrokBot)（MIT，作者：老A玩AI）。

约束没变：NSH 模块无 DOM、无第三方 JS 运行时，眼廓只能 Canvas 逐帧重绘；头像不是业务状态，仍只属于展示层。

## 决策

### D1 数据模型

`Look` 从 `{ entity, color }` 改为 `{ face, expression }`：

- `face`：12 张空白脸肖像 id（monalisa / napoleon / vangogh / zeus / beethoven / columbus / davinci / descartes / einstein / joan / lincoln / meisje）。
- `expression`：原站眼廓序号，25 套中按人工指定剔除 03 / 09 / 11 / 12 / 21，保留 20 套。标签保留原序号，不重排。

`Avatar` 的公开签名保持 `<Avatar look size>`，内部只做 `Look → GrokFace` 的映射；不再有 `animated` / `pose` / `tiled`。动物物种表、Canvas 画笔、EntityPicker 与自由取色器删除。

### D2 渲染器下沉到 `shared/components`

眼廓渲染、脸框标定与数据表放 `shared/components/src/kit/`：

- `grok-face-data.ts`：20 套眼廓几何（版权与来源写在产品「设置 → 关于 · 许可与致谢」，代码不重复许可文本）。
- `grok-face-portraits.ts`：12 张肖像的归一化脸框；底图由各 app 自己 import 后传入。
- `grok-face.tsx`：`<GrokFace size expression portrait />` 与可选的肖像 / 表情 / 滚转药丸。

底图属于各 app 的静态资源：`shared/ui` 与 `apps/gallery` 各自持有 `src/assets/portraits/*.webp`，共享层不引用 app 资源。

### D3 存量数据确定性迁移

读取 `pally.bots` 时，`normalizeLook` 对缺少 `face` 的旧对象按 `entity / color / shape / face` 拼串做稳定哈希，落 12 张肖像之一；`expression` 缺失或不在保留集合内时回落第一套。同一份旧数据永远映射到同一张脸，不随机、不依赖时间。`Avatar` 自身再归一化一次，避免绕过 App 的调用点读到旧字段。

### D4 不带动画

表情切换是同一个 Canvas 内的仿射变换，切脸只换底图。没有眨眼 / 浮动 / 逐帧循环；`reduceMotion` 不再是头像分支条件。

会话页的头像表情由任务状态驱动（空闲 / 排队 / 执行 / 等待确认 / 完成 / 失败，映射见 COMPAT C-96），仍走同一 Canvas 内的表情切换，不引入逐帧循环。

## 备选与否决

- **保留动物头像**：与用户明确的视觉要求冲突。
- **每张肖像复制 20 套眼廓**：体积 ×12，且无法在同一底图上连续过渡；归一化脸框 + 仿射变换是原站做法。
- **动画眼周**：NSH 无 SVG/DOM，逐帧重绘成本高，用户只要求表情可切。

## 后果

- 第三方署名统一收口到「设置 → 关于 · 许可与致谢」，代码文件头只留技术说明；`shared/ui` 构建产物增 12 张 webp。
- 删除 `shared/ui/src/avatars/`、`EntityPicker.tsx`、`CustomColorPicker.tsx`；新建助理与引导页都改用 `FacePicker`（表情取默认值，不在创建时选）。
- 旧 bot 首次加载会换形象（按哈希落肖像），属于预期迁移；不做回滚开关。
