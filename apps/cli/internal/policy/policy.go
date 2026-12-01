// Package policy is the deterministic risk engine: R0–R3, escalation,
// grants and the work-dir boundary.
//
// The semantics mirror the Rust backend (PERMISSIONS.md, PRD §5):
//
//   - The risk of an action is decided HERE, deterministically — never by the
//     model, never by a UI.
//   - A tool's declared risk is a floor: policy may raise it, never lower it.
//   - The decision is explainable: every verdict carries a reason that the
//     audit log keeps.
package policy

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Risk is one of the four risk levels.
type Risk string

const (
	R0 Risk = "R0" // read-only, auto
	R1 Risk = "R1" // reversible local, auto with audit
	R2 Risk = "R2" // outward-facing, per-call confirmation
	R3 Risk = "R3" // high-impact, hard confirmation (+ second factor)
)

// ParseRisk reads a risk string. Unknown values fail loudly.
func ParseRisk(s string) (Risk, error) {
	switch Risk(s) {
	case R0, R1, R2, R3:
		return Risk(s), nil
	default:
		return "", fmt.Errorf("未知风险等级：%s", s)
	}
}

// NeedsApproval reports whether the level waits for a person.
func (r Risk) NeedsApproval() bool { return r == R2 || r == R3 }

// RequiresSecondFactor reports whether the level demands a second factor.
func (r Risk) RequiresSecondFactor() bool { return r == R3 }

// order orders risks so max() works.
func (r Risk) order() int {
	switch r {
	case R0:
		return 0
	case R1:
		return 1
	case R2:
		return 2
	default:
		return 3
	}
}

func (r Risk) max(other Risk) Risk {
	if r.order() >= other.order() {
		return r
	}
	return other
}

// Action is one tool call, classified by the engine.
type Action struct {
	// Action is the class (`fs.read`, `shell.exec`, `net.share`).
	Action string `json:"action"`
	// Resource identifies the target (path, URL, recipient).
	Resource string `json:"resource"`
	// Parameters are the normalized call parameters.
	Parameters map[string]any `json:"parameters"`
}

func NewAction(action, resource string, parameters map[string]any) Action {
	return Action{Action: action, Resource: resource, Parameters: parameters}
}

// ParametersHash is the canonical-parameter hash: object keys sorted
// recursively, compact serialization. Approval and idempotency share it.
func (a Action) ParametersHash() string {
	h := sha256.New()
	h.Write([]byte(a.Action))
	h.Write([]byte{0})
	h.Write([]byte(a.Resource))
	h.Write([]byte{0})
	h.Write([]byte(CanonicalJSON(a.Parameters)))
	return hex.EncodeToString(h.Sum(nil))
}

// Binding is the approval binding key: action + resource + params hash.
func (a Action) Binding() string {
	return a.Action + "|" + a.Resource + "|" + a.ParametersHash()
}

// CanonicalJSON marshals with object keys recursively sorted.
func CanonicalJSON(v any) string {
	sorted := sortValue(v)
	out, err := json.Marshal(sorted)
	if err != nil {
		return "null"
	}
	return string(out)
}

func sortValue(v any) any {
	switch value := v.(type) {
	case map[string]any:
		keys := make([]string, 0, len(value))
		for k := range value {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		out := make(map[string]any, len(value))
		for _, k := range keys {
			out[k] = sortValue(value[k])
		}
		return out
	case []any:
		out := make([]any, len(value))
		for i, item := range value {
			out[i] = sortValue(item)
		}
		return out
	default:
		return v
	}
}

// Grant is one authorization. The fields match PRD §5.1.
type Grant struct {
	Subject       string `json:"subject"`
	Action        string `json:"action"`
	Resource      string `json:"resource"`
	Scope         string `json:"scope"`
	Recipient     string `json:"recipient,omitempty"`
	ExpiresAt     int64  `json:"expires_at"`
	Mode          string `json:"mode"`
	Revocable     bool   `json:"revocable"`
	PolicyVersion uint32 `json:"policy_version"`
}

// IsExpired reports whether the grant has run out at now.
func (g Grant) IsExpired(now int64) bool {
	return g.ExpiresAt > 0 && now >= g.ExpiresAt
}

// ID derives the grant's audit identity from subject + action + resource +
// scope + recipient + mode. It excludes ExpiresAt: renewing a grant keeps its
// identity, so the audit trail never splits one grant in two.
func (g Grant) ID() string {
	h := sha256.New()
	for _, part := range []string{g.Subject, g.Action, g.Resource, g.Scope, g.Recipient, g.Mode} {
		h.Write([]byte(part))
		h.Write([]byte{0})
	}
	return hex.EncodeToString(h.Sum(nil)[:8])
}

// Matches reports whether the grant covers the action. Action matches exactly
// or by `*`; resource matches exactly, by `*`, or with a `:`-segmented prefix.
func (g Grant) Matches(a Action) bool {
	if g.Action != a.Action && g.Action != "*" {
		return false
	}
	if g.Resource == "*" || g.Resource == a.Resource {
		return true
	}
	return strings.HasPrefix(a.Resource, g.Resource+":")
}

// Decision is one verdict.
type Decision struct {
	Risk                 Risk   `json:"risk"`
	Allowed              bool   `json:"allowed"`
	NeedsApproval        bool   `json:"needs_approval"`
	RequiresSecondFactor bool   `json:"requires_second_factor"`
	Reason               string `json:"reason"`
	GrantID              string `json:"grant_id,omitempty"`
	PolicyVersion        uint32 `json:"policy_version"`
}

// baseRules map an action prefix to its base risk. The evaluation order is
// fixed; a configuration may override the table, not the order.
var baseRules = []struct {
	prefix string
	risk   Risk
}{
	{"fs.read", R0},
	{"fs.list", R0},
	{"fs.grep", R0},
	{"fs.find", R0},
	{"audit.", R0},
	{"echo", R0},
	{"meme.read", R0},
	{"skill.read", R0},
	{"fs.write", R2},
	{"fs.edit", R2},
	{"shell.exec", R2},
	{"connector.read", R1},
	{"location.read", R1},
	{"spend.log", R1},
	{"spend.read", R1},
	{"health.write", R1},
	{"memory.read", R1},
	{"memory.write", R1},
	{"soul.write", R1},
	{"project.read", R1},
	{"project.write", R1},
	{"craft.build", R1},
	{"task.dispatch", R1},
	{"task.steer", R1},
	{"task.cancel", R1},
	{"connector.write", R2},
	{"mcp.call", R2},
	{"agent.state", R1},
	{"web.fetch", R2},
	{"agent.delegate", R2},
	{"net.share", R2},
	{"federation.send", R2},
	{"calendar.write", R2},
	{"mail.send", R2},
	{"key.", R3},
	{"device.", R3},
	{"approval.", R3},
	{"grant.", R3},
	{"payment.", R3},
	{"federation.grant", R3},
}

var sensitiveMarkers = []string{
	"secret", "credential", "password", ".env", "id_rsa", ".ssh", "keychain", "token",
}

var irreversibleMarkers = []string{
	"rm -rf", "mkfs", "shutdown", "reboot", "drop table", "> /dev/",
}

// ApprovalMode is the user's global stance.
type ApprovalMode int

const (
	// ModeAsk: R1 auto, R2/R3 per-call confirmation.
	ModeAsk ApprovalMode = iota
	// ModeAllowAll: R1/R2 auto, R3 still hard confirmation.
	ModeAllowAll
)

func (m ApprovalMode) String() string {
	if m == ModeAllowAll {
		return "allow_all"
	}
	return "ask"
}

// Engine holds the grants and the R1 auto-allowlist.
type Engine struct {
	grants        []Grant
	autoR1        map[string]bool
	mode          ApprovalMode
	policyVersion uint32
	// WorkDir is the tool execution root. `fs.*` actions outside it are
	// denied outright — the boundary is not an approvable exception.
	WorkDir string
}

// NewEngine builds an engine over grants, all decisions Ask by default.
func NewEngine(grants []Grant) *Engine {
	return &Engine{
		grants:        grants,
		autoR1:        map[string]bool{},
		mode:          ModeAsk,
		policyVersion: 1,
	}
}

// PermissiveLocal is the default local policy: every R1 action auto-runs with
// an audit trail.
func PermissiveLocal() *Engine {
	e := NewEngine(nil)
	for _, rule := range baseRules {
		if rule.risk == R1 {
			e.autoR1[rule.prefix] = true
		}
	}
	return e
}

// SetApprovalMode switches the user's stance; it takes effect immediately.
func (e *Engine) SetApprovalMode(m ApprovalMode) { e.mode = m }

// Version reports the policy table version every decision carries.
func (e *Engine) Version() uint32 { return e.policyVersion }

// ApprovalMode reports the current stance.
func (e *Engine) ApprovalMode() ApprovalMode { return e.mode }

// BaseRisk computes the table risk of an action (a pure function).
func (e *Engine) BaseRisk(a Action) Risk {
	for _, rule := range baseRules {
		if strings.HasPrefix(a.Action, rule.prefix) {
			return rule.risk
		}
	}
	return R1
}

// escalate applies the dynamic rules: sensitivity, target, irreversibility.
func (e *Engine) escalate(a Action, risk Risk) (Risk, []string) {
	var why []string
	hay := normalizeForMarkers(strings.ToLower(a.Action + " " + a.Resource + " " + CanonicalJSON(a.Parameters)))
	for _, m := range sensitiveMarkers {
		if strings.Contains(hay, m) {
			risk = R3
			why = append(why, "命中敏感对象（密钥/凭证）→ 上调 R3")
			break
		}
	}
	for _, m := range irreversibleMarkers {
		if strings.Contains(hay, m) {
			risk = R3
			why = append(why, "命中不可逆操作 → 上调 R3")
			break
		}
	}
	if strings.HasPrefix(a.Resource, "/") &&
		(strings.Contains(a.Resource, "/etc/") || strings.Contains(a.Resource, "/System/") || strings.HasPrefix(a.Resource, "/usr/")) {
		if risk.order() < R2.order() {
			risk = R2
		}
		why = append(why, "资源位于系统目录 → 至少 R2")
	}
	return risk, why
}

// normalizeForMarkers strips quotes and variable names so a marker inside a
// string or after `$` still counts.
func normalizeForMarkers(text string) string {
	var out strings.Builder
	for i := 0; i < len(text); i++ {
		c := text[i]
		switch c {
		case '\'', '"', '\\', '`':
			continue
		case '$':
			continue
		default:
			out.WriteByte(c)
		}
	}
	return out.String()
}

// FSBoundaryViolation reports why an `fs.*` action leaves the work dir
// ("" = inside or not an fs action). Pure lexical normalization: absolute
// paths stay, relative paths join the root, `..` resolves segment by
// segment — so `../../etc/passwd` dies at the decision stage.
func (e *Engine) FSBoundaryViolation(a Action, workDir string) string {
	if !strings.HasPrefix(a.Action, "fs.") || workDir == "" {
		return ""
	}
	resource := strings.TrimSpace(a.Resource)
	if resource == "" {
		return ""
	}
	candidate := resource
	if !filepath.IsAbs(candidate) {
		candidate = filepath.Join(workDir, candidate)
	}
	norm := filepath.Clean(candidate)
	root := filepath.Clean(workDir)
	if norm == root || strings.HasPrefix(norm, root+string(filepath.Separator)) {
		return ""
	}
	return fmt.Sprintf("路径越界（%s 不在工作目录 %s 内），已拒绝", norm, root)
}

// Evaluate is EvaluateWithFloor with floor R0.
func (e *Engine) Evaluate(a Action, now int64) Decision {
	return e.EvaluateWithFloor(a, R0, now)
}

// EvaluateWithFloor judges an action. Floor is the tool's declared maximum
// risk: policy may raise it, never lower it.
func (e *Engine) EvaluateWithFloor(a Action, floor Risk, now int64) Decision {
	// The boundary precedes the grading: outside is denied outright, never
	// approvable.
	if reason := e.FSBoundaryViolation(a, e.WorkDir); reason != "" {
		return Decision{
			Risk: R3, Allowed: false, NeedsApproval: false,
			Reason: reason, PolicyVersion: e.policyVersion,
		}
	}

	base := e.BaseRisk(a).max(floor)
	risk, why := e.escalate(a, base)
	if floor.order() > e.BaseRisk(a).order() {
		why = append([]string{fmt.Sprintf("基础分级 %s（%s；工具声明下限 %s）", base, a.Action, floor)}, why...)
	} else {
		why = append([]string{fmt.Sprintf("基础分级 %s（%s）", base, a.Action)}, why...)
	}

	var grantID string
	var grantMode string
	var grantScope string
	for _, g := range e.grants {
		if g.Matches(a) && !g.IsExpired(now) {
			grantID = g.ID()
			grantMode = g.Mode
			grantScope = g.Scope
			break
		}
	}

	var allowed, needsApproval bool
	switch risk {
	case R0:
		allowed, needsApproval = true, false
	case R1:
		auto := grantID != "" || e.autoR1[a.Action]
		if auto {
			why = append(why, "R1 已授权 → 自动执行并留审计")
		} else {
			why = append(why, "R1 未在自动白名单 → 需确认")
		}
		allowed, needsApproval = auto, !auto
	case R2:
		if e.mode == ModeAllowAll {
			why = append(why, "全部允许模式 → R2 自动执行并留审计")
			allowed, needsApproval = true, false
		} else if grantID != "" && grantMode == "rule" && grantScope != "*" {
			why = append(why, fmt.Sprintf("命中持续规则 %s → 自动执行", grantScope))
			allowed, needsApproval = true, false
		} else {
			why = append(why, "R2 对外动作 → 逐次确认")
			allowed, needsApproval = false, true
		}
	default: // R3
		if e.mode == ModeAllowAll {
			why = append(why, "R3 高影响副作用 → 全部允许模式仍强制确认（可能要求二次认证）")
		} else {
			why = append(why, "R3 高影响副作用 → 强制确认（可能要求二次认证）")
		}
		allowed, needsApproval = false, true
	}

	return Decision{
		Risk:                 risk,
		Allowed:              allowed,
		NeedsApproval:        needsApproval,
		RequiresSecondFactor: risk.RequiresSecondFactor() && needsApproval,
		Reason:               strings.Join(why, "；"),
		GrantID:              grantID,
		PolicyVersion:        e.policyVersion,
	}
}

// NowMS is the clock every caller shares, so tests can pin it.
func NowMS() int64 { return time.Now().UnixMilli() }
