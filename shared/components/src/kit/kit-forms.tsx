// 套件 · 表单族 —— Input / TextField / TextArea / SearchField / NumberField /
// InputGroup / InputOTP / Label / Description / FieldError / ErrorMessage /
// Fieldset / Form / Checkbox(-Group) / RadioGroup / Select / Switch / ControlField。
//
// 视觉规格（桌面档）：字段框 h 36、圆角 12、白底 + field 影、px 12、字号 14；
// hover #fafafa；focus = 2px accent 描边（inset boxShadow，见下）；secondary 档
// bg default 无影。Checkbox 对照 checkbox.css：16 圆角 6 白底 + field 影
// （hover 1px 浅边框）、选中 accent 底白勾 10（stroke 2.5）、半选白杠 12、
// invalid 未选 danger 外圈 / 选中 danger 底、secondary 无影档、尺寸与圆角与
// 指示图标与 success 色调均可覆盖，选中底色绽开 / 勾淡入动画见 CHECK_*_MOTION；
// Radio 16 圆、
// 选中 accent + 白点；Switch 轨 40×20、滑块 22×16，拇指 300ms 滑动 / 轨道
// 250ms 染色（悬停变色同曲线，见 SWITCH_*_MOTION）。InputOTP 对照 input-otp.css：
// 格 38×40 圆角 12 白底 field 影、活动格 2px accent 圈 + 闪烁光标、分隔线 6×2，
// **输入靠一枚透明真 Input 盖满整排格子**（见 InputOTP 注释）。Select（对照 HeroUI v3
// select.css + list-box.css）：触发器=字段规格、右缘留 28 给 16px 指示箭头；
// 浮层=白底圆角 24 + overlay 影、listbox 内边 6、节间 4；条目 min-h 36 圆角 16、
// px 10 py 6、hover default、按下 scale 0.98、选中右缘 10px 勾（前景色）。

import { Input as NshInput } from "nsh/base";
import { Text, View, effect, signal, type Align, type JSX, type ViewStyle, type ViewRef  } from "nsh";
import { createAnimatedValue, type Easing } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, KitPopover, Spinner, StyledButton, T, TShadow } from "./kit";

// focus 圈用 inset 画在框内：外圈（非 inset）会伸到边界外，被原生输入框
// 宿主的水平裁切（文字滚动用）切掉左右两段——宽度设死时外圈没有留位。
const FIELD_FOCUS_RING = `inset 0 0 0 2px ${T.accent}`;

/** Label：14 medium 前景；required 拖红 *；disabled 0.5。 */
function FieldLabel(props: { children: string; required?: boolean; disabled?: boolean; invalid?: boolean }) {
	return (
		<Text
			style={{
				fontSize: text.sm.size,
				fontWeight: "500",
				color: props.invalid ? T.danger : T.foreground,
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			{`${props.children}${props.required ? " *" : ""}`}
		</Text>
	);
}

/** Description：12 muted。 */
function FieldDescription(props: { children: string; disabled?: boolean }) {
	return (
		<Text
			style={{
				fontSize: text.xs.size,
				color: T.muted,
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			{props.children}
		</Text>
	);
}

/** FieldError / ErrorMessage：12 danger。 */
function FieldErrorText(props: { children: string }) {
	return <Text style={{ fontSize: text.xs.size, color: T.danger }}>{props.children}</Text>;
}

/** 字段输入框（primary 白底 / secondary 灰底），带 hover 与 focus 圈。 */
function Input(props: {
	value?: () => string;
	onChange?: (next: string) => void;
	placeholder?: string;
	secondary?: boolean;
	multiline?: boolean;
	width?: number;
	disabled?: boolean;
	invalid?: boolean;
}) {
	const frame = {
		height: props.multiline ? 72 : 36,
		width: props.width,
		paddingHorizontal: space.x3,
		borderRadius: 12,
		backgroundColor: props.secondary ? T.defaultBg : T.surface,
		boxShadow: props.secondary ? undefined : TShadow.field,
		opacity: props.disabled ? 0.5 : 1,
		fontSize: text.sm.size,
		color: T.foreground,
	};
	return (
		<NshInput
			value={props.value?.() ?? ""}
			onChange={({ value }) => props.onChange?.(value)}
			placeholder={props.placeholder}
			style={frame}
			hoverStyle={{ backgroundColor: props.secondary ? T.defaultHover : "#fafafa" }}
			focusStyle={{
				backgroundColor: props.secondary ? T.defaultBg : T.surface,
				boxShadow: FIELD_FOCUS_RING,
			}}
		/>
	);
}

// ---------------------------------------------------------------------------
// Input / TextField / TextArea / SearchField / NumberField
// ---------------------------------------------------------------------------

function InputDemo() {
	const value = signal("heroui.com");
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="形态">
				<View style={{ width: 240, gap: space.x2 }}>
					<Input placeholder="主要输入框" width={240} />
					<Input placeholder="次要输入框" secondary width={240} />
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 280,
						height: 180,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: 24,
						padding: space.x4,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					<Input placeholder="你的名字" secondary width={248} />
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ width: 400, gap: space.x3 }}>
					<Input placeholder="全宽输入框" />
				</View>
			</DemoBlock>
			<DemoBlock title="输入类型">
				{/* NSH 输入无 type 语义（password 掩码等），按占位与 Label 呈现形态。 */}
				<View style={{ width: 320, gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>邮箱</FieldLabel>
						<Input placeholder="jane@example.com" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>年龄</FieldLabel>
						<Input placeholder="30" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>密码</FieldLabel>
						<Input placeholder="••••••••" />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ width: 320, gap: space.x2 }}>
					<Input
						placeholder="域名"
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`https://${value() || "your-domain"}`}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function TextFieldDemo() {
	const value = signal("");
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>邮箱</FieldLabel>
					<Input placeholder="请输入邮箱" />
					<FieldDescription>请输入邮箱地址。</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel required>名字</FieldLabel>
					<Input
						placeholder="请输入姓名"
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<FieldDescription>
						{value() ? `你好，${value()}！` : "输入姓名获取问候。"}
					</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 280,
						height: 180,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: 24,
						padding: space.x4,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					<View style={{ gap: space.x1, width: 248 }}>
						<FieldLabel>用户名</FieldLabel>
						<Input secondary placeholder="请输入用户名" />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>用户名</FieldLabel>
					<Input placeholder="请输入用户名" />
					<FieldDescription>为你的账号选择一个唯一的用户名</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="必填字段">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel required>用户名</FieldLabel>
					<Input placeholder="请输入用户名" />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel disabled>邮箱</FieldLabel>
					<Input placeholder="请输入邮箱" disabled />
					<FieldDescription disabled>请输入邮箱地址。</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ width: 400, gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>你的名字</FieldLabel>
						<Input placeholder="张伟" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel invalid>密码</FieldLabel>
						<Input invalid placeholder="••••••••" />
						<FieldErrorText>密码长度需超过 8 个字符</FieldErrorText>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="校验">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>邮箱</FieldLabel>
					<Input placeholder="请输入邮箱" invalid />
					<FieldErrorText>请输入有效的邮箱地址</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="错误信息">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>确认密码</FieldLabel>
					<Input invalid placeholder="••••••••" />
					<FieldErrorText>两次输入的密码不一致</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="多行文本">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>简介</FieldLabel>
					<Input multiline placeholder="介绍一下自己" />
					<FieldDescription>支持 @ 提及其他用户。</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="输入类型">
				{/* NSH 输入无 type 语义（password 掩码等），按占位与 Label 呈现形态。 */}
				<View style={{ width: 288, gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>密码</FieldLabel>
						<Input placeholder="••••••••" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>年龄</FieldLabel>
						<Input placeholder="21" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>网站</FieldLabel>
						<Input placeholder="https://heroui.com" />
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

function TextAreaDemo() {
	const value = signal("");
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1, width: 320 }}>
					<FieldLabel>描述</FieldLabel>
					{/* nsh 无多行输入：72 高的输入近似 textarea 形态（单行输入） */}
					<Input placeholder="请输入描述" multiline />
					<FieldDescription>请输入简短描述。</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x3 }}>
					<Input placeholder="主要多行输入" multiline width={320} />
					<Input placeholder="次要多行输入" secondary multiline width={320} />
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 340,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>评论</FieldLabel>
						<Input secondary multiline placeholder="写下你的评论" width={292} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ alignSelf: "stretch", gap: space.x1 }}>
					<FieldLabel>笔记</FieldLabel>
					<Input placeholder="在这里记录笔记" multiline />
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x2, width: 320 }}>
					<Input
						placeholder="输入一些内容…"
						multiline
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`${value().length} 个字符`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="行数与调高">
				{/* rows 3 / rows 5 → 高度 72 / 120 两档（NSH 无多行输入与拖拽调高）。 */}
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1, width: 320 }}>
						<FieldLabel>3 行</FieldLabel>
						<Input placeholder="三行" multiline width={320} />
					</View>
					<View style={{ gap: space.x1, width: 320 }}>
						<FieldLabel>5 行</FieldLabel>
						<Input placeholder="五行" multiline width={320} />
					</View>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>
						NSH 无多行输入与拖拽调高，两档高度同为 72 高的单行近似；行数差异暂不可见。
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function SearchFieldDemo() {
	const value = signal("");
	const required = signal("");
	const shortcut = signal("");
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<SearchField width={288} />
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x3 }}>
					<SearchField width={288} placeholder="主要搜索" />
					<SearchField width={288} placeholder="次要搜索" secondary />
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 380,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						gap: space.x4,
					}}
				>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>搜索</FieldLabel>
						<SearchField secondary placeholder="搜索..." />
						<FieldDescription>输入关键词进行搜索</FieldDescription>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>高级搜索</FieldLabel>
						<SearchField secondary placeholder="按标签筛选..." />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>搜索文章</FieldLabel>
					<SearchField width={288} />
					<FieldDescription>按回车搜索全部文章。</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="必填字段">
				<View style={{ gap: space.x1 }}>
					<FieldLabel required>搜索</FieldLabel>
					<SearchField width={288} value={() => required()} onChange={(next) => required.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x3 }}>
					<SearchField width={288} placeholder="禁用搜索" disabled />
					<SearchField width={288} placeholder="次要禁用" secondary disabled />
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<SearchField placeholder="全宽搜索" />
			</DemoBlock>
			<DemoBlock title="校验">
				<View style={{ gap: space.x1 }}>
					<FieldLabel invalid>搜索</FieldLabel>
					<SearchField width={288} invalid />
					<FieldErrorText>搜索关键词至少 3 个字符</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x3 }}>
					<SearchField
						width={288}
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{value() ? `正在搜索：${value()}` : "暂无搜索内容"}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义图标">
				<View style={{ gap: space.x3 }}>
					<SearchField width={288} icon="house" placeholder="搜索房源..." />
					<SearchField width={288} icon="user" placeholder="搜索联系人..." />
				</View>
			</DemoBlock>
			<DemoBlock title="键盘快捷键">
				<SearchField
					width={288}
					shortcut="⌘K"
					placeholder="快捷操作..."
					value={() => shortcut()}
					onChange={(next) => shortcut.set(next)}
				/>
			</DemoBlock>
		</View>
	);
}

/** SearchField：白底字段框 + 放大镜起端 + 有值时的清除钮；secondary 档灰底
 *  无影（Autocomplete 弹层内嵌搜索框用的就是它）。 */
function SearchField(props: {
	value?: () => string;
	onChange?: (next: string) => void;
	placeholder?: string;
	width?: number;
	secondary?: boolean;
	/** 起端搜索图标（Custom Icons 档）。 */
	icon?: IconsName;
	/** 末端键帽提示（With Keyboard Shortcut 档，如 ⌘K）。 */
	shortcut?: string;
	disabled?: boolean;
	invalid?: boolean;
}) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				height: 36,
				width: props.width,
				paddingHorizontal: space.x3,
				borderRadius: 12,
				backgroundColor: props.secondary ? T.defaultBg : T.surface,
				boxShadow: props.secondary
					? undefined
					: props.invalid
						? `${TShadow.field}, 0 0 0 1px ${T.danger}`
						: TShadow.field,
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			<Icons name={props.icon ?? "search"} size={16} color={T.muted} />
			<NshInput
				value={props.value?.() ?? ""}
				onChange={({ value }) => props.onChange?.(value)}
				placeholder={props.placeholder ?? "搜索…"}
				style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}
			/>
			<If when={!!props.shortcut && !props.value?.()}>
				{/* Kbd（kit-display 的 Kbd 反向导入会成环，这里内联同规格）。 */}
				<View
					style={{
						height: 24,
						borderRadius: 8,
						paddingHorizontal: space.x2,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: T.defaultBg,
					}}
				>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
						{props.shortcut}
					</Text>
				</View>
			</If>
			<If when={!!props.value?.()}>
				<Button
					onPress={() => props.onChange?.("")}
					accessibilityLabel="Clear search"
					style={{ width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 6 }}
					hoverStyle={{ backgroundColor: T.defaultBg }}
				>
					<Icons name="x" size={12} color={T.muted} />
				</Button>
			</If>
		</View>
	);
}

function NumberFieldDemo() {
	// 各节信号（body 只跑一次）。
	const basic = signal(0);
	const variantsPrimary = signal(0);
	const variantsSecondary = signal(0);
	const surfaceWidth = signal(1024);
	const surfacePercent = signal(0.5);
	const withDescription = signal(0);
	const requiredField = signal(0);
	const disabledField = signal(50);
	const fullWidthField = signal(0);
	const controlled = signal(0);
	const step1 = signal(0);
	const step5 = signal(0);
	const eur = signal(99);
	const percentFmt = signal(50);
	const customIcons = signal(1024);
	const orderMsg = signal("");
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<NumberField value={() => basic()} onChange={(n) => basic.set(n)} width={160} />
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							主要形态
						</Text>
						<NumberField
							value={() => variantsPrimary()}
							onChange={(n) => variantsPrimary.set(n)}
							width={200}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							次要形态
						</Text>
						<NumberField
							secondary
							value={() => variantsSecondary()}
							onChange={(n) => variantsSecondary.set(n)}
							width={200}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 280,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						gap: space.x4,
					}}
				>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>宽度</FieldLabel>
						<NumberField
							secondary
							value={() => surfaceWidth()}
							onChange={(n) => surfaceWidth.set(n)}
							width={232}
						/>
						<FieldDescription>请输入像素宽度</FieldDescription>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>进度</FieldLabel>
						<NumberField
							secondary
							value={() => surfacePercent()}
							onChange={(n) => surfacePercent.set(n)}
							min={0}
							max={1}
							step={0.1}
							format={(n) => `${Math.round(n * 100)}%`}
							width={232}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>宽度（像素）</FieldLabel>
					<NumberField
						value={() => withDescription()}
						onChange={(n) => withDescription.set(n)}
						width={200}
					/>
					<FieldDescription>请输入像素宽度（最小 0）</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="必填字段">
				<View style={{ gap: space.x1 }}>
					<FieldLabel required>数量</FieldLabel>
					<NumberField
						value={() => requiredField()}
						onChange={(n) => requiredField.set(n)}
						width={200}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x3 }}>
					<NumberField
						disabled
						value={() => disabledField()}
						onChange={() => {}}
						width={200}
					/>
					<NumberField
						disabled
						secondary
						value={() => disabledField()}
						onChange={() => {}}
						width={200}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<NumberField value={() => fullWidthField()} onChange={(n) => fullWidthField.set(n)} />
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x3 }}>
					<NumberField
						value={() => controlled()}
						onChange={(n) => controlled.set(n)}
						width={200}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`当前值：${controlled()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="步进值">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>步长：1</FieldLabel>
						<NumberField
							value={() => step1()}
							onChange={(n) => step1.set(n)}
							min={0}
							max={100}
							step={1}
							width={200}
						/>
						<FieldDescription>每次递增 1</FieldDescription>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>步长：5</FieldLabel>
						<NumberField
							value={() => step5()}
							onChange={(n) => step5.set(n)}
							min={0}
							max={100}
							step={5}
							width={200}
						/>
						<FieldDescription>每次递增 5</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="格式化选项">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>货币（欧元 - 会计）</FieldLabel>
						<NumberField
							value={() => eur()}
							onChange={(n) => eur.set(n)}
							min={0}
							format={(n) => `€${n.toFixed(2)}`}
							width={200}
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>百分比</FieldLabel>
						<NumberField
							value={() => percentFmt()}
							onChange={(n) => percentFmt.set(n)}
							min={0}
							max={100}
							format={(n) => `${n}%`}
							width={200}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义图标">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>宽度（自定义图标）</FieldLabel>
					<NumberField
						value={() => customIcons()}
						onChange={(n) => customIcons.set(n)}
						min={0}
						minusIcon="search"
						plusIcon="zoom-in"
						width={200}
					/>
					<FieldDescription>自定义步进图标</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="箭头步进">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>纵向箭头</FieldLabel>
					{/* CSS 档把两枚 chevron 叠在字段末端；NSH 步进钮结构不同，取
					    chevron-up/down 分列两端的近似形态。 */}
					<NumberField
						value={() => eur()}
						onChange={(n) => eur.set(n)}
						min={0}
						minusIcon="chevron-down"
						plusIcon="chevron-up"
						width={200}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="校验">
				<View style={{ gap: space.x1 }}>
					<FieldLabel invalid>数量</FieldLabel>
					<NumberField invalid value={() => step1()} onChange={(n) => step1.set(n)} width={200} />
					<FieldErrorText>数量必须大于 0</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="表单示例">
				<View style={{ gap: space.x3 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>数量</FieldLabel>
						<NumberField
							value={() => requiredField()}
							onChange={(n) => requiredField.set(n)}
							min={1}
							width={200}
						/>
					</View>
					<StyledButton
						size="sm"
						label="提交"
						onPress={() => orderMsg.set(`已下单：${requiredField()}`)}
					/>
					<If when={orderMsg() !== ""}>
						<FieldDescription>{orderMsg()}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="带校验">
				<View style={{ gap: space.x1 }}>
					<FieldLabel invalid>百分比</FieldLabel>
					<NumberField
						invalid
						value={() => percentFmt()}
						onChange={(n) => percentFmt.set(n)}
						min={0}
						max={100}
						format={(n) => `${n}%`}
						width={200}
					/>
					<FieldErrorText>取值必须在 0 到 100 之间</FieldErrorText>
				</View>
			</DemoBlock>
		</View>
	);
}

/** NumberField：字段框 + 起末两端 −/+ 步进钮；step/min/max、secondary 无影档、
 *  自定义步进图标与格式化（Format Options 档）按「prop 落成」带进来。 */
function NumberField(props: {
	value: () => number;
	onChange: (n: number) => void;
	width?: number;
	secondary?: boolean;
	min?: number;
	max?: number;
	step?: number;
	/** 步进钮图标覆盖（Custom Icons 档）。 */
	minusIcon?: IconsName;
	plusIcon?: IconsName;
	/** 显示格式（Format Options 档，如货币/百分比）。 */
	format?: (n: number) => string;
	disabled?: boolean;
	invalid?: boolean;
}) {
	const clamp = (n: number) => {
		const step = props.step ?? 1;
		const snapped = props.min !== undefined && props.max !== undefined
			? Math.min(props.max, Math.max(props.min, n))
			: n;
		return Math.round(snapped / step) * step;
	};
	const stepper = (dir: -1 | 1, icon: IconsName, first: boolean) => (
		<Button
			onPress={props.disabled ? () => {} : () => props.onChange(clamp(props.value() + dir * (props.step ?? 1)))}
			accessibilityLabel={dir === -1 ? "Decrease" : "Increase"}
			style={{
				width: 36,
				height: 36,
				alignItems: "center",
				justifyContent: "center",
				opacity: props.disabled ? 0.5 : 1,
				borderTopLeftRadius: first ? 12 : 0,
				borderBottomLeftRadius: first ? 12 : 0,
				borderTopRightRadius: first ? 0 : 12,
				borderBottomRightRadius: first ? 0 : 12,
			}}
			hoverStyle={{ backgroundColor: "#fafafa" }}
		>
			<Icons name={icon} size={16} color={T.muted} />
		</Button>
	);
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				height: 36,
				width: props.width,
				borderRadius: 12,
				backgroundColor: props.secondary ? T.defaultBg : T.surface,
				boxShadow: props.secondary
					? undefined
					: props.invalid
						? `${TShadow.field}, 0 0 0 1px ${T.danger}`
						: TShadow.field,
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			{stepper(-1, props.minusIcon ?? "minus", true)}
			<NshInput
				value={props.format ? props.format(props.value()) : String(props.value())}
				onChange={(next) => {
					const parsed = Number(next);
					if (!Number.isNaN(parsed)) props.onChange(clamp(parsed));
				}}
				style={{ flex: 1, textAlign: "center", fontSize: text.sm.size, color: T.foreground }}
			/>
			{stepper(1, props.plusIcon ?? "plus", false)}
		</View>
	);
}

// ---------------------------------------------------------------------------
// InputGroup / InputOTP
// ---------------------------------------------------------------------------

function InputGroupDemo() {
	const email = signal("");
	const copied = signal(false);
	const visible = signal(false);
	const prompt = signal("");
	const muted = (label: string) => <Text style={{ fontSize: text.sm.size, color: T.muted }}>{label}</Text>;
	const icon = (name: IconsName, color: string = T.muted) => <Icons name={name} size={16} color={color} />;
	/** 末端图标钮（Copy / Password Toggle 的 ghost sm icon-only）。 */
	const iconButton = (name: IconsName, label: string, onPress: () => void) => (
		<Button
			onPress={onPress}
			accessibilityLabel={label}
			style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
			hoverStyle={{ backgroundColor: T.defaultBg }}
		>
			<Icons name={name} size={16} color={T.foreground} />
		</Button>
	);
	/** 带 Label 的 280 宽字段列。 */
	const field = (label: string | undefined, body: JSX.Element, description?: string) => (
		<View style={{ gap: space.x1, width: 280 }}>
			<If when={label !== undefined}>
				<FieldLabel>{label ?? ""}</FieldLabel>
			</If>
			{body}
			<If when={description !== undefined}>
				<FieldDescription>{description ?? ""}</FieldDescription>
			</If>
		</View>
	);
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				{field("邮箱地址", <InputGroup start={icon("mail")} placeholder="name@email.com" />)}
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x4 }}>
					{field("主要形态", <InputGroup start={icon("mail")} placeholder="name@email.com" />)}
					{field(
						"次要形态",
						<InputGroup secondary start={icon("mail")} placeholder="name@email.com" />,
					)}
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 340,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					{field("邮箱地址", <InputGroup secondary start={icon("mail")} placeholder="name@email.com" />)}
				</View>
			</DemoBlock>
			<DemoBlock title="加载态">
				{field(undefined, <InputGroup value={() => "发送中..."} end={<Spinner size={16} />} />)}
			</DemoBlock>
			<DemoBlock title="必填字段">
				<View style={{ gap: space.x1, width: 280 }}>
					<FieldLabel required>邮箱地址</FieldLabel>
					<InputGroup start={icon("mail")} placeholder="name@email.com" />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				{field("邮箱地址", <InputGroup disabled start={icon("mail")} placeholder="name@email.com" />)}
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ width: 400, gap: space.x1 }}>
					<FieldLabel>邮箱地址</FieldLabel>
					<InputGroup start={icon("mail")} placeholder="name@email.com" />
				</View>
			</DemoBlock>
			<DemoBlock title="文本前缀">
				{field("网站", <InputGroup start={muted("https://")} value={() => "heroui.com"} />)}
			</DemoBlock>
			<DemoBlock title="文本后缀">
				{field("网站", <InputGroup value={() => "heroui"} end={muted(".com")} />)}
			</DemoBlock>
			<DemoBlock title="图标前缀与文本后缀">
				{field("网站", <InputGroup start={icon("globe")} value={() => "heroui"} end={muted(".com")} />)}
			</DemoBlock>
			<DemoBlock title="复制钮后缀">
				{field(
					"网站",
					<InputGroup
						value={() => "heroui.com"}
						end={iconButton(copied() ? "check" : "copy", "Copy", () => {
							copied.set(true);
							setTimeout(() => copied.set(false), 1600);
						})}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="图标前缀与复制钮">
				{field(
					"网站",
					<InputGroup
						start={icon("globe")}
						value={() => "heroui.com"}
						end={iconButton("copy", "Copy", () => {})}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="密码显隐">
				{field(
					"密码",
					<InputGroup
						value={() => (visible() ? "87$2h.3diua" : "••••••••")}
						end={iconButton(
							visible() ? "eye-off" : "eye",
							visible() ? "Hide password" : "Show password",
							() => visible.update((v) => !v),
						)}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="键盘快捷键">
				{field(
					undefined,
					<InputGroup
						placeholder="命令"
						end={
							<View
								style={{
									height: 24,
									borderRadius: 8,
									paddingHorizontal: space.x2,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: T.defaultBg,
								}}
							>
								<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>⌘K</Text>
							</View>
						}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="徽标后缀">
				{field(
					undefined,
					<InputGroup
						placeholder="邮箱地址"
						end={
							<View
								style={{
									borderRadius: 16,
									paddingHorizontal: space.x2,
									paddingVertical: 2,
									backgroundColor: T.accentSoft,
								}}
							>
								<Text style={{ fontSize: text.xs.size, fontWeight: "500", lineHeight: 20, color: T.accentSoftFg }}>
									专业版
								</Text>
							</View>
						}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="校验">
				<View style={{ gap: space.x1, width: 280 }}>
					<FieldLabel invalid>邮箱地址</FieldLabel>
					<InputGroup invalid start={icon("mail", T.danger)} value={() => "invalid-email"} />
					<FieldErrorText>请输入有效的邮箱地址</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="带前缀图标">
				{field(
					"邮箱地址",
					<InputGroup start={icon("mail")} placeholder="name@email.com" />,
					"我们绝不会将此信息分享给他人",
				)}
			</DemoBlock>
			<DemoBlock title="带后缀图标">
				{field(
					"用户名",
					<InputGroup
						placeholder="用户名"
						end={icon("check", T.success)}
						value={() => email()}
						onChange={(next) => email.set(next)}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="带前后缀">
				{field("金额", <InputGroup start={muted("$")} placeholder="0.00" end={muted("USD")} />)}
			</DemoBlock>
			<DemoBlock title="多行输入">
				{/* 多行 prompt 框 + 右下发送钮（NSH 无多行输入，72 高近似）。 */}
				<View
					style={{
						width: 400,
						borderRadius: 12,
						backgroundColor: T.surface,
						boxShadow: TShadow.field,
						padding: space.x2,
						gap: space.x2,
					}}
				>
					<Input
						multiline
						secondary
						placeholder="随便问点什么..."
						value={() => prompt()}
						onChange={(next) => prompt.set(next)}
					/>
					<View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
						<StyledButton size="sm" iconOnly icon="arrow-up" label="发送" onPress={() => prompt.set("")} />
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

/** InputGroup：字段框 + 起末 addon；secondary 无影档、disabled / invalid
 *  与 fullWidth（无 width 时自然撑满）。 */
function InputGroup(props: {
	start?: JSX.Element;
	end?: JSX.Element;
	placeholder?: string;
	width?: number;
	value?: () => string;
	onChange?: (next: string) => void;
	secondary?: boolean;
	disabled?: boolean;
	invalid?: boolean;
}) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				height: 36,
				width: props.width,
				borderRadius: 12,
				backgroundColor: props.secondary ? T.defaultBg : T.surface,
				boxShadow: props.secondary
					? undefined
					: props.invalid
						? `${TShadow.field}, 0 0 0 1px ${T.danger}`
						: TShadow.field,
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			<If when={!!props.start}>
				<View
					style={{
						height: 36,
						alignItems: "center",
						justifyContent: "center",
						paddingHorizontal: space.x3,
						borderTopLeftRadius: 12,
						borderBottomLeftRadius: 12,
					}}
				>
					{props.start}
				</View>
			</If>
			<NshInput
				value={props.value?.() ?? ""}
				onChange={({ value }) => props.onChange?.(value)}
				placeholder={props.placeholder}
				style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}
			/>
			<If when={!!props.end}>
				<View
					style={{
						height: 36,
						alignItems: "center",
						justifyContent: "center",
						paddingHorizontal: space.x3,
						borderTopRightRadius: 12,
						borderBottomRightRadius: 12,
					}}
				>
					{props.end}
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// InputOTP（对照 HeroUI v3 input-otp.css；行为对照它底下的 input-otp 库）
// ---------------------------------------------------------------------------

/** 单字符白名单（HeroUI 导出的 REGEXP_ONLY_DIGITS / REGEXP_ONLY_CHARS 的逐字符版）。 */
const OTP_ONLY_DIGITS = /^[0-9]$/;
const OTP_ONLY_CHARS = /^[a-zA-Z]$/;

/** 一次性验证码输入（对照 HeroUI v3 InputOTP）。**能点格子直接打字，靠的是一枚
 *  透明的真 Input 绝对定位盖满整排格子**——这正是 input-otp 库的做法（真
 *  <input> 铺在 slots 上、文字与光标透明）：点任何格子点到的都是它，聚焦后键盘
 *  直接打进去、Backspace 删末位，不需要逐格 Input；格子只是 value 的投影：第 i
 *  格显示 value[i]，活动格 = 聚焦时的 value.length（满了停在末格），活动空格里
 *  画闪烁光标（2×16 圆角 2、field-placeholder = muted；CSS 的 caret-blink 关键帧
 *  NSH 没有，用 effect + setInterval 530ms 翻一个信号切 If）。2026-10-26 前是静态
 *  格子 + 下方一枚普通输入框喂值，人工报「不能在格子里点击输入」后重做。
 *
 *  格子规格（input-otp.css）：w 38 h 40（w-9.5 h-10）、min-w 0 可缩、rounded-field
 *  12、白底（--field）+ field 影、字 18/24 semibold 字距 −0.27（slot-value 的
 *  text-lg tracking）；活动格 = 2px accent 外圈（status-focused-field）；filled /
 *  active 底 = --field-focus = 白，与常态同色；invalid = 1px danger 外圈
 *  （status-invalid-field，CSS 里声明在 active 之后，所以与活动态并存时盖过
 *  accent 圈——这里也是 invalid 一档压过 active）；secondary 档 = default 底、无影
 *  （hover / active / filled 都仍是 default 系）；分隔线 6×2 圆角 2 bg-separator；
 *  disabled = 容器 0.5 + 不渲染 Input（无法聚焦）。活动圈 / invalid 圈是样式级
 *  状态，走静态三实例 + If 切换（style 派生值会冻结）。
 *
 *  没做：slot-value-in 入场动画（translateY 8 + scale .8，NSH 无对应关键帧）；
 *  格子 hover 底色（格子被 Input 盖住收不到 hover，HeroUI 也是整排一起亮）；
 *  点中间格把光标挪过去（原生光标落在透明串里的位置就是插入点，一般点格子
 *  都落在串尾之后，边角情形略）。 */
function InputOTP(props: {
	maxLength: number;
	/** 分组：如 [3, 3] 两组、组间一条分隔线；缺省一组。 */
	groups?: number[];
	/** 受控值（信号读取器）；不传则内部持有。 */
	value?: () => string;
	defaultValue?: string;
	onChange?: (value: string) => void;
	/** 填满 maxLength 时回调。 */
	onComplete?: (value: string) => void;
	variant?: "primary" | "secondary";
	disabled?: boolean;
	/** 无效态（信号读取器——Form Example 里提交后才亮）。 */
	invalid?: () => boolean;
	/** 单字符白名单；缺省不限（HeroUI 默认 pattern 为空、只是 inputMode numeric）。 */
	pattern?: RegExp;
	/** Customization：格子 / 活动格 / 分隔线的覆盖样式（className 落成 prop）。 */
	slotStyle?: ViewStyle;
	activeSlotStyle?: ViewStyle;
	separatorColor?: string;
}) {
	const inner = signal(props.defaultValue ?? "");
	const value = () => props.value?.() ?? inner();
	const focused = signal(false);
	const caretOn = signal(true);
	const groups = props.groups ?? [props.maxLength];
	const secondary = props.variant === "secondary";

	// 光标闪烁：聚焦期间每 530ms 翻一次，失焦 / 卸载时由 effect 的清理函数停表。
	effect(() => {
		if (!focused()) return;
		caretOn.set(true);
		const timer = setInterval(() => caretOn.update((on) => !on), 530);
		return () => clearInterval(timer);
	});

	// 原生框回来的全文：按白名单过滤、截到 maxLength，再回写 value——不合法字符
	// 被冲掉（受控 value 覆盖原生框内容）。
	const commit = (raw: string) => {
		const kept = raw.split("").filter((ch) => (props.pattern ? props.pattern.test(ch) : true));
		const next = kept.join("").slice(0, props.maxLength);
		if (props.value === undefined) inner.set(next);
		props.onChange?.(next);
		if (next.length === props.maxLength) props.onComplete?.(next);
	};

	const activeIndex = () => (focused() ? Math.min(value().length, props.maxLength - 1) : -1);
	const invalid = () => props.invalid?.() ?? false;

	const box = (ring: "none" | "focus" | "invalid"): ViewStyle => {
		const shadows: string[] = [];
		if (!secondary) shadows.push(TShadow.field);
		if (ring === "focus") shadows.push(`0 0 0 2px ${T.accent}`);
		if (ring === "invalid") shadows.push(`0 0 0 1px ${T.danger}`);
		return {
			width: 38,
			height: 40,
			minWidth: 0,
			flexShrink: 1,
			alignItems: "center",
			justifyContent: "center",
			borderRadius: 12,
			backgroundColor: secondary ? T.defaultBg : T.surface,
			boxShadow: shadows.length > 0 ? shadows.join(", ") : undefined,
			...(props.slotStyle ?? {}),
			...(ring === "focus" ? (props.activeSlotStyle ?? {}) : {}),
		};
	};
	const idleBox = box("none");
	const focusBox = box("focus");
	const invalidBox = box("invalid");

	const slot = (index: number) => {
		const char = () => value()[index] ?? "";
		const active = () => activeIndex() === index;
		// 三个分支各自实例化内容（同一节点不能挂在两处）。
		const content = () => (
			<>
				<Text
					style={{
						fontSize: text.lg.size,
						lineHeight: 24,
						letterSpacing: -0.27,
						fontWeight: "600",
						color: T.foreground,
					}}
				>
					{char()}
				</Text>
				<If when={active() && char() === "" && caretOn()}>
					{/* 居中显式给坐标：(38−2)/2、(40−16)/2，不赌绝对定位子项吃 align/justify。 */}
					<View
						style={{
							position: "absolute",
							left: 18,
							top: 12,
							width: 2,
							height: 16,
							borderRadius: 2,
							backgroundColor: T.muted,
						}}
					/>
				</If>
			</>
		);
		return (
			<If
				when={invalid()}
				else={
					<If when={active()} else={<View style={idleBox}>{content()}</View>}>
						<View style={focusBox}>{content()}</View>
					</If>
				}
			>
				<View style={invalidBox}>{content()}</View>
			</If>
		);
	};

	let cursor = 0;
	const groupNodes = groups.map((count, g) => {
		const start = cursor;
		cursor += count;
		return (
			<>
				<If when={g > 0}>
					<View
						style={{
							width: 6,
							height: 2,
							borderRadius: 2,
							flexShrink: 0,
							backgroundColor: props.separatorColor ?? T.separator,
						}}
					/>
				</If>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2, minWidth: 0, flexShrink: 1 }}>
					{Array.from({ length: count }, (_, i) => slot(start + i))}
				</View>
			</>
		);
	});

	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				alignSelf: "stretch",
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			{groupNodes}
			<If when={!props.disabled}>
				{/* 透明的真输入框：铺满整排，文字透明 + 不画光标；focusStyle /
				    hoverStyle 清空，宿主默认的聚焦圈 / 悬浮底不要画在这层上。 */}
				<NshInput
					value={value()}
					onChange={({ value }) => commit(value)}
					maxLength={props.maxLength}
					keyboardType={props.pattern === OTP_ONLY_CHARS ? "default" : "number-pad"}
					autoCapitalize="none"
					autoCorrect={false}
					autoComplete="one-time-code"
					caret={false}
					onFocus={() => focused.set(true)}
					onBlur={() => focused.set(false)}
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						right: 0,
						bottom: 0,
						backgroundColor: "transparent",
						color: "transparent",
						fontSize: text.lg.size,
					}}
					hoverStyle={{}}
					focusStyle={{}}
				/>
			</If>
		</View>
	);
}

/** 文档示例里的内联链接（`text-foreground underline` 的 Link）。 */
function OTPLink(props: { children: string; underline?: boolean; weight?: "400" | "500"; size?: number }) {
	return (
		<Button onPress={() => {}} accessibilityLabel={props.children} style={{}} hoverStyle={{}}>
			<Text
				style={{
					fontSize: props.size ?? text.sm.size,
					fontWeight: props.weight ?? "400",
					color: T.foreground,
					textDecorationLine: props.underline === false ? "none" : "underline",
				}}
			>
				{props.children}
			</Text>
		</Button>
	);
}

/** 「Didn't receive a code? Resend」行（items-center gap 5 px 4 pt 4）。 */
function OTPResendRow() {
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: space.x1, paddingTop: space.x1 }}>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>没有收到验证码？</Text>
			<OTPLink>重新发送</OTPLink>
		</View>
	);
}

/** 六格两组的标准形态（文档绝大多数示例）。 */
const OTP_GROUPS_3_3 = [3, 3];

function InputOTPDemo() {
	// Controlled
	const controlled = signal("");
	// On Complete：填满才可提交，提交 2s 后清空。
	const completeValue = signal("");
	const isComplete = signal(false);
	const completeSubmitting = signal(false);
	const submitComplete = () => {
		completeSubmitting.set(true);
		setTimeout(() => {
			completeSubmitting.set(false);
			completeValue.set("");
			isComplete.set(false);
		}, 2000);
	};
	// Form Example：6 位才可提交，1.5s 后校验 123456。
	const formValue = signal("");
	const formError = signal("");
	const formSubmitting = signal(false);
	const submitForm = () => {
		formError.set("");
		if (formValue().length !== 6) {
			formError.set("请输入全部 6 位数字");
			return;
		}
		formSubmitting.set(true);
		setTimeout(() => {
			if (formValue() === "123456") formValue.set("");
			else formError.set("验证码无效，请重试。");
			formSubmitting.set(false);
		}, 1500);
	};
	// With Validation：提交即校验，正确清空并提示。
	const validationValue = signal("");
	const validationInvalid = signal(false);
	const validationPassed = signal(false);
	const submitValidation = () => {
		if (validationValue() !== "123456") {
			validationInvalid.set(true);
			return;
		}
		validationInvalid.set(false);
		validationValue.set("");
		validationPassed.set(true);
	};

	const verifyHeader = (
		<View style={{ gap: space.x1 }}>
			<FieldLabel>验证账号</FieldLabel>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>验证码已发送至 a****@gmail.com</Text>
		</View>
	);

	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<View style={{ width: 280, gap: space.x2 }}>
					{verifyHeader}
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} />
					<OTPResendRow />
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ width: 280, gap: space.x6 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>主要形态</FieldLabel>
						<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} variant="primary" />
					</View>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>次要形态</FieldLabel>
						<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} variant="secondary" />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						alignSelf: "stretch",
						gap: space.x2,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>验证账号</FieldLabel>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>验证码已发送至 a****@gmail.com</Text>
					</View>
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} variant="secondary" />
					<OTPResendRow />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel disabled>验证账号</FieldLabel>
					<FieldDescription>当前已停用验证码校验</FieldDescription>
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} disabled />
				</View>
			</DemoBlock>
			<DemoBlock title="四位数字">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>输入 PIN 码</FieldLabel>
					<InputOTP maxLength={4} />
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>验证账号</FieldLabel>
					<InputOTP
						maxLength={6}
						groups={OTP_GROUPS_3_3}
						value={() => controlled()}
						onChange={(next) => controlled.set(next)}
					/>
					<If
						when={controlled().length > 0}
						else={<FieldDescription>请输入 6 位验证码</FieldDescription>}
					>
						<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
							<Text style={{ fontSize: text.xs.size, color: T.muted }}>
								{`已输入：${controlled()} (${controlled().length}/6) •`}
							</Text>
							<Button onPress={() => controlled.set("")} accessibilityLabel="Clear" style={{}} hoverStyle={{}}>
								<Text
									style={{
										fontSize: text.xs.size,
										fontWeight: "500",
										color: T.foreground,
										textDecorationLine: "underline",
									}}
									>
										清除
									</Text>
							</Button>
						</View>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="填满回调">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>验证账号</FieldLabel>
					<InputOTP
						maxLength={6}
						groups={OTP_GROUPS_3_3}
						value={() => completeValue()}
						onChange={(next) => {
							completeValue.set(next);
							isComplete.set(false);
						}}
						onComplete={() => isComplete.set(true)}
					/>
					{/* 钮的 disabled / pending 是样式级状态 → 三实例切换。 */}
					<View style={{ marginTop: space.x2 }}>
						<If
							when={completeSubmitting()}
							else={
								<If
									when={isComplete()}
									else={<StyledButton label="校验验证码" stretch disabled />}
								>
									<StyledButton label="校验验证码" stretch onPress={submitComplete} />
								</If>
							}
						>
							<StyledButton label="校验中..." icon="loader-circle" stretch disabled />
						</If>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="表单示例">
				<View style={{ width: 280, gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>两步验证</FieldLabel>
						<FieldDescription>输入验证器应用中的 6 位验证码</FieldDescription>
						<InputOTP
							maxLength={6}
							groups={OTP_GROUPS_3_3}
							value={() => formValue()}
							invalid={() => formError() !== ""}
							onChange={(next) => {
								formValue.set(next);
								formError.set("");
							}}
						/>
						<If when={formError() !== ""}>
							<FieldErrorText>{formError()}</FieldErrorText>
						</If>
					</View>
					<If
						when={formSubmitting()}
						else={
							<If
								when={formValue().length === 6}
								else={<StyledButton label="验证" stretch disabled />}
							>
								<StyledButton label="验证" stretch onPress={submitForm} />
							</If>
						}
					>
						<StyledButton label="校验中..." icon="loader-circle" stretch disabled />
					</If>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.x1 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>遇到问题？</Text>
						<OTPLink>使用备用验证码</OTPLink>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="字符白名单">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>输入验证码（仅字母）</FieldLabel>
					<FieldDescription>仅允许输入字母</FieldDescription>
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} pattern={OTP_ONLY_CHARS} />
				</View>
			</DemoBlock>
			<DemoBlock title="带校验">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>验证账号</FieldLabel>
					<FieldDescription>提示：验证码是 123456</FieldDescription>
					<InputOTP
						maxLength={6}
						groups={OTP_GROUPS_3_3}
						pattern={OTP_ONLY_DIGITS}
						value={() => validationValue()}
						invalid={() => validationInvalid()}
						onChange={(next) => {
							validationValue.set(next);
							validationInvalid.set(false);
							validationPassed.set(false);
						}}
					/>
					<If when={validationInvalid()}>
						<FieldErrorText>验证码无效，请重试。</FieldErrorText>
					</If>
					{/* 文档用 alert() 报成功；这里落成一行 success 色提示。 */}
					<If when={validationPassed()}>
						<Text style={{ fontSize: text.xs.size, color: T.successSoftFg }}>验证成功！</Text>
					</If>
					<View style={{ alignSelf: "flex-start" }}>
						<If
							when={validationValue().length === 6}
							else={<StyledButton label="提交" disabled />}
						>
							<StyledButton label="提交" onPress={submitValidation} />
						</If>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义样式">
				{/* slotClass = rounded-lg border-border/80 bg-default data-[active]:border-accent/40
				    data-[active]:bg-accent-soft；格子边框宽是主题的 0，border 色改了也不可见，
				    所以落成：圆角 8、default 底、活动格 accent-soft 底（accent 圈照旧）；
				    分隔线 bg-border。 */}
				<View style={{ width: 288, gap: space.x2 }}>
					<FieldLabel>验证账号</FieldLabel>
					<InputOTP
						maxLength={6}
						groups={OTP_GROUPS_3_3}
						slotStyle={{ borderRadius: 8, backgroundColor: T.defaultBg }}
						activeSlotStyle={{ backgroundColor: T.accentSoft }}
						separatorColor={T.border}
					/>
					<OTPLink underline={false}>重新发送验证码</OTPLink>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Checkbox / Radio / Select / Switch
// ---------------------------------------------------------------------------

/** Checkbox 动效（checkbox.css 的 transition 声明）：选中/半选的 accent 底
 *  是 ::before 色层绽开——scale 0.7→1 100ms linear、opacity 200ms linear，
 *  选中态悬停染 hover 色 200ms ease-out；未选中悬停的浅边框与 invalid 红圈
 *  = 1px 内圈层淡入（border-color 200ms ease-out 的等价画法）；勾/杠画入取
 *  stroke-dashoffset 150ms linear 15ms 的近似——Icon 画不了 stroke，指示
 *  子树持久挂载走 opacity 淡入（进入方向带 15ms 延迟）。切换由动画值驱动
 *  单棵持久子树完成（If 双实例换的是新节点、建不出过渡），与 Switch 同路数。 */
const CHECK_BLOOM_MOTION: { duration: number; easing: Easing } = { duration: 100, easing: "linear" };
const CHECK_BLOOM_FADE: { duration: number; easing: Easing } = { duration: 200, easing: "linear" };
const CHECK_EDGE_MOTION: { duration: number; easing: Easing } = { duration: 200, easing: "easeOut" };

/** 复选框（对照 HeroUI v3 checkbox.css）：控件 16 圆角 6，未选中白底 +
 *  field 影（hover 淡入 1px 浅边框——hover 变边框走外层 View 收 hover +
 *  动画值内圈层），选中/半选 accent 底绽开 + 白勾（10、stroke 2.5）/白杠 12
 *  淡入；invalid 未选 = danger 内圈、选中/半选 = danger 底白指示；secondary
 *  档无影。Full Rounded 的尺寸/圆角/勾尺寸、Custom Indicator 的指示图标、
 *  Custom Styles 的 success 色调都按「className 落成 prop」带进来。 */
function Checkbox(props: {
	selected?: () => boolean;
	indeterminate?: boolean;
	onToggle?: () => void;
	disabled?: boolean;
	invalid?: boolean;
	/** "secondary" = 无影低强调档（Surface 内用）。 */
	variant?: "primary" | "secondary";
	/** 控件边长（Full Rounded 的 12/16/20/24，默认 16）。 */
	size?: number;
	/** 控件圆角（默认 6；Full Rounded 传 999 全圆）。 */
	radius?: number;
	/** 勾尺寸覆盖（默认 10 = size-2.5）。 */
	checkSize?: number;
	/** 选中指示图标覆盖（Custom Indicator 的实心 heart / 粗 plus）。 */
	indicatorIcon?: IconsName;
	indicatorWeight?: number;
	/** 色调（Custom Styles 的 success 档）。 */
	tone?: "accent" | "success";
	children?: string;
}) {
	const hovered = signal(false);
	const tone = props.tone ?? "accent";
	const activeBg = props.invalid ? T.danger : tone === "success" ? T.success : T.accent;
	const activeFg = props.invalid ? T.dangerFg : tone === "success" ? T.successFg : T.accentFg;
	// invalid 选中悬停不换色（css 里 invalid+selected 的 ::before 压过 hover 档）。
	const hoverBg = props.invalid ? activeBg : tone === "success" ? T.successHover : T.accentHover;
	const size = props.size ?? 16;
	const radius = props.radius ?? 6;
	// 0=未选中 1=选中/半选；初值按当次落位（组件体只跑一次）。
	const initOn = (props.selected?.() ?? false) || props.indeterminate === true;
	const bloomOpa = createAnimatedValue(initOn ? 1 : 0);
	const bloomScale = createAnimatedValue(initOn ? 1 : 0);
	const hoverTint = createAnimatedValue(0);
	const edgeOpa = createAnimatedValue(0);
	const badOpa = createAnimatedValue(props.invalid === true && !initOn ? 1 : 0);
	const markOpa = createAnimatedValue(initOn ? 1 : 0);
	// selected / 半选 / 悬停任一变化 → 各通道重定目标（快速连点即中途折返）。
	effect(() => {
		const on = (props.selected?.() ?? false) || props.indeterminate === true;
		const over = props.disabled !== true && hovered();
		bloomOpa.timing(on ? 1 : 0, CHECK_BLOOM_FADE);
		bloomScale.timing(on ? 1 : 0, CHECK_BLOOM_MOTION);
		hoverTint.timing(over && on ? 1 : 0, CHECK_EDGE_MOTION);
		edgeOpa.timing(over && !on && props.invalid !== true ? 1 : 0, CHECK_EDGE_MOTION);
		badOpa.timing(props.invalid === true && !on ? 1 : 0, CHECK_EDGE_MOTION);
		markOpa.timing(
			on ? 1 : 0,
			on ? { duration: 150, easing: "linear", delay: 15 } : { duration: 200, easing: "linear" },
		);
	});
	return (
		<View
			style={{ alignSelf: "flex-start", opacity: props.disabled ? 0.5 : 1 }}
			onMouseEnter={props.disabled ? undefined : () => hovered.set(true)}
			onMouseLeave={props.disabled ? undefined : () => hovered.set(false)}
		>
			<Button
				onPress={props.disabled ? () => {} : props.onToggle}
				accessibilityLabel={props.children ?? "checkbox"}
				style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}
				hoverStyle={{}}
			>
				<View
					style={{
						width: size,
						height: size,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: radius,
						backgroundColor: tone === "success" ? T.successSoft : T.surface,
						boxShadow: props.variant === "secondary" ? undefined : TShadow.field,
					}}
				>
					{/* ::before：accent 色层从 70% 绽开到满幅，选中悬停染 hover 色 */}
					<View
						style={{
							pointerEvents: "none",
							position: "absolute",
							left: 0,
							right: 0,
							top: 0,
							bottom: 0,
							borderRadius: radius,
							backgroundColor: hoverTint.interpolate({
								inputRange: [0, 1],
								outputRange: [activeBg, hoverBg],
							}),
							opacity: bloomOpa,
							transform: [
								{ scale: bloomScale.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
							],
						}}
					/>
					{/* 未选中悬停的浅边框 / 未选中的 invalid 红圈（border-color 淡入的等价） */}
					<View
						style={{
							pointerEvents: "none",
							position: "absolute",
							left: 0,
							right: 0,
							top: 0,
							bottom: 0,
							borderRadius: radius,
							borderWidth: 1,
							borderColor: "rgba(24,24,27,0.1)",
							opacity: edgeOpa,
						}}
					/>
					<View
						style={{
							pointerEvents: "none",
							position: "absolute",
							left: 0,
							right: 0,
							top: 0,
							bottom: 0,
							borderRadius: radius,
							borderWidth: 1,
							borderColor: T.danger,
							opacity: badOpa,
						}}
					/>
					{/* 指示（勾 / 杠 / 自定义图标）持久挂载，画入走 opacity */}
					<View style={{ opacity: markOpa, pointerEvents: "none" }}>
						<If when={props.indeterminate === true}>
							<View
								style={{
									width: Math.min(12, size - 4),
									height: 2,
									borderRadius: 1,
									backgroundColor: activeFg,
								}}
							/>
						</If>
						<If when={props.indeterminate !== true}>
							<If
								when={props.indicatorIcon !== undefined}
								else={<Icons name="check" size={props.checkSize ?? 10} weight={2.5} color={activeFg} />}
							>
								<Icons
									name={props.indicatorIcon ?? "check"}
									size={props.checkSize ?? 10}
									weight={props.indicatorWeight ?? 2.5}
									color={activeFg}
								/>
							</If>
						</If>
					</View>
				</View>
				<If when={!!props.children}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						{props.children ?? ""}
					</Text>
				</If>
			</Button>
		</View>
	);
}

function CheckboxDemo() {
	// Controlled / Render Props / Form Integration / Indeterminate 的信号。
	const basic = signal(false);
	const primary = signal(false);
	const secondary = signal(false);
	const external = signal(false);
	const withDescription = signal(false);
	const defaultSelected = signal(true);
	const invalid = signal(false);
	const controlled = signal(true);
	const renderProps = signal(false);
	const indeterminate = signal(true);
	const indetSelected = signal(false);
	const [notif, newsletter, marketing] = [signal(false), signal(true), signal(false)];
	const submitted = signal<string[]>([]);
	// Full Rounded 四档（Small / Default / Large / XL）。
	const rounded = [signal(false), signal(true), signal(false), signal(false)];
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
				<DemoBlock title="基本用法">
					<Checkbox selected={() => basic()} onToggle={() => basic.update((v) => !v)}>
						接受条款与条件
					</Checkbox>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							主要形态
						</Text>
						<Checkbox selected={() => primary()} onToggle={() => primary.update((v) => !v)}>
							主要复选框
						</Checkbox>
						<View style={{ paddingLeft: 28 }}>
							<FieldDescription>默认背景的标准样式</FieldDescription>
						</View>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							次要形态
						</Text>
						<Checkbox
							variant="secondary"
							selected={() => secondary()}
							onToggle={() => secondary.update((v) => !v)}
						>
							次要复选框
						</Checkbox>
						<View style={{ paddingLeft: 28 }}>
							<FieldDescription>低强调形态，适用于卡片内</FieldDescription>
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="全圆形">
				<View style={{ gap: space.x3 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
						圆形复选框
					</Text>
					{[
						{ size: 12, checkSize: 8, label: "小尺寸" },
						{ size: 16, checkSize: undefined, label: "默认尺寸" },
						{ size: 20, checkSize: undefined, label: "大尺寸" },
						{ size: 24, checkSize: 16, label: "特大尺寸" },
					].map((item, index) => (
						<Checkbox
							size={item.size}
							radius={999}
							checkSize={item.checkSize}
							selected={() => rounded[index]()}
							onToggle={() => rounded[index].update((v) => !v)}
						>
							{item.label}
						</Checkbox>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x1 }}>
					<Checkbox disabled>高级功能</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription disabled>该功能即将上线</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="外部标签">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<Checkbox selected={() => external()} onToggle={() => external.update((v) => !v)} />
					<FieldLabel>向我发送营销邮件</FieldLabel>
				</View>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1 }}>
					<Checkbox
						selected={() => withDescription()}
						onToggle={() => withDescription.update((v) => !v)}
					>
						邮件通知
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>当有人在评论中提及你时通知你</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="默认选中">
				<Checkbox
					selected={() => defaultSelected()}
					onToggle={() => defaultSelected.update((v) => !v)}
				>
						启用邮件通知
					</Checkbox>
			</DemoBlock>
			<DemoBlock title="无效态">
				<View style={{ gap: space.x1 }}>
					<Checkbox invalid selected={() => invalid()} onToggle={() => invalid.update((v) => !v)}>
						我同意条款
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldErrorText>你必须接受条款才能继续</FieldErrorText>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x3 }}>
					<Checkbox
						selected={() => controlled()}
						onToggle={() => controlled.update((v) => !v)}
					>
						邮件通知
					</Checkbox>
					<View style={{ flexDirection: "row" }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>状态：</Text>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							{controlled() ? "已启用" : "已停用"}
						</Text>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="半选态">
				<View style={{ gap: space.x1 }}>
					<Checkbox
						indeterminate={indeterminate()}
						selected={() => indetSelected()}
						onToggle={() => {
							indetSelected.update((v) => !v);
							indeterminate.set(false);
						}}
					>
						全选
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>显示半选状态（横杠图标）</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="表单集成">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x3 }}>
						<Checkbox selected={() => notif()} onToggle={() => notif.update((v) => !v)}>
							启用通知
						</Checkbox>
						<Checkbox
							selected={() => newsletter()}
							onToggle={() => newsletter.update((v) => !v)}
						>
							订阅资讯
						</Checkbox>
						<Checkbox
							selected={() => marketing()}
							onToggle={() => marketing.update((v) => !v)}
						>
							接收营销动态
						</Checkbox>
					</View>
					<StyledButton
						size="sm"
						label="提交"
						onPress={() =>
							submitted.set(
								[
									{ name: "通知", on: notif() },
									{ name: "订阅资讯", on: newsletter() },
									{ name: "营销动态", on: marketing() },
								]
									.filter((item) => item.on)
									.map((item) => item.name),
							)
						}
					/>
					<If when={submitted().length > 0}>
						<FieldDescription>{`已提交：${submitted().join(", ")}`}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="渲染属性">
				<View style={{ gap: space.x1 }}>
					<Checkbox
						selected={() => renderProps()}
						onToggle={() => renderProps.update((v) => !v)}
					>
						{renderProps() ? "已接受条款" : "接受条款"}
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>
							{renderProps() ? "感谢接受" : "请阅读并接受条款"}
						</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义指示">
				<View style={{ flexDirection: "row", gap: space.x4 }}>
					<Checkbox selected={() => true} indicatorIcon="heart-fill">
						红心
					</Checkbox>
					<Checkbox selected={() => true} indicatorIcon="plus" indicatorWeight={3}>
						加号
					</Checkbox>
					<Checkbox indeterminate>半选</Checkbox>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义样式">
				<Checkbox tone="success" selected={() => true}>
					自定义样式复选框
				</Checkbox>
			</DemoBlock>
		</View>
	);
}

/** 复选框组（对照 checkbox-group.css：flex col gap 8 + 字段排布）——扁平组合：
 *  FieldLabel + FieldDescription + 各 Checkbox（条目可带自己的描述，缩进 28）。 */
function CheckboxGroupDemo() {
	// Usage / In Surface / Disabled / Controlled / Validation 的信号（body 只跑
	// 一次，信号都建在这里）。
	const interests = [signal(false), signal(false), signal(false)];
	const surfaceItems = [signal(true), signal(false), signal(false)];
	const features = [signal(true), signal(true)];
	const skills = signal<Set<string>>(new Set(["编程", "设计"]));
	const preferences = signal<Set<string>>(new Set());
	const prefError = signal(false);
	// Indeterminate：全选钮由子集推导（同文档）。
	const allOptions = ["编程", "设计", "写作"];
	const selected = signal<Set<string>>(new Set(["编程"]));
	// Features and Add-ons 的三行卡。
	const [emailOn, smsOn, pushOn] = [signal(true), signal(false), signal(false)];
	// Custom Indicator / Custom Styles。
	const customX = [signal(false), signal(true)];
	const channels = signal<Set<string>>(new Set(["邮件"]));
	const toggleSet = (store: { update: (fn: (prev: Set<string>) => Set<string>) => void }, value: string) => () =>
		store.update((prev) => {
			const next = new Set(prev);
			if (next.has(value)) next.delete(value);
			else next.add(value);
			return next;
		});
	/** 条目 + 自带描述的纵列（文档的 Checkbox + Description 结构）。 */
	const item = (label: string, description: string, s: { (): boolean; update: (fn: (v: boolean) => boolean) => void }) => (
		<View style={{ gap: space.x1 }}>
			<Checkbox selected={() => s()} onToggle={() => s.update((v) => !v)}>{label}</Checkbox>
			<View style={{ paddingLeft: 28 }}>
				<FieldDescription>{description}</FieldDescription>
			</View>
		</View>
	);
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>选择你的兴趣</FieldLabel>
					<FieldDescription>可多选</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("编程", "热爱构建软件", interests[0])}
						{item("设计", "享受创造美丽界面", interests[1])}
						{item("写作", "热衷内容创作", interests[2])}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				{/* Surface 白卡（rounded-3xl p-6）；组内走 secondary 无影档。 */}
				<View
					style={{
						width: 340,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>选择你的兴趣</FieldLabel>
						<FieldDescription>可多选</FieldDescription>
						<View style={{ gap: space.x2, marginTop: space.x2 }}>
							{(
								[
									["编程", "热爱构建软件"],
									["设计", "享受创造美丽界面"],
									["写作", "热衷内容创作"],
								] as const
							).map(([label, description], index) => (
								<View style={{ gap: space.x1 }}>
									<Checkbox
										variant="secondary"
										selected={() => surfaceItems[index]()}
										onToggle={() => surfaceItems[index].update((v) => !v)}
									>
										{label}
									</Checkbox>
									<View style={{ paddingLeft: 28 }}>
										<FieldDescription>{description}</FieldDescription>
									</View>
								</View>
							))}
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x2 }}>
					<FieldLabel disabled>功能</FieldLabel>
					<FieldDescription disabled>功能选择暂时停用</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{(
							[
								["功能 1", "该功能即将上线"],
								["功能 2", "该功能即将上线"],
							] as const
						).map(([label, description], index) => (
							<View style={{ gap: space.x1 }}>
								<Checkbox disabled selected={() => features[index]()}>
									{label}
								</Checkbox>
								<View style={{ paddingLeft: 28 }}>
									<FieldDescription disabled>{description}</FieldDescription>
								</View>
							</View>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="半选态">
				<View style={{ gap: space.x2 }}>
					<Checkbox
						indeterminate={selected().size > 0 && selected().size < allOptions.length}
						selected={() => selected().size === allOptions.length}
						onToggle={() =>
							selected.set(
								selected().size === allOptions.length ? new Set() : new Set(allOptions),
							)
						}
					>
						全选
					</Checkbox>
					<View style={{ paddingLeft: 24, gap: space.x2 }}>
						{allOptions.map((value) => (
							<Checkbox
								selected={() => selected().has(value)}
								onToggle={toggleSet(selected, value)}
							>
								{value.charAt(0).toUpperCase() + value.slice(1)}
							</Checkbox>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ width: 320, gap: space.x2 }}>
					<FieldLabel>你的技能</FieldLabel>
					{allOptions.map((value) => (
						<Checkbox
							selected={() => skills().has(value)}
							onToggle={toggleSet(skills, value)}
						>
							{value.charAt(0).toUpperCase() + value.slice(1)}
						</Checkbox>
					))}
					<Text
						style={{ fontSize: text.sm.size, color: T.muted, marginTop: space.x4 }}
					>
						{`已选：${Array.from(skills()).join(", ") || "无"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="校验">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>偏好设置</FieldLabel>
						{(["邮件通知", "短信通知", "推送通知"] as const).map(
							(label, index) => (
								<Checkbox
									invalid={prefError()}
									selected={() => preferences().has(["邮件", "短信", "推送"][index])}
									onToggle={() => {
										prefError.set(false);
										toggleSet(preferences, ["邮件", "短信", "推送"][index])();
									}}
								>
									{label}
								</Checkbox>
							),
						)}
						<If when={prefError()}>
							<FieldErrorText>请至少选择一种通知方式。</FieldErrorText>
						</If>
					</View>
					<StyledButton
						label="提交"
						onPress={() => prefError.set(preferences().size === 0)}
					/>
					<If when={!prefError() && preferences().size > 0}>
						<FieldDescription>{`已选偏好：${Array.from(preferences()).join(", ")}`}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="增值功能示例">
				{/* 文档用 className 重排的 secondary checkbox：全宽白卡圆角 24、
				    20 圆控制钮落在右上角 (16,12)、选中卡底 accent/10。 */}
				<View style={{ width: 360, gap: space.x2 }}>
					<FieldLabel>通知偏好</FieldLabel>
					<FieldDescription>选择接收动态的方式</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{(
							[
								{ icon: "mail", title: "邮件通知", description: "通过邮件接收动态", s: emailOn },
								{ icon: "message-circle", title: "短信提醒", description: "即时接收短信通知", s: smsOn },
								{ icon: "bell", title: "推送通知", description: "浏览器与移动端推送提醒", s: pushOn },
							] as const
						).map((addon) => (
							<AddonRow
								icon={addon.icon}
								title={addon.title}
								description={addon.description}
								selected={() => addon.s()}
								onToggle={() => addon.s.update((v) => !v)}
							/>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义指示">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>功能</FieldLabel>
					<FieldDescription>选择你想要的功能</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{(
							[
								["邮件通知", "通过邮件接收动态"],
								["订阅资讯", "获取每周资讯"],
							] as const
						).map(([label, description], index) => (
							<View style={{ gap: space.x1 }}>
								<Checkbox
									indicatorIcon="x"
									indicatorWeight={2}
									selected={() => customX[index]()}
									onToggle={() => customX[index].update((v) => !v)}
								>
									{label}
								</Checkbox>
								<View style={{ paddingLeft: 28 }}>
									<FieldDescription>{description}</FieldDescription>
								</View>
							</View>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义样式">
				{/* 文档的 success 色调（bg-success-soft / before:bg-success）——
				    Checkbox 的 tone prop。组内 gap 12。 */}
				<View style={{ gap: space.x3 }}>
					<FieldLabel>通知渠道</FieldLabel>
					<FieldDescription>选择我们通过哪些渠道向你发送账号动态。</FieldDescription>
					<View style={{ gap: space.x3, marginTop: space.x2 }}>
						{(["邮件", "短信", "推送"] as const).map((label, index) => (
							<Checkbox
								tone="success"
								selected={() => channels().has(["邮件", "短信", "推送"][index])}
								onToggle={toggleSet(channels, ["邮件", "短信", "推送"][index])}
							>
								{label}
							</Checkbox>
						))}
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

/** Features and Add-ons 的行卡（文档用 className 重排的 secondary checkbox）：
 *  全宽白底圆角 24 px 20 py 16、20 圆控制钮落在右上角 (16,12)、选中卡底
 *  accent/10——整体 If 双实例（选中底色随信号变）。 */
function AddonRow(props: {
	icon: IconsName;
	title: string;
	description: string;
	selected: () => boolean;
	onToggle: () => void;
}) {
	const body = (selected: boolean) => (
		<Button
			onPress={props.onToggle}
			accessibilityLabel={props.title}
			style={{
				alignSelf: "stretch",
				flexDirection: "row",
				alignItems: "flex-start",
				gap: space.x4,
				borderRadius: 24,
				paddingHorizontal: space.x5,
				paddingVertical: space.x4,
				backgroundColor: selected ? "rgba(4,133,247,0.1)" : T.surface,
			}}
			hoverStyle={{}}
		>
			<Icons name={props.icon} size={20} color={T.accentSoftFg} />
			<View style={{ flex: 1, gap: space.x1 }}>
				<Text style={{ fontSize: text.base.size, color: T.foreground }}>{props.title}</Text>
				<FieldDescription>{props.description}</FieldDescription>
			</View>
			<View style={{ position: "absolute", right: 16, top: 12 }}>
				<Checkbox selected={() => selected} variant="secondary" size={20} radius={999} />
			</View>
		</Button>
	);
	return <If when={props.selected()} else={body(false)}>{body(true)}</If>;
}

/** 单选（对照 HeroUI v3 radio.css）：16 圆、未选中白底 + field 影、选中
 *  accent 底白点 6；secondary 档无影；indicatorCheck = ✓ 字符指示
 *  （Custom Indicator 档，text-background 色）。 */
function Radio(props: {
	selected?: () => boolean;
	onSelect?: () => void;
	disabled?: boolean;
	children?: string;
	/** "secondary" = 无影低强调档（Surface 内用）。 */
	variant?: "primary" | "secondary";
	/** ✓ 字符指示（Custom Indicator 档）。 */
	indicatorCheck?: boolean;
}) {
	const control = (on: boolean) => (
		<View
			style={{
				width: 16,
				height: 16,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 8,
				backgroundColor: on ? T.accent : T.surface,
				boxShadow: on || props.variant === "secondary" ? undefined : TShadow.field,
			}}
		>
			<If when={on}>
				<If
					when={props.indicatorCheck !== true}
					else={
						<Text style={{ fontSize: text.xs.size, lineHeight: 16, color: T.background }}>✓</Text>
					}
				>
					<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: T.accentFg }} />
				</If>
			</If>
		</View>
	);
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onSelect}
			accessibilityLabel={props.children ?? "radio"}
			style={{ flexDirection: "row", alignItems: "center", gap: space.x3, opacity: props.disabled ? 0.5 : 1 }}
			hoverStyle={{}}
		>
			<If when={props.selected?.() ?? false} else={control(false)}>
				{control(true)}
			</If>
			<If when={!!props.children}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.children ?? ""}
				</Text>
			</If>
		</Button>
	);
}

function RadioGroupDemo() {
	// 各节的信号（body 只跑一次）。
	const basic = signal("premium");
	const horizontal = signal("专业版");
	const primaryVariant = signal("option1");
	const secondaryVariant = signal("premium");
	const surfacePick = signal("premium");
	const disabledPick = signal("专业版");
	const controlledPick = signal("专业版");
	const uncontrolledPick = signal("专业版");
	const validationPick = signal("");
	const validationMsg = signal("");
	const deliveryPick = signal("standard");
	const paymentPick = signal("mastercard");
	const customPick = signal("premium");
	/** 条目 + 自带描述。 */
	const item = (
		label: string,
		description: string,
		current: () => boolean,
		pick: () => void,
		secondary?: boolean,
	) => (
		<View style={{ gap: space.x1 }}>
			<Radio
				variant={secondary ? "secondary" : undefined}
				selected={current}
				onSelect={pick}
			>
				{label}
			</Radio>
			<View style={{ paddingLeft: 28 }}>
				<FieldDescription>{description}</FieldDescription>
			</View>
		</View>
	);
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>套餐选择</FieldLabel>
					<FieldDescription>选择最适合你的套餐</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("基础套餐", "每月包含 100 条消息", () => basic() === "basic", () => basic.set("basic"))}
						{item("高级套餐", "每月包含 200 条消息", () => basic() === "premium", () => basic.set("premium"))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="横向排列">
				<View style={{ gap: space.x4 }}>
					<FieldLabel>订阅方案</FieldLabel>
					<View style={{ flexDirection: "row", gap: space.x6 }}>
						{(
							[
								["入门版", "入门版", "适合业余项目"],
								["专业版", "专业版", "高级报表"],
								["团队版", "团队版", "适合成长型公司"],
							] as const
						).map(([value, label, description]) => (
							<View style={{ gap: space.x1 }}>
								<Radio
									selected={() => horizontal() === value}
									onSelect={() => horizontal.set(value)}
								>
									{label}
								</Radio>
								<View style={{ paddingLeft: 28 }}>
									<FieldDescription>{description}</FieldDescription>
								</View>
							</View>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x8 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							主要形态
						</Text>
						<View style={{ gap: space.x2 }}>
							{item("选项 1", "默认背景的标准样式", () => primaryVariant() === "option1", () => primaryVariant.set("option1"))}
							{item("选项 2", "主要样式的另一选项", () => primaryVariant() === "option2", () => primaryVariant.set("option2"))}
						</View>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							次要形态
						</Text>
						<View style={{ gap: space.x2 }}>
							{item("选项 1", "低强调形态，适用于卡片内", () => secondaryVariant() === "option1", () => secondaryVariant.set("option1"), true)}
							{item("选项 2", "次要样式的另一选项", () => secondaryVariant() === "option2", () => secondaryVariant.set("option2"), true)}
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 340,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>套餐选择</FieldLabel>
						<FieldDescription>选择最适合你的套餐</FieldDescription>
						<View style={{ gap: space.x2, marginTop: space.x2 }}>
							{item("基础套餐", "每月包含 100 条消息", () => surfacePick() === "basic", () => surfacePick.set("basic"), true)}
							{item("高级套餐", "每月包含 200 条消息", () => surfacePick() === "premium", () => surfacePick.set("premium"), true)}
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x2 }}>
					<FieldLabel disabled>订阅方案</FieldLabel>
					<FieldDescription disabled>更新发布期间套餐变更暂时暂停。</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("入门版", "适合业余项目与小团队", () => disabledPick() === "入门版", () => {}, true)}
						{item("专业版", "高级报表与分析", () => disabledPick() === "专业版", () => {}, true)}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>订阅方案</FieldLabel>
					{item("入门版", "适合业余项目与小团队", () => controlledPick() === "入门版", () => controlledPick.set("入门版"))}
					{item("专业版", "高级报表与分析", () => controlledPick() === "专业版", () => controlledPick.set("专业版"))}
					{item("团队版", "适合成长型公司", () => controlledPick() === "团队版", () => controlledPick.set("团队版"))}
				</View>
			</DemoBlock>
			<DemoBlock title="非受控">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>订阅方案</FieldLabel>
					{item("入门版", "适合业余项目与小团队", () => uncontrolledPick() === "入门版", () => uncontrolledPick.set("入门版"))}
					{item("专业版", "高级报表与分析", () => uncontrolledPick() === "专业版", () => uncontrolledPick.set("专业版"))}
					{item("团队版", "适合成长型公司", () => uncontrolledPick() === "团队版", () => uncontrolledPick.set("团队版"))}
					<Text style={{ fontSize: text.sm.size, color: T.muted, marginTop: space.x2 }}>
						{`你选择了：${uncontrolledPick()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="校验">
				<View style={{ gap: space.x2 }}>
					<FieldLabel required={validationMsg() === ""}>订阅方案</FieldLabel>
					{item("入门版", "适合业余项目与小团队", () => validationPick() === "入门版", () => validationPick.set("入门版"))}
					{item("专业版", "高级报表与分析", () => validationPick() === "专业版", () => validationPick.set("专业版"))}
					{item("团队版", "适合成长型公司", () => validationPick() === "团队版", () => validationPick.set("团队版"))}
					<If when={validationMsg() !== ""}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>{validationMsg()}</Text>
					</If>
					<StyledButton
						size="sm"
						label="提交"
						onPress={() =>
							validationMsg.set(
								validationPick() ? `你选择的套餐是：${validationPick()}` : "",
							)
						}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="配送与支付">
				<View style={{ gap: space.x6 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>配送方式</FieldLabel>
						{(
							[
								["standard", "标准", "4-10 个工作日", "$5.00"],
								["express", "特快", "2-5 个工作日", "$16.00"],
								["super-fast", "极速", "1 个工作日", "$25.00"],
							] as const
						).map(([value, title, description, price]) => (
							<Radio
								selected={() => deliveryPick() === value}
								onSelect={() => deliveryPick.set(value)}
							>
								{`${title} · ${description} · ${price}`}
							</Radio>
						))}
					</View>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>支付方式</FieldLabel>
						{(
							[
								["mastercard", "**** 8304", "有效期至 01/2026"],
								["visa", "**** 0123", "有效期至 01/2026"],
								["paypal", "PayPal", "使用 PayPal 支付"],
							] as const
						).map(([value, title, description]) => (
							<Radio
								selected={() => paymentPick() === value}
								onSelect={() => paymentPick.set(value)}
							>
								{`${title} · ${description}`}
							</Radio>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义指示">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>套餐选择</FieldLabel>
					<FieldDescription>选择最适合你的套餐</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("基础套餐", "每月包含 100 条消息", () => customPick() === "basic", () => customPick.set("basic"))}
						{item("高级套餐", "每月包含 200 条消息", () => customPick() === "premium", () => customPick.set("premium"))}
					</View>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						<Radio
							indicatorCheck
							selected={() => customPick() === "basic-check"}
							onSelect={() => customPick.set("basic-check")}
						>
							基础套餐（✓）
						</Radio>
						<Radio
							indicatorCheck
							selected={() => customPick() === "premium-check"}
							onSelect={() => customPick.set("premium-check")}
						>
							高级套餐（✓）
						</Radio>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

/** Select 浮层内容的一节：分节（可选标题，节内条目无间距）或分隔线
 *  （HeroUI 的 flat 列表 = 无标题 section，条目间由浮层 4px gap 分隔）。 */
type SelectItem = { id: string; label: string; disabled?: boolean };
type SelectSection =
	| { kind: "section"; header?: string; items: SelectItem[] }
	| { kind: "separator" };

/** 平铺条目 → 无标题单节。 */
const selectFlat = (items: SelectItem[]): SelectSection[] => [{ kind: "section", items }];

/** Select（对照 HeroUI v3 select.css + list-box.css）：触发器=字段规格
 *  （min-h 36、圆角 12、px 12、右缘留 28 给指示箭头；primary 白底 field 影 /
 *  secondary default 底无影；hover 字段 hover 色、focus 内圈 accent）；
 *  浮层=白底圆角 24 + overlay 影、listbox 内边 6、子项间 4、分隔线 94% 居中；
 *  条目=min-h 36 圆角 16、px 10、右缘留 28、py 6、hover default 底、按下
 *  scale 0.98、选中右缘 10px 勾（default-foreground 色，非 accent）、disabled
 *  0.5；节标题 12 medium muted（px 8 pt 6 pb 4）。指示箭头 16 muted、展开转
 *  180°（If 切静态双实例）；清空钮 20×20（icon 14、hover default-hover、按下
 *  scale 0.93、无值时占位隐藏）。浮层由 `KitPopover`（层 1 Overlay）承载：
 *  渲染在根 surface 顶层不跨块压盖，点外部 / ESC / 再按触发器都收起，单选
 *  选中即收起；面板宽随触发器（stretch 的按所在容器传 panelWidth 定值）。 */
function Select(props: {
	sections: SelectSection[];
	/** 选中 id 集合（单选 0/1 个、多选多个）。 */
	selected: () => Set<string>;
	onToggle?: (id: string) => void;
	placeholder?: string;
	multiple?: boolean;
	disabled?: boolean;
	secondary?: boolean;
	/** 占满所在容器宽（fullWidth）。 */
	stretch?: boolean;
	width?: number;
	/** 面板宽（锚定 Overlay 不继承触发器宽；stretch 时按所在容器给定值）。 */
	panelWidth?: number;
	/** 面板与触发器在水平方向的对齐（默认 `center` = 面板的左右中心对准触发器的中心，
	 *  面板比触发器宽时两侧同时外扩、两边留白相等）。需要贴左/贴右时再传 `start` / `end`。 */
	align?: Align;
	/** 显示清空钮（有选中值时可见，无值时占位隐藏——HeroUI 同款 opacity 0）。 */
	clearable?: boolean;
	onClear?: () => void;
	/** 受控开合（Controlled Open State）；不传自持。 */
	open?: () => boolean;
	onOpenChange?: (open: boolean) => void;
	/** 自定义指示图标（Custom Indicator）；默认 chevron-down 16。 */
	indicator?: IconsName;
	indicatorSize?: number;
}) {
	const ownOpen = signal(false);
	const anchorNode = signal<ViewRef | null>(null);
	const isOpen = () => (props.open ? props.open() : ownOpen());
	const setOpen = (next: boolean) => {
		ownOpen.set(next);
		props.onOpenChange?.(next);
	};
	const labels = () => {
		const picked: string[] = [];
		for (const section of props.sections) {
			if (section.kind !== "section") continue;
			for (const item of section.items) {
				if (props.selected().has(item.id)) picked.push(item.label);
			}
		}
		return picked;
	};
	const hasValue = () => labels().length > 0;
	const indicatorName = props.indicator ?? "chevron-down";
	const indicatorSize = props.indicatorSize ?? 16;
	const itemRow = (item: SelectItem) => (
		<Button
			onPress={
				item.disabled
					? () => {}
					: () => {
							props.onToggle?.(item.id);
							if (!props.multiple) setOpen(false);
						}
			}
			disabled={item.disabled}
			disabledStyle={{ opacity: 0.5 }}
			accessibilityLabel={item.label}
			style={{
				flexDirection: "row",
				alignItems: "center",
				minHeight: 36,
				paddingLeft: space.x2_5,
				paddingRight: 28,
				paddingVertical: space.x1_5,
				borderRadius: 16,
			}}
			hoverStyle={item.disabled ? {} : { backgroundColor: T.defaultBg }}
			activeStyle={item.disabled ? undefined : { transform: [{ scale: 0.98 }] }}
		>
			<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{item.label}</Text>
			<If when={props.selected().has(item.id)}>
				<View
					style={{
						position: "absolute",
						right: 8,
						top: 0,
						bottom: 0,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Icons name="check" size={10} color={T.foreground} weight={3} />
				</View>
			</If>
		</Button>
	);
	return (
		// 包壳 View 兼作 Overlay 的锚点（ref 存信号）——面板随它定位与滚动移动。
		<View
			ref={(node) => anchorNode.set(node)}
			style={{ alignSelf: props.stretch ? "stretch" : "flex-start" }}
		>
			<Button
				onPress={props.disabled ? () => {} : () => setOpen(!isOpen())}
				disabled={props.disabled}
				disabledStyle={{ opacity: 0.5 }}
				accessibilityLabel="Select"
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					minHeight: 36,
					width: props.stretch ? "100%" : (props.width ?? 256),
					paddingLeft: space.x3,
					paddingRight: 28,
					borderRadius: 12,
					backgroundColor: props.secondary ? T.defaultBg : T.surface,
					boxShadow: props.secondary ? undefined : TShadow.field,
				}}
				hoverStyle={
					props.disabled
						? {}
						: { backgroundColor: props.secondary ? T.defaultHover : "#fafafa" }
				}
				focusStyle={{ boxShadow: FIELD_FOCUS_RING }}
			>
				<If
					when={hasValue()}
					else={
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.muted }}>
							{props.placeholder ?? "请选择"}
						</Text>
					}
				>
					<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>
						{labels().join(", ")}
					</Text>
				</If>
				<If when={props.clearable === true}>
					<If when={hasValue()} else={<View style={{ width: 20, height: 20 }} />}>
						<Button
							onPress={() => props.onClear?.()}
							accessibilityLabel="Clear selection"
							style={{
								width: 20,
								height: 20,
								alignItems: "center",
								justifyContent: "center",
								borderRadius: 12,
							}}
							hoverStyle={{ backgroundColor: T.defaultHover }}
							activeStyle={{ transform: [{ scale: 0.93 }] }}
						>
							<Icons name="x" size={14} color={T.muted} />
						</Button>
					</If>
				</If>
				<View
					style={{
						position: "absolute",
						right: 8,
						top: 0,
						bottom: 0,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<If
						when={isOpen()}
						else={<Icons name={indicatorName} size={indicatorSize} color={T.muted} />}
					>
						<Icons
							name={indicatorName}
							size={indicatorSize}
							color={T.muted}
							style={{ transform: [{ rotate: "180deg" }] }}
						/>
					</If>
				</View>
			</Button>
			<KitPopover
				open={isOpen}
				anchor={anchorNode}
				width={props.panelWidth ?? props.width ?? 256}
				align={props.align ?? "center"}
				onClose={() => setOpen(false)}
				style={{
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: TShadow.overlay,
					padding: space.x1_5,
				}}
			>
				<View style={{ gap: space.x1 }}>
					{props.sections.map((section) =>
						section.kind === "separator" ? (
							<View
								style={{
									width: "94%",
									alignSelf: "center",
									height: 1,
									backgroundColor: T.separator,
								}}
							/>
						) : section.header === undefined ? (
							section.items.map(itemRow)
						) : (
							<View style={{ alignItems: "stretch" }}>
								<Text
									style={{
										fontSize: text.xs.size,
										fontWeight: "500",
										color: T.muted,
										paddingLeft: space.x2,
										paddingTop: space.x1_5,
										paddingBottom: space.x1,
									}}
								>
									{section.header}
								</Text>
								{section.items.map(itemRow)}
							</View>
						),
					)}
				</View>
			</KitPopover>
		</View>
	);
}

const SELECT_STATES: SelectItem[] = [
	{ id: "florida", label: "佛罗里达州" },
	{ id: "delaware", label: "特拉华州" },
	{ id: "california", label: "加利福尼亚州" },
	{ id: "texas", label: "得克萨斯州" },
	{ id: "new-york", label: "纽约州" },
	{ id: "washington", label: "华盛顿州" },
];

const SELECT_CONTROLLED_STATES: SelectItem[] = [
	{ id: "california", label: "加利福尼亚州" },
	{ id: "texas", label: "得克萨斯州" },
	{ id: "florida", label: "佛罗里达州" },
	{ id: "new-york", label: "纽约州" },
	{ id: "illinois", label: "伊利诺伊州" },
	{ id: "pennsylvania", label: "宾夕法尼亚州" },
];

const SELECT_ANIMALS: SelectItem[] = [
	{ id: "dog", label: "狗" },
	{ id: "cat", label: "猫", disabled: true },
	{ id: "bird", label: "鸟" },
	{ id: "kangaroo", label: "袋鼠", disabled: true },
	{ id: "elephant", label: "大象" },
	{ id: "tiger", label: "老虎" },
];

const SELECT_COUNTRIES_MULTI: SelectItem[] = [
	{ id: "argentina", label: "阿根廷" },
	{ id: "venezuela", label: "委内瑞拉" },
	{ id: "japan", label: "日本" },
	{ id: "france", label: "法国" },
	{ id: "italy", label: "意大利" },
	{ id: "spain", label: "西班牙" },
	{ id: "thailand", label: "泰国" },
	{ id: "new-zealand", label: "新西兰" },
	{ id: "iceland", label: "冰岛" },
];

const SELECT_COUNTRIES_DISABLED: SelectItem[] = [
	{ id: "argentina", label: "阿根廷" },
	{ id: "venezuela", label: "委内瑞拉" },
	{ id: "japan", label: "日本" },
	{ id: "france", label: "法国" },
	{ id: "italy", label: "意大利" },
	{ id: "spain", label: "西班牙" },
];

const SELECT_COUNTRY_SECTIONS: SelectSection[] = [
	{
		kind: "section",
		header: "北美洲",
		items: [
			{ id: "usa", label: "美国" },
			{ id: "canada", label: "加拿大" },
			{ id: "mexico", label: "墨西哥" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "欧洲",
		items: [
			{ id: "uk", label: "英国" },
			{ id: "france", label: "法国" },
			{ id: "germany", label: "德国" },
			{ id: "spain", label: "西班牙" },
			{ id: "italy", label: "意大利" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "亚洲",
		items: [
			{ id: "japan", label: "日本" },
			{ id: "china", label: "中国" },
			{ id: "india", label: "印度" },
			{ id: "south-korea", label: "韩国" },
		],
	},
];

function SelectDemo() {
	// 单选 = 替换（与 React Aria 一致：按已选项保持选中）；多选 = 增删。
	const mk = (initial: string[] = [], multiple = false) => {
		const set = signal<Set<string>>(new Set(initial));
		return {
			selected: () => set(),
			toggle: (id: string) =>
				set.update((prev) => {
					if (!multiple) return new Set([id]);
					const next = new Set(prev);
					if (next.has(id)) next.delete(id);
					else next.add(id);
					return next;
				}),
			clear: () => set.set(new Set<string>()),
		};
	};
	const basic = mk();
	const primaryVariant = mk();
	const secondaryVariant = mk();
	const animal = mk();
	const disabledSingle = mk(["california"]);
	const disabledMulti = mk(["argentina", "japan", "france"], true);
	const multi = mk([], true);
	const country = mk();
	const controlled = mk(["california"]);
	const openState = signal(false);
	const clearable = mk(["california"]);
	const customIndicator = mk();
	const surfaceState = mk();
	const surfaceCountry = mk();

	return (
		<View style={{ gap: space.x5 }}>
			{/* 各块的浮层都由 KitPopover（Overlay）承载：根 surface 顶层、互不压盖，
			    点外部 / ESC 收起——不再需要 raised 递减 zIndex（2026-10-25）。 */}
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={basic.selected}
						onToggle={basic.toggle}
						placeholder="请选择"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>主要形态</FieldLabel>
						<Select
							sections={selectFlat([
								{ id: "option1", label: "选项 1" },
								{ id: "option2", label: "选项 2" },
							])}
							selected={primaryVariant.selected}
							onToggle={primaryVariant.toggle}
							placeholder="请选择"
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>次要形态</FieldLabel>
						<Select
							secondary
							sections={selectFlat([
								{ id: "option1", label: "选项 1" },
								{ id: "option2", label: "选项 2" },
							])}
							selected={secondaryVariant.selected}
							onToggle={secondaryVariant.toggle}
							placeholder="请选择"
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ width: 400, gap: space.x1 }}>
					<FieldLabel>最喜欢的动物</FieldLabel>
					<Select
						stretch
						panelWidth={400}
						sections={selectFlat([
							{ id: "cat", label: "猫" },
							{ id: "dog", label: "狗" },
							{ id: "bird", label: "鸟" },
						])}
						selected={animal.selected}
						onToggle={animal.toggle}
						placeholder="请选择"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={basic.selected}
						onToggle={basic.toggle}
						placeholder="请选择"
					/>
					<FieldDescription>请选择你居住的州</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州</FieldLabel>
						<Select
							disabled
							sections={selectFlat(SELECT_STATES)}
							selected={disabledSingle.selected}
							onToggle={disabledSingle.toggle}
							placeholder="请选择"
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>想去的国家/地区</FieldLabel>
						<Select
							disabled
							multiple
							sections={selectFlat(SELECT_COUNTRIES_DISABLED)}
							selected={disabledMulti.selected}
							onToggle={disabledMulti.toggle}
							placeholder="选择国家/地区"
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="含禁用项">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>动物</FieldLabel>
					<Select
						sections={selectFlat(SELECT_ANIMALS)}
						selected={animal.selected}
						onToggle={animal.toggle}
						placeholder="选择动物"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="多选">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>想去的国家/地区</FieldLabel>
					<Select
						multiple
						sections={selectFlat(SELECT_COUNTRIES_MULTI)}
						selected={multi.selected}
						onToggle={multi.toggle}
						placeholder="选择国家/地区"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="分组选项">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>国家/地区</FieldLabel>
					<Select
						sections={SELECT_COUNTRY_SECTIONS}
						selected={country.selected}
						onToggle={country.toggle}
						placeholder="选择国家/地区"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x2 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州（受控）</FieldLabel>
						<Select
							sections={selectFlat(SELECT_CONTROLLED_STATES)}
							selected={controlled.selected}
							onToggle={controlled.toggle}
							placeholder="选择州"
						/>
					</View>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`已选：${[...controlled.selected()].length > 0 ? SELECT_CONTROLLED_STATES.find((item) => controlled.selected().has(item.id))?.label : "无"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="受控开合">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州</FieldLabel>
						<Select
							sections={selectFlat(SELECT_STATES)}
							selected={basic.selected}
							onToggle={basic.toggle}
							placeholder="请选择"
							open={() => openState()}
							onOpenChange={(next) => openState.set(next)}
						/>
					</View>
					<StyledButton
						label={openState() ? "收起选择器" : "展开选择器"}
						onPress={() => openState.update((v) => !v)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`选择器${openState() ? "已展开" : "已收起"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="带清空钮">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={clearable.selected}
						onToggle={clearable.toggle}
						onClear={clearable.clear}
						clearable
						placeholder="请选择"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义指示">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={customIndicator.selected}
						onToggle={customIndicator.toggle}
						placeholder="请选择"
						indicator="chevrons-up-down"
						indicatorSize={12}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<View
					style={{
						width: 320,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						gap: space.x4,
					}}
				>
					<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Select
						secondary
						stretch
						panelWidth={272}
						sections={selectFlat(SELECT_STATES)}
							selected={surfaceState.selected}
							onToggle={surfaceState.toggle}
							placeholder="请选择"
						/>
					</View>
					<View style={{ gap: space.x1 }}>
					<FieldLabel>国家/地区</FieldLabel>
					<Select
						secondary
						stretch
						panelWidth={272}
						sections={selectFlat(SELECT_COUNTRY_SECTIONS.flatMap((s) => (s.kind === "section" ? s.items : [])))}
							selected={surfaceCountry.selected}
							onToggle={surfaceCountry.toggle}
							placeholder="选择国家/地区"
						/>
					</View>
					<StyledButton label="提交" />
				</View>
			</DemoBlock>
		</View>
	);
}

/** Switch 动效（switch.css 的 transition 声明）：拇指位移 300ms
 *  `--ease-out-fluid`、轨道底色 250ms `--ease-smooth`（= ease）——悬停变色
 *  走同一条 transition，用同一参数。 */
const SWITCH_THUMB_MOTION: { duration: number; easing: Easing } = {
	duration: 300,
	easing: [0.32, 0.72, 0, 1],
};
const SWITCH_TINT_MOTION: { duration: number; easing: Easing } = { duration: 250, easing: "ease" };

/** Switch 三档尺寸（switch.css 桌面档）：轨 32×16 / 40×20 / 48×24，
 *  拇指 19×14 / 22×16 / 26×20。 */
const SWITCH_SIZE = {
	sm: { track: [32, 16] as const, radius: 8, thumb: [19, 14] as const, thumbRadius: 7, icon: 10 },
	md: { track: [40, 20] as const, radius: 10, thumb: [22, 16] as const, thumbRadius: 8, icon: 12 },
	lg: { track: [48, 24] as const, radius: 12, thumb: [26, 20] as const, thumbRadius: 10, icon: 12 },
};

/** 开关（对照 HeroUI v3 switch.css）：轨底 accent / default、白拇指 +
 *  field 影；size 三档、标签可在轨道前后（labelBefore）、拇指内可放开/关
 *  图标（With Icons）、选中轨道底色可覆盖（彩色档）。
 *  切换是动画值驱动的单棵持久子树——If 双实例切换换的是新节点、建不出
 *  过渡，style 派生值又会冻结：拇指 translateX 300ms、轨道染色 250ms；
 *  悬停色 = 轨内两张 absolute 色层的动画 opacity（hover 事件只有 View 有，
 *  所以外包一层 View 收 onMouseEnter/Out）。 */
function Switch(props: {
	checked: () => boolean;
	onChange: (next: boolean) => void;
	disabled?: boolean;
	size?: "sm" | "md" | "lg";
	/** 标签（Content 内文字）。 */
	label?: string;
	/** 标签放在轨道前（Label Position 的 before 档）。 */
	labelBefore?: boolean;
	/** 拇指内图标（开/关各一个 lucide 名；关态 0.7 透明度）。 */
	iconOn?: string;
	iconOff?: string;
	/** 选中轨道底色覆盖（With Icons 的彩色档）。 */
	selectedBg?: string;
	style?: ViewStyle;
}) {
	const dims = SWITCH_SIZE[props.size ?? "md"];
	const hasIcons = props.iconOn !== undefined && props.iconOff !== undefined;
	// 0=关 1=开；初值按当次 checked 落位（组件体只跑一次）。
	const slide = createAnimatedValue(props.checked() ? 1 : 0);
	const tint = createAnimatedValue(props.checked() ? 1 : 0);
	const offHover = createAnimatedValue(0);
	const onHover = createAnimatedValue(0);
	const hovered = signal(false);
	// checked / 悬停任一变化 → 四条通道各自重定目标（快速连点即中途折返）。
	effect(() => {
		const on = props.checked();
		const over = props.disabled !== true && hovered();
		slide.timing(on ? 1 : 0, SWITCH_THUMB_MOTION);
		tint.timing(on ? 1 : 0, SWITCH_TINT_MOTION);
		offHover.timing(over && !on ? 1 : 0, SWITCH_TINT_MOTION);
		onHover.timing(over && on ? 1 : 0, SWITCH_TINT_MOTION);
	});
	const track = (
		<View onMouseEnter={() => hovered.set(true)} onMouseLeave={() => hovered.set(false)}>
			<Button
				onPress={props.disabled ? () => {} : () => props.onChange(!props.checked())}
				accessibilityLabel={props.label ?? "switch"}
				style={{
					flexDirection: "row",
					alignItems: "center",
					width: dims.track[0],
					height: dims.track[1],
					borderRadius: dims.radius,
					paddingHorizontal: 2,
					backgroundColor: tint.interpolate({
						inputRange: [0, 1],
						outputRange: [T.defaultBg, props.selectedBg ?? T.accent],
					}),
				}}
				hoverStyle={{}}
			>
				<View
					style={{
						pointerEvents: "none",
						position: "absolute",
						left: 0,
						right: 0,
						top: 0,
						bottom: 0,
						borderRadius: dims.radius,
						backgroundColor: "rgba(235,235,236,0.8)",
						opacity: offHover,
					}}
				/>
				<View
					style={{
						pointerEvents: "none",
						position: "absolute",
						left: 0,
						right: 0,
						top: 0,
						bottom: 0,
						borderRadius: dims.radius,
						backgroundColor: props.selectedBg ?? (hasIcons ? T.defaultBg : T.accentHover),
						opacity: onHover,
					}}
				/>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						width: dims.thumb[0],
						height: dims.thumb[1],
						borderRadius: dims.thumbRadius,
						backgroundColor: T.accentFg,
						boxShadow: TShadow.field,
						transform: [
							{
								translateX: slide.interpolate({
									inputRange: [0, 1],
									outputRange: [0, dims.track[0] - dims.thumb[0] - 4],
								}),
							},
						],
					}}
				>
					<If when={hasIcons}>
						<If
							when={props.checked()}
							else={
								<View style={{ opacity: 0.7 }}>
									<Icons name={props.iconOff as IconsName} size={dims.icon} color="#18181b" />
								</View>
							}
						>
							<Icons name={props.iconOn as IconsName} size={dims.icon} color="#18181b" />
						</If>
					</If>
				</View>
			</Button>
		</View>
	);
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x3,
				alignSelf: props.style?.alignSelf ?? (props.label ? "flex-start" : undefined),
				opacity: props.disabled ? 0.5 : 1,
				...props.style,
			}}
		>
			<If when={!!props.label && props.labelBefore === true}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.label ?? ""}
				</Text>
			</If>
			{track}
			<If when={!!props.label && props.labelBefore !== true}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.label ?? ""}
				</Text>
			</If>
		</View>
	);
}

function SwitchDemo() {
	// Controlled / Render Props / Form Integration 的信号。
	const controlled = signal(false);
	const renderProps = signal(false);
	const [notif, marketing, social] = [signal(false), signal(false), signal(false)];
	const [airplane, wifi, bluetooth] = [signal(false), signal(true), signal(false)];
	const submitted = signal<string[]>([]);
	// With Icons 五个彩色开关（同文档：绿/暗/红/紫/蓝）。
	const iconSwitches = [
		{ iconOn: "check", iconOff: "power", selectedBg: "rgba(34,197,94,0.8)", s: signal(true) },
		{ iconOn: "sun", iconOff: "moon", selectedBg: undefined, s: signal(false) },
		{ iconOn: "mic", iconOff: "mic-off", selectedBg: "rgba(239,68,68,0.8)", s: signal(true) },
		{ iconOn: "bell", iconOff: "bell-off", selectedBg: "rgba(168,85,247,0.8)", s: signal(true) },
		{ iconOn: "volume-x", iconOff: "volume-2", selectedBg: "rgba(59,130,246,0.8)", s: signal(true) },
	];
	const sizes = [signal(false), signal(true), signal(false)];
	const position = signal(false);
	const defaultSelected = signal(true);
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<Switch checked={() => iconSwitches[1].s()} onChange={(next) => iconSwitches[1].s.set(next)} />
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", gap: space.x6 }}>
					{(["sm", "md", "lg"] as const).map((size, index) => (
						<Switch
							size={size}
							label={size === "sm" ? "小" : size === "lg" ? "大" : "中"}
							checked={() => sizes[index]()}
							onChange={(next) => sizes[index].set(next)}
						/>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="带图标">
				<View style={{ flexDirection: "row", gap: space.x3 }}>
					{iconSwitches.map((item, index) => (
						<Switch
							size="lg"
							iconOn={item.iconOn}
							iconOff={item.iconOff}
							selectedBg={item.selectedBg}
							checked={() => item.s()}
							onChange={(next) => item.s.set(next)}
						/>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x3 }}>
					<Switch disabled checked={() => true} onChange={() => {}} />
					<Switch disabled checked={() => false} onChange={() => {}} />
				</View>
			</DemoBlock>
			<DemoBlock title="无标签">
				<View style={{ flexDirection: "row", gap: space.x3 }}>
					<Switch checked={() => notif()} onChange={(next) => notif.set(next)} />
					<Switch checked={() => marketing()} onChange={(next) => marketing.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1 }}>
					<Switch
						label="飞行模式"
						checked={() => airplane()}
						onChange={(next) => airplane.set(next)}
					/>
					<View style={{ paddingLeft: 52 }}>
						<FieldDescription>关闭所有无线连接。</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="默认选中">
				<Switch
					label="启用通知"
					checked={() => defaultSelected()}
					onChange={(next) => defaultSelected.set(next)}
				/>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x3 }}>
					<Switch
						label="Wi-Fi"
						checked={() => controlled()}
						onChange={(next) => controlled.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`状态：${controlled() ? "已启用" : "已停用"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="标签位置">
				<View style={{ gap: space.x4 }}>
					<Switch
						label="标签在后"
						checked={() => position()}
						onChange={(next) => position.set(next)}
					/>
					<Switch
						label="标签在前"
						labelBefore
						checked={() => wifi()}
						onChange={(next) => wifi.set(next)}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="分组">
				<View style={{ gap: space.x3 }}>
					<Switch label="允许通知" checked={() => social()} onChange={(next) => social.set(next)} />
					<Switch label="营销邮件" checked={() => bluetooth()} onChange={(next) => bluetooth.set(next)} />
					<Switch label="社媒动态" checked={() => renderProps()} onChange={(next) => renderProps.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="横向分组">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<Switch label="通知" checked={() => notif()} onChange={(next) => notif.set(next)} />
					<Switch label="营销" checked={() => marketing()} onChange={(next) => marketing.set(next)} />
					<Switch label="社媒" checked={() => social()} onChange={(next) => social.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="表单集成">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x3 }}>
						<Switch label="启用通知" checked={() => notif()} onChange={(next) => notif.set(next)} />
						<Switch
							label="订阅资讯"
							checked={() => marketing()}
							onChange={(next) => marketing.set(next)}
						/>
						<Switch label="接收动态" checked={() => social()} onChange={(next) => social.set(next)} />
					</View>
					<StyledButton
						size="sm"
						label="提交"
						onPress={() =>
							submitted.set(
								[
									{ name: "通知", on: notif() },
									{ name: "订阅资讯", on: marketing() },
									{ name: "动态", on: social() },
								]
									.filter((item) => item.on)
									.map((item) => item.name),
							)
						}
					/>
					<If when={submitted().length > 0}>
						<FieldDescription>{`已提交：${submitted().join(", ")}`}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="渲染属性">
				<View style={{ gap: space.x3 }}>
					<Switch
						label={renderProps() ? "勿扰模式" : "通知"}
						checked={() => renderProps()}
						onChange={(next) => renderProps.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{renderProps() ? "你将不会被打扰。" : "你将接收通知。"}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

/** ControlField：控件 + label / description 的包裹形态（移动端表单）。 */
function ControlFieldDemo() {
	const on = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>飞行模式</FieldLabel>
					<Switch checked={() => on()} onChange={(next) => on.set(next)} />
					<FieldDescription>关闭所有无线连接。</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="开关（禁用）">
				<View style={{ gap: space.x1 }}>
					<FieldLabel disabled>飞行模式</FieldLabel>
					<Switch disabled checked={() => true} onChange={() => {}} />
					<FieldDescription disabled>关闭所有无线连接。</FieldDescription>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Label / Description / FieldError / ErrorMessage / Fieldset / Form
// ---------------------------------------------------------------------------

function LabelDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<FieldLabel>姓名</FieldLabel>
			</DemoBlock>
			<DemoBlock title="必填">
				<FieldLabel required>姓名</FieldLabel>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<FieldLabel disabled>姓名</FieldLabel>
			</DemoBlock>
			<DemoBlock title="无效态">
				<FieldLabel invalid>姓名</FieldLabel>
			</DemoBlock>
		</View>
	);
}

function DescriptionDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<FieldDescription>请输入名字和姓氏。</FieldDescription>
			</DemoBlock>
			<DemoBlock title="配合文本字段">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>姓名</FieldLabel>
					<Input placeholder="请输入姓名" />
					<FieldDescription>请输入名字和姓氏。</FieldDescription>
				</View>
			</DemoBlock>
		</View>
	);
}

function FieldErrorDemo() {
	const show = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>邮箱</FieldLabel>
					<Input placeholder="请输入邮箱" invalid />
					<If
						when={show()}
						else={
							<Button
								onPress={() => show.set(true)}
								accessibilityLabel="Show error"
								style={{ alignSelf: "flex-start", paddingVertical: space.x1 }}
								hoverStyle={{}}
							>
								<Text style={{ fontSize: text.xs.size, color: T.accent }}>显示错误</Text>
							</Button>
						}
					>
						<FieldErrorText>请输入有效的邮箱地址</FieldErrorText>
					</If>
				</View>
			</DemoBlock>
		</View>
	);
}

function ErrorMessageDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<FieldErrorText>该用户名已被占用</FieldErrorText>
			</DemoBlock>
			<DemoBlock title="配合文本字段">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>用户名</FieldLabel>
					<Input invalid />
					<FieldErrorText>该用户名已被占用</FieldErrorText>
				</View>
			</DemoBlock>
		</View>
	);
}

function FieldsetDemo() {
	const [a, b] = [signal(true), signal(false)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x6, width: 320 }}>
					<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
						联系信息
					</Text>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>邮箱</FieldLabel>
						<Input placeholder="请输入邮箱" />
					</View>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>通知偏好</FieldLabel>
						<Checkbox selected={() => a()} onToggle={() => a.update((v) => !v)}>
							邮件通知
						</Checkbox>
						<Checkbox selected={() => b()} onToggle={() => b.update((v) => !v)}>
							推送通知
						</Checkbox>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

function FormDemo() {
	const name = signal("");
	const email = signal("");
	const submitted = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x5, width: 320 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel required>名字</FieldLabel>
						<Input
							placeholder="请输入姓名"
							value={() => name()}
							onChange={(next) => name.set(next)}
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel required>邮箱</FieldLabel>
						<Input
							placeholder="请输入邮箱"
							value={() => email()}
							onChange={(next) => email.set(next)}
						/>
					</View>
					<Button
						onPress={() => submitted.set(`${name()} <${email()}>`)}
						accessibilityLabel="Submit"
						style={{
							alignSelf: "flex-start",
							height: 36,
							paddingHorizontal: space.x4,
							alignItems: "center",
							justifyContent: "center",
							borderRadius: 999,
							backgroundColor: T.accent,
						}}
						hoverStyle={{ backgroundColor: T.accentHover }}
					>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.accentFg }}>提交</Text>
					</Button>
					<If when={!!submitted()}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							{`已提交：${submitted()}`}
						</Text>
					</If>
				</View>
			</DemoBlock>
		</View>
	);
}

export {
	Checkbox,
	CheckboxDemo,
	FieldDescription,
	FieldErrorText,
	FieldLabel,
	Input,
	InputGroup,
	InputGroupDemo,
	InputOTP,
	InputOTPDemo,
	NumberField,
	NumberFieldDemo,
	Radio,
	SearchField,
	SearchFieldDemo,
	Select,
	selectFlat,
	SelectDemo,
	Switch,
	SwitchDemo,
	CheckboxGroupDemo,
	ControlFieldDemo,
	DescriptionDemo,
	ErrorMessageDemo,
	FieldErrorDemo,
	FieldsetDemo,
	FormDemo,
	InputDemo,
	LabelDemo,
	RadioGroupDemo,
	TextAreaDemo,
	TextFieldDemo,
};
export type { SelectItem, SelectSection };
