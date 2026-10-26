// 套件 · 表单族 —— Input / TextField / TextArea / SearchField / NumberField /
// InputGroup / InputOTP / Label / Description / FieldError / ErrorMessage /
// Fieldset / Form / Checkbox(-Group) / RadioGroup / Select / Switch / ControlField。
//
// 视觉规格（桌面档）：字段框 h 36、圆角 12、白底 + field 影、px 12、字号 14；
// hover #fafafa；focus = 2px accent 描边（inset boxShadow，见下）；secondary 档
// bg default 无影。Checkbox 对照 checkbox.css：16 圆角 6 白底 + field 影
// （hover 1px 浅边框）、选中 accent 底白勾 10（stroke 2.5）、半选白杠 12、
// invalid 未选 danger 外圈 / 选中 danger 底、secondary 无影档、尺寸与圆角与
// 指示图标与 success 色调均可覆盖；Radio 16 圆、
// 选中 accent + 白点；Switch 轨 40×20、滑块 22×16。InputOTP 对照 input-otp.css：
// 格 38×40 圆角 12 白底 field 影、活动格 2px accent 圈 + 闪烁光标、分隔线 6×2，
// **输入靠一枚透明真 Input 盖满整排格子**（见 InputOTP 注释）。Select（对照 HeroUI v3
// select.css + list-box.css）：触发器=字段规格、右缘留 28 给 16px 指示箭头；
// 浮层=白底圆角 24 + overlay 影、listbox 内边 6、节间 4；条目 min-h 36 圆角 16、
// px 10 py 6、hover default、按下 scale 0.98、选中右缘 10px 勾（前景色）。

import { Input as NshInput, Text, View, effect, signal, type JSX, type ViewStyle, type YNode } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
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
			onChange={(next) => props.onChange?.(next)}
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
			<DemoBlock title="Variants">
				<View style={{ width: 240, gap: space.x2 }}>
					<Input placeholder="Primary input" width={240} />
					<Input placeholder="Secondary input" secondary width={240} />
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
					<Input placeholder="Your name" secondary width={248} />
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 400, gap: space.x3 }}>
					<Input placeholder="Full width input" />
				</View>
			</DemoBlock>
			<DemoBlock title="Input Types">
				{/* NSH 输入无 type 语义（password 掩码等），按占位与 Label 呈现形态。 */}
				<View style={{ width: 320, gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Email</FieldLabel>
						<Input placeholder="jane@example.com" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Age</FieldLabel>
						<Input placeholder="30" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Password</FieldLabel>
						<Input placeholder="••••••••" />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ width: 320, gap: space.x2 }}>
					<Input
						placeholder="domain"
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
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>Email</FieldLabel>
					<Input placeholder="Enter your email" />
					<FieldDescription>Enter your email address.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel required>Name</FieldLabel>
					<Input
						placeholder="Enter your name"
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<FieldDescription>
						{value() ? `Hello, ${value()}!` : "Enter your name to get a greeting."}
					</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
						<FieldLabel>Username</FieldLabel>
						<Input secondary placeholder="Enter username" />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>Username</FieldLabel>
					<Input placeholder="Enter username" />
					<FieldDescription>Choose a unique username for your account</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Required Field">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel required>Username</FieldLabel>
					<Input placeholder="Enter username" />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel disabled>Email</FieldLabel>
					<Input placeholder="Enter your email" disabled />
					<FieldDescription disabled>Enter your email address.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 400, gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Your name</FieldLabel>
						<Input placeholder="John" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel invalid>Password</FieldLabel>
						<Input invalid placeholder="••••••••" />
						<FieldErrorText>Password must be longer than 8 characters</FieldErrorText>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Validation">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>Email</FieldLabel>
					<Input placeholder="Enter your email" invalid />
					<FieldErrorText>Please enter a valid email address</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="Error Message">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>Confirm password</FieldLabel>
					<Input invalid placeholder="••••••••" />
					<FieldErrorText>The passwords you entered do not match</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="TextArea">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>Bio</FieldLabel>
					<Input multiline placeholder="Tell us about yourself" />
					<FieldDescription>You can @mention other users.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Input Types">
				{/* NSH 输入无 type 语义（password 掩码等），按占位与 Label 呈现形态。 */}
				<View style={{ width: 288, gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Password</FieldLabel>
						<Input placeholder="••••••••" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Age</FieldLabel>
						<Input placeholder="21" />
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Website</FieldLabel>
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
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1, width: 320 }}>
					<FieldLabel>Description</FieldLabel>
					{/* nsh 无多行输入：72 高的输入近似 textarea 形态（单行输入） */}
					<Input placeholder="Enter your description" multiline />
					<FieldDescription>Enter a short description.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x3 }}>
					<Input placeholder="Primary textarea" multiline width={320} />
					<Input placeholder="Secondary textarea" secondary multiline width={320} />
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
						<FieldLabel>Comments</FieldLabel>
						<Input secondary multiline placeholder="Leave a comment" width={292} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ alignSelf: "stretch", gap: space.x1 }}>
					<FieldLabel>Notes</FieldLabel>
					<Input placeholder="Take your notes here" multiline />
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x2, width: 320 }}>
					<Input
						placeholder="Type something…"
						multiline
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`${value().length} characters`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Rows and Resizing">
				{/* rows 3 / rows 5 → 高度 72 / 120 两档（NSH 无多行输入与拖拽调高）。 */}
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1, width: 320 }}>
						<FieldLabel>3 rows</FieldLabel>
						<Input placeholder="Three rows" multiline width={320} />
					</View>
					<View style={{ gap: space.x1, width: 320 }}>
						<FieldLabel>5 rows</FieldLabel>
						<Input placeholder="Five rows" multiline width={320} />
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
			<DemoBlock title="Basic">
				<SearchField width={288} />
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x3 }}>
					<SearchField width={288} placeholder="Primary search" />
					<SearchField width={288} placeholder="Secondary search" secondary />
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
						<FieldLabel>Search</FieldLabel>
						<SearchField secondary placeholder="Search..." />
						<FieldDescription>Enter keywords to search</FieldDescription>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Advanced search</FieldLabel>
						<SearchField secondary placeholder="Filter by tags..." />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Search articles</FieldLabel>
					<SearchField width={288} />
					<FieldDescription>Press Enter to search across all articles.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Required Field">
				<View style={{ gap: space.x1 }}>
					<FieldLabel required>Search</FieldLabel>
					<SearchField width={288} value={() => required()} onChange={(next) => required.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				<View style={{ gap: space.x3 }}>
					<SearchField width={288} placeholder="Disabled search" disabled />
					<SearchField width={288} placeholder="Secondary disabled" secondary disabled />
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<SearchField placeholder="Full width search" />
			</DemoBlock>
			<DemoBlock title="Validation">
				<View style={{ gap: space.x1 }}>
					<FieldLabel invalid>Search</FieldLabel>
					<SearchField width={288} invalid />
					<FieldErrorText>Search query must be at least 3 characters</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x3 }}>
					<SearchField
						width={288}
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{value() ? `Searching for: ${value()}` : "No search query"}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Icons">
				<View style={{ gap: space.x3 }}>
					<SearchField width={288} icon="house" placeholder="Search homes..." />
					<SearchField width={288} icon="user" placeholder="Search people..." />
				</View>
			</DemoBlock>
			<DemoBlock title="With Keyboard Shortcut">
				<SearchField
					width={288}
					shortcut="⌘K"
					placeholder="Quick actions..."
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
	icon?: string;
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
			<Icon name={props.icon ?? "search"} size={16} color={T.muted} />
			<NshInput
				value={props.value?.() ?? ""}
				onChange={(next) => props.onChange?.(next)}
				placeholder={props.placeholder ?? "Search…"}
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
					<Icon name="x" size={12} color={T.muted} />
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
			<DemoBlock title="Basic">
				<NumberField value={() => basic()} onChange={(n) => basic.set(n)} width={160} />
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Primary variant
						</Text>
						<NumberField
							value={() => variantsPrimary()}
							onChange={(n) => variantsPrimary.set(n)}
							width={200}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Secondary variant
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
			<DemoBlock title="In Surface">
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
						<FieldLabel>Width</FieldLabel>
						<NumberField
							secondary
							value={() => surfaceWidth()}
							onChange={(n) => surfaceWidth.set(n)}
							width={232}
						/>
						<FieldDescription>Enter the width in pixels</FieldDescription>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Progress</FieldLabel>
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
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Width (pixels)</FieldLabel>
					<NumberField
						value={() => withDescription()}
						onChange={(n) => withDescription.set(n)}
						width={200}
					/>
					<FieldDescription>Enter the width in pixels (min 0)</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Required Field">
				<View style={{ gap: space.x1 }}>
					<FieldLabel required>Quantity</FieldLabel>
					<NumberField
						value={() => requiredField()}
						onChange={(n) => requiredField.set(n)}
						width={200}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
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
			<DemoBlock title="Full Width">
				<NumberField value={() => fullWidthField()} onChange={(n) => fullWidthField.set(n)} />
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x3 }}>
					<NumberField
						value={() => controlled()}
						onChange={(n) => controlled.set(n)}
						width={200}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Current value: ${controlled()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Step Values">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Step: 1</FieldLabel>
						<NumberField
							value={() => step1()}
							onChange={(n) => step1.set(n)}
							min={0}
							max={100}
							step={1}
							width={200}
						/>
						<FieldDescription>Increments by 1</FieldDescription>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Step: 5</FieldLabel>
						<NumberField
							value={() => step5()}
							onChange={(n) => step5.set(n)}
							min={0}
							max={100}
							step={5}
							width={200}
						/>
						<FieldDescription>Increments by 5</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Format Options">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Currency (EUR - Accounting)</FieldLabel>
						<NumberField
							value={() => eur()}
							onChange={(n) => eur.set(n)}
							min={0}
							format={(n) => `€${n.toFixed(2)}`}
							width={200}
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Percentage</FieldLabel>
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
			<DemoBlock title="Custom Icons">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Width (Custom Icons)</FieldLabel>
					<NumberField
						value={() => customIcons()}
						onChange={(n) => customIcons.set(n)}
						min={0}
						minusIcon="search"
						plusIcon="zoom-in"
						width={200}
					/>
					<FieldDescription>Custom stepper icons</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="With Chevrons">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Vertical chevrons</FieldLabel>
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
			<DemoBlock title="Validation">
				<View style={{ gap: space.x1 }}>
					<FieldLabel invalid>Quantity</FieldLabel>
					<NumberField invalid value={() => step1()} onChange={(n) => step1.set(n)} width={200} />
					<FieldErrorText>Quantity must be greater than 0</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="Form Example">
				<View style={{ gap: space.x3 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Quantity</FieldLabel>
						<NumberField
							value={() => requiredField()}
							onChange={(n) => requiredField.set(n)}
							min={1}
							width={200}
						/>
					</View>
					<StyledButton
						size="sm"
						label="Submit"
						onPress={() => orderMsg.set(`Ordered: ${requiredField()}`)}
					/>
					<If when={orderMsg() !== ""}>
						<FieldDescription>{orderMsg()}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="With Validation">
				<View style={{ gap: space.x1 }}>
					<FieldLabel invalid>Percentage</FieldLabel>
					<NumberField
						invalid
						value={() => percentFmt()}
						onChange={(n) => percentFmt.set(n)}
						min={0}
						max={100}
						format={(n) => `${n}%`}
						width={200}
					/>
					<FieldErrorText>Value must be between 0 and 100</FieldErrorText>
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
	minusIcon?: string;
	plusIcon?: string;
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
	const stepper = (dir: -1 | 1, icon: string, first: boolean) => (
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
			<Icon name={icon} size={16} color={T.muted} />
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
	const icon = (name: string, color: string = T.muted) => <Icon name={name} size={16} color={color} />;
	/** 末端图标钮（Copy / Password Toggle 的 ghost sm icon-only）。 */
	const iconButton = (name: string, label: string, onPress: () => void) => (
		<Button
			onPress={onPress}
			accessibilityLabel={label}
			style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
			hoverStyle={{ backgroundColor: T.defaultBg }}
		>
			<Icon name={name} size={16} color={T.foreground} />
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
			<DemoBlock title="Basic">
				{field("Email address", <InputGroup start={icon("mail")} placeholder="name@email.com" />)}
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x4 }}>
					{field("Primary variant", <InputGroup start={icon("mail")} placeholder="name@email.com" />)}
					{field(
						"Secondary variant",
						<InputGroup secondary start={icon("mail")} placeholder="name@email.com" />,
					)}
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
				<View
					style={{
						width: 340,
						borderRadius: 24,
						padding: space.x6,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
					}}
				>
					{field("Email address", <InputGroup secondary start={icon("mail")} placeholder="name@email.com" />)}
				</View>
			</DemoBlock>
			<DemoBlock title="Loading State">
				{field(undefined, <InputGroup value={() => "Sending..."} end={<Spinner size={16} />} />)}
			</DemoBlock>
			<DemoBlock title="Required Field">
				<View style={{ gap: space.x1, width: 280 }}>
					<FieldLabel required>Email address</FieldLabel>
					<InputGroup start={icon("mail")} placeholder="name@email.com" />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				{field("Email address", <InputGroup disabled start={icon("mail")} placeholder="name@email.com" />)}
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 400, gap: space.x1 }}>
					<FieldLabel>Email address</FieldLabel>
					<InputGroup start={icon("mail")} placeholder="name@email.com" />
				</View>
			</DemoBlock>
			<DemoBlock title="Text Prefix">
				{field("Website", <InputGroup start={muted("https://")} value={() => "heroui.com"} />)}
			</DemoBlock>
			<DemoBlock title="Text Suffix">
				{field("Website", <InputGroup value={() => "heroui"} end={muted(".com")} />)}
			</DemoBlock>
			<DemoBlock title="Icon Prefix and Text Suffix">
				{field("Website", <InputGroup start={icon("globe")} value={() => "heroui"} end={muted(".com")} />)}
			</DemoBlock>
			<DemoBlock title="Copy Button Suffix">
				{field(
					"Website",
					<InputGroup
						value={() => "heroui.com"}
						end={iconButton(copied() ? "check" : "copy", "Copy", () => {
							copied.set(true);
							setTimeout(() => copied.set(false), 1600);
						})}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="Icon Prefix and Copy Button">
				{field(
					"Website",
					<InputGroup
						start={icon("globe")}
						value={() => "heroui.com"}
						end={iconButton("copy", "Copy", () => {})}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="Password Toggle">
				{field(
					"Password",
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
			<DemoBlock title="Keyboard Shortcut">
				{field(
					undefined,
					<InputGroup
						placeholder="Command"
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
			<DemoBlock title="Badge Suffix">
				{field(
					undefined,
					<InputGroup
						placeholder="Email address"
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
									Pro
								</Text>
							</View>
						}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="Validation">
				<View style={{ gap: space.x1, width: 280 }}>
					<FieldLabel invalid>Email address</FieldLabel>
					<InputGroup invalid start={icon("mail", T.danger)} value={() => "invalid-email"} />
					<FieldErrorText>Please enter a valid email address</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="With Prefix Icon">
				{field(
					"Email address",
					<InputGroup start={icon("mail")} placeholder="name@email.com" />,
					"We'll never share this with anyone else",
				)}
			</DemoBlock>
			<DemoBlock title="With Suffix Icon">
				{field(
					"Username",
					<InputGroup
						placeholder="Username"
						end={icon("check", T.success)}
						value={() => email()}
						onChange={(next) => email.set(next)}
					/>,
				)}
			</DemoBlock>
			<DemoBlock title="With Prefix and Suffix">
				{field("Amount", <InputGroup start={muted("$")} placeholder="0.00" end={muted("USD")} />)}
			</DemoBlock>
			<DemoBlock title="With TextArea">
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
						placeholder="Ask anything..."
						value={() => prompt()}
						onChange={(next) => prompt.set(next)}
					/>
					<View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
						<StyledButton size="sm" iconOnly icon="arrow-up" label="Send" onPress={() => prompt.set("")} />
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
				onChange={(next) => props.onChange?.(next)}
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
					onChange={commit}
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
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>Didn't receive a code?</Text>
			<OTPLink>Resend</OTPLink>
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
			formError.set("Please enter all 6 digits");
			return;
		}
		formSubmitting.set(true);
		setTimeout(() => {
			if (formValue() === "123456") formValue.set("");
			else formError.set("Invalid code. Please try again.");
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
			<FieldLabel>Verify account</FieldLabel>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>We've sent a code to a****@gmail.com</Text>
		</View>
	);

	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="Basic">
				<View style={{ width: 280, gap: space.x2 }}>
					{verifyHeader}
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} />
					<OTPResendRow />
				</View>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ width: 280, gap: space.x6 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Primary variant</FieldLabel>
						<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} variant="primary" />
					</View>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Secondary variant</FieldLabel>
						<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} variant="secondary" />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
						<FieldLabel>Verify account</FieldLabel>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>We've sent a code to a****@gmail.com</Text>
					</View>
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} variant="secondary" />
					<OTPResendRow />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel disabled>Verify account</FieldLabel>
					<FieldDescription>Code verification is currently disabled</FieldDescription>
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} disabled />
				</View>
			</DemoBlock>
			<DemoBlock title="Four Digits">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>Enter PIN</FieldLabel>
					<InputOTP maxLength={4} />
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>Verify account</FieldLabel>
					<InputOTP
						maxLength={6}
						groups={OTP_GROUPS_3_3}
						value={() => controlled()}
						onChange={(next) => controlled.set(next)}
					/>
					<If
						when={controlled().length > 0}
						else={<FieldDescription>Enter a 6-digit code</FieldDescription>}
					>
						<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
							<Text style={{ fontSize: text.xs.size, color: T.muted }}>
								{`Value: ${controlled()} (${controlled().length}/6) •`}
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
									Clear
								</Text>
							</Button>
						</View>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="On Complete">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>Verify account</FieldLabel>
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
									else={<StyledButton label="Verify Code" stretch disabled />}
								>
									<StyledButton label="Verify Code" stretch onPress={submitComplete} />
								</If>
							}
						>
							<StyledButton label="Verifying..." icon="loader-circle" stretch disabled />
						</If>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Form Example">
				<View style={{ width: 280, gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Two-factor authentication</FieldLabel>
						<FieldDescription>Enter the 6-digit code from your authenticator app</FieldDescription>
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
								else={<StyledButton label="Verify" stretch disabled />}
							>
								<StyledButton label="Verify" stretch onPress={submitForm} />
							</If>
						}
					>
						<StyledButton label="Verifying..." icon="loader-circle" stretch disabled />
					</If>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.x1 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Having trouble?</Text>
						<OTPLink>Use backup code</OTPLink>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Pattern">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>Enter code (letters only)</FieldLabel>
					<FieldDescription>Only alphabetic characters are allowed</FieldDescription>
					<InputOTP maxLength={6} groups={OTP_GROUPS_3_3} pattern={OTP_ONLY_CHARS} />
				</View>
			</DemoBlock>
			<DemoBlock title="With Validation">
				<View style={{ width: 280, gap: space.x2 }}>
					<FieldLabel>Verify account</FieldLabel>
					<FieldDescription>Hint: The code is 123456</FieldDescription>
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
						<FieldErrorText>Invalid code. Please try again.</FieldErrorText>
					</If>
					{/* 文档用 alert() 报成功；这里落成一行 success 色提示。 */}
					<If when={validationPassed()}>
						<Text style={{ fontSize: text.xs.size, color: T.successSoftFg }}>Code verified successfully!</Text>
					</If>
					<View style={{ alignSelf: "flex-start" }}>
						<If
							when={validationValue().length === 6}
							else={<StyledButton label="Submit" disabled />}
						>
							<StyledButton label="Submit" onPress={submitValidation} />
						</If>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Styles">
				{/* slotClass = rounded-lg border-border/80 bg-default data-[active]:border-accent/40
				    data-[active]:bg-accent-soft；格子边框宽是主题的 0，border 色改了也不可见，
				    所以落成：圆角 8、default 底、活动格 accent-soft 底（accent 圈照旧）；
				    分隔线 bg-border。 */}
				<View style={{ width: 288, gap: space.x2 }}>
					<FieldLabel>Verify account</FieldLabel>
					<InputOTP
						maxLength={6}
						groups={OTP_GROUPS_3_3}
						slotStyle={{ borderRadius: 8, backgroundColor: T.defaultBg }}
						activeSlotStyle={{ backgroundColor: T.accentSoft }}
						separatorColor={T.border}
					/>
					<OTPLink underline={false}>Resend code</OTPLink>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Checkbox / Radio / Select / Switch
// ---------------------------------------------------------------------------

/** 复选框（对照 HeroUI v3 checkbox.css）：控件 16 圆角 6，未选中白底 +
 *  field 影（hover 出 1px 浅边框——hover 变边框走外层 View 收 hover + 信号 +
 *  控件双实例），选中 accent 底白勾（10、stroke 2.5）、半选 accent 底白杠 12；
 *  invalid 未选 = danger 外圈、选中/半选 = danger 底白指示；secondary 档无影。
 *  Full Rounded 的尺寸/圆角/勾尺寸、Custom Indicator 的指示图标、Custom
 *  Styles 的 success 色调都按「className 落成 prop」带进来。 */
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
	indicatorIcon?: string;
	indicatorWeight?: number;
	/** 色调（Custom Styles 的 success 档）。 */
	tone?: "accent" | "success";
	children?: string;
}) {
	const hovered = signal(false);
	const tone = props.tone ?? "accent";
	const activeBg = props.invalid ? T.danger : tone === "success" ? T.success : T.accent;
	const activeFg = props.invalid ? T.dangerFg : tone === "success" ? T.successFg : T.accentFg;
	const size = props.size ?? 16;
	const control = (on: boolean, hoveredNow: boolean) => (
		<View
			style={{
				width: size,
				height: size,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: props.radius ?? 6,
				backgroundColor: on ? activeBg : tone === "success" ? T.successSoft : T.surface,
				borderWidth: !on && hoveredNow ? 1 : 0,
				borderColor: "rgba(24,24,27,0.1)",
				boxShadow:
					!on && props.variant !== "secondary"
						? props.invalid
							? `${TShadow.field}, 0 0 0 1px ${T.danger}`
							: TShadow.field
						: undefined,
				transitionProperty: "background-color",
				transitionDuration: 200,
				transitionTimingFunction: "ease",
			}}
		>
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
					else={<Icon name="check" size={props.checkSize ?? 10} weight={2.5} color={activeFg} />}
				>
					<Icon
						name={props.indicatorIcon ?? "check"}
						size={props.checkSize ?? 10}
						weight={props.indicatorWeight ?? 2.5}
						color={activeFg}
					/>
				</If>
			</If>
		</View>
	);
	return (
		<View
			style={{ alignSelf: "flex-start", opacity: props.disabled ? 0.5 : 1 }}
			onHoverIn={props.disabled ? undefined : () => hovered.set(true)}
			onHoverOut={props.disabled ? undefined : () => hovered.set(false)}
		>
			<Button
				onPress={props.disabled ? () => {} : props.onToggle}
				accessibilityLabel={props.children ?? "checkbox"}
				style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}
				hoverStyle={{}}
			>
				<If
					when={props.selected?.() ?? false}
					else={<If when={hovered()} else={control(false, false)}>{control(false, true)}</If>}
				>
					{control(true, false)}
				</If>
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
			<DemoBlock title="Usage">
				<Checkbox selected={() => basic()} onToggle={() => basic.update((v) => !v)}>
					Accept terms and conditions
				</Checkbox>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Primary variant
						</Text>
						<Checkbox selected={() => primary()} onToggle={() => primary.update((v) => !v)}>
							Primary checkbox
						</Checkbox>
						<View style={{ paddingLeft: 28 }}>
							<FieldDescription>Standard styling with default background</FieldDescription>
						</View>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Secondary variant
						</Text>
						<Checkbox
							variant="secondary"
							selected={() => secondary()}
							onToggle={() => secondary.update((v) => !v)}
						>
							Secondary checkbox
						</Checkbox>
						<View style={{ paddingLeft: 28 }}>
							<FieldDescription>Lower emphasis variant for use in surfaces</FieldDescription>
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Rounded">
				<View style={{ gap: space.x3 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
						Rounded checkboxes
					</Text>
					{[
						{ size: 12, checkSize: 8, label: "Small size" },
						{ size: 16, checkSize: undefined, label: "Default size" },
						{ size: 20, checkSize: undefined, label: "Large size" },
						{ size: 24, checkSize: 16, label: "Extra large size" },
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
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x1 }}>
					<Checkbox disabled>Premium Feature</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription disabled>This feature is coming soon</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="External Label">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<Checkbox selected={() => external()} onToggle={() => external.update((v) => !v)} />
					<FieldLabel>Send me marketing emails</FieldLabel>
				</View>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<Checkbox
						selected={() => withDescription()}
						onToggle={() => withDescription.update((v) => !v)}
					>
						Email notifications
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>Get notified when someone mentions you in a comment</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Default Selected">
				<Checkbox
					selected={() => defaultSelected()}
					onToggle={() => defaultSelected.update((v) => !v)}
				>
					Enable email notifications
				</Checkbox>
			</DemoBlock>
			<DemoBlock title="Invalid">
				<View style={{ gap: space.x1 }}>
					<Checkbox invalid selected={() => invalid()} onToggle={() => invalid.update((v) => !v)}>
						I agree to the terms
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldErrorText>You must accept the terms to continue</FieldErrorText>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x3 }}>
					<Checkbox
						selected={() => controlled()}
						onToggle={() => controlled.update((v) => !v)}
					>
						Email notifications
					</Checkbox>
					<View style={{ flexDirection: "row" }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Status: </Text>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							{controlled() ? "Enabled" : "Disabled"}
						</Text>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Indeterminate">
				<View style={{ gap: space.x1 }}>
					<Checkbox
						indeterminate={indeterminate()}
						selected={() => indetSelected()}
						onToggle={() => {
							indetSelected.update((v) => !v);
							indeterminate.set(false);
						}}
					>
						Select all
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>Shows indeterminate state (dash icon)</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Form Integration">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x3 }}>
						<Checkbox selected={() => notif()} onToggle={() => notif.update((v) => !v)}>
							Enable notifications
						</Checkbox>
						<Checkbox
							selected={() => newsletter()}
							onToggle={() => newsletter.update((v) => !v)}
						>
							Subscribe to newsletter
						</Checkbox>
						<Checkbox
							selected={() => marketing()}
							onToggle={() => marketing.update((v) => !v)}
						>
							Receive marketing updates
						</Checkbox>
					</View>
					<StyledButton
						size="sm"
						label="Submit"
						onPress={() =>
							submitted.set(
								[
									{ name: "notifications", on: notif() },
									{ name: "newsletter", on: newsletter() },
									{ name: "marketing", on: marketing() },
								]
									.filter((item) => item.on)
									.map((item) => item.name),
							)
						}
					/>
					<If when={submitted().length > 0}>
						<FieldDescription>{`Submitted: ${submitted().join(", ")}`}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Render Props">
				<View style={{ gap: space.x1 }}>
					<Checkbox
						selected={() => renderProps()}
						onToggle={() => renderProps.update((v) => !v)}
					>
						{renderProps() ? "Terms accepted" : "Accept terms"}
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>
							{renderProps() ? "Thank you for accepting" : "Please read and accept the terms"}
						</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Indicator">
				<View style={{ flexDirection: "row", gap: space.x4 }}>
					<Checkbox selected={() => true} indicatorIcon="heart-fill">
						Heart
					</Checkbox>
					<Checkbox selected={() => true} indicatorIcon="plus" indicatorWeight={3}>
						Plus
					</Checkbox>
					<Checkbox indeterminate>Indeterminate</Checkbox>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Styles">
				<Checkbox tone="success" selected={() => true}>
					Custom styled checkbox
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
	const skills = signal<Set<string>>(new Set(["coding", "design"]));
	const preferences = signal<Set<string>>(new Set());
	const prefError = signal(false);
	// Indeterminate：全选钮由子集推导（同文档）。
	const allOptions = ["coding", "design", "writing"];
	const selected = signal<Set<string>>(new Set(["coding"]));
	// Features and Add-ons 的三行卡。
	const [emailOn, smsOn, pushOn] = [signal(true), signal(false), signal(false)];
	// Custom Indicator / Custom Styles。
	const customX = [signal(false), signal(true)];
	const channels = signal<Set<string>>(new Set(["email"]));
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
			<DemoBlock title="Usage">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>Select your interests</FieldLabel>
					<FieldDescription>Choose all that apply</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("Coding", "Love building software", interests[0])}
						{item("Design", "Enjoy creating beautiful interfaces", interests[1])}
						{item("Writing", "Passionate about content creation", interests[2])}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
						<FieldLabel>Select your interests</FieldLabel>
						<FieldDescription>Choose all that apply</FieldDescription>
						<View style={{ gap: space.x2, marginTop: space.x2 }}>
							{(
								[
									["Coding", "Love building software"],
									["Design", "Enjoy creating beautiful interfaces"],
									["Writing", "Passionate about content creation"],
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
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x2 }}>
					<FieldLabel disabled>Features</FieldLabel>
					<FieldDescription disabled>Feature selection is temporarily disabled</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{(
							[
								["Feature 1", "This feature is coming soon"],
								["Feature 2", "This feature is coming soon"],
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
			<DemoBlock title="Indeterminate">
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
						Select all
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
			<DemoBlock title="Controlled">
				<View style={{ width: 320, gap: space.x2 }}>
					<FieldLabel>Your skills</FieldLabel>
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
						{`Selected: ${Array.from(skills()).join(", ") || "None"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Validation">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Preferences</FieldLabel>
						{(["Email notifications", "SMS notifications", "Push notifications"] as const).map(
							(label, index) => (
								<Checkbox
									invalid={prefError()}
									selected={() => preferences().has(["email", "sms", "push"][index])}
									onToggle={() => {
										prefError.set(false);
										toggleSet(preferences, ["email", "sms", "push"][index])();
									}}
								>
									{label}
								</Checkbox>
							),
						)}
						<If when={prefError()}>
							<FieldErrorText>Please select at least one notification method.</FieldErrorText>
						</If>
					</View>
					<StyledButton
						label="Submit"
						onPress={() => prefError.set(preferences().size === 0)}
					/>
					<If when={!prefError() && preferences().size > 0}>
						<FieldDescription>{`Selected preferences: ${Array.from(preferences()).join(", ")}`}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Features and Add-ons Example">
				{/* 文档用 className 重排的 secondary checkbox：全宽白卡圆角 24、
				    20 圆控制钮落在右上角 (16,12)、选中卡底 accent/10。 */}
				<View style={{ width: 360, gap: space.x2 }}>
					<FieldLabel>Notification preferences</FieldLabel>
					<FieldDescription>Choose how you want to receive updates</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{(
							[
								{ icon: "mail", title: "Email Notifications", description: "Receive updates via email", s: emailOn },
								{ icon: "message-circle", title: "SMS Alerts", description: "Get instant SMS notifications", s: smsOn },
								{ icon: "bell", title: "Push Notifications", description: "Browser and mobile push alerts", s: pushOn },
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
			<DemoBlock title="With Custom Indicator">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>Features</FieldLabel>
					<FieldDescription>Select the features you want</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{(
							[
								["Email notifications", "Receive updates via email"],
								["Newsletter", "Get weekly newsletters"],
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
			<DemoBlock title="Custom Styles">
				{/* 文档的 success 色调（bg-success-soft / before:bg-success）——
				    Checkbox 的 tone prop。组内 gap 12。 */}
				<View style={{ gap: space.x3 }}>
					<FieldLabel>Notification channels</FieldLabel>
					<FieldDescription>Choose how we should reach you for account updates.</FieldDescription>
					<View style={{ gap: space.x3, marginTop: space.x2 }}>
						{(["Email", "SMS", "Push"] as const).map((label, index) => (
							<Checkbox
								tone="success"
								selected={() => channels().has(["email", "sms", "push"][index])}
								onToggle={toggleSet(channels, ["email", "sms", "push"][index])}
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
	icon: string;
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
			<Icon name={props.icon} size={20} color={T.accentSoftFg} />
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
	const horizontal = signal("pro");
	const primaryVariant = signal("option1");
	const secondaryVariant = signal("premium");
	const surfacePick = signal("premium");
	const disabledPick = signal("pro");
	const controlledPick = signal("pro");
	const uncontrolledPick = signal("pro");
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
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>Plan selection</FieldLabel>
					<FieldDescription>Choose the plan that suits you best</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("Basic Plan", "Includes 100 messages per month", () => basic() === "basic", () => basic.set("basic"))}
						{item("Premium Plan", "Includes 200 messages per month", () => basic() === "premium", () => basic.set("premium"))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Horizontal Orientation">
				<View style={{ gap: space.x4 }}>
					<FieldLabel>Subscription plan</FieldLabel>
					<View style={{ flexDirection: "row", gap: space.x6 }}>
						{(
							[
								["starter", "Starter", "For side projects"],
								["pro", "Pro", "Advanced reporting"],
								["teams", "Teams", "For growing companies"],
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
			<DemoBlock title="Variants">
				<View style={{ gap: space.x8 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Primary variant
						</Text>
						<View style={{ gap: space.x2 }}>
							{item("Option 1", "Standard styling with default background", () => primaryVariant() === "option1", () => primaryVariant.set("option1"))}
							{item("Option 2", "Another option with primary styling", () => primaryVariant() === "option2", () => primaryVariant.set("option2"))}
						</View>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Secondary variant
						</Text>
						<View style={{ gap: space.x2 }}>
							{item("Option 1", "Lower emphasis for use in surfaces", () => secondaryVariant() === "option1", () => secondaryVariant.set("option1"), true)}
							{item("Option 2", "Another option with secondary styling", () => secondaryVariant() === "option2", () => secondaryVariant.set("option2"), true)}
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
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
						<FieldLabel>Plan selection</FieldLabel>
						<FieldDescription>Choose the plan that suits you best</FieldDescription>
						<View style={{ gap: space.x2, marginTop: space.x2 }}>
							{item("Basic Plan", "Includes 100 messages per month", () => surfacePick() === "basic", () => surfacePick.set("basic"), true)}
							{item("Premium Plan", "Includes 200 messages per month", () => surfacePick() === "premium", () => surfacePick.set("premium"), true)}
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x2 }}>
					<FieldLabel disabled>Subscription plan</FieldLabel>
					<FieldDescription disabled>Plan changes are temporarily paused while we roll out updates.</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("Starter", "For side projects and small teams", () => disabledPick() === "starter", () => {}, true)}
						{item("Pro", "Advanced reporting and analytics", () => disabledPick() === "pro", () => {}, true)}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>Subscription plan</FieldLabel>
					{item("Starter", "For side projects and small teams", () => controlledPick() === "starter", () => controlledPick.set("starter"))}
					{item("Pro", "Advanced reporting and analytics", () => controlledPick() === "pro", () => controlledPick.set("pro"))}
					{item("Teams", "For growing companies", () => controlledPick() === "teams", () => controlledPick.set("teams"))}
				</View>
			</DemoBlock>
			<DemoBlock title="Uncontrolled">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>Subscription plan</FieldLabel>
					{item("Starter", "For side projects and small teams", () => uncontrolledPick() === "starter", () => uncontrolledPick.set("starter"))}
					{item("Pro", "Advanced reporting and analytics", () => uncontrolledPick() === "pro", () => uncontrolledPick.set("pro"))}
					{item("Teams", "For growing companies", () => uncontrolledPick() === "teams", () => uncontrolledPick.set("teams"))}
					<Text style={{ fontSize: text.sm.size, color: T.muted, marginTop: space.x2 }}>
						{`You selected: ${uncontrolledPick()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Validation">
				<View style={{ gap: space.x2 }}>
					<FieldLabel required={validationMsg() === ""}>Subscription plan</FieldLabel>
					{item("Starter", "For side projects and small teams", () => validationPick() === "starter", () => validationPick.set("starter"))}
					{item("Pro", "Advanced reporting and analytics", () => validationPick() === "pro", () => validationPick.set("pro"))}
					{item("Teams", "For growing companies", () => validationPick() === "teams", () => validationPick.set("teams"))}
					<If when={validationMsg() !== ""}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>{validationMsg()}</Text>
					</If>
					<StyledButton
						size="sm"
						label="Submit"
						onPress={() =>
							validationMsg.set(
								validationPick() ? `Your chosen plan is: ${validationPick()}` : "",
							)
						}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Delivery & Payment">
				<View style={{ gap: space.x6 }}>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Delivery method</FieldLabel>
						{(
							[
								["standard", "Standard", "4-10 business days", "$5.00"],
								["express", "Express", "2-5 business days", "$16.00"],
								["super-fast", "Super Fast", "1 business day", "$25.00"],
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
						<FieldLabel>Payment method</FieldLabel>
						{(
							[
								["mastercard", "**** 8304", "Exp. on 01/2026"],
								["visa", "**** 0123", "Exp. on 01/2026"],
								["paypal", "PayPal", "Pay with PayPal"],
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
			<DemoBlock title="Custom Indicator">
				<View style={{ gap: space.x2 }}>
					<FieldLabel>Plan selection</FieldLabel>
					<FieldDescription>Choose the plan that suits you best</FieldDescription>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						{item("Basic Plan", "Includes 100 messages per month", () => customPick() === "basic", () => customPick.set("basic"))}
						{item("Premium Plan", "Includes 200 messages per month", () => customPick() === "premium", () => customPick.set("premium"))}
					</View>
					<View style={{ gap: space.x2, marginTop: space.x2 }}>
						<Radio
							indicatorCheck
							selected={() => customPick() === "basic-check"}
							onSelect={() => customPick.set("basic-check")}
						>
							Basic Plan (✓)
						</Radio>
						<Radio
							indicatorCheck
							selected={() => customPick() === "premium-check"}
							onSelect={() => customPick.set("premium-check")}
						>
							Premium Plan (✓)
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
	/** 显示清空钮（有选中值时可见，无值时占位隐藏——HeroUI 同款 opacity 0）。 */
	clearable?: boolean;
	onClear?: () => void;
	/** 受控开合（Controlled Open State）；不传自持。 */
	open?: () => boolean;
	onOpenChange?: (open: boolean) => void;
	/** 自定义指示图标（Custom Indicator）；默认 chevron-down 16。 */
	indicator?: string;
	indicatorSize?: number;
}) {
	const ownOpen = signal(false);
	const anchorNode = signal<YNode | null>(null);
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
					<Icon name="check" size={10} color={T.foreground} weight={3} />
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
							{props.placeholder ?? "Select an item"}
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
							<Icon name="x" size={14} color={T.muted} />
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
						else={<Icon name={indicatorName} size={indicatorSize} color={T.muted} />}
					>
						<Icon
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
	{ id: "florida", label: "Florida" },
	{ id: "delaware", label: "Delaware" },
	{ id: "california", label: "California" },
	{ id: "texas", label: "Texas" },
	{ id: "new-york", label: "New York" },
	{ id: "washington", label: "Washington" },
];

const SELECT_CONTROLLED_STATES: SelectItem[] = [
	{ id: "california", label: "California" },
	{ id: "texas", label: "Texas" },
	{ id: "florida", label: "Florida" },
	{ id: "new-york", label: "New York" },
	{ id: "illinois", label: "Illinois" },
	{ id: "pennsylvania", label: "Pennsylvania" },
];

const SELECT_ANIMALS: SelectItem[] = [
	{ id: "dog", label: "Dog" },
	{ id: "cat", label: "Cat", disabled: true },
	{ id: "bird", label: "Bird" },
	{ id: "kangaroo", label: "Kangaroo", disabled: true },
	{ id: "elephant", label: "Elephant" },
	{ id: "tiger", label: "Tiger" },
];

const SELECT_COUNTRIES_MULTI: SelectItem[] = [
	{ id: "argentina", label: "Argentina" },
	{ id: "venezuela", label: "Venezuela" },
	{ id: "japan", label: "Japan" },
	{ id: "france", label: "France" },
	{ id: "italy", label: "Italy" },
	{ id: "spain", label: "Spain" },
	{ id: "thailand", label: "Thailand" },
	{ id: "new-zealand", label: "New Zealand" },
	{ id: "iceland", label: "Iceland" },
];

const SELECT_COUNTRIES_DISABLED: SelectItem[] = [
	{ id: "argentina", label: "Argentina" },
	{ id: "venezuela", label: "Venezuela" },
	{ id: "japan", label: "Japan" },
	{ id: "france", label: "France" },
	{ id: "italy", label: "Italy" },
	{ id: "spain", label: "Spain" },
];

const SELECT_COUNTRY_SECTIONS: SelectSection[] = [
	{
		kind: "section",
		header: "North America",
		items: [
			{ id: "usa", label: "United States" },
			{ id: "canada", label: "Canada" },
			{ id: "mexico", label: "Mexico" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "Europe",
		items: [
			{ id: "uk", label: "United Kingdom" },
			{ id: "france", label: "France" },
			{ id: "germany", label: "Germany" },
			{ id: "spain", label: "Spain" },
			{ id: "italy", label: "Italy" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "Asia",
		items: [
			{ id: "japan", label: "Japan" },
			{ id: "china", label: "China" },
			{ id: "india", label: "India" },
			{ id: "south-korea", label: "South Korea" },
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
			<DemoBlock title="Usage">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={basic.selected}
						onToggle={basic.toggle}
						placeholder="Select one"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Primary variant</FieldLabel>
						<Select
							sections={selectFlat([
								{ id: "option1", label: "Option 1" },
								{ id: "option2", label: "Option 2" },
							])}
							selected={primaryVariant.selected}
							onToggle={primaryVariant.toggle}
							placeholder="Select one"
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Secondary variant</FieldLabel>
						<Select
							secondary
							sections={selectFlat([
								{ id: "option1", label: "Option 1" },
								{ id: "option2", label: "Option 2" },
							])}
							selected={secondaryVariant.selected}
							onToggle={secondaryVariant.toggle}
							placeholder="Select one"
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 400, gap: space.x1 }}>
					<FieldLabel>Favorite Animal</FieldLabel>
					<Select
						stretch
						panelWidth={400}
						sections={selectFlat([
							{ id: "cat", label: "Cat" },
							{ id: "dog", label: "Dog" },
							{ id: "bird", label: "Bird" },
						])}
						selected={animal.selected}
						onToggle={animal.toggle}
						placeholder="Select one"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={basic.selected}
						onToggle={basic.toggle}
						placeholder="Select one"
					/>
					<FieldDescription>Select your state of residence</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State</FieldLabel>
						<Select
							disabled
							sections={selectFlat(SELECT_STATES)}
							selected={disabledSingle.selected}
							onToggle={disabledSingle.toggle}
							placeholder="Select one"
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Countries to Visit</FieldLabel>
						<Select
							disabled
							multiple
							sections={selectFlat(SELECT_COUNTRIES_DISABLED)}
							selected={disabledMulti.selected}
							onToggle={disabledMulti.toggle}
							placeholder="Select countries"
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Disabled Options">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Animal</FieldLabel>
					<Select
						sections={selectFlat(SELECT_ANIMALS)}
						selected={animal.selected}
						onToggle={animal.toggle}
						placeholder="Select an animal"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Multiple Select">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Countries to Visit</FieldLabel>
					<Select
						multiple
						sections={selectFlat(SELECT_COUNTRIES_MULTI)}
						selected={multi.selected}
						onToggle={multi.toggle}
						placeholder="Select countries"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="With Sections">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Country</FieldLabel>
					<Select
						sections={SELECT_COUNTRY_SECTIONS}
						selected={country.selected}
						onToggle={country.toggle}
						placeholder="Select a country"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x2 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State (controlled)</FieldLabel>
						<Select
							sections={selectFlat(SELECT_CONTROLLED_STATES)}
							selected={controlled.selected}
							onToggle={controlled.toggle}
							placeholder="Select a state"
						/>
					</View>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Selected: ${[...controlled.selected()].length > 0 ? SELECT_CONTROLLED_STATES.find((item) => controlled.selected().has(item.id))?.label : "None"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled Open State">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State</FieldLabel>
						<Select
							sections={selectFlat(SELECT_STATES)}
							selected={basic.selected}
							onToggle={basic.toggle}
							placeholder="Select one"
							open={() => openState()}
							onOpenChange={(next) => openState.set(next)}
						/>
					</View>
					<StyledButton
						label={openState() ? "Close Select" : "Open Select"}
						onPress={() => openState.update((v) => !v)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Select is ${openState() ? "open" : "closed"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="With Clear Button">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={clearable.selected}
						onToggle={clearable.toggle}
						onClear={clearable.clear}
						clearable
						placeholder="Select one"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Indicator">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Select
						sections={selectFlat(SELECT_STATES)}
						selected={customIndicator.selected}
						onToggle={customIndicator.toggle}
						placeholder="Select one"
						indicator="chevrons-up-down"
						indicatorSize={12}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="On Surface">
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
					<FieldLabel>State</FieldLabel>
					<Select
						secondary
						stretch
						panelWidth={272}
						sections={selectFlat(SELECT_STATES)}
							selected={surfaceState.selected}
							onToggle={surfaceState.toggle}
							placeholder="Select one"
						/>
					</View>
					<View style={{ gap: space.x1 }}>
					<FieldLabel>Country</FieldLabel>
					<Select
						secondary
						stretch
						panelWidth={272}
						sections={selectFlat(SELECT_COUNTRY_SECTIONS.flatMap((s) => (s.kind === "section" ? s.items : [])))}
							selected={surfaceCountry.selected}
							onToggle={surfaceCountry.toggle}
							placeholder="Select a country"
						/>
					</View>
					<StyledButton label="Submit" />
				</View>
			</DemoBlock>
		</View>
	);
}

/** Switch：轨 40×20 圆角 10、未选 default 底 / 选中 accent、白滑块 22×16。 */
/** Switch 三档尺寸（switch.css 桌面档）：轨 32×16 / 40×20 / 48×24，
 *  拇指 19×14 / 22×16 / 26×20。 */
const SWITCH_SIZE = {
	sm: { track: [32, 16] as const, radius: 8, thumb: [19, 14] as const, thumbRadius: 7, icon: 10 },
	md: { track: [40, 20] as const, radius: 10, thumb: [22, 16] as const, thumbRadius: 8, icon: 12 },
	lg: { track: [48, 24] as const, radius: 12, thumb: [26, 20] as const, thumbRadius: 10, icon: 12 },
};

/** 开关（对照 HeroUI v3 switch.css）：轨底 accent / default、白拇指 +
 *  field 影；size 三档、标签可在轨道前后（labelBefore）、拇指内可放开/关
 *  图标（With Icons）、选中轨道底色可覆盖（彩色档）。 */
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
}) {
	const dims = SWITCH_SIZE[props.size ?? "md"];
	const track = (on: boolean) => (
		<Button
			onPress={props.disabled ? () => {} : () => props.onChange(!on)}
			accessibilityLabel={props.label ?? "switch"}
			style={{
				flexDirection: "row",
				alignItems: "center",
				justifyContent: on ? "flex-end" : "flex-start",
				width: dims.track[0],
				height: dims.track[1],
				borderRadius: dims.radius,
				paddingHorizontal: 2,
				backgroundColor: on ? props.selectedBg ?? T.accent : T.defaultBg,
			}}
			hoverStyle={{
				backgroundColor: on
					? props.selectedBg ??
						(props.iconOn !== undefined && props.iconOff !== undefined ? T.defaultBg : T.accentHover)
					: "rgba(235,235,236,0.8)",
			}}
		>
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
				}}
			>
				<If when={props.iconOn !== undefined && props.iconOff !== undefined}>
					<If
						when={on}
						else={
							<View style={{ opacity: 0.7 }}>
								<Icon name={props.iconOff ?? ""} size={dims.icon} color="#18181b" />
							</View>
						}
					>
						<Icon name={props.iconOn ?? ""} size={dims.icon} color="#18181b" />
					</If>
				</If>
			</View>
		</Button>
	);
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x3,
				alignSelf: "flex-start",
				opacity: props.disabled ? 0.5 : 1,
			}}
		>
			<If when={!!props.label && props.labelBefore === true}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.label ?? ""}
				</Text>
			</If>
			<If when={props.checked()} else={track(false)}>
				{track(true)}
			</If>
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
			<DemoBlock title="Basic">
				<Switch checked={() => iconSwitches[1].s()} onChange={(next) => iconSwitches[1].s.set(next)} />
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", gap: space.x6 }}>
					{(["sm", "md", "lg"] as const).map((size, index) => (
						<Switch
							size={size}
							label={size === "sm" ? "Small" : size === "lg" ? "Large" : "Medium"}
							checked={() => sizes[index]()}
							onChange={(next) => sizes[index].set(next)}
						/>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="With Icons">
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
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x3 }}>
					<Switch disabled checked={() => true} onChange={() => {}} />
					<Switch disabled checked={() => false} onChange={() => {}} />
				</View>
			</DemoBlock>
			<DemoBlock title="Without Label">
				<View style={{ flexDirection: "row", gap: space.x3 }}>
					<Switch checked={() => notif()} onChange={(next) => notif.set(next)} />
					<Switch checked={() => marketing()} onChange={(next) => marketing.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<Switch
						label="Airplane mode"
						checked={() => airplane()}
						onChange={(next) => airplane.set(next)}
					/>
					<View style={{ paddingLeft: 52 }}>
						<FieldDescription>Disable all wireless connections.</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Default Selected">
				<Switch
					label="Enable notifications"
					checked={() => defaultSelected()}
					onChange={(next) => defaultSelected.set(next)}
				/>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x3 }}>
					<Switch
						label="Wi-Fi"
						checked={() => controlled()}
						onChange={(next) => controlled.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Status: ${controlled() ? "Enabled" : "Disabled"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Label Position">
				<View style={{ gap: space.x4 }}>
					<Switch
						label="Label after"
						checked={() => position()}
						onChange={(next) => position.set(next)}
					/>
					<Switch
						label="Label before"
						labelBefore
						checked={() => wifi()}
						onChange={(next) => wifi.set(next)}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Group">
				<View style={{ gap: space.x3 }}>
					<Switch label="Allow Notifications" checked={() => social()} onChange={(next) => social.set(next)} />
					<Switch label="Marketing emails" checked={() => bluetooth()} onChange={(next) => bluetooth.set(next)} />
					<Switch label="Social media updates" checked={() => renderProps()} onChange={(next) => renderProps.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="Group Horizontal">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<Switch label="Notifications" checked={() => notif()} onChange={(next) => notif.set(next)} />
					<Switch label="Marketing" checked={() => marketing()} onChange={(next) => marketing.set(next)} />
					<Switch label="Social" checked={() => social()} onChange={(next) => social.set(next)} />
				</View>
			</DemoBlock>
			<DemoBlock title="Form Integration">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x3 }}>
						<Switch label="Enable notifications" checked={() => notif()} onChange={(next) => notif.set(next)} />
						<Switch
							label="Subscribe to newsletter"
							checked={() => marketing()}
							onChange={(next) => marketing.set(next)}
						/>
						<Switch label="Receive updates" checked={() => social()} onChange={(next) => social.set(next)} />
					</View>
					<StyledButton
						size="sm"
						label="Submit"
						onPress={() =>
							submitted.set(
								[
									{ name: "notifications", on: notif() },
									{ name: "newsletter", on: marketing() },
									{ name: "updates", on: social() },
								]
									.filter((item) => item.on)
									.map((item) => item.name),
							)
						}
					/>
					<If when={submitted().length > 0}>
						<FieldDescription>{`Submitted: ${submitted().join(", ")}`}</FieldDescription>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Render Props">
				<View style={{ gap: space.x3 }}>
					<Switch
						label={renderProps() ? "Do not disturb" : "Notifications"}
						checked={() => renderProps()}
						onChange={(next) => renderProps.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{renderProps() ? "You will not be disturbed." : "You will receive notifications."}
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
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Airplane mode</FieldLabel>
					<Switch checked={() => on()} onChange={(next) => on.set(next)} />
					<FieldDescription>Disable all wireless connections.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="With Switch (disabled)">
				<View style={{ gap: space.x1 }}>
					<FieldLabel disabled>Airplane mode</FieldLabel>
					<Switch disabled checked={() => true} onChange={() => {}} />
					<FieldDescription disabled>Disable all wireless connections.</FieldDescription>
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
			<DemoBlock title="Basic">
				<FieldLabel>Full name</FieldLabel>
			</DemoBlock>
			<DemoBlock title="Required">
				<FieldLabel required>Full name</FieldLabel>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<FieldLabel disabled>Full name</FieldLabel>
			</DemoBlock>
			<DemoBlock title="Invalid">
				<FieldLabel invalid>Full name</FieldLabel>
			</DemoBlock>
		</View>
	);
}

function DescriptionDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<FieldDescription>Enter your first and last name.</FieldDescription>
			</DemoBlock>
			<DemoBlock title="With TextField">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel>Full name</FieldLabel>
					<Input placeholder="Enter your name" />
					<FieldDescription>Enter your first and last name.</FieldDescription>
				</View>
			</DemoBlock>
		</View>
	);
}

function FieldErrorDemo() {
	const show = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>Email</FieldLabel>
					<Input placeholder="Enter your email" invalid />
					<If
						when={show()}
						else={
							<Button
								onPress={() => show.set(true)}
								accessibilityLabel="Show error"
								style={{ alignSelf: "flex-start", paddingVertical: space.x1 }}
								hoverStyle={{}}
							>
								<Text style={{ fontSize: text.xs.size, color: T.accent }}>Show error</Text>
							</Button>
						}
					>
						<FieldErrorText>Please enter a valid email address</FieldErrorText>
					</If>
				</View>
			</DemoBlock>
		</View>
	);
}

function ErrorMessageDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<FieldErrorText>This username is already taken</FieldErrorText>
			</DemoBlock>
			<DemoBlock title="With TextField">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>Username</FieldLabel>
					<Input invalid />
					<FieldErrorText>This username is already taken</FieldErrorText>
				</View>
			</DemoBlock>
		</View>
	);
}

function FieldsetDemo() {
	const [a, b] = [signal(true), signal(false)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x6, width: 320 }}>
					<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
						Contact information
					</Text>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Email</FieldLabel>
						<Input placeholder="Enter your email" />
					</View>
					<View style={{ gap: space.x2 }}>
						<FieldLabel>Notification preferences</FieldLabel>
						<Checkbox selected={() => a()} onToggle={() => a.update((v) => !v)}>
							Email notifications
						</Checkbox>
						<Checkbox selected={() => b()} onToggle={() => b.update((v) => !v)}>
							Push notifications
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
			<DemoBlock title="Basic">
				<View style={{ gap: space.x5, width: 320 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel required>Name</FieldLabel>
						<Input
							placeholder="Enter your name"
							value={() => name()}
							onChange={(next) => name.set(next)}
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel required>Email</FieldLabel>
						<Input
							placeholder="Enter your email"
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
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.accentFg }}>Submit</Text>
					</Button>
					<If when={!!submitted()}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							{`Submitted: ${submitted()}`}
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
	SearchField,
	CheckboxGroupDemo,
	ControlFieldDemo,
	DescriptionDemo,
	ErrorMessageDemo,
	FieldErrorDemo,
	FieldsetDemo,
	FormDemo,
	InputDemo,
	InputGroupDemo,
	InputOTPDemo,
	LabelDemo,
	NumberFieldDemo,
	RadioGroupDemo,
	SearchFieldDemo,
	SelectDemo,
	SwitchDemo,
	TextAreaDemo,
	TextFieldDemo,
};
