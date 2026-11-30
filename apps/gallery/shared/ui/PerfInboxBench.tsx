import { Text, View, mount, signal } from "nsgo"
import { liveTaskInbox, liveTasks, type LiveTask, type LiveTaskInboxItem, type TaskResumeResult } from "./src/bridge"
import { TasksPage } from "./src/components/SidePanelTabs"

const taskCount = 120
const runCount = 40
const tasks: LiveTask[] = Array.from({ length: taskCount }, (_, i) => ({
  id: `task-${String(i).padStart(8, "0")}`,
  title: `benchmark-${i}`,
  state: "interrupted",
  needs_human: false,
  updated_at: i,
}))
const runItems: LiveTaskInboxItem[] = Array.from({ length: runCount }, (_, i) => ({
  run_id: `run-${String(i).padStart(8, "0")}`,
  task_id: tasks[i].id,
  step_id: "step-1",
  title: `基准待办-${String(i).padStart(3, "0")}`,
  status: "waiting_user",
  can_resume: i === 0,
}))

liveTasks.set(tasks)
liveTaskInbox.set(runItems)

function BenchApp() {
  const failed = signal(false)
  const update = () => {
    failed.set(!failed())
    liveTaskInbox.set(runItems.map((item, i) => i === 0
      ? { ...item, status: failed() ? "failed" : "waiting_user" }
      : item))
  }
  const noResumeResult = (): TaskResumeResult | null => null
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View role="button" accessibilityLabel="更新基准快照" onPress={update}>
        <Text>更新基准快照</Text>
      </View>
      <TasksPage
        onOpen={() => {}}
        onContinue={() => {}}
        onResume={() => {}}
        resumeResult={noResumeResult}
      />
    </View>
  )
}

mount(BenchApp)
