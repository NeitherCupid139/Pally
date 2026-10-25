// 套件 · 表单族 —— Input / TextField / TextArea / SearchField / NumberField /
// InputGroup / InputOTP / Label / Description / FieldError / ErrorMessage /
// Fieldset / Form / Checkbox(-Group) / RadioGroup / Select / Switch / ControlField。
//
// 视觉规格（桌面档）：字段框 h 36、圆角 12、白底 + field 影、px 12、字号 14；
// hover #fafafa；focus = 2px accent 外圈（boxShadow 近似 ring）；secondary 档
// bg default 无影。Checkbox 16×16 圆角 6、选中 accent 底白勾；Radio 16 圆、
// 选中 accent + 白点；Switch 轨 40×20、滑块 22×16；Select 浮层为自绘。

import { Input as NshInput, Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, T, TShadow } from "./kit";

const FIELD_FOCUS_RING = `0 0 0 2px ${T.accent}`;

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
	const value = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Input placeholder="Enter text" width={288} />
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x3 }}>
					<Input
						placeholder="Type something…"
						width={288}
						value={() => value()}
						onChange={(next) => value.set(next)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>{`Value: ${value()}`}</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Secondary Variant">
				<Input placeholder="Secondary input" secondary width={288} />
			</DemoBlock>
			<DemoBlock title="Disabled">
				<Input placeholder="Disabled input" disabled width={288} />
			</DemoBlock>
			<DemoBlock title="Full Width">
				<Input placeholder="Full width input" />
			</DemoBlock>
		</View>
	);
}

function TextFieldDemo() {
	const value = signal("");
	return (
		<View style={{ gap: space.x5 }}>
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
			<DemoBlock title="Invalid">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel invalid>Email</FieldLabel>
					<Input placeholder="Enter your email" invalid />
					<FieldErrorText>Please enter a valid email address</FieldErrorText>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x1, width: 288 }}>
					<FieldLabel disabled>Email</FieldLabel>
					<Input placeholder="Enter your email" disabled />
					<FieldDescription disabled>Enter your email address.</FieldDescription>
				</View>
			</DemoBlock>
		</View>
	);
}

function TextAreaDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1, width: 320 }}>
					<FieldLabel>Description</FieldLabel>
					{/* nsh 无多行输入：72 高的输入近似 textarea 形态（单行输入） */}
					<Input placeholder="Enter your description" multiline />
					<FieldDescription>Enter a short description.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Secondary Variant">
				<Input placeholder="Secondary textarea" secondary multiline width={320} />
			</DemoBlock>
		</View>
	);
}

function SearchFieldDemo() {
	const value = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<SearchField width={288} />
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
		</View>
	);
}

/** SearchField：白底字段框 + 放大镜起端 + 有值时的清除钮。 */
function SearchField(props: {
	value?: () => string;
	onChange?: (next: string) => void;
	placeholder?: string;
	width?: number;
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
				backgroundColor: T.surface,
				boxShadow: TShadow.field,
			}}
		>
			<Icon name="search" size={16} color={T.muted} />
			<NshInput
				value={props.value?.() ?? ""}
				onChange={(next) => props.onChange?.(next)}
				placeholder={props.placeholder ?? "Search…"}
				style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}
			/>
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
	const value = signal(0);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<NumberField value={() => value()} onChange={(n) => value.set(n)} width={160} />
			</DemoBlock>
			<DemoBlock title="With Label">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Amount</FieldLabel>
					<NumberField value={() => value()} onChange={(n) => value.set(n)} width={200} />
					<FieldDescription>Use the stepper buttons or type a number.</FieldDescription>
				</View>
			</DemoBlock>
		</View>
	);
}

/** NumberField：字段框 + 起末两端 −/+ 步进钮。 */
function NumberField(props: { value: () => number; onChange: (n: number) => void; width?: number }) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				height: 36,
				width: props.width,
				borderRadius: 12,
				backgroundColor: T.surface,
				boxShadow: TShadow.field,
			}}
		>
			<Button
				onPress={() => props.onChange(props.value() - 1)}
				accessibilityLabel="Decrease"
				style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", borderTopLeftRadius: 12, borderBottomLeftRadius: 12 }}
				hoverStyle={{ backgroundColor: "#fafafa" }}
			>
				<Icon name="minus" size={16} color={T.muted} />
			</Button>
			<NshInput
				value={String(props.value())}
				onChange={(next) => {
					const parsed = Number(next);
					if (!Number.isNaN(parsed)) props.onChange(parsed);
				}}
				style={{ flex: 1, textAlign: "center", fontSize: text.sm.size, color: T.foreground }}
			/>
			<Button
				onPress={() => props.onChange(props.value() + 1)}
				accessibilityLabel="Increase"
				style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", borderTopRightRadius: 12, borderBottomRightRadius: 12 }}
				hoverStyle={{ backgroundColor: "#fafafa" }}
			>
				<Icon name="plus" size={16} color={T.muted} />
			</Button>
		</View>
	);
}

// ---------------------------------------------------------------------------
// InputGroup / InputOTP
// ---------------------------------------------------------------------------

function InputGroupDemo() {
	const email = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<InputGroup
					start={<Icon name="mail" size={16} color={T.muted} />}
					placeholder="Enter your email"
					width={320}
				/>
			</DemoBlock>
			<DemoBlock title="With End Addon">
				<InputGroup
					placeholder="Enter your email"
					end={<Text style={{ fontSize: text.sm.size, color: T.muted }}>@pally.dev</Text>}
					width={320}
				/>
			</DemoBlock>
			<DemoBlock title="With Start and End Addons">
				<InputGroup
					start={<Icon name="user" size={16} color={T.muted} />}
					end={<Icon name="check" size={16} color={T.success} />}
					placeholder="Username"
					width={320}
					value={() => email()}
					onChange={(next) => email.set(next)}
				/>
			</DemoBlock>
		</View>
	);
}

/** InputGroup：字段框 + 起末 addon。 */
function InputGroup(props: {
	start?: JSX.Element;
	end?: JSX.Element;
	placeholder?: string;
	width?: number;
	value?: () => string;
	onChange?: (next: string) => void;
}) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				height: 36,
				width: props.width,
				borderRadius: 12,
				backgroundColor: T.surface,
				boxShadow: TShadow.field,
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

function InputOTPDemo() {
	const value = signal("42");
	const chars = () => value().slice(0, 6).split("");
	const cell = (index: number) => (
		<View
			style={{
				width: 38,
				height: 40,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 12,
				backgroundColor: T.surface,
				boxShadow: TShadow.field,
			}}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
				{chars()[index] ?? ""}
			</Text>
		</View>
	);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2 }}>
					<View style={{ flexDirection: "row", gap: space.x2 }}>
						{[0, 1, 2, 3, 4, 5].map((index) => cell(index))}
					</View>
					<Input
						placeholder="Type to fill the cells (max 6)"
						width={288}
						value={() => value()}
						onChange={(next) => value.set(next.replace(/[^0-9]/g, "").slice(0, 6))}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Separator">
				<View style={{ flexDirection: "row", gap: space.x2, alignItems: "center" }}>
					{[0, 1, 2].map((index) => (
						<View
							style={{
								width: 38,
								height: 40,
								alignItems: "center",
								justifyContent: "center",
								borderRadius: 12,
								backgroundColor: T.surface,
								boxShadow: TShadow.field,
							}}
						>
							<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
								{["4", "2", ""][index]}
							</Text>
						</View>
					))}
					<View style={{ width: 8, height: 2, backgroundColor: T.muted }} />
					{[3, 4, 5].map((index) => (
						<View
							style={{
								width: 38,
								height: 40,
								alignItems: "center",
								justifyContent: "center",
								borderRadius: 12,
								backgroundColor: T.surface,
								boxShadow: TShadow.field,
							}}
						/>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Checkbox / Radio / Select / Switch
// ---------------------------------------------------------------------------

/** 复选框控件：16×16、圆角 6、选中 accent 底白勾、半选白杠。 */
function Checkbox(props: {
	selected?: () => boolean;
	indeterminate?: boolean;
	onToggle?: () => void;
	disabled?: boolean;
	invalid?: boolean;
	children?: string;
}) {
	const control = (on: boolean) => (
		<View
			style={{
				width: 16,
				height: 16,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 6,
				backgroundColor: on ? (props.invalid ? T.danger : T.accent) : T.surface,
				boxShadow: on ? undefined : TShadow.field,
			}}
		>
			<If when={on && !props.indeterminate}>
				<Icon name="check" size={10} color={T.accentFg} weight={3} />
			</If>
			<If when={on && props.indeterminate}>
				<View style={{ width: 10, height: 2, backgroundColor: T.accentFg, borderRadius: 1 }} />
			</If>
		</View>
	);
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onToggle}
			accessibilityLabel="checkbox"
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

function CheckboxDemo() {
	const checked = signal(false);
	const snack = signal(true);
	const [a, b, c] = [signal(true), signal(false), signal(true)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Checkbox selected={() => checked()} onToggle={() => checked.update((v) => !v)}>
					Accept terms and conditions
				</Checkbox>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<Checkbox selected={() => snack()} onToggle={() => snack.update((v) => !v)}>
						Send me snacks
					</Checkbox>
					<View style={{ paddingLeft: 28 }}>
						<FieldDescription>Get notified when someone replies to your comment.</FieldDescription>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Indeterminate">
				<View style={{ gap: space.x2 }}>
					<Checkbox indeterminate selected={() => true}>
						Parent checkbox
					</Checkbox>
					<View style={{ paddingLeft: 28, gap: space.x2 }}>
						{[
							{ label: "Child 1", s: a },
							{ label: "Child 2", s: b },
							{ label: "Child 3", s: c },
						].map((child) => (
							<Checkbox selected={() => child.s()} onToggle={() => child.s.update((v) => !v)}>
								{child.label}
							</Checkbox>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Invalid">
				<Checkbox invalid selected={() => true}>
					Accept terms and conditions
				</Checkbox>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x2 }}>
					<Checkbox disabled>Accept terms and conditions</Checkbox>
					<Checkbox disabled selected={() => true}>
						Accept terms and conditions
					</Checkbox>
				</View>
			</DemoBlock>
		</View>
	);
}

function CheckboxGroupDemo() {
	const [a, b, c] = [signal(true), signal(false), signal(true)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2 }}>
					<FieldLabel required>Notifications</FieldLabel>
					{[
						{ label: "Email notifications", s: a },
						{ label: "Push notifications", s: b },
						{ label: "SMS notifications", s: c },
					].map((item) => (
						<Checkbox selected={() => item.s()} onToggle={() => item.s.update((v) => !v)}>
							{item.label}
						</Checkbox>
					))}
					<FieldDescription>Choose how you want to be notified.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x2 }}>
					<FieldLabel disabled>Notifications</FieldLabel>
					<Checkbox disabled>Email notifications</Checkbox>
					<Checkbox disabled selected={() => true}>
						Push notifications
					</Checkbox>
				</View>
			</DemoBlock>
		</View>
	);
}

/** 单选控件：16 圆、选中 accent 底 + 白点 6。 */
function Radio(props: { selected?: () => boolean; onSelect?: () => void; disabled?: boolean; children?: string }) {
	const control = (on: boolean) => (
		<View
			style={{
				width: 16,
				height: 16,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 8,
				backgroundColor: on ? T.accent : T.surface,
				boxShadow: on ? undefined : TShadow.field,
			}}
		>
			<If when={on}>
				<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: T.accentFg }} />
			</If>
		</View>
	);
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onSelect}
			accessibilityLabel="radio"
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
	const picked = signal("notifications");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2 }}>
					<FieldLabel required>Preferred contact method</FieldLabel>
					{[
						{ id: "email", label: "Email" },
						{ id: "phone", label: "Phone" },
						{ id: "sms", label: "SMS" },
					].map((item) => (
						<Radio selected={() => picked() === item.id} onSelect={() => picked.set(item.id)}>
							{item.label}
						</Radio>
					))}
					<FieldDescription>We'll only use this to contact you about your account.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x2 }}>
					<FieldLabel disabled>Preferred contact method</FieldLabel>
					<Radio disabled selected={() => true}>
						Email
					</Radio>
					<Radio disabled>Phone</Radio>
				</View>
			</DemoBlock>
		</View>
	);
}

/** Select：字段框触发器 + 自绘浮层（白卡、条目 hover 灰、选中打勾）。 */
function Select(props: {
	items: string[];
	selected: () => string;
	onSelect: (item: string) => void;
	placeholder?: string;
	width?: number;
}) {
	const open = signal(false);
	return (
		<View style={{ position: "relative", alignSelf: "flex-start" }}>
			<Button
				onPress={() => open.update((v) => !v)}
				accessibilityLabel="Select"
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					height: 36,
					width: props.width ?? 240,
					paddingHorizontal: space.x3,
					borderRadius: 12,
					backgroundColor: T.surface,
					boxShadow: TShadow.field,
				}}
				hoverStyle={{ backgroundColor: "#fafafa" }}
			>
				<Text
					style={{
						flex: 1,
						fontSize: text.sm.size,
						color: props.selected() ? T.foreground : T.muted,
					}}
				>
					{props.selected() || props.placeholder || "Select an item"}
				</Text>
				<Icon
					name="chevron-down"
					size={16}
					color={T.muted}
					style={open() ? { transform: [{ rotate: "180deg" }] } : undefined}
				/>
			</Button>
			<If when={open()}>
				<View
					style={{
						position: "absolute",
						top: 42,
						left: 0,
						right: 0,
						borderRadius: 12,
						backgroundColor: T.surface,
						boxShadow: TShadow.overlay,
						padding: space.x1,
						zIndex: 10,
					}}
				>
					{props.items.map((item) => (
						<Button
							onPress={() => {
								props.onSelect(item);
								open.set(false);
							}}
							accessibilityLabel={item}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x2,
								paddingHorizontal: space.x3,
								paddingVertical: space.x2,
								borderRadius: 8,
							}}
							hoverStyle={{ backgroundColor: T.defaultBg }}
						>
							<Text
								style={{
									flex: 1,
									fontSize: text.sm.size,
									color: props.selected() === item ? T.accentSoftFg : T.foreground,
								}}
							>
								{item}
							</Text>
							<If when={props.selected() === item}>
								<Icon name="check" size={16} color={T.accent} />
							</If>
						</Button>
					))}
				</View>
			</If>
		</View>
	);
}

function SelectDemo() {
	const picked = signal("Apple");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Favorite fruit</FieldLabel>
					<Select
						items={["Apple", "Banana", "Cherry", "Mango"]}
						selected={() => picked()}
						onSelect={(item) => picked.set(item)}
						placeholder="Select a fruit"
					/>
					<FieldDescription>Select your favorite fruit.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Favorite fruit</FieldLabel>
					<Select
						items={["Apple", "Banana", "Cherry"]}
						selected={() => picked()}
						onSelect={(item) => picked.set(item)}
					/>
					<FieldDescription>{`Selected: ${picked()}`}</FieldDescription>
				</View>
			</DemoBlock>
		</View>
	);
}

/** Switch：轨 40×20 圆角 10、未选 default 底 / 选中 accent、白滑块 22×16。 */
function Switch(props: { checked: () => boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
	const button = (on: boolean) => (
		<Button
			onPress={props.disabled ? () => {} : () => props.onChange(!on)}
			accessibilityLabel="switch"
			style={{
				width: 40,
				height: 20,
				borderRadius: 10,
				justifyContent: on ? "flex-end" : "flex-start",
				alignItems: "center",
				paddingHorizontal: 2,
				backgroundColor: on ? T.accent : T.defaultBg,
				opacity: props.disabled ? 0.5 : 1,
			}}
			hoverStyle={{ backgroundColor: on ? T.accentHover : "rgba(235,235,236,0.8)" }}
		>
			<View style={{ width: 22, height: 16, borderRadius: 8, backgroundColor: T.accentFg }} />
		</Button>
	);
	return (
		<If when={props.checked()} else={button(false)}>
			{button(true)}
		</If>
	);
}

function SwitchDemo() {
	const [a, b, c] = [signal(true), signal(false), signal(true)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Switch checked={() => a()} onChange={(next) => a.set(next)} />
			</DemoBlock>
			<DemoBlock title="With Label">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Notifications</FieldLabel>
					<Switch checked={() => b()} onChange={(next) => b.set(next)} />
					<FieldDescription>Get updates about your activity.</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x2 }}>
					<Switch disabled checked={() => true} onChange={() => {}} />
					<Switch disabled checked={() => false} onChange={() => {}} />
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
	CheckboxDemo,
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
