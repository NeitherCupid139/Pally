// [INPUT]: 依赖 nsgo 的 Text/token/View、./AssistantBadge、components/ui 的 Avatar/ButtonFace/Composer/Icon/Menu/MenuRadioGroup/MenuRadioItem、../task 的 Collaborator/ProjectOption/SELF_COLLABORATOR/TaskContext
// [OUTPUT]: 导出 NewTaskStage（上方悬挂动态助理工牌 + 欢迎标题 + 左侧紧挨的项目/分支向上菜单 + 右侧单人/多人并排协作者头像 + Composer）
// [POS]: mavis/components 的新建任务空态舞台。作为唯一真相源，同时被 MavisApp 主应用与 gallery/pages.tsx 画廊新建任务页复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
import { Avatar } from "../../components/ui/avatar";
import { ButtonFace } from "../../components/ui/button";
import { Composer } from "../../components/ui/composer";
import { Icon } from "../../components/ui/icon";
import { Menu, MenuRadioGroup, MenuRadioItem } from "../../components/ui/menu";
import { SELF_COLLABORATOR, type Collaborator, type ProjectOption, type TaskContext } from "../task";
import { AssistantBadge } from "./AssistantBadge";

export interface NewTaskStageProps {
  projects: ProjectOption[];
  projectId: string;
  onProjectChange: (projectId: string) => void;
  branch: string;
  onBranchChange: (branch: string) => void;
  collaborators?: Collaborator[];
  mode: string;
  onModeChange: (mode: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  draft: string;
  onDraft: (v: string) => void;
  onSubmit: (ctx: TaskContext) => void;
}

export function NewTaskStage(props: NewTaskStageProps) {
  const currentProject = () => props.projects.find((p) => p.id === props.projectId) ?? props.projects[0];
  const members = (): Collaborator[] => {
    const list = props.collaborators ?? currentProject().collaborators;
    return list && list.length > 0 ? list : [SELF_COLLABORATOR];
  };

  const handleSend = () => {
    const prompt = props.draft.trim();
    if (!prompt) return;
    const project = currentProject();
    props.onSubmit({
      prompt,
      projectId: project.id,
      projectName: project.name,
      branch: props.branch,
      mode: props.mode,
      model: props.model,
    });
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col items-center overflow-hidden px-6 pb-8">
      <AssistantBadge mode={props.mode} />
      <View class="mt-6 flex w-full max-w-[768px] flex-col items-center gap-4">
        <Text class="text-2xl font-semibold tracking-tight text-foreground">有什么可以帮你？</Text>
        <View class="flex w-full flex-col gap-2">
        <View class="flex flex-row items-center justify-between gap-2 px-1">
          <View class="flex flex-row items-center gap-1">
            <Menu
              placement="top"
              align="start"
              accessibilityLabel="选择项目"
              trigger={
                <ButtonFace variant="ghost" size="sm" class="gap-1.5 px-2">
                  <Icon name="folder" size={14} color={token("muted-foreground")} />
                  <Text class="text-sm text-foreground">{currentProject().name}</Text>
                </ButtonFace>
              }
            >
              <MenuRadioGroup value={props.projectId} onChange={props.onProjectChange}>
                <Each of={props.projects} key={(p) => p.id}>
                  {(p) => <MenuRadioItem value={p().id}>{p().name}</MenuRadioItem>}
                </Each>
              </MenuRadioGroup>
            </Menu>
            <Menu
              placement="top"
              align="start"
              accessibilityLabel="选择分支"
              trigger={
                <ButtonFace variant="ghost" size="sm" class="gap-1.5 px-2">
                  <Icon name="git-branch" size={14} color={token("muted-foreground")} />
                  <Text class="text-sm text-foreground">{props.branch}</Text>
                </ButtonFace>
              }
            >
              <MenuRadioGroup value={props.branch} onChange={props.onBranchChange}>
                <Each of={currentProject().branches} key={(b) => b}>
                  {(b) => <MenuRadioItem value={b()}>{b()}</MenuRadioItem>}
                </Each>
              </MenuRadioGroup>
            </Menu>
          </View>
          <View class="flex flex-row items-center gap-1.5">
            <Each of={members()} key={(m) => m.id}>
              {(m) => <Avatar size={24} name={m().name} src={m().avatar} class="border border-border" />}
            </Each>
          </View>
        </View>
        <Composer
          value={props.draft}
          onChange={props.onDraft}
          mode={props.mode}
          onModeChange={props.onModeChange}
          model={props.model}
          onModelChange={props.onModelChange}
          onSend={handleSend}
        />
        </View>
      </View>
    </View>
  );
}
