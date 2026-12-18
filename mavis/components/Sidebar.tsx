// [INPUT]: 依赖 nsgo 的 Image/Scroll/Text/View、./Icon、../assets 的头像/代理图标、../data 的导航与任务数据、../theme 的 C
// [OUTPUT]: 导出 Sidebar（左侧 260px 导航栏：搜索/收起、固定新建任务、功能导航、项目与最近任务列表、底部用户区）
// [POS]: mavis/components 的左侧栏。按参考页面的尺寸与配色还原，任务可点选切换当前高亮与顶栏标题。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Image, Scroll, Text, View } from "nsgo";
import { AGENT_AVATAR_CODER, AGENT_AVATAR_GENERAL, AVATAR_URI } from "../assets";
import { NAV_ITEMS, type SessionItem } from "../data";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";

function NavRow(props: { icon: string; label: string; active?: boolean; onPress?: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: C.hover }}
      style={{
        height: 34,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        paddingLeft: 13,
        paddingRight: 12,
        borderRadius: 8,
      }}
    >
      <Icon name={props.icon} size={19} color={C.text} />
      <Text style={{ fontFamily: FONT, flex: 1, fontSize: 14, lineHeight: 20, color: C.text, numberOfLines: 1 }}>
        {props.label}
      </Text>
    </View>
  );
}

function SectionLabel(props: { label: string }) {
  return (
    <View
      style={{
        height: 32,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 8,
        paddingRight: 8,
      }}
    >
      <Text style={{ fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.text3 }}>{props.label}</Text>
    </View>
  );
}

export function Sidebar(props: {
  sessions: SessionItem[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View
      style={{
        width: 260,
        flexShrink: 0,
        height: "100%",
        backgroundColor: C.sidebar,
        borderRightWidth: 0.6,
        borderRightColor: C.border,
        flexDirection: "column",
      }}
    >
      {/* 顶部：搜索 / 收起侧边栏（不显示品牌字标） */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: 56,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingLeft: 16,
          paddingRight: 8,
          marginBottom: -15,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View
            role="button"
            accessibilityLabel="搜索"
            hoverStyle={{ backgroundColor: C.hover }}
            style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 8 }}
          >
            <Icon name="search" size={19} color={C.text2} />
          </View>
          <View
            role="button"
            accessibilityLabel="收起侧边栏"
            hoverStyle={{ backgroundColor: C.hover }}
            style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 8 }}
          >
            <Icon name="collapse" size={18} color={C.text2} />
          </View>
        </View>
      </View>

      {/* 固定导航：新建任务 */}
      <View style={{ flexShrink: 0, paddingLeft: 8, paddingRight: 8, paddingTop: 8, paddingBottom: 6 }}>
        <NavRow icon="newtask" label="新建任务" />
      </View>
      <View style={{ height: 0.6, flexShrink: 0, backgroundColor: C.border }} />

      {/* 可滚动区域：功能导航 / 项目 / 最近任务 */}
      <Scroll
        class="min-h-0 flex-1"
        style={{ width: "100%" }}
        contentStyle={{ paddingLeft: 8, paddingRight: 8, paddingBottom: 8, flexDirection: "column" }}
      >
        {NAV_ITEMS.map((item) => (
          <NavRow icon={item.icon} label={item.label} />
        ))}

        <View style={{ height: 12 }} />
        <View
          role="button"
          accessibilityLabel="更多"
          style={{ height: 32, flexDirection: "row", alignItems: "center", paddingLeft: 8, paddingRight: 8 }}
        >
          <Text style={{ fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.text3 }}>更多</Text>
        </View>

        {/* 项目 */}
        <SectionLabel label="项目" />
        <View
          style={{
            height: 34,
            flexDirection: "row",
            alignItems: "center",
            borderRadius: 8,
          }}
        >
          <View
            role="button"
            accessibilityLabel="更改项目图标"
            hoverStyle={{ backgroundColor: C.hover }}
            style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 8 }}
          >
            <Icon name="project" size={18} color={C.text2} />
          </View>
          <Text
            style={{ fontFamily: FONT,
              flex: 1,
              minWidth: 0,
              fontSize: 14,
              lineHeight: 20,
              color: C.text,
              numberOfLines: 1,
              paddingLeft: 2,
            }}
          >
            33
          </Text>
        </View>
        <View style={{ height: 20 }} />

        {/* 最近任务 */}
        <SectionLabel label="最近任务" />
        {props.sessions.map((session) => {
          const active = session.id === props.activeId;
          return (
            <View
              role="button"
              accessibilityLabel={session.title}
              onPress={() => props.onSelect(session.id)}
              hoverStyle={{ backgroundColor: active ? C.active : C.hover }}
              style={{
                height: 30,
                marginBottom: 1,
                borderRadius: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 7,
                paddingLeft: 11,
                paddingRight: 8,
                backgroundColor: active ? C.active : "transparent",
              }}
            >
              <View style={{ width: 18, height: 30, alignItems: "center", justifyContent: "center" }}>
                {session.icon === "dot" ? (
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      borderWidth: 1.1,
                      borderColor: C.text3,
                    }}
                  />
                ) : (
                  <Image
                    src={session.icon === "coder" ? AGENT_AVATAR_CODER : AGENT_AVATAR_GENERAL}
                    alt=""
                    style={{ width: 18, height: 18 }}
                  />
                )}
              </View>
              <Text
                style={{ fontFamily: FONT,
                  flex: 1,
                  minWidth: 0,
                  fontSize: 14,
                  lineHeight: 20,
                  color: C.text,
                  numberOfLines: 1,
                }}
              >
                {session.title}
              </Text>
            </View>
          );
        })}
        <View style={{ height: 20 }} />
      </Scroll>

      {/* 底部用户区 */}
      <View
        style={{
          height: 60,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 16,
          paddingRight: 16,
          borderTopWidth: 0.6,
          borderTopColor: C.border,
        }}
      >
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: C.borderLight,
            overflow: "hidden",
          }}
        >
          <Image src={AVATAR_URI} alt="" style={{ width: 28, height: 28 }} />
        </View>
        <Text style={{ fontFamily: FONT, flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, color: C.text, numberOfLines: 1 }}>
          强风吹拂
        </Text>
        <View
          role="button"
          accessibilityLabel="站内信，21 条未读消息"
          hoverStyle={{ backgroundColor: C.hover }}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 8 }}
        >
          <Icon name="bell" size={18} color={C.text2} />
          <View
            style={{
              position: "absolute",
              right: 5,
              top: 5,
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: C.red,
            }}
          />
        </View>
      </View>
    </View>
  );
}
