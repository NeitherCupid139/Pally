// Markdown —— 画廊页：`nsh/base` 的 `TextView markdown` 能画的元素总表。
//
// 主 app 的会话回复（`shared/ui/src/components/Messages.tsx`）与任务结果的「结果」卡
// （`TaskDetailPage.tsx`）都是这一颗：CommonMark + GFM（表格、任务列表、脚注、告警）
// 与文内 HTML，自带阅读排版（半粗标题、引用侧线、告警染底、代码带框），
// 表格走 `markdownTableStyles()` 覆盖成套件 Table 的样式（见该文件注释），
// 颜色走主题令牌，深色外观一并生效。这一页把每种元素各摆一遍；用法照主 app 的那份
// （`selectable` + `links="open"` + `markdownTableStyles()` + 代码块的宽块覆盖），
// 所以这里看到的就是回复里看到的。
//
// 两处不在这一页：`renderMath`（公式不挂它也能排，见「公式」块）、`renderImage`
// （主 app 不挂，图片走默认渲染）。图片取 `images.unsplash.com`——两个 app 的
// `network.hosts` 都放行了这一台（`docs/ARCHITECTURE.md` §权限）；换图改 `IMG`。

import { View } from "nsh";
import { TextView } from "nsh/base";
import { DemoBlock, T, TShadow } from "../../../shared/components/src/kit/kit";
import { markdownTableStyles } from "../../../shared/components/src/kit/kit-display";

/** 图片示例（`images.unsplash.com`，宿主已放行）。 */
const IMG = "https://images.unsplash.com/photo-1517849845537-4d257902454a?w=520";

/** 一张卡里的 Markdown：与主 app 同一套用法与同一套宽块覆盖——表格 / 代码块在
 *  自己的卡内横向滚动，不把卡撑宽（会话气泡与结果卡都是这个口径）。 */
function Md(props: { md: string; width?: number }) {
	return (
		<View
			style={{
				width: "100%",
				maxWidth: props.width ?? 560,
				padding: 14,
				borderRadius: 14,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				overflow: "hidden",
			}}
		>
			<TextView
				markdown={props.md}
				selectable
				links="open"
				style={{ maxWidth: "100%", minWidth: 0 }}
				styles={{
					...markdownTableStyles(),
					root: {
						fontSize: 14,
						lineHeight: 21,
						color: T.foreground,
						maxWidth: "100%",
						minWidth: 0,
					},
					codeBlock: { maxWidth: "100%", minWidth: 0 },
					codeBlockScroll: { maxWidth: "100%", minWidth: 0 },
				}}
			/>
		</View>
	);
}

const HEADINGS = `# 一级标题

## 二级标题

### 三级标题

#### 四级标题

##### 五级标题

###### 六级标题

正文段落：模型回复、任务结果、文档片段都按同一套阅读排版渲染，段落之间自动留白。

---`;

const INLINE = `**加粗** · *倾斜* · ***粗斜*** · ~~删除线~~ · \`行内代码\` · <kbd>⌘K</kbd> · <u>下划线</u> · <mark>高亮</mark> · x<sup>2</sup> · H<sub>2</sub>O · <small>小字</small>

[nsh.dev](https://nsh.dev/) 是链接；<https://stageshow.dev> 自动成链接。

行末两个空格断行，  
这一行是断行后的下一行。`;

const LISTS = `- 无序项
- 另一项
  - 嵌套一层
    - 再嵌一层
- 回到顶层

3. 有序列表可以从任意序号开始
4. 第二项
5. 第三项

- [x] 已完成的任务项
- [ ] 未完成的任务项
- [ ] 带**行内标记**的任务项`;

const QUOTES = `> 普通引用：左侧一条竖线，里面可以放多段。

> > 嵌套引用。

> [!NOTE]
> 补充说明。

> [!TIP]
> 更省事的做法。

> [!IMPORTANT]
> 关键信息。

> [!WARNING]
> 需要注意的风险。

> [!CAUTION]
> 会造成损失的操作。`;

const CODE = `行内片段 \`pally serve --offline\` 与正文同一行。

\`\`\`ts
export function add(a: number, b: number) {
	return a + b;
}
\`\`\`

\`\`\`sh
pally serve --port 8787 --offline && echo "这一行故意写长，用来看代码块的横向滚动"
\`\`\``;

const TABLES = `| 状态 | 次数 | 说明 |
| :--- | ---: | :---: |
| 成功 | 1,204 | 已完成 |
| 失败 | 7 | 已重试 |
| 排队 | 2 | 等待中 |

| 很长的表头一 | 很长的表头二 | 很长的表头三 | 很长的表头四 |
| --- | --- | --- | --- |
| 单元格 | 单元格 | 单元格 | 单元格 |
| 单元格 | 单元格 | 单元格 | 单元格 |`;

const IMAGES = `![独占一段的图](${IMG})

行内图片 ![小图](${IMG}) 与文字同一行——行内按四分之三行高，独占一段按原尺寸（不超过文字宽度）。`;

const MATH = `行内公式 $e^{i\\pi} + 1 = 0$ 混在正文里。

$$
\\int_0^1 x^2 \\, dx = \\tfrac{1}{3}
$$`;

const FOOTNOTES = `正文里的脚注引用[^1]，脚注收在文末。

<details>
<summary>折叠：点开看里面的内容</summary>

折叠里的正文，**行内标记**照常生效。

- 里面也能放列表

</details>

[^1]: 脚注内容，可以写多句；再多一条[^2]也可以。

[^2]: 第二条脚注。`;

export function MarkdownDemo() {
	return (
		<View style={{ gap: 32, width: "100%" }}>
			<DemoBlock title="标题与段落">
				<Md md={HEADINGS} />
			</DemoBlock>
			<DemoBlock title="行内">
				<Md md={INLINE} />
			</DemoBlock>
			<DemoBlock title="列表">
				<Md md={LISTS} />
			</DemoBlock>
			<DemoBlock title="引用与告警">
				<Md md={QUOTES} />
			</DemoBlock>
			<DemoBlock title="代码">
				<Md md={CODE} width={420} />
			</DemoBlock>
			<DemoBlock title="表格">
				<Md md={TABLES} width={380} />
			</DemoBlock>
			<DemoBlock title="图片">
				<Md md={IMAGES} />
			</DemoBlock>
			<DemoBlock title="公式">
				<Md md={MATH} />
			</DemoBlock>
			<DemoBlock title="脚注与折叠">
				<Md md={FOOTNOTES} />
			</DemoBlock>
		</View>
	);
}
