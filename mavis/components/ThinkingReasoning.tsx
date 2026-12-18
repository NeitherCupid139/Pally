// [INPUT]: 依赖 nsgo 的 signal/Text/View、./Icon、../theme 的 FONT
// [OUTPUT]: 导出 ThinkingReasoning（复刻 AICSS Thinking + Reasoning Step ticker 组件：双色头部标签 + 箭头旋转 + 左侧细线推理轨迹折叠列表）
// [POS]: mavis/components 的思考过程组件。替换原单行 Activity，供 ChatFlow 展示模型推理耗时与可展开步骤轨迹。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { FONT } from "../theme";
import { Icon } from "./Icon";

const TRS = {
  verb: "#a1a1a1",
  label: "#a1a1a1ad",
  body: "#a1a1a1",
  chevron: "#a1a1a1",
  chevronHover: "#737373",
  line: "#0000001f",
};

export interface ThinkingReasoningProps {
  verb?: string;
  suffix?: string;
  steps: string[];
  defaultOpen?: boolean;
}

export function ThinkingReasoning(props: ThinkingReasoningProps) {
  const open = signal(props.defaultOpen ?? false);
  const hovered = signal(false);
  const verb = props.verb ?? "Thought";
  const suffix = props.suffix ?? "for 5s";

  return (
    <View style={{ maxWidth: "100%", flexDirection: "column" }}>
      <View
        role="button"
        accessibilityLabel={`${verb} ${suffix}`}
        onPress={() => open.set(!open())}
        onMouseEnter={() => hovered.set(true)}
        onMouseLeave={() => hovered.set(false)}
        style={{
          alignSelf: "flex-start",
          minHeight: 20,
          flexDirection: "row",
          alignItems: "center",
          cursor: "pointer",
        }}
      >
        <Text
          style={{
            fontFamily: FONT,
            fontSize: 13,
            lineHeight: 18,
            fontWeight: "500",
            letterSpacing: -0.065,
            color: TRS.label,
            numberOfLines: 1,
          }}
        >
          <Text style={{ fontFamily: FONT, fontWeight: "500", color: TRS.verb }}>{verb}</Text>
          {suffix ? ` ${suffix}` : ""}
        </Text>
        <View
          style={{
            marginLeft: 6,
            width: 12,
            height: 12,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon
            name="todoChevron"
            size={12}
            color={hovered() ? TRS.chevronHover : TRS.chevron}
            style={{ rotate: open() ? "180deg" : "0deg" }}
          />
        </View>
      </View>

      {open() ? (
        <View
          style={{
            marginTop: 6,
            paddingLeft: 12,
            borderLeftWidth: 0.5,
            borderLeftColor: TRS.line,
            flexDirection: "column",
            gap: 4,
          }}
        >
          <Each of={props.steps.map((text, idx) => ({ id: `${idx}`, text }))} key={(item) => item.id}>
            {(item) => (
              <Text
                style={{
                  fontFamily: FONT,
                  fontSize: 13,
                  lineHeight: 20,
                  fontWeight: "400",
                  letterSpacing: -0.065,
                  color: TRS.body,
                }}
              >
                {item().text}
              </Text>
            )}
          </Each>
        </View>
      ) : null}
    </View>
  );
}
