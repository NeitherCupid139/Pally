module: apps/cli/slackuser/
level: L2
parent: ../../AGENTS.md
members:
  auth.go: Slack PKCE 授权、回环回调与令牌轮换，导出 OAuthConfig、Credentials、Flow
  slackuser.go: 用户凭据的钥匙串存取与 Web API 读写，导出 Client、Channel、Message、Identity
protocol: 变更时更新此头部，然后检查 CLAUDE.md
