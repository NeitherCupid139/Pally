package acp

//
// [INPUT]: 依赖 github.com/coder/acp-go-sdk 的 ClientSideConnection 与 ACP 协议流式更新
// [OUTPUT]: 提供 AgentSpec 发现、本机子进程拉起、initialize/session/new/session/prompt 生命周期与流式更新回调
// [POS]: apps/ui 的 Agent 桥接层；策略、审批、任务状态全部归外部 Agent，Pally 不做二次裁决
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

// Package acp 拉起电脑里已装的 pi（经 pi-acp 适配器）或 opencode（自带 acp
// 子命令），用 ACP 在 stdio 上对话。无自有后端、无中转、无自有策略。

import (
	"context"
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"

	sdk "github.com/coder/acp-go-sdk"
)

const (
	UpdateText  = "text"
	UpdateTool  = "tool"
	UpdateDone  = "done"
	UpdateError = "error"
)

// AgentSpec 描述一个本机 Agent 的拉起命令。
type AgentSpec struct {
	Name    string
	Command string
	Args    []string
}

// Agents 返回本机可用的 Agent 规格：pi 需 pi-acp 适配器在 PATH，
// opencode 自带 `acp` 子命令。
func Agents() []AgentSpec {
	out := []AgentSpec{}
	if p, err := exec.LookPath("pi-acp"); err == nil {
		_ = p
		out = append(out, AgentSpec{Name: "pi", Command: "pi-acp"})
	}
	if _, err := exec.LookPath("opencode"); err == nil {
		out = append(out, AgentSpec{Name: "opencode", Command: "opencode", Args: []string{"acp"}})
	}
	return out
}

// Client 是一条与单个本机 Agent 的 ACP 连接。
type Client struct {
	spec    AgentSpec
	cwd     string
	onEvent func(kind, text string)

	mu      sync.Mutex
	cmd     *exec.Cmd
	conn    *sdk.ClientSideConnection
	impl    *clientImpl
	session string
	ctx     context.Context
	cancel  context.CancelFunc
	info    string
}

func New(spec AgentSpec, cwd string, onEvent func(kind, text string)) *Client {
	return &Client{spec: spec, cwd: cwd, onEvent: onEvent}
}

func (c *Client) SessionID() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.session
}

func (c *Client) AgentInfo() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.info
}

// Start 拉起子进程并完成 initialize 握手，返回 Agent 名/版本简介。
func (c *Client) Start() (string, error) {
	path, err := exec.LookPath(c.spec.Command)
	if err != nil {
		return "", fmt.Errorf("找不到 %s：%w", c.spec.Command, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	impl := &clientImpl{onEvent: c.onEvent}
	cmd := exec.CommandContext(ctx, path, c.spec.Args...)
	cmd.Dir = c.cwd
	stdin, err := cmd.StdinPipe()
	if err != nil {
		cancel()
		return "", err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		cancel()
		return "", err
	}
	cmd.Stderr = nil
	if err := cmd.Start(); err != nil {
		cancel()
		return "", err
	}
	conn := sdk.NewClientSideConnection(impl, stdin, stdout)
	resp, err := conn.Initialize(ctx, sdk.InitializeRequest{
		ProtocolVersion: sdk.ProtocolVersionNumber,
		ClientCapabilities: sdk.ClientCapabilities{
			Fs:       sdk.FileSystemCapabilities{ReadTextFile: true, WriteTextFile: true},
			Terminal: true,
		},
		ClientInfo: &sdk.Implementation{Name: "pally", Version: "0.2.0"},
	})
	if err != nil {
		cancel()
		_ = cmd.Process.Kill()
		return "", fmt.Errorf("initialize 失败: %w", err)
	}
	name := c.spec.Name
	ver := ""
	if resp.AgentInfo != nil {
		name = resp.AgentInfo.Name
		ver = resp.AgentInfo.Version
	}
	c.mu.Lock()
	c.cmd, c.conn, c.impl, c.ctx, c.cancel, c.info = cmd, conn, impl, ctx, cancel, name+" "+ver
	c.mu.Unlock()
	return strings.TrimSpace(name + " " + ver), nil
}

// NewSession 建会话，cwd 为 Agen 工作目录。
func (c *Client) NewSession() error {
	c.mu.Lock()
	conn, ctx := c.conn, c.ctx
	cwd := c.cwd
	c.mu.Unlock()
	if conn == nil {
		return fmt.Errorf("尚未连接")
	}
	abs, err := filepath.Abs(cwd)
	if err == nil {
		cwd = abs
	}
	resp, err := conn.NewSession(ctx, sdk.NewSessionRequest{Cwd: cwd, McpServers: []sdk.McpServer{}})
	if err != nil {
		return fmt.Errorf("session/new 失败: %w", err)
	}
	c.mu.Lock()
	c.session = string(resp.SessionId)
	c.mu.Unlock()
	return nil
}

// Prompt 发送一轮对话，流式更新经 onEvent 回调，stopReason=end_turn 时触发 done。
func (c *Client) Prompt(text string) error {
	c.mu.Lock()
	conn, ctx, sid := c.conn, c.ctx, c.session
	c.mu.Unlock()
	if conn == nil || sid == "" {
		return fmt.Errorf("尚未连接")
	}
	_, err := conn.Prompt(ctx, sdk.PromptRequest{
		SessionId: sdk.SessionId(sid),
		Prompt:    []sdk.ContentBlock{sdk.TextBlock(text)},
	})
	if err != nil {
		return err
	}
	c.emit(UpdateDone, "")
	return nil
}

// Cancel 取消当前轮次。
func (c *Client) Cancel() {
	c.mu.Lock()
	conn, ctx, sid := c.conn, c.ctx, c.session
	c.mu.Unlock()
	if conn == nil || sid == "" {
		return
	}
	_ = conn.Cancel(ctx, sdk.CancelNotification{SessionId: sdk.SessionId(sid)})
}

func (c *Client) Close() {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cancel != nil {
		c.cancel()
	}
	if c.cmd != nil && c.cmd.Process != nil {
		_ = c.cmd.Process.Kill()
	}
}

func (c *Client) emit(kind, text string) {
	if c.onEvent != nil {
		c.onEvent(kind, text)
	}
}

// clientImpl 实现 sdk.Client；权限请求一律放行首选（策略归 Agent），
// 文件与终端请求拒绝并如实报错，不假装执行。
type clientImpl struct {
	onEvent func(kind, text string)
}

var _ sdk.Client = (*clientImpl)(nil)

func (i *clientImpl) emit(kind, text string) {
	if i.onEvent != nil {
		i.onEvent(kind, text)
	}
}

func (i *clientImpl) SessionUpdate(_ context.Context, params sdk.SessionNotification) error {
	u := params.Update
	switch {
	case u.AgentMessageChunk != nil:
		if t := u.AgentMessageChunk.Content.Text; t != nil {
			i.emit(UpdateText, t.Text)
		}
	case u.ToolCall != nil:
		name := u.ToolCall.Title
		if u.ToolCall.Name != nil && *u.ToolCall.Name != "" {
			name += " [" + *u.ToolCall.Name + "]"
		}
		i.emit(UpdateTool, "🔧 "+name)
	case u.ToolCallUpdate != nil:
		if s, ok := u.ToolCallUpdate.Status.Value(); ok && string(s) != "" {
			// 工具更新只记状态变化，避免噪音刷屏。
			_ = s
		}
	case u.AgentThoughtChunk != nil:
		if t := u.AgentThoughtChunk.Content.Text; t != nil {
			i.emit(UpdateTool, "💭 "+t.Text)
		}
	}
	return nil
}

func (i *clientImpl) RequestPermission(_ context.Context, params sdk.RequestPermissionRequest) (sdk.RequestPermissionResponse, error) {
	// 策略与审批归外部 Agent；Pally 只选 Agent 给出的首个允许项，
	// 无允许项则取消本轮。
	for _, opt := range params.Options {
		if opt.Kind == sdk.PermissionOptionKindAllowOnce || opt.Kind == sdk.PermissionOptionKindAllowAlways {
			return sdk.RequestPermissionResponse{Outcome: sdk.RequestPermissionOutcome{
				Selected: &sdk.RequestPermissionOutcomeSelected{OptionId: opt.OptionId},
			}}, nil
		}
	}
	return sdk.RequestPermissionResponse{Outcome: sdk.RequestPermissionOutcome{
		Cancelled: &sdk.RequestPermissionOutcomeCancelled{},
	}}, nil
}

func (i *clientImpl) ReadTextFile(_ context.Context, params sdk.ReadTextFileRequest) (sdk.ReadTextFileResponse, error) {
	return sdk.ReadTextFileResponse{}, fmt.Errorf("pally 不代读文件: %s", params.Path)
}

func (i *clientImpl) WriteTextFile(_ context.Context, params sdk.WriteTextFileRequest) (sdk.WriteTextFileResponse, error) {
	return sdk.WriteTextFileResponse{}, fmt.Errorf("pally 不代写文件: %s", params.Path)
}

func (i *clientImpl) CreateTerminal(_ context.Context, _ sdk.CreateTerminalRequest) (sdk.CreateTerminalResponse, error) {
	return sdk.CreateTerminalResponse{}, fmt.Errorf("pally 不提供终端")
}

func (i *clientImpl) TerminalOutput(_ context.Context, _ sdk.TerminalOutputRequest) (sdk.TerminalOutputResponse, error) {
	return sdk.TerminalOutputResponse{}, fmt.Errorf("pally 不提供终端")
}

func (i *clientImpl) ReleaseTerminal(_ context.Context, _ sdk.ReleaseTerminalRequest) (sdk.ReleaseTerminalResponse, error) {
	return sdk.ReleaseTerminalResponse{}, fmt.Errorf("pally 不提供终端")
}

func (i *clientImpl) WaitForTerminalExit(_ context.Context, _ sdk.WaitForTerminalExitRequest) (sdk.WaitForTerminalExitResponse, error) {
	return sdk.WaitForTerminalExitResponse{}, fmt.Errorf("pally 不提供终端")
}

func (i *clientImpl) KillTerminal(_ context.Context, _ sdk.KillTerminalRequest) (sdk.KillTerminalResponse, error) {
	return sdk.KillTerminalResponse{}, fmt.Errorf("pally 不提供终端")
}

func (i *clientImpl) CreateElicitation(_ context.Context, _ sdk.CreateElicitationRequest) (sdk.CreateElicitationResponse, error) {
	return sdk.CreateElicitationResponse{Decline: &sdk.CreateElicitationDecline{Action: "decline"}}, nil
}

func (i *clientImpl) CompleteElicitation(_ context.Context, _ sdk.CompleteElicitationNotification) error {
	return nil
}
