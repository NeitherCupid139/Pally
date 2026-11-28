// 画廊里的 LoginCard 活示例（自带模拟登录态切换，开箱可看跑马灯动效与胶囊按钮反馈）。

import { View, signal } from "nsh";
import { LoginCard, type LoginCardProvider } from "../../../shared/components/src/kit/kit-login-card";

const DEMO_PROVIDERS: LoginCardProvider[] = [
	{ id: "github", label: "使用 GitHub 登录", activeLabel: "GitHub · 已登录", tone: "dark" },
	{ id: "google", label: "使用 Google 登录", activeLabel: "Google · 已登录", tone: "light" },
	{ id: "microsoft", label: "使用 Microsoft 登录", activeLabel: "Microsoft · 已登录", tone: "light" },
];

export function LoginCardDemo() {
	const activeProvider = signal<string | null>(null);
	const email = signal<string | null>(null);

	return (
		<LoginCard
			testID="login-card"
			// 按卡片网格的 6×8（单元格 75pt）= 450×600 展示，与网格测试卡对照。
			maxWidth={450}
			height={600}
			providers={DEMO_PROVIDERS}
			activeProviderId={() => activeProvider()}
			signedInEmail={() => email()}
			onSelectProvider={(id) => {
				activeProvider.set(id);
				email.set(`${id}@pally.local`);
			}}
			onSignOut={() => {
				activeProvider.set(null);
				email.set(null);
			}}
			onContinue={() => {}}
		/>
	);
}
