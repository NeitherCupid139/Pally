module: apps/cli/app/
level: L2
parent: ../../AGENTS.md
members:
  app.go: 同进程业务门面的生命周期与 Slack 双身份入口，导出 App、Options
  tasks.go: 任务、审批与事件的只读/动作门面，导出 Task、TaskEvent、Approval
protocol: 变更时更新此头部，然后检查 CLAUDE.md
