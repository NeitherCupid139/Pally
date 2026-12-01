package policy

import (
	"strings"
	"testing"
)

func TestBaseRiskTable(t *testing.T) {
	cases := map[string]Risk{
		"fs.read":        R0,
		"fs.list":        R0,
		"fs.grep":        R0,
		"echo":           R0,
		"fs.write":       R2,
		"fs.edit":        R2,
		"shell.exec":     R2,
		"connector.read": R1,
		"memory.write":   R1,
		"mcp.call":       R2,
		"web.fetch":      R2,
		"key.rotate":     R3,
		"device.revoke":  R3,
		"payment.charge": R3,
		// Unknown actions fall back to R1.
		"something.else": R1,
	}
	for action, want := range cases {
		got := NewEngine(nil).BaseRisk(NewAction(action, "", nil))
		if got != want {
			t.Errorf("BaseRisk(%q) = %s, want %s", action, got, want)
		}
	}
}

func TestFloorCanOnlyRaise(t *testing.T) {
	e := PermissiveLocal()
	// A read with a floor of R2 is graded R2.
	d := e.EvaluateWithFloor(NewAction("fs.read", "a.txt", nil), R2, 0)
	if d.Risk != R2 {
		t.Fatalf("risk = %s, want R2 (floor raises)", d.Risk)
	}
	if !strings.Contains(d.Reason, "工具声明下限 R2") {
		t.Fatalf("reason should name the floor: %s", d.Reason)
	}
}

func TestSensitiveMarkerEscalatesToR3(t *testing.T) {
	e := PermissiveLocal()
	d := e.Evaluate(NewAction("fs.read", "/work/.env", nil), 0)
	if d.Risk != R3 {
		t.Fatalf("risk = %s, want R3 (a credential file)", d.Risk)
	}
	if !strings.Contains(d.Reason, "敏感对象") {
		t.Fatalf("reason should explain the escalation: %s", d.Reason)
	}
}

func TestIrreversibleMarkerEscalatesToR3(t *testing.T) {
	e := PermissiveLocal()
	d := e.Evaluate(NewAction("shell.exec", "", map[string]any{"command": "rm -rf /"}), 0)
	if d.Risk != R3 {
		t.Fatalf("risk = %s, want R3 (an irreversible command)", d.Risk)
	}
}

func TestWorkDirBoundaryDeniesTraversal(t *testing.T) {
	e := PermissiveLocal()
	e.WorkDir = "/work"
	// Inside: fine.
	if reason := e.FSBoundaryViolation(NewAction("fs.write", "a.txt", nil), "/work"); reason != "" {
		t.Fatalf("inside the root should pass: %s", reason)
	}
	// Traversal out: denied, and not approvable.
	d := e.Evaluate(NewAction("fs.write", "../../etc/passwd", nil), 0)
	if d.Allowed || d.NeedsApproval {
		t.Fatalf("traversal must be denied outright: %+v", d)
	}
	if !strings.Contains(d.Reason, "路径越界") {
		t.Fatalf("reason should say why: %s", d.Reason)
	}
}

func TestParamsHashIsOrderInsensitive(t *testing.T) {
	a := NewAction("fs.write", "a.txt", map[string]any{"b": 1, "a": 2})
	b := NewAction("fs.write", "a.txt", map[string]any{"a": 2, "b": 1})
	if a.ParametersHash() != b.ParametersHash() {
		t.Fatal("the same parameters in a different key order must hash the same")
	}
	c := NewAction("fs.write", "a.txt", map[string]any{"a": 2, "b": 3})
	if a.ParametersHash() == c.ParametersHash() {
		t.Fatal("different parameters must hash differently")
	}
}

func TestGrantIDStableAcrossRenewal(t *testing.T) {
	a := Grant{Subject: "u1", Action: "fs.read", Resource: "work", Scope: "work", ExpiresAt: 1_000, Mode: "always"}
	b := Grant{Subject: "u1", Action: "fs.read", Resource: "work", Scope: "work", ExpiresAt: 9_999, Mode: "always"}
	if a.ID() != b.ID() {
		t.Fatal("renewal must not change a grant's identity")
	}
	if len(a.ID()) != 16 {
		t.Fatalf("id = %q, want 16 hex chars", a.ID())
	}
	other := Grant{Subject: "u2", Action: "fs.read", Resource: "work", Scope: "work", ExpiresAt: 1_000, Mode: "always"}
	if a.ID() == other.ID() {
		t.Fatal("a different subject is a different grant")
	}
}

func TestGrantMatchingRules(t *testing.T) {
	cases := []struct {
		grantResource, actionResource string
		want                          bool
	}{
		{"bot:peer", "bot:peer", true},
		{"bot", "bot:peer", true},
		{"bot", "bot2:peer", false},
		{"/tmp", "/tmp/a.txt", false}, // no colon boundary: path grants are exact
		{"*", "anything", true},
	}
	for _, c := range cases {
		g := Grant{Action: "fs.read", Resource: c.grantResource}
		got := g.Matches(NewAction("fs.read", c.actionResource, nil))
		if got != c.want {
			t.Errorf("grant resource %q vs action resource %q = %v, want %v",
				c.grantResource, c.actionResource, got, c.want)
		}
	}
}

func TestExpiredGrantIsNoGrant(t *testing.T) {
	// An R1 action only auto-runs with a valid grant (it is not on the auto
	// list), so the expired grant must not open it.
	g := Grant{Action: "memory.write", Resource: "*", Scope: "ticket:title", ExpiresAt: 100, Mode: "rule"}
	e := NewEngine([]Grant{g})
	d := e.Evaluate(NewAction("memory.write", "x", nil), 200)
	if d.Allowed {
		t.Fatal("an expired grant must not auto-allow")
	}
	if d.GrantID != "" {
		t.Fatal("an expired grant must not be credited")
	}
	// The same grant, unexpired, does open it.
	live := Grant{Action: "memory.write", Resource: "*", Scope: "ticket:title", ExpiresAt: 1 << 62, Mode: "rule"}
	e2 := NewEngine([]Grant{live})
	d2 := e2.Evaluate(NewAction("memory.write", "x", nil), 200)
	if !d2.Allowed {
		t.Fatalf("a live grant should auto-allow R1: %+v", d2)
	}
}

func TestRuleGrantAutoAllowsNarrowScope(t *testing.T) {
	g := Grant{Action: "fs.read", Resource: "*", Scope: "ticket:title,time", ExpiresAt: 1 << 62, Mode: "rule"}
	e := NewEngine([]Grant{g})
	d := e.Evaluate(NewAction("fs.read", "x", nil), 0)
	if !d.Allowed {
		t.Fatalf("a rule grant with a narrow scope should auto-allow: %+v", d)
	}
	// A wildcard scope never auto-allows R2-class actions.
	wild := Grant{Action: "fs.read", Resource: "*", Scope: "*", ExpiresAt: 1 << 62, Mode: "rule"}
	e2 := NewEngine([]Grant{wild})
	d2 := e2.EvaluateWithFloor(NewAction("fs.read", "x", nil), R2, 0)
	if d2.Allowed || !d2.NeedsApproval {
		t.Fatalf("a wildcard-scope rule grant must not auto-allow R2: %+v", d2)
	}
}

func TestAllowAllFreesR2ButNeverR3(t *testing.T) {
	e := PermissiveLocal()
	e.SetApprovalMode(ModeAllowAll)
	r2 := e.Evaluate(NewAction("shell.exec", "ls", nil), 0)
	if !r2.Allowed {
		t.Fatalf("allow_all should auto-run R2: %+v", r2)
	}
	r3 := e.Evaluate(NewAction("key.rotate", "main", nil), 0)
	if r3.Allowed || !r3.NeedsApproval || !r3.RequiresSecondFactor {
		t.Fatalf("R3 stays a hard confirmation even under allow_all: %+v", r3)
	}
}

func TestDecisionIsExplainable(t *testing.T) {
	e := PermissiveLocal()
	d := e.Evaluate(NewAction("fs.write", "a.txt", nil), 0)
	if d.Reason == "" {
		t.Fatal("every decision must carry a reason")
	}
	if !strings.Contains(d.Reason, "基础分级") {
		t.Fatalf("the reason should name the base grading: %s", d.Reason)
	}
	if d.PolicyVersion == 0 {
		t.Fatal("the decision should record the policy version")
	}
}
