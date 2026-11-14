# ADR-0027：助理头像采用 GrokBot 风格的表情脸

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0027 |
| 状态 | 已采纳；取代 ADR-0025 的动物手绘方案及 ADR-0023 的 3D 烘焙方案 |
| 负责 | 当前助理头像的数据模型、素材来源、渲染与旧数据迁移 |
| 不负责 | 头像布局尺寸、应用图标与任务业务状态 |
| 上游 | ADR-0023、ADR-0025；用户提供的 LaoA-GrokBot 素材 |
| 下游 | `shared/components/src/kit/grok-face*.ts(x)`；`Avatar.tsx`、`FacePicker.tsx`；`shared/ui/COMPAT.md` C-93 |

## 背景

动物头像经 3D 烘焙和 Canvas 手绘两种方案迭代后，用户明确选择 GrokBot 风格：以人物或雕像的空白肖像为底，再更换不同眼眉轮廓表达情绪。NSH 模块没有 DOM，也不运行额外 JavaScript 库，因此渲染继续采用 Canvas。

## 决策

### 数据模型与选择

助理 Look 使用 `{ face, expression }`：

- `face` 从 12 张空白脸肖像中选取，包括 monalisa、napoleon、vangogh、zeus、beethoven、columbus、davinci、descartes、einstein、joan、lincoln 和 meisje。
- `expression` 使用素材中的眼廓编号。原有 25 套中去除 03、09、11、12、21 后保留 20 套；显示时保留原编号，不重新编号。
- 对外 `Avatar` 仍接收 `<Avatar look size>`；不再提供 `animated`、`pose`、`tiled`、动物姿势或自由取色属性。

### 共享组件与素材

共享渲染器、眼廓几何数据与肖像脸框放在 `shared/components/src/kit/`。各应用各自持有静态肖像资源，避免共享组件反向依赖 `shared/ui` 或画廊资源。素材来源与许可统一列入产品“设置 → 关于 · 许可与致谢”。

### 旧数据迁移

读取旧 `pally.bots` 数据时，若缺少 `face`，根据旧 `entity`、`color`、`shape`、`face` 组合做稳定哈希，映射到 12 张肖像之一；缺失或无效的 expression 回落到默认值。同一份旧配置始终得到相同脸和表情，不随机，也不依赖时间。Avatar 自身也规范化输入，防止旧字段绕过应用层迁移。

### 不做逐帧动画

表情切换与换脸都在同一个 Canvas 中完成；不加眨眼、浮动或逐帧循环，`reduceMotion` 不作为头像分支条件。会话头像可根据空闲、排队、执行、等待确认、完成或失败状态选择表情（映射见 `shared/ui/COMPAT.md` C-96），仍然只是展示层状态，不改变任务业务逻辑。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 保留动物头像 | 与用户明确的肖像表情方向冲突 |
| 为每张脸复制全部眼廓素材 | 资源量随脸数倍增，且无法复用同一几何变换 |
| 增加动画眼周或逐帧效果 | NSH 没有 DOM/SVG 动画运行时，用户当前只要求切换表情 |

## 后果

- 旧助理首次载入时会按确定性迁移换成肖像；不提供回滚开关。
- 12 张肖像资源会增加应用静态资源体积；共享组件保持对资源来源无关。
- 动物物种表、绘制代码、`EntityPicker` 和自定义颜色选择器不再属于当前实现。
