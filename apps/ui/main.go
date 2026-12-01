// Command pally-ui is the NSGo UI shell for Pally's desktop app.
//
// It embeds the TSX sources (already migrated from nsh to nsgo) and registers
// PallyBridge as a real native component: the bridge is the UI's only channel
// to the local CLI's /api/* contract. The TSX module never reads ipc.json or
// talks to loopback itself — the UI shell does, as the architecture requires.
package main

import (
	"bytes"
	"crypto/tls"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/tsx/compiler"
	_ "github.com/nsgo-dev/nsgo/tsx/textview" // registers nsgo/base.TextView used by Markdown
)

//go:embed PallyApp.tsx shared stubs nsgo.yaml
var src embed.FS

var app = compiler.App(src, "PallyApp.tsx")

func main() {
	nsgo.Run(root, nsgo.Component("PallyBridge", newBridge))
}

// root wraps the TSX app with an opt-in surface capture for visual checks.
func root(cx *core.Scope) core.Node {
	if path := os.Getenv("PALLY_CAPTURE"); path != "" {
		cx.AfterFunc(2*time.Second, func() {
			cx.Capture(nil, func(png []byte, err error) {
				if err != nil {
					log.Printf("capture: %v", err)
					return
				}
				if err := os.WriteFile(path, png, 0o644); err != nil {
					log.Printf("capture: %v", err)
					return
				}
				log.Printf("capture: wrote %s", path)
			})
		})
	}
	return app(cx)
}

// ---------------------------------------------------------------------------
// PallyBridge — the UI's only channel to the local CLI
// ---------------------------------------------------------------------------

type discovery struct {
	Addr     string `json:"addr"`
	Token    string `json:"token"`
	Contract string `json:"contract"`
}

type bridge struct {
	cx     *core.NativeContext
	client *http.Client
	mu     sync.Mutex
	base   string
	token  string
	closed chan struct{}
	// botMu guards activeBotID, the assistant the UI last talked to.
	botMu       sync.Mutex
	activeBotID string
	dirty       atomic.Bool
}

func newBridge(cx *core.NativeContext) core.NativeComponent {
	b := &bridge{
		cx: cx,
		client: &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, // loopback only; see resolve
		}},
		closed: make(chan struct{}),
	}
	go b.poll()
	return b
}

func (b *bridge) View() any           { return nil } // data-only component: no platform view
func (b *bridge) SetProp(string, any) {}
func (b *bridge) Close()              { close(b.closed) }

// resolve reads ipc.json (never exposed to the TSX module) and returns the
// backend base URL and token. Only loopback addresses are accepted.
func (b *bridge) resolve() (string, string, error) {
	path := os.Getenv("PALLY_DATA_DIR")
	if path == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", "", err
		}
		path = filepath.Join(home, ".pally-go")
	}
	data, err := os.ReadFile(filepath.Join(path, "ipc.json"))
	if err != nil {
		return "", "", err
	}
	var d discovery
	if err := json.Unmarshal(data, &d); err != nil {
		return "", "", err
	}
	host, _, err := net.SplitHostPort(d.Addr)
	if err != nil || !(host == "127.0.0.1" || host == "::1" || strings.EqualFold(host, "localhost")) {
		return "", "", fmt.Errorf("CLI address is not loopback: %q", d.Addr)
	}
	return "http://" + d.Addr, d.Token, nil
}

func (b *bridge) call(method, path string, body any) ([]byte, error) {
	b.mu.Lock()
	base, token := b.base, b.token
	b.mu.Unlock()
	if base == "" {
		var err error
		base, token, err = b.resolve()
		if err != nil {
			return nil, err
		}
		b.mu.Lock()
		b.base, b.token = base, token
		b.mu.Unlock()
	}
	var reader io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, base+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-pally-token", token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := b.client.Do(req)
	if err != nil {
		// Discovery may be stale (CLI restarted): re-read next time.
		b.mu.Lock()
		b.base, b.token = "", ""
		b.mu.Unlock()
		return nil, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("CLI %s: %s", resp.Status, strings.TrimSpace(string(raw)))
	}
	return raw, nil
}

// poll checks one cheap cursor every 2s. Full snapshots are pushed only when
// state moves, after a UI write, or on a 10s heartbeat so non-DB-backed
// segments still converge without constant HTTP and JSON churn.
func (b *bridge) poll() {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	var last string
	lastFull := time.Time{}
	for {
		cursor, err := b.cursor()
		heartbeat := time.Since(lastFull) >= 10*time.Second
		switch {
		case err != nil:
			// Backend may be restarting; do not storm it with failing full snapshots.
			if heartbeat {
				b.pushSnapshot()
				lastFull = time.Now()
			}
		case cursor != last || b.dirty.Swap(false) || heartbeat:
			b.pushSnapshot()
			last = cursor
			lastFull = time.Now()
		}
		select {
		case <-b.closed:
			return
		case <-ticker.C:
		}
	}
}

func (b *bridge) cursor() (string, error) {
	raw, err := b.call("GET", "/api/sync/latest", nil)
	if err != nil {
		return "", err
	}
	var out struct {
		EventID string `json:"event_id"`
		ChatSeq int64  `json:"chat_seq"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return "", err
	}
	return out.EventID + ":" + strconv.FormatInt(out.ChatSeq, 10), nil
}

func (b *bridge) putRaw(snap map[string]json.RawMessage, key, path string) {
	raw, err := b.call("GET", path, nil)
	if err == nil && json.Valid(raw) {
		snap[key] = raw
	}
}

func rawArray(items []json.RawMessage) json.RawMessage {
	if len(items) == 0 {
		return json.RawMessage("[]")
	}
	raw, err := json.Marshal(items)
	if err != nil {
		return json.RawMessage("[]")
	}
	return raw
}

func rawObject(fields map[string]json.RawMessage) json.RawMessage {
	raw, err := json.Marshal(fields)
	if err != nil {
		return json.RawMessage("{}")
	}
	return raw
}

func orNull(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return json.RawMessage("null")
	}
	return raw
}

func (b *bridge) pushSnapshot() {
	snap := map[string]json.RawMessage{
		"tasks":     json.RawMessage("[]"),
		"approvals": json.RawMessage("[]"),
		"chat":      json.RawMessage("[]"),
	}

	if raw, err := b.call("GET", "/api/ask/pending", nil); err == nil {
		var out struct {
			Asks json.RawMessage `json:"asks"`
		}
		if json.Unmarshal(raw, &out) == nil && len(out.Asks) > 0 {
			snap["asks"] = out.Asks
		}
	}

	if raw, err := b.call("GET", "/api/connectors/mail?limit=5", nil); err == nil {
		var out struct {
			UnreadCount json.RawMessage `json:"unread_count"`
			Messages    json.RawMessage `json:"messages"`
		}
		if json.Unmarshal(raw, &out) == nil {
			snap["mail"] = rawObject(map[string]json.RawMessage{
				"unread_count": orNull(out.UnreadCount),
				"messages":     orNull(out.Messages),
			})
		}
	}
	if raw, err := b.call("GET", "/api/connectors/reminders", nil); err == nil {
		var out struct {
			TotalPending json.RawMessage `json:"total_pending"`
			Items        json.RawMessage `json:"items"`
		}
		if json.Unmarshal(raw, &out) == nil {
			snap["reminders"] = rawObject(map[string]json.RawMessage{
				"total_pending": orNull(out.TotalPending),
				"items":         orNull(out.Items),
			})
		}
	}
	if raw, err := b.call("GET", "/api/connectors/calendar", nil); err == nil {
		var out struct {
			Count  json.RawMessage `json:"count"`
			Events json.RawMessage `json:"events"`
		}
		if json.Unmarshal(raw, &out) == nil {
			snap["calendar"] = rawObject(map[string]json.RawMessage{
				"count":  orNull(out.Count),
				"events": orNull(out.Events),
			})
		}
	}

	if raw, err := b.call("GET", "/api/notifications/pending?limit=20", nil); err == nil {
		var out struct {
			Notifications json.RawMessage `json:"notifications"`
			Prefs         json.RawMessage `json:"prefs"`
		}
		if json.Unmarshal(raw, &out) == nil {
			snap["notifications"] = orNull(out.Notifications)
			snap["notification_prefs"] = orNull(out.Prefs)
		}
	}

	b.putRaw(snap, "deliverables", "/api/deliverables?limit=100")
	b.putRaw(snap, "suggestions", "/api/suggestions")
	b.putRaw(snap, "resources", "/api/resources")
	b.putRaw(snap, "federation_peers", "/api/federation/peers")
	b.putRaw(snap, "federation_inbox", "/api/federation/inbox?limit=200")
	b.putRaw(snap, "account", "/api/account/session")

	if raw, err := b.call("GET", "/api/connectors", nil); err == nil {
		var out struct {
			Connectors json.RawMessage `json:"connectors"`
		}
		if json.Unmarshal(raw, &out) == nil && len(out.Connectors) > 0 {
			snap["connectors"] = rawObject(map[string]json.RawMessage{"connectors": out.Connectors})
		}
	}

	if raw, err := b.call("GET", "/api/chat/messages?bot="+urlQueryEscape(b.activeBot())+"&limit=200", nil); err == nil {
		var out struct {
			Messages []json.RawMessage `json:"messages"`
		}
		if json.Unmarshal(raw, &out) == nil && out.Messages != nil {
			snap["chat"] = rawArray(out.Messages)
		}
	}

	taskCount, approvalCount := 0, 0
	if raw, err := b.call("GET", "/api/tasks?limit=200", nil); err == nil {
		var tasks struct {
			Tasks []json.RawMessage `json:"tasks"`
		}
		if json.Unmarshal(raw, &tasks) == nil {
			snap["tasks"] = rawArray(tasks.Tasks)
			taskCount = len(tasks.Tasks)
		}
		var ids struct {
			Tasks []struct {
				ID string `json:"id"`
			} `json:"tasks"`
		}
		if json.Unmarshal(raw, &ids) == nil {
			approvals := make([]json.RawMessage, 0)
			for _, task := range ids.Tasks {
				if task.ID == "" {
					continue
				}
				raw, err := b.call("GET", "/api/tasks/"+task.ID+"/approvals", nil)
				if err != nil {
					continue
				}
				var out struct {
					Approvals []json.RawMessage `json:"approvals"`
				}
				if json.Unmarshal(raw, &out) == nil {
					approvals = append(approvals, out.Approvals...)
				}
			}
			approvalCount = len(approvals)
			snap["approvals"] = rawArray(approvals)
		}
	}

	raw, err := json.Marshal(snap)
	if err != nil {
		return
	}
	if os.Getenv("PALLY_DEBUG") != "" {
		log.Printf("bridge: snapshot tasks=%d approvals=%d", taskCount, approvalCount)
	}
	b.cx.Emit("snapshot", string(raw))
}

// Command handles ref.command(name, args) from the UI.
//
// The local CLI currently exposes sessions, chat, tasks, policy and
// approvals. Commands outside that surface answer with the contract's error
// event instead of hanging: a UI that spins forever is worse than one that
// says the capability is not ported yet.
func (b *bridge) Command(name string, args any) {
	b.dirty.Store(true)
	obj, _ := args.(map[string]any)
	argStr := func(key string) string {
		if obj == nil {
			return ""
		}
		v, _ := obj[key].(string)
		return v
	}
	switch name {
	case "createTask":
		prompt := argStr("prompt")
		if prompt == "" {
			return
		}
		body := map[string]any{"prompt": prompt}
		if title := argStr("title"); title != "" {
			body["title"] = title
		}
		if _, err := b.call("POST", "/api/tasks", body); err != nil {
			log.Printf("createTask: %v", err)
		}
	case "cancelTask":
		if id := argStr("taskId"); id != "" {
			if _, err := b.call("POST", "/api/tasks/"+id+"/cancel", map[string]any{}); err != nil {
				log.Printf("cancelTask: %v", err)
			}
		}
	case "decideApproval":
		id := argStr("id")
		if id == "" {
			return
		}
		path := "/api/approvals/" + id + "/deny"
		body := map[string]any{}
		if approved, _ := obj["approved"].(bool); approved {
			path = "/api/approvals/" + id + "/approve"
			body["params_hash"] = argStr("paramsHash")
		} else {
			body["reason"] = argStr("reason")
		}
		if _, err := b.call("POST", path, body); err != nil {
			log.Printf("decideApproval: %v", err)
		}
	case "chatSend":
		message := argStr("prompt")
		botID := argStr("botId")
		if message == "" {
			return
		}
		if botID != "" {
			b.botMu.Lock()
			b.activeBotID = botID
			b.botMu.Unlock()
		}
		raw, err := b.call("POST", "/api/chat/send", map[string]any{"bot_id": botID, "prompt": message})
		if err != nil {
			b.cx.Emit("chatSendError", mustJSON(map[string]any{
				"botId": botID, "prompt": message, "error": err.Error(),
			}))
			return
		}
		var out struct {
			Reply   []any `json:"reply"`
			UserSeq int64 `json:"user_seq"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			b.cx.Emit("chatSendError", mustJSON(map[string]any{
				"botId": botID, "prompt": message, "error": err.Error(),
			}))
			return
		}
		b.cx.Emit("chatMessages", mustJSON(map[string]any{
			"botId": botID, "messages": out.Reply, "userSeq": out.UserSeq,
		}))
	case "taskDetail":
		id := argStr("taskId")
		if id == "" {
			return
		}
		b.emitTaskDetail(id)
	case "resumeTask":
		id := argStr("taskId")
		if id == "" {
			return
		}
		_, err := b.call("POST", "/api/tasks/"+id+"/run", map[string]any{})
		payload := map[string]any{"id": id, "ok": err == nil, "pending": false}
		if err != nil {
			payload["error"] = err.Error()
		}
		b.cx.Emit("taskResumeResult", mustJSON(payload))
	case "clearSession":
		id := argStr("taskId")
		raw, err := b.call("POST", "/api/tasks/"+id+"/session/clear", map[string]any{})
		if err != nil {
			b.cx.Emit("sessionCleared", mustJSON(map[string]any{
				"ok": false, "id": id, "error": err.Error(),
			}))
			return
		}
		var out map[string]any
		if json.Unmarshal(raw, &out) != nil {
			out = map[string]any{"ok": true, "id": id}
		}
		b.cx.Emit("sessionCleared", mustJSON(out))
	case "steerTask":
		id := argStr("taskId")
		if id != "" {
			if _, err := b.call("POST", "/api/tasks/"+id+"/steer", map[string]any{}); err != nil {
				log.Printf("steerTask: %v", err)
			}
		}
	case "settingsApi":
		b.handleSettings(argStr("requestId"), argStr("op"), obj["body"])
	case "soulGet":
		b.handleSoulGet(argStr("botId"))
	case "soulSet":
		content, _ := obj["content"].(string)
		b.handleSoulSet(argStr("botId"), content)
	case "usageDaily":
		days := 105
		if n, ok := obj["days"].(float64); ok && n > 0 {
			days = int(n)
		}
		b.handleUsageDaily(argStr("botId"), days)
	case "modelProfiles", "modelImportScan", "modelImportApply",
		"connectorConnect", "connectorDisconnect", "accountLogin",
		"accountLogout", "accountLoginCancel", "accountReopenLogin",
		"billingCheckout", "fedShare", "askAnswer", "teachStart",
		"teachStop", "browserPip", "suggestDecide",
		"fedMarkRead", "openDevicePairing":
		// Capabilities the local CLI has not ported yet: answer honestly.
		b.emitUnported(name, argStr("requestId"), obj)
	case "collaboration.groups.list", "collaboration.groups.get",
		"collaboration.groups.create", "collaboration.groups.messages.list",
		"collaboration.groups.messages.send", "collaboration.assignments.list",
		"collaboration.assignments.create", "collaboration.assignments.accept",
		"collaboration.assignments.decline", "collaboration.assignments.delegate",
		"collaboration.assignments.cancel", "collaboration.context.preview",
		"collaboration.events.list":
		b.handleCollaboration(name, argStr("requestId"), obj)
	case "openExternal":
		if url := argStr("url"); url != "" {
			openExternal(url)
		}
	}
}

// activeBot reports the assistant the UI last talked to, "default" when none.
func (b *bridge) activeBot() string {
	b.botMu.Lock()
	defer b.botMu.Unlock()
	if b.activeBotID == "" {
		return "default"
	}
	return b.activeBotID
}

// handleSettings answers the settings-page operations the local CLI serves:
// policy status/mode and usage summary. Everything else answers with an
// honest "not ported" error.
func (b *bridge) handleSettings(requestID, op string, body any) {
	if requestID == "" {
		return
	}
	ok := func(data any) {
		b.cx.Emit("settingsResult", mustJSON(map[string]any{
			"ok": true, "requestId": requestID, "data": data,
		}))
	}
	failWith := func(err error) {
		b.cx.Emit("settingsResult", mustJSON(map[string]any{
			"ok": false, "requestId": requestID, "error": err.Error(),
		}))
	}
	switch op {
	case "policy.status":
		raw, err := b.call("GET", "/api/settings/policy", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "policy.mode":
		mode := ""
		if obj, isMap := body.(map[string]any); isMap {
			mode, _ = obj["mode"].(string)
		}
		raw, err := b.call("POST", "/api/settings/policy", map[string]any{"mode": mode})
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "usage.summary":
		raw, err := b.call("GET", "/api/usage/daily?days=30", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "notifications.settings":
		raw, err := b.call("GET", "/api/settings/notifications", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "notifications.settings.save":
		raw, err := b.call("POST", "/api/settings/notifications", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "schedules.list":
		raw, err := b.call("GET", "/api/schedules", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out struct {
			Schedules []any `json:"schedules"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out.Schedules)
	case "schedules.save":
		raw, err := b.call("POST", "/api/schedules/save", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "schedules.delete":
		raw, err := b.call("POST", "/api/schedules/delete", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "schedules.toggle":
		raw, err := b.call("POST", "/api/schedules/toggle", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "agent.register":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/agent/register", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "memory.list":
		obj, _ := body.(map[string]any)
		agentID, _ := obj["agent_id"].(string)
		if agentID == "" {
			failWith(fmt.Errorf("agent_id is required"))
			return
		}
		raw, err := b.call("GET", "/api/memory/list?agent_id="+urlQueryEscape(agentID), nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "memory.create":
		raw, err := b.call("POST", "/api/memory/create", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "memory.update":
		raw, err := b.call("POST", "/api/memory/update", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "memory.delete":
		raw, err := b.call("POST", "/api/memory/delete", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "memory.migrate":
		raw, err := b.call("POST", "/api/memory/migrate", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "permissions.devices":
		raw, err := b.call("GET", "/api/permissions/devices", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out []any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "permissions.rules":
		raw, err := b.call("GET", "/api/permissions/rules", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.status":
		raw, err := b.call("GET", "/api/im/status", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.chats":
		obj, _ := body.(map[string]any)
		provider, _ := obj["provider"].(string)
		raw, err := b.call("GET", "/api/im/chats?provider="+urlQueryEscape(provider), nil)
		if err != nil {
			failWith(err)
			return
		}
		var out struct {
			Chats []any `json:"chats"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		if out.Chats == nil {
			out.Chats = []any{}
		}
		ok(out.Chats)
	case "im.messages":
		obj, _ := body.(map[string]any)
		provider, _ := obj["provider"].(string)
		chatID, _ := obj["chat_id"].(string)
		raw, err := b.call("GET", "/api/im/messages?provider="+urlQueryEscape(provider)+"&chat_id="+urlQueryEscape(chatID), nil)
		if err != nil {
			failWith(err)
			return
		}
		var out struct {
			Messages []any `json:"messages"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		if out.Messages == nil {
			out.Messages = []any{}
		}
		ok(out.Messages)
	case "im.connect":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/connect", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.disconnect":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/disconnect", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.bind":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/bind", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.send":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/send", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.scan.start":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/scan/start", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.scan.poll":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/scan/poll", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.scan.verify":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/scan/verify", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "im.scan.cancel":
		obj, _ := body.(map[string]any)
		raw, err := b.call("POST", "/api/im/scan/cancel", obj)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "permissions.device.revoke", "permissions.rule.revoke", "device.pair.start",
		"billing.status", "billing.status.refresh", "agent.workspace.pick":
		// Host-side dialogs, the device registry, billing and the collaboration
		// context preview live outside the local CLI's current surface.
		failWith(fmt.Errorf("本地 CLI尚未移植该能力（%s）", op))
	case "chat.messages.delete":
		raw, err := b.call("POST", "/api/chat/messages/delete", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "chat.context.compact":
		obj, _ := body.(map[string]any)
		botID, _ := obj["bot_id"].(string)
		raw, err := b.call("POST", "/api/chat/context/compact", map[string]any{"bot_id": botID})
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "agent.workspace.files":
		obj, _ := body.(map[string]any)
		bot, _ := obj["bot"].(string)
		q, _ := obj["q"].(string)
		limit := 40
		if n, isNum := obj["limit"].(float64); isNum && n > 0 {
			limit = int(n)
		}
		path := "/api/agent/workspace/files?bot=" + urlQueryEscape(bot) +
			"&q=" + urlQueryEscape(q) + "&limit=" + strconv.Itoa(limit)
		raw, err := b.call("GET", path, nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "diagnostics.run":
		raw, err := b.call("POST", "/api/diagnostics/run", map[string]any{})
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "mcp.test":
		obj, _ := body.(map[string]any)
		name, _ := obj["name"].(string)
		raw, err := b.call("POST", "/api/mcp/test", map[string]any{"name": name})
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "skills.list":
		raw, err := b.call("GET", "/api/skills", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out struct {
			Skills []any `json:"skills"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out.Skills)
	case "skills.save":
		raw, err := b.call("POST", "/api/skills/save", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "skills.remove":
		raw, err := b.call("POST", "/api/skills/remove", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "skills.toggle":
		raw, err := b.call("POST", "/api/skills/toggle", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "mcp.list":
		raw, err := b.call("GET", "/api/mcp", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out []any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "mcp.save":
		raw, err := b.call("POST", "/api/mcp/save", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "mcp.remove":
		raw, err := b.call("POST", "/api/mcp/remove", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "agent.workspace.get":
		obj, _ := body.(map[string]any)
		bot, _ := obj["bot"].(string)
		raw, err := b.call("GET", "/api/agent/workspace?bot="+urlQueryEscape(bot), nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "agent.workspace.set":
		raw, err := b.call("POST", "/api/agent/workspace", body)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "browser.status":
		raw, err := b.call("GET", "/api/status/browser", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	case "desktop.status":
		raw, err := b.call("GET", "/api/status/desktop", nil)
		if err != nil {
			failWith(err)
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err)
			return
		}
		ok(out)
	default:
		failWith(fmt.Errorf("本地 CLI尚未移植设置项 %s", op))
	}
}

// handleCollaboration maps the collaboration methods to the local CLI.
// The UI's collaboration results ride the collaborationResult event, whose
// shape is {requestId, ok, data|error, code, retryable}.
func (b *bridge) handleCollaboration(method, requestID string, args map[string]any) {
	if requestID == "" {
		return
	}
	reply := func(data any) {
		b.cx.Emit("collaborationResult", mustJSON(map[string]any{
			"requestId": requestID, "ok": true, "data": data,
		}))
	}
	failWith := func(err error, code string) {
		b.cx.Emit("collaborationResult", mustJSON(map[string]any{
			"requestId": requestID, "ok": false, "error": err.Error(),
			"code": code, "retryable": false,
		}))
	}
	getStr := func(key string) string {
		if args == nil {
			return ""
		}
		v, _ := args[key].(string)
		return v
	}
	switch method {
	case "collaboration.groups.list":
		owner := getStr("owner")
		if owner == "" {
			owner = "local"
		}
		raw, err := b.call("GET", "/api/collab/groups?owner="+urlQueryEscape(owner), nil)
		if err != nil {
			failWith(err, "network_failure")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(out)
	case "collaboration.groups.get":
		raw, err := b.call("GET", "/api/collab/groups/"+urlPathEscape(getStr("groupId")), nil)
		if err != nil {
			failWith(err, "not_found")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(out)
	case "collaboration.groups.create":
		body := map[string]any{
			"owner":           getStr("owner"),
			"title":           getStr("title"),
			"member_ids":      args["memberIds"],
			"idempotency_key": getStr("idempotencyKey"),
		}
		raw, err := b.call("POST", "/api/collab/groups", body)
		if err != nil {
			failWith(err, "invalid_collaboration_request")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(out)
	case "collaboration.groups.messages.list":
		raw, err := b.call("GET", "/api/collab/groups/"+urlPathEscape(getStr("groupId")), nil)
		if err != nil {
			failWith(err, "not_found")
			return
		}
		var out struct {
			Messages []any `json:"messages"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		if out.Messages == nil {
			out.Messages = []any{}
		}
		reply(out.Messages)
	case "collaboration.groups.messages.send":
		body := map[string]any{
			"body":            getStr("body"),
			"sender_type":     "user",
			"sender_id":       "local",
			"idempotency_key": getStr("idempotencyKey"),
		}
		raw, err := b.call("POST", "/api/collab/groups/"+urlPathEscape(getStr("groupId"))+"/messages", body)
		if err != nil {
			failWith(err, "invalid_collaboration_request")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(out)
	case "collaboration.assignments.list":
		raw, err := b.call("GET", "/api/collab/groups/"+urlPathEscape(getStr("groupId")), nil)
		if err != nil {
			failWith(err, "not_found")
			return
		}
		var out struct {
			Tasks []any `json:"tasks"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		if out.Tasks == nil {
			out.Tasks = []any{}
		}
		reply(out.Tasks)
	case "collaboration.assignments.create":
		body := map[string]any{
			"title":           getStr("title"),
			"assignee":        getStr("recipientAgentId"),
			"created_by":      "local",
			"idempotency_key": getStr("idempotencyKey"),
		}
		raw, err := b.call("POST", "/api/collab/groups/"+urlPathEscape(getStr("groupId"))+"/assignments", body)
		if err != nil {
			failWith(err, "invalid_collaboration_request")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(map[string]any{
			"assignmentId": out["id"], "status": out["status"],
		})
	case "collaboration.assignments.delegate":
		body := map[string]any{
			"title":           getStr("title"),
			"assignee":        getStr("recipientAgentId"),
			"parent_id":       getStr("assignmentId"),
			"created_by":      "local",
			"idempotency_key": getStr("idempotencyKey"),
		}
		raw, err := b.call("POST", "/api/collab/groups/"+urlPathEscape(getStr("groupId"))+"/assignments/delegate", body)
		if err != nil {
			failWith(err, "invalid_collaboration_request")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(map[string]any{"assignmentId": out["id"], "status": out["status"]})
	case "collaboration.context.preview":
		body := map[string]any{
			"owner":             "local",
			"group_id":          getStr("groupId"),
			"recipient":         getStr("recipientAgentId"),
			"message_ids":       args["messageIds"],
			"requested_actions": args["requestedActions"],
		}
		raw, err := b.call("POST", "/api/collab/context/preview", body)
		if err != nil {
			failWith(err, "invalid_collaboration_request")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(out)
	case "collaboration.assignments.accept", "collaboration.assignments.decline",
		"collaboration.assignments.cancel":
		status := map[string]string{
			"collaboration.assignments.accept":  "accepted",
			"collaboration.assignments.decline": "declined",
			"collaboration.assignments.cancel":  "cancelled",
		}[method]
		raw, err := b.call("POST", "/api/collab/assignments/"+urlPathEscape(getStr("assignmentId"))+"/status",
			map[string]any{"status": status})
		if err != nil {
			failWith(err, "invalid_collaboration_request")
			return
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(map[string]any{"assignmentId": getStr("assignmentId"), "status": status})
	case "collaboration.events.list":
		after := int64(0)
		if n, ok := args["after"].(float64); ok {
			after = int64(n)
		}
		raw, err := b.call("GET", fmt.Sprintf("/api/collab/events?after=%d", after), nil)
		if err != nil {
			failWith(err, "network_failure")
			return
		}
		var out []any
		if err := json.Unmarshal(raw, &out); err != nil {
			failWith(err, "internal")
			return
		}
		reply(out)
	default:
		failWith(fmt.Errorf("本地 CLI尚未移植协作方法 %s", method), "invalid_method")
	}
}

func urlPathEscape(s string) string { return url.PathEscape(s) }

// handleConnector connects or disconnects one local connector.
func (b *bridge) handleConnector(name string, args map[string]any) {
	id, _ := args["id"].(string)
	path := "/api/connector/disconnect"
	if name == "connectorConnect" {
		path = "/api/connector/connect"
	}
	raw, err := b.call("POST", path, map[string]any{"id": id})
	if err != nil {
		b.cx.Emit("connectorResult", mustJSON(map[string]any{
			"ok": false, "id": id, "error": err.Error(),
		}))
		return
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		b.cx.Emit("connectorResult", mustJSON(map[string]any{
			"ok": false, "id": id, "error": err.Error(),
		}))
		return
	}
	b.cx.Emit("connectorResult", mustJSON(map[string]any{
		"ok": true, "id": id, "connected": out["connected"],
	}))
}

// handleModelImportScan lists model configs found in other local tools.
func (b *bridge) handleModelImportScan() {
	raw, err := b.call("GET", "/api/model/import/scan", nil)
	if err != nil {
		b.cx.Emit("modelImports", mustJSON([]any{}))
		return
	}
	var out []any
	if err := json.Unmarshal(raw, &out); err != nil {
		b.cx.Emit("modelImports", mustJSON([]any{}))
		return
	}
	if out == nil {
		out = []any{}
	}
	b.cx.Emit("modelImports", mustJSON(out))
}

// handleModelImportApply writes one imported profile row.
func (b *bridge) handleModelImportApply(args map[string]any, reason string) {
	id, _ := args["id"].(string)
	setDefault, _ := args["setDefault"].(bool)
	raw, err := b.call("POST", "/api/model/import/apply", map[string]any{
		"id": id, "set_default": setDefault,
	})
	if err != nil {
		b.cx.Emit("modelImportDone", mustJSON(map[string]any{
			"ok": false, "id": id, "error": err.Error(),
		}))
		return
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		b.cx.Emit("modelImportDone", mustJSON(map[string]any{
			"ok": false, "id": id, "error": err.Error(),
		}))
		return
	}
	b.cx.Emit("modelImportDone", mustJSON(out))
}

// handleModelProfiles lists the model profiles and the runtime default.
func (b *bridge) handleModelProfiles() {
	raw, err := b.call("GET", "/api/model/profiles", nil)
	if err != nil {
		b.cx.Emit("modelProfiles", mustJSON(map[string]any{"profiles": []any{}}))
		return
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		b.cx.Emit("modelProfiles", mustJSON(map[string]any{"profiles": []any{}}))
		return
	}
	b.cx.Emit("modelProfiles", mustJSON(out))
}

// handleSoulGet fetches a bot's soul draft.
func (b *bridge) handleSoulGet(botID string) {
	if botID == "" {
		return
	}
	raw, err := b.call("GET", "/api/soul?bot="+urlQueryEscape(botID), nil)
	payload := map[string]any{"ok": false, "botId": botID}
	if err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("soulResult", mustJSON(payload))
		return
	}
	var out struct {
		Content string `json:"content"`
		Found   bool   `json:"found"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("soulResult", mustJSON(payload))
		return
	}
	payload["ok"] = true
	payload["content"] = out.Content
	b.cx.Emit("soulResult", mustJSON(payload))
}

// handleSoulSet writes a bot's soul draft.
func (b *bridge) handleSoulSet(botID, content string) {
	if botID == "" {
		return
	}
	payload := map[string]any{"ok": false, "botId": botID, "content": content}
	if _, err := b.call("POST", "/api/soul", map[string]any{"bot": botID, "content": content}); err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("soulResult", mustJSON(payload))
		return
	}
	payload["ok"] = true
	b.cx.Emit("soulResult", mustJSON(payload))
}

// handleUsageDaily reports per-day token accounting.
func (b *bridge) handleUsageDaily(botID string, days int) {
	path := fmt.Sprintf("/api/usage/daily?days=%d", days)
	if botID != "" {
		path += "&bot=" + urlQueryEscape(botID)
	}
	raw, err := b.call("GET", path, nil)
	payload := map[string]any{"ok": false, "botId": botID}
	if err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("usageDaily", mustJSON(payload))
		return
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("usageDaily", mustJSON(payload))
		return
	}
	payload["ok"] = true
	payload["data"] = out
	b.cx.Emit("usageDaily", mustJSON(payload))
}

func urlQueryEscape(s string) string { return url.QueryEscape(s) }

// emitTaskDetail fetches one task and its events for the detail pane.
func (b *bridge) emitTaskDetail(id string) {
	payload := map[string]any{"ok": false, "detail": nil}
	raw, err := b.call("GET", "/api/tasks/"+id, nil)
	if err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("taskDetail", mustJSON(payload))
		return
	}
	var task map[string]any
	if err := json.Unmarshal(raw, &task); err != nil {
		payload["error"] = err.Error()
		b.cx.Emit("taskDetail", mustJSON(payload))
		return
	}
	events := []any{}
	if rawEvents, err := b.call("GET", "/api/tasks/"+id+"/events?limit=200", nil); err == nil {
		var out struct {
			Events []any `json:"events"`
		}
		if json.Unmarshal(rawEvents, &out) == nil && out.Events != nil {
			events = out.Events
		}
	}
	payload["ok"] = true
	payload["detail"] = map[string]any{"task": task, "events": events}
	b.cx.Emit("taskDetail", mustJSON(payload))
}

// emitUnported answers a command the local CLI does not serve yet. The
// event name follows the contract's per-command result event where one
// exists; settingsApi carries the request id its caller matches on.
func (b *bridge) emitUnported(name, requestID string, args map[string]any) {
	reason := "本地 CLI尚未移植该能力（" + name + "）"
	switch name {
	case "settingsApi":
		b.cx.Emit("settingsResult", mustJSON(map[string]any{
			"ok": false, "requestId": requestID, "error": reason,
		}))
	case "soulGet", "soulSet":
		b.cx.Emit("soulResult", mustJSON(map[string]any{"ok": false, "botId": "", "error": reason}))
	case "usageDaily":
		b.cx.Emit("usageDaily", mustJSON(map[string]any{"ok": false, "botId": "", "data": nil, "error": reason}))
	case "modelProfiles":
		b.handleModelProfiles()
	case "modelImportScan":
		b.handleModelImportScan()
	case "modelImportApply":
		b.handleModelImportApply(args, reason)
	case "connectorConnect", "connectorDisconnect":
		b.handleConnector(name, args)
	case "accountLogin":
		provider, _ := args["provider"].(string)
		raw, err := b.call("POST", "/api/account/login/start", map[string]any{"provider": provider})
		if err != nil {
			b.cx.Emit("accountResult", mustJSON(map[string]any{"ok": false, "error": err.Error()}))
			return
		}
		var out struct {
			URL string `json:"url"`
		}
		_ = json.Unmarshal(raw, &out)
		if out.URL != "" {
			openExternal(out.URL)
		}
		b.cx.Emit("accountResult", mustJSON(map[string]any{
			"ok": true, "browser_opened": out.URL != "", "verification_uri": out.URL,
		}))
	case "accountLogout":
		if _, err := b.call("POST", "/api/account/logout", map[string]any{}); err != nil {
			b.cx.Emit("accountResult", mustJSON(map[string]any{"ok": false, "error": err.Error()}))
			return
		}
		b.cx.Emit("accountResult", mustJSON(map[string]any{"ok": true, "authenticated": false}))
	case "accountLoginCancel":
		if _, err := b.call("POST", "/api/account/login/cancel", map[string]any{}); err != nil {
			b.cx.Emit("accountResult", mustJSON(map[string]any{"ok": false, "error": err.Error()}))
			return
		}
		b.cx.Emit("accountResult", mustJSON(map[string]any{"ok": true, "cancelled": true}))
	case "accountReopenLogin":
		b.cx.Emit("accountResult", mustJSON(map[string]any{"ok": false, "error": "重新打开登录页需要重新发起登录"}))
	case "billingCheckout":
		b.cx.Emit("billingResult", mustJSON(map[string]any{"ok": false, "error": reason}))
	case "fedShare":
		raw, err := b.call("POST", "/api/federation/share", map[string]any{})
		if err != nil {
			b.cx.Emit("fedShareResult", mustJSON(map[string]any{
				"ok": false, "error": err.Error(), "results": []any{}, "delivered": []any{},
			}))
			return
		}
		var out map[string]any
		_ = json.Unmarshal(raw, &out)
		b.cx.Emit("fedShareResult", mustJSON(out))
	case "suggestDecide":
		id, _ := args["id"].(string)
		decision, _ := args["decision"].(string)
		if _, err := b.call("POST", "/api/suggestions/decide", map[string]any{
			"id": id, "decision": decision,
		}); err != nil {
			log.Printf("suggestDecide: %v", err)
		}
	case "fedMarkRead":
		messageID, _ := args["messageId"].(string)
		raw, err := b.call("POST", "/api/federation/inbox/read", map[string]any{"message_id": messageID})
		if err != nil {
			log.Printf("fedMarkRead: %v", err)
			return
		}
		var out map[string]any
		if json.Unmarshal(raw, &out) == nil {
			_ = out
		}
	case "askAnswer":
		// Asks are not persisted by the local CLI; nothing to answer.
	case "teachStart":
		if _, err := b.call("POST", "/api/teach/start", map[string]any{}); err != nil {
			b.cx.Emit("teachResult", mustJSON(map[string]any{"ok": false, "error": err.Error()}))
			return
		}
		b.cx.Emit("teachResult", mustJSON(map[string]any{"ok": true, "draft": "", "steps": 0}))
	case "teachStop":
		raw, err := b.call("POST", "/api/teach/stop", map[string]any{})
		if err != nil {
			b.cx.Emit("teachResult", mustJSON(map[string]any{"ok": false, "error": err.Error()}))
			return
		}
		var out struct {
			Draft string `json:"draft"`
			Steps int    `json:"steps"`
		}
		if err := json.Unmarshal(raw, &out); err != nil {
			b.cx.Emit("teachResult", mustJSON(map[string]any{"ok": false, "error": err.Error()}))
			return
		}
		b.cx.Emit("teachResult", mustJSON(map[string]any{
			"ok": true, "draft": out.Draft, "steps": out.Steps,
		}))
	case "browserPip":
		b.cx.Emit("browserSessions", mustJSON(map[string]any{"sessions": []any{}}))
	default:
		log.Printf("bridge: command %q is not ported to the local CLI", name)
	}
}

func mustJSON(v any) string {
	raw, err := json.Marshal(v)
	if err != nil {
		return "{}"
	}
	return string(raw)
}

// openExternal hands a URL to the OS browser; the module itself has no such
// capability. Only http(s) URLs are accepted.
func openExternal(url string) {
	if !strings.HasPrefix(url, "http://") && !strings.HasPrefix(url, "https://") {
		return
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		log.Printf("openExternal: %v", err)
	}
}

// logUnexpected is a compile-time hint: unused fmt import guard.
var _ = fmt.Sprintf
