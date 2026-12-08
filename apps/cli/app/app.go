// [INPUT]: 依赖 pally/cli/internal/local 的业务服务、internal/im 的长连接、slackuser 的用户态读写
// [OUTPUT]: 导出 App 门面，提供任务、审批、Slack 双身份与入站消息回调
// [POS]: apps/cli 的唯一公开入口；桌面壳同进程调用它，终端 CLI 继续复用同一套服务
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

// Package app is the public in-process facade of the Pally business layer.
//
// UI never reaches the internals directly. It calls this facade and owns no
// task, policy or approval logic of its own.
package app

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"pally/cli/internal/im"
	"pally/cli/internal/local"
	"pally/cli/slackuser"
)

// Options configures an in-process business runtime.
type Options struct {
	DataDir string
	WorkDir string
	ModelID string
	Offline bool
	Strict  bool
}

// App owns the business services for one desktop process.
type App struct {
	backend *local.Backend
	ims     *im.Manager
	ctx     context.Context
	cancel  context.CancelFunc
	slack   *slackuser.Client
	mu      sync.Mutex
	sources map[string]TaskSource
}

// Open starts the business layer. Close must be called by the caller.
func Open(opts Options) (*App, error) {
	if opts.DataDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil, err
		}
		opts.DataDir = filepath.Join(home, ".pally")
	}
	if opts.WorkDir == "" {
		opts.WorkDir, _ = os.Getwd()
	}
	backend, err := local.New(local.Options{
		DataDir: opts.DataDir, WorkDir: opts.WorkDir,
		ModelID: opts.ModelID, Offline: opts.Offline, Strict: opts.Strict,
	})
	if err != nil {
		return nil, fmt.Errorf("启动业务层失败：%w", err)
	}
	ims, err := im.Open(opts.DataDir)
	if err != nil {
		backend.Close()
		return nil, fmt.Errorf("启动通讯层失败：%w", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	ims.StartListeners(ctx)
	a := &App{backend: backend, ims: ims, ctx: ctx, cancel: cancel, sources: map[string]TaskSource{}}
	if token, ok := slackuser.Token(); ok {
		a.slack = slackuser.New(token)
	}
	return a, nil
}

// Close stops every listener and releases the business services.
func (a *App) Close() {
	a.cancel()
	_ = a.ims.Close()
	a.backend.Close()
}

// ---------------------------------------------------------------------------
// Slack: user identity reads and writes
// ---------------------------------------------------------------------------

// Slack returns the user-identity client, or nil when no token is stored.
func (a *App) Slack() *slackuser.Client { return a.slack }

// SlackCredentials returns the current user scopes and token expiry.
func (a *App) SlackCredentials() slackuser.Credentials {
	if a.slack == nil {
		return slackuser.Credentials{}
	}
	return a.slack.Credentials()
}

// ConnectSlackUser validates and stores a user token, then builds the client.
func (a *App) ConnectSlackUser(ctx context.Context, token string) (slackuser.Identity, error) {
	client := slackuser.New(token)
	identity, err := client.Identity(ctx)
	if err != nil {
		return slackuser.Identity{}, err
	}
	if err := slackuser.SaveToken(token); err != nil {
		return slackuser.Identity{}, err
	}
	a.slack = client
	return identity, nil
}

// StartSlackOAuth opens a PKCE flow for a public Slack client.
func (a *App) StartSlackOAuth(clientID, redirectURL string) (*slackuser.Flow, error) {
	cfg := slackuser.OAuthConfig{ClientID: strings.TrimSpace(clientID), RedirectURL: redirectURL}
	return slackuser.StartFlow(cfg)
}

// FinishSlackOAuth waits for the browser callback and stores the credentials.
func (a *App) FinishSlackOAuth(ctx context.Context, flow *slackuser.Flow) (slackuser.Identity, error) {
	creds, err := flow.Wait(ctx)
	if err != nil {
		return slackuser.Identity{}, err
	}
	client := slackuser.NewFromCredentials(creds)
	identity, err := client.Identity(ctx)
	if err != nil {
		return slackuser.Identity{}, err
	}
	if err := slackuser.SaveCredentials(creds); err != nil {
		return slackuser.Identity{}, err
	}
	a.slack = client
	return identity, nil
}

// DisconnectSlackUser drops the stored credentials from memory and keychain.
func (a *App) DisconnectSlackUser() error {
	a.slack = nil
	return slackuser.DeleteToken()
}

// ---------------------------------------------------------------------------
// Slack: bot identity realtime events
// ---------------------------------------------------------------------------

// SlackBotStatus reports every connected IM provider.
func (a *App) SlackBotStatus() map[string]any { return a.ims.Status() }

// ConnectSlackBot stores the bot and app-level tokens and starts Socket Mode.
// The bot is bound to the local agent so inbound text reaches the UI hook.
func (a *App) ConnectSlackBot(botToken, appToken string) (map[string]any, error) {
	status, err := a.ims.Connect(im.Slack, botToken, "", appToken, "")
	if err != nil {
		return nil, err
	}
	if _, err := a.ims.Bind(im.Slack, "pally"); err != nil {
		return nil, err
	}
	a.ims.StartProvider(im.Slack)
	return status, nil
}

// OnSlackInbound installs the callback for messages arriving over the bot
// socket. The callback only delivers text to the UI; it never runs a tool.
func (a *App) OnSlackInbound(hook func(chatID, text string)) {
	a.ims.SetInboundHook(func(_ im.Provider, _ string, chatID, text string) {
		hook(chatID, text)
	})
}
