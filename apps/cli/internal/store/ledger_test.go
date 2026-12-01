package store

import (
	"path/filepath"
	"testing"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	st, err := Open(filepath.Join(t.TempDir(), "pally.db"))
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if _, err := st.InsertTask(Task{ID: "task-1", Title: "t", Prompt: "p"}); err != nil {
		t.Fatalf("insert: %v", err)
	}
	return st
}

func TestBeginRunReusesActiveRun(t *testing.T) {
	st := newTestStore(t)
	first, err := st.BeginRun("task-1")
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	if first.Status != string(RunRunning) {
		t.Fatalf("status = %s, want running", first.Status)
	}
	second, err := st.BeginRun("task-1")
	if err != nil {
		t.Fatalf("begin 2: %v", err)
	}
	if second.ID != first.ID {
		t.Fatalf("active run not reused: %s != %s", second.ID, first.ID)
	}
}

func TestPrepareStepLifecycle(t *testing.T) {
	st := newTestStore(t)
	run, _ := st.BeginRun("task-1")

	step, err := st.PrepareRunStep(run.ID, "write-abc", "write", string(ActionTypeIrreversible), "hash1")
	if err != nil {
		t.Fatalf("prepare: %v", err)
	}
	if StepState(step.Status) != StepPrepared {
		t.Fatalf("status = %s, want prepared", step.Status)
	}
	// The idempotency key is the step id: run:{run}:step:{hash(logical)}.
	if step.ID != IdempotencyKey(run.ID, "write-abc") {
		t.Fatalf("step id %s is not the key", step.ID)
	}
	// Same logical step, different params → refused.
	if _, err := st.PrepareRunStep(run.ID, "write-abc", "write", string(ActionTypeIrreversible), "hash2"); err == nil {
		t.Fatal("param change under same logical id must be refused")
	}
	if err := st.MarkStepDispatched(step.ID); err != nil {
		t.Fatalf("dispatch: %v", err)
	}
	// Dispatched steps refuse a re-send.
	if _, err := st.PrepareRunStep(run.ID, "write-abc", "write", string(ActionTypeIrreversible), "hash1"); err == nil {
		t.Fatal("dispatched step must refuse a re-send")
	}
	// A completed step never re-dispatches.
	if err := st.IdempotentRecord(step.IdempotencyKey, "write", "done"); err != nil {
		t.Fatalf("record: %v", err)
	}
	if err := st.CompleteRunStep(step.ID); err != nil {
		t.Fatalf("complete: %v", err)
	}
	again, err := st.PrepareRunStep(run.ID, "write-abc", "write", string(ActionTypeIrreversible), "hash1")
	if err != nil {
		t.Fatalf("re-prepare completed: %v", err)
	}
	if StepState(again.Status) != StepCompleted {
		t.Fatalf("completed step returned %s", again.Status)
	}
}

func TestPreparedStepCannotCompleteWithoutRecord(t *testing.T) {
	st := newTestStore(t)
	run, _ := st.BeginRun("task-1")
	// The crash-window guard: a step that never dispatched has no confirmed
	// result, so a completion claim without an idempotency record is refused
	// (the Rust backend's complete_run_step rule for prepared steps).
	step, _ := st.PrepareRunStep(run.ID, "r1", "read", string(ActionTypeReadOnly), "h")
	if err := st.CompleteRunStep(step.ID); err == nil {
		t.Fatal("prepared step without a confirmed result must not complete")
	}
	// A dispatched step completes with the record written first (the normal
	// success ordering: record → complete).
	_ = st.MarkStepDispatched(step.ID)
	if err := st.IdempotentRecord(step.IdempotencyKey, "read", "ok"); err != nil {
		t.Fatalf("record: %v", err)
	}
	if err := st.CompleteRunStep(step.ID); err != nil {
		t.Fatalf("dispatched step with record must complete: %v", err)
	}
}

func TestUncertainParksRun(t *testing.T) {
	st := newTestStore(t)
	run, _ := st.BeginRun("task-1")
	step, _ := st.PrepareRunStep(run.ID, "w1", "write", string(ActionTypeIrreversible), "h")
	_ = st.MarkStepDispatched(step.ID)
	if err := st.MarkStepUncertain("task-1", step.ID); err != nil {
		t.Fatalf("uncertain: %v", err)
	}
	status, _ := st.RunStatus(run.ID)
	if status != string(RunWaitingUser) {
		t.Fatalf("run status = %s, want waiting_user", status)
	}
	// A parked run refuses new dispatch.
	if _, err := st.PrepareRunStep(run.ID, "w2", "write", string(ActionTypeIrreversible), "h2"); err == nil {
		t.Fatal("parked run must refuse new steps")
	}
	// But the uncertain step replays into completion once a result is known.
	if _, err := st.PrepareRunStep(run.ID, "w1", "write", string(ActionTypeIrreversible), "h"); err == nil {
		t.Fatal("uncertain step must refuse a re-send until reconciled")
	}
	has, _ := st.HasUncertainSteps(run.ID)
	if !has {
		t.Fatal("run should report uncertain steps")
	}
}

func TestIdempotencyRoundtrip(t *testing.T) {
	st := newTestStore(t)
	if _, ok, _ := st.IdempotentLookup("k"); ok {
		t.Fatal("unknown key must miss")
	}
	if err := st.IdempotentRecord("k", "read", "result"); err != nil {
		t.Fatalf("record: %v", err)
	}
	got, ok, err := st.IdempotentLookup("k")
	if err != nil || !ok || got != "result" {
		t.Fatalf("lookup = %q %v %v", got, ok, err)
	}
}

func TestFailedNonRetryableWriteNeedsPerson(t *testing.T) {
	st := newTestStore(t)
	run, _ := st.BeginRun("task-1")
	step, _ := st.PrepareRunStep(run.ID, "w", "bash", string(ActionTypeIrreversible), "h")
	_ = st.MarkStepDispatched(step.ID)
	if err := st.FailRunStep(step.ID); err != nil {
		t.Fatalf("fail: %v", err)
	}
	// A failed irreversible write refuses a retry.
	if _, err := st.PrepareRunStep(run.ID, "w", "bash", string(ActionTypeIrreversible), "h"); err == nil {
		t.Fatal("failed write must need a person")
	}
	// A failed read-only step may retry.
	r2, _ := st.PrepareRunStep(run.ID, "r", "read", string(ActionTypeReadOnly), "h2")
	_ = st.MarkStepDispatched(r2.ID)
	if err := st.FailRunStep(r2.ID); err != nil {
		t.Fatalf("fail read: %v", err)
	}
	if _, err := st.PrepareRunStep(run.ID, "r", "read", string(ActionTypeReadOnly), "h2"); err != nil {
		t.Fatalf("failed read must retry: %v", err)
	}
}

func TestSoulRoundtrip(t *testing.T) {
	st := newTestStore(t)
	if _, found, _ := st.SoulGet("b1"); found {
		t.Fatal("absent soul must miss")
	}
	if err := st.SoulSet("b1", "说话简短"); err != nil {
		t.Fatalf("set: %v", err)
	}
	got, found, err := st.SoulGet("b1")
	if err != nil || !found || got != "说话简短" {
		t.Fatalf("get = %q %v %v", got, found, err)
	}
	// An empty write deletes the row.
	if err := st.SoulSet("b1", "  "); err != nil {
		t.Fatalf("clear: %v", err)
	}
	if _, found, _ := st.SoulGet("b1"); found {
		t.Fatal("empty write must delete the soul")
	}
}

func TestUsageDailyAggregatesAndFilters(t *testing.T) {
	st := newTestStore(t)
	if _, err := st.InsertTask(Task{ID: "t-bot1", Title: "bot:b1: 任务", Prompt: "p"}); err != nil {
		t.Fatalf("insert: %v", err)
	}
	if _, err := st.InsertTask(Task{ID: "t-other", Title: "别的任务", Prompt: "p"}); err != nil {
		t.Fatalf("insert: %v", err)
	}
	now := nowMS()
	for _, r := range []UsageRecord{
		{TaskID: "t-bot1", Provider: "p", Model: "m", TotalTokens: 100, CostUSD: 0.01, CreatedAt: now},
		{TaskID: "t-bot1", Provider: "p", Model: "m", TotalTokens: 200, CostUSD: 0.02, CreatedAt: now},
		{TaskID: "t-other", Provider: "p", Model: "m", TotalTokens: 50, CreatedAt: now},
	} {
		if err := st.InsertUsage(r); err != nil {
			t.Fatalf("insert usage: %v", err)
		}
	}
	all, err := st.UsageDaily(now-86400000, "")
	if err != nil || len(all) != 1 || all[0].Calls != 3 || all[0].Tokens != 350 {
		t.Fatalf("all = %+v %v", all, err)
	}
	only, err := st.UsageDaily(now-86400000, "bot:b1:")
	if err != nil || len(only) != 1 || only[0].Calls != 2 || only[0].Tokens != 300 {
		t.Fatalf("filtered = %+v %v", only, err)
	}
}

func TestMemoryLifecycle(t *testing.T) {
	st := newTestStore(t)
	if err := st.RegisterAgent("b1", "Nova"); err != nil {
		t.Fatalf("register: %v", err)
	}
	if ok, _ := st.AgentRegistered("b1"); !ok {
		t.Fatal("agent must be registered")
	}
	m, err := st.MemoryCreate("b1", "喜欢简短回复", 0)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	list, err := st.MemoryList("b1", 10)
	if err != nil || len(list) != 1 || list[0].Content != "喜欢简短回复" {
		t.Fatalf("list = %+v %v", list, err)
	}
	if ok, _ := st.MemoryUpdate("b1", m.ID, "喜欢极简回复", 0); !ok {
		t.Fatal("update must hit")
	}
	if ok, _ := st.MemoryUpdate("other", m.ID, "x", 0); ok {
		t.Fatal("another agent must not update")
	}
	if ok, _ := st.MemoryDelete("b1", m.ID); !ok {
		t.Fatal("delete must hit")
	}
	if list, _ := st.MemoryList("b1", 10); len(list) != 0 {
		t.Fatalf("list after delete = %+v", list)
	}
}

func TestSchedulesLifecycle(t *testing.T) {
	st := newTestStore(t)
	sc, err := st.ScheduleSave(Schedule{Title: "晨报", Prompt: "汇总", CronExpr: "0 9 * * *"})
	if err != nil {
		t.Fatalf("save: %v", err)
	}
	list, _ := st.ScheduleList()
	if len(list) != 1 || list[0].ID != sc.ID {
		t.Fatalf("list = %+v", list)
	}
	if ok, _ := st.ScheduleToggle(sc.ID, true); !ok {
		t.Fatal("toggle must hit")
	}
	if list, _ := st.ScheduleList(); !list[0].Enabled {
		t.Fatal("toggle did not persist")
	}
	if ok, _ := st.ScheduleDelete(sc.ID); !ok {
		t.Fatal("delete must hit")
	}
	if list, _ := st.ScheduleList(); len(list) != 0 {
		t.Fatalf("list after delete = %+v", list)
	}
}

func TestPrefsRoundtrip(t *testing.T) {
	st := newTestStore(t)
	if _, ok, _ := st.PrefGet("notifications"); ok {
		t.Fatal("absent pref must miss")
	}
	if err := st.PrefSet("notifications", `{"notify_approvals":false}`); err != nil {
		t.Fatalf("set: %v", err)
	}
	got, ok, err := st.PrefGet("notifications")
	if err != nil || !ok || got != `{"notify_approvals":false}` {
		t.Fatalf("get = %q %v %v", got, ok, err)
	}
}

func TestChatFeedAppendAndRead(t *testing.T) {
	st := newTestStore(t)
	u, err := st.ChatAppend("b1", "user", "你好", "")
	if err != nil {
		t.Fatalf("append user: %v", err)
	}
	a, err := st.ChatAppend("b1", "assistant", "在的", "")
	if err != nil {
		t.Fatalf("append assistant: %v", err)
	}
	if a.Seq <= u.Seq {
		t.Fatalf("seq must increase: %d then %d", u.Seq, a.Seq)
	}
	rows, err := st.ChatMessages("b1", 0, 10)
	if err != nil || len(rows) != 2 {
		t.Fatalf("messages = %+v %v", rows, err)
	}
	after, err := st.ChatMessages("b1", u.Seq, 10)
	if err != nil || len(after) != 1 || after[0].Text != "在的" {
		t.Fatalf("after = %+v %v", after, err)
	}
	// Another bot's feed is isolated.
	if rows, _ := st.ChatMessages("other", 0, 10); len(rows) != 0 {
		t.Fatalf("other bot feed = %+v", rows)
	}
}

func TestAgentWorkDirBinding(t *testing.T) {
	st := newTestStore(t)
	if dir, _ := st.AgentWorkDir("b1"); dir != "" {
		t.Fatalf("unbound dir = %q", dir)
	}
	if err := st.AgentSetWorkDir("b1", "/tmp"); err != nil {
		t.Fatalf("set: %v", err)
	}
	if dir, _ := st.AgentWorkDir("b1"); dir != "/tmp" {
		t.Fatalf("dir = %q", dir)
	}
	// Reserved / invalid ids are refused.
	if err := st.AgentSetWorkDir(LegacySharedAgentID, "/tmp"); err == nil {
		t.Fatal("legacy_shared must be refused")
	}
	if err := st.AgentSetWorkDir("bad/id", "/tmp"); err == nil {
		t.Fatal("path-like id must be refused")
	}
	// An empty dir clears the binding.
	if err := st.AgentSetWorkDir("b1", ""); err != nil {
		t.Fatalf("clear: %v", err)
	}
	if dir, _ := st.AgentWorkDir("b1"); dir != "" {
		t.Fatalf("cleared dir = %q", dir)
	}
}

func TestSkillsFileLifecycle(t *testing.T) {
	st := newTestStore(t)
	sk, err := st.SkillSave(Skill{Name: "写作", Instructions: "先列提纲", Enabled: true})
	if err != nil {
		t.Fatalf("save: %v", err)
	}
	list, err := st.SkillsFile()
	if err != nil || len(list) != 1 || list[0].Name != "写作" {
		t.Fatalf("list = %+v %v", list, err)
	}
	if ok, _ := st.SkillToggle(sk.ID, false); !ok {
		t.Fatal("toggle must hit")
	}
	if list, _ := st.SkillsFile(); list[0].Enabled {
		t.Fatal("toggle did not persist")
	}
	if ok, _ := st.SkillRemove(sk.ID); !ok {
		t.Fatal("remove must hit")
	}
	if list, _ := st.SkillsFile(); len(list) != 0 {
		t.Fatalf("list after remove = %+v", list)
	}
}

func TestMCPFileLifecycle(t *testing.T) {
	st := newTestStore(t)
	if err := st.MCPSave("fs", MCPServer{Command: "npx", Args: []string{"-y"}, Env: map[string]string{"A": "1"}}); err != nil {
		t.Fatalf("save: %v", err)
	}
	servers, err := st.MCPServers()
	if err != nil || len(servers) != 1 || servers["fs"].Command != "npx" {
		t.Fatalf("servers = %+v %v", servers, err)
	}
	if ok, _ := st.MCPRemove("fs"); !ok {
		t.Fatal("remove must hit")
	}
	if servers, _ := st.MCPServers(); len(servers) != 0 {
		t.Fatalf("servers after remove = %+v", servers)
	}
}

func TestChatDeleteBySeq(t *testing.T) {
	st := newTestStore(t)
	u, _ := st.ChatAppend("b1", "user", "一", "")
	a, _ := st.ChatAppend("b1", "assistant", "二", "")
	if n, err := st.ChatDelete("b1", []int64{u.Seq, a.Seq}); err != nil || n != 2 {
		t.Fatalf("delete = %d %v", n, err)
	}
	if rows, _ := st.ChatMessages("b1", 0, 10); len(rows) != 0 {
		t.Fatalf("rows after delete = %+v", rows)
	}
}

func TestModelProfilesLifecycle(t *testing.T) {
	st := newTestStore(t)
	if list, _ := st.ModelProfileList(); len(list) != 0 {
		t.Fatalf("initial profiles = %+v", list)
	}
	p, err := st.ModelProfileUpsert(ModelProfile{Provider: "openai", Model: "gpt-4o", Label: "主力"})
	if err != nil {
		t.Fatalf("upsert: %v", err)
	}
	list, err := st.ModelProfileList()
	if err != nil || len(list) != 1 || list[0].Provider != "openai" {
		t.Fatalf("list = %+v %v", list, err)
	}
	// Upsert by id updates in place.
	p.Label = "备用"
	if _, err := st.ModelProfileUpsert(p); err != nil {
		t.Fatalf("upsert 2: %v", err)
	}
	list, _ = st.ModelProfileList()
	if len(list) != 1 || list[0].Label != "备用" {
		t.Fatalf("list after update = %+v", list)
	}
}

func TestMemoryMigrateFromLegacy(t *testing.T) {
	st := newTestStore(t)
	// A legacy shared row is written with the reserved agent id.
	m, err := st.MemoryCreate(LegacySharedAgentID, "旧共享事实", 0)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if ok, _ := st.MemoryMigrate("b1", m.ID); !ok {
		t.Fatal("migrate must hit")
	}
	if ok, _ := st.MemoryMigrate("b1", m.ID); ok {
		t.Fatal("second migrate must miss")
	}
}

func TestCollaborationGroupLifecycle(t *testing.T) {
	st := newTestStore(t)
	g, err := st.CollabCreateGroup("local", "项目组", []string{"b1", "b2"}, "g1")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if len(g.Members) != 3 {
		t.Fatalf("members = %+v", g.Members)
	}
	if _, err := st.CollabSendMessage(g.ID, "user", "local", "大家好", "m1"); err != nil {
		t.Fatalf("send: %v", err)
	}
	a, err := st.CollabCreateAssignment(g.ID, "local", "b1", "整理纪要", "a1")
	if err != nil {
		t.Fatalf("assignment: %v", err)
	}
	if ok, _ := st.CollabSetAssignmentStatus(a.ID, "accepted"); !ok {
		t.Fatal("status update must hit")
	}
	read, err := st.CollabGroup(g.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if len(read.Messages) != 1 || read.Messages[0].Body != "大家好" {
		t.Fatalf("messages = %+v", read.Messages)
	}
	if len(read.Tasks) != 1 || read.Tasks[0].Status != "accepted" {
		t.Fatalf("tasks = %+v", read.Tasks)
	}
	events, err := st.CollabEvents(0, 10)
	if err != nil || len(events) != 3 {
		t.Fatalf("events = %+v %v", events, err)
	}
}

func TestCollabPreviewNarrowsActions(t *testing.T) {
	st := newTestStore(t)
	g, _ := st.CollabCreateGroup("local", "组", []string{"b1"}, "g1")
	m, _ := st.CollabSendMessage(g.ID, "user", "local", "上下文正文", "m1")
	p, err := st.CollabCreatePreview("local", g.ID, "b1", []string{m.ID},
		[]string{"read_context", "summarize", "bogus"})
	if err != nil {
		t.Fatalf("preview: %v", err)
	}
	if len(p.EffectiveActions) != 2 || len(p.DeniedActions) != 1 || p.DeniedActions[0] != "bogus" {
		t.Fatalf("actions = %+v / %+v", p.EffectiveActions, p.DeniedActions)
	}
	if p.AccessMode != "scoped" {
		t.Fatalf("mode = %s", p.AccessMode)
	}
	if len(p.Items) != 1 || p.Items[0].Kind != "message" {
		t.Fatalf("items = %+v", p.Items)
	}
	// A non-member recipient is refused.
	if _, err := st.CollabCreatePreview("local", g.ID, "stranger", []string{m.ID}, nil); err == nil {
		t.Fatal("non-member must be refused")
	}
	// A message from another group is refused.
	if _, err := st.CollabCreatePreview("local", g.ID, "b1", []string{"nope"}, nil); err == nil {
		t.Fatal("foreign message must be refused")
	}
}

func TestCollabDelegateRequiresMemberAndParent(t *testing.T) {
	st := newTestStore(t)
	g, _ := st.CollabCreateGroup("local", "组", []string{"b1"}, "g1")
	parent, _ := st.CollabCreateAssignment(g.ID, "local", "b1", "父任务", "a1")
	child, err := st.CollabDelegate(g.ID, "local", "b1", "子任务", parent.ID, "a2")
	if err != nil {
		t.Fatalf("delegate: %v", err)
	}
	if child.Status != "pending" {
		t.Fatalf("child status = %s", child.Status)
	}
	if _, err := st.CollabDelegate(g.ID, "local", "stranger", "x", parent.ID, "a3"); err == nil {
		t.Fatal("non-member must be refused")
	}
	if _, err := st.CollabDelegate(g.ID, "local", "b1", "x", "missing", "a4"); err == nil {
		t.Fatal("missing parent must be refused")
	}
}

func TestToolCallsSinceFiltersByTime(t *testing.T) {
	st := newTestStore(t)
	before, _ := st.ToolCallsSince(nowMS()+1000, 10)
	if len(before) != 0 {
		t.Fatalf("future window = %+v", before)
	}
	if _, err := st.AppendEvent("task-1", KindToolStarted, map[string]any{
		"type": KindToolStarted, "tool": "read", "idempotency_key": "k", "params_hash": "h",
	}); err != nil {
		t.Fatal(err)
	}
	got, err := st.ToolCallsSince(0, 10)
	if err != nil || len(got) != 1 || got[0] != "read" {
		t.Fatalf("calls = %+v %v", got, err)
	}
}

func TestFederationReadSurface(t *testing.T) {
	st := newTestStore(t)
	peers, _ := st.FedPeers()
	if len(peers) != 0 {
		t.Fatalf("peers = %+v", peers)
	}
	rules, _ := st.FedRules()
	if len(rules) != 0 {
		t.Fatalf("rules = %+v", rules)
	}
	inbox, _ := st.FedInbox(10)
	if len(inbox) != 0 {
		t.Fatalf("inbox = %+v", inbox)
	}
	if ok, _ := st.FedMarkRead("nope"); ok {
		t.Fatal("unknown message must miss")
	}
	if ok, _ := st.FedRevokeRule("nope"); ok {
		t.Fatal("unknown rule must miss")
	}
}

func TestProjectLifecycle(t *testing.T) {
	st := newTestStore(t)
	p, err := st.ProjectCreate("Pally", "/tmp/pally")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	list, _ := st.ProjectList(false)
	if len(list) != 1 || list[0].Name != "Pally" {
		t.Fatalf("list = %+v", list)
	}
	if _, err := st.ProjectCreate("Pally", "/tmp/other"); err == nil {
		t.Fatal("duplicate name must be refused")
	}
	doc, err := st.ProjectDocSave(p.ID, "约定", "正文")
	if err != nil {
		t.Fatalf("doc save: %v", err)
	}
	// Same title overwrites in place (id unchanged).
	again, _ := st.ProjectDocSave(p.ID, "约定", "新正文")
	if again.ID != doc.ID {
		t.Fatalf("doc id changed: %s != %s", again.ID, doc.ID)
	}
	docs, _ := st.ProjectDocs(p.ID)
	if len(docs) != 1 || docs[0].Body != "新正文" {
		t.Fatalf("docs = %+v", docs)
	}
	if ok, _ := st.ProjectDocRemove(p.ID, "约定"); !ok {
		t.Fatal("remove must hit")
	}
	if docs, _ := st.ProjectDocs(p.ID); len(docs) != 0 {
		t.Fatalf("docs after remove = %+v", docs)
	}
}

func TestSuggestionDecide(t *testing.T) {
	st := newTestStore(t)
	list, _ := st.SuggestionList("pending", 10)
	if len(list) != 0 {
		t.Fatalf("suggestions = %+v", list)
	}
	if ok, _ := st.SuggestionDecide("nope", "accept"); ok {
		t.Fatal("unknown suggestion must miss")
	}
}

func TestNotificationsPendingAndAck(t *testing.T) {
	st := newTestStore(t)
	list, _ := st.PendingNotifications(10)
	if len(list) != 0 {
		t.Fatalf("notifications = %+v", list)
	}
	if n, _ := st.AckNotifications(nil); n != 0 {
		t.Fatalf("ack empty = %d", n)
	}
}

func TestCompactChatKeepsSummaryAtAnchor(t *testing.T) {
	st := newTestStore(t)
	var rows []ChatMessage
	for i := 0; i < 10; i++ {
		m, _ := st.ChatAppend("b1", "user", "消息", "")
		rows = append(rows, m)
	}
	seqs := []int64{rows[0].Seq, rows[1].Seq, rows[2].Seq, rows[3].Seq}
	if err := st.CompactChat("b1", seqs, "摘要"); err != nil {
		t.Fatalf("compact: %v", err)
	}
	left, _ := st.ChatMessages("b1", 0, 100)
	if len(left) != 7 {
		t.Fatalf("rows = %d", len(left))
	}
	// The summary sits at the last compacted seq, so it reads before the kept
	// rows rather than jumping to the end.
	if left[0].Role != "event" || left[0].Text != "摘要" || left[0].Seq != rows[3].Seq {
		t.Fatalf("summary row = %+v", left[0])
	}
}
