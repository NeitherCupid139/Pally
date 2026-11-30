// Headless app fixture for task-inbox-ui.test.tsx; not imported by App.tsx.
import { Text, View, mount } from "nsgo"
import { liveTaskInbox, liveTasks, type LiveTask, type LiveTaskInboxItem, type TaskResumeResult } from "./src/bridge"
import { TasksPage } from "./src/components/SidePanelTabs"

const tasks: LiveTask[] = Array.from({ length: 120 }, (_, i) => ({
  id: `t${String(i).padStart(7, "0")}x`,
  title: `correctness-${i}`,
  state: "interrupted",
  needs_human: false,
  updated_at: i,
}))
const runItems: LiveTaskInboxItem[] = Array.from({ length: 40 }, (_, i) => ({
  run_id: `run-${String(i).padStart(8, "0")}`,
  task_id: tasks[i].id.slice(0, 8),
  step_id: "step-1",
  title: `运行待办-${String(i).padStart(3, "0")}`,
  status: "waiting_user",
  can_resume: i === 0,
}))

liveTasks.set(tasks)
liveTaskInbox.set(runItems)

function Action(props: { label: string; onPress: () => void }) {
  return (
    <View role="button" accessibilityLabel={props.label} onPress={props.onPress}>
      <Text>{props.label}</Text>
    </View>
  )
}

function CorrectnessApp() {
  const promoteTask = () => {
    const promotedId = tasks[40].id
    liveTasks.set(liveTasks().map((task) =>
      task.id === promotedId ? { ...task, updated_at: 1000 } : task,
    ))
  }
  const changeResumeTaskState = () => {
    const resumeTaskId = tasks[0].id
    liveTasks.set(liveTasks().map((task) =>
      task.id === resumeTaskId ? { ...task, state: "waiting_user" } : task,
    ))
  }
  const noResumeResult = (): TaskResumeResult | null => null

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <Action label="调整任务排序" onPress={promoteTask} />
      <Action label="改变恢复任务状态" onPress={changeResumeTaskState} />
      <TasksPage
        onOpen={() => {}}
        onContinue={() => {}}
        onResume={() => {}}
        resumeResult={noResumeResult}
      />
    </View>
  )
}

mount(CorrectnessApp)
