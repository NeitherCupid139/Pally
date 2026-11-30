// A2UI (https://a2ui.org/) NSH 实现单元测试。

import { describe, expect, test } from "bun:test";
import {
	A2UIDataModel,
	buildA2UISurfaces,
	evaluateChecks,
	extractA2UIBlocks,
	isSafeExternalUrl,
	isSafeMediaUrl,
	resolveDynamic,
} from "../src/a2ui";

describe("A2UI protocol parser & data model", () => {
	test("extractA2UIBlocks splits markdown and ```a2ui fences including streaming", () => {
		const md = [
			"下面是今天的天气：",
			"```a2ui",
			'{"version":"v0.9","createSurface":{"surfaceId":"w","catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"}}',
			"```",
			"需要带伞再告诉我。",
		].join("\n");
		const segs = extractA2UIBlocks(md);
		expect(segs.length).toBe(3);
		expect(segs[0]!.kind).toBe("text");
		expect(segs[1]!.kind).toBe("a2ui");
		if (segs[1]!.kind === "a2ui") {
			expect(segs[1]!.closed).toBe(true);
		}

		const partial = '正在生成：\n```a2ui/jsonl\n{"version":"v0.9"';
		const pSegs = extractA2UIBlocks(partial);
		expect(pSegs.length).toBe(2);
		expect(pSegs[1]!.kind).toBe("a2ui");
		if (pSegs[1]!.kind === "a2ui") {
			expect(pSegs[1]!.closed).toBe(false);
		}
	});

	test("buildA2UISurfaces supports v1.0 inline createSurface, v0.9 JSONL, and v0.8 legacy", () => {
		const v1 = JSON.stringify([
			{
				version: "1.0",
				createSurface: {
					surfaceId: "form1",
					catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
					components: [
						{ id: "root", component: "Column", children: ["t1"] },
						{ id: "t1", component: "Text", text: { "@path": "/user/name" } },
					],
					dataModel: { user: { name: "Ada" } },
				},
			},
		]);
		const r1 = buildA2UISurfaces(v1);
		expect(r1.error).toBeNull();
		expect(r1.surfaces.length).toBe(1);
		const m1 = new A2UIDataModel(r1.surfaces[0]!.dataOps);
		expect(m1.get("/user/name")).toBe("Ada");

		const v08 = [
			JSON.stringify({
				surfaceUpdate: {
					surfaceId: "legacy",
					components: [
						{ id: "main", component: { Text: { text: { path: "/msg" }, usageHint: "h1" } } },
					],
				},
			}),
			JSON.stringify({
				dataModelUpdate: {
					surfaceId: "legacy",
					contents: [{ key: "msg", valueString: "Hello v0.8" }],
				},
			}),
			JSON.stringify({ beginRendering: { surfaceId: "legacy", root: "main" } }),
		].join("\n");
		const r08 = buildA2UISurfaces(v08);
		expect(r08.surfaces.length).toBe(1);
		expect(r08.surfaces[0]!.rootId).toBe("main");
		expect(r08.surfaces[0]!.components.get("main")?.component).toBe("Text");
		const m08 = new A2UIDataModel(r08.surfaces[0]!.dataOps);
		expect(m08.get("/msg")).toBe("Hello v0.8");
	});

	test("A2UIDataModel resolves JSON Pointer, formatString, formatCurrency, and @checks", () => {
		const model = new A2UIDataModel([
			{
				path: "/",
				value: {
					user: { name: "Lin", email: "lin@example.com" },
					price: 129.5,
					items: [{ title: "Matcha" }, { title: "Ramen" }],
				},
			},
		]);

		expect(
			resolveDynamic(
				model,
				{
					"@call": "formatString",
					args: { value: "Hi ${/user/name}, item #${@index(offset: 1)}: ${title}" },
				},
				{ basePath: "/items/1", index: 1 },
			),
		).toBe("Hi Lin, item #2: Ramen");

		expect(
			resolveDynamic(model, {
				"@call": "formatCurrency",
				args: { value: { "@path": "/price" }, currency: "USD" },
			}),
		).toContain("129.5");

		expect(
			evaluateChecks(model, [
				{
					condition: { "@call": "email", args: { value: { "@path": "/user/email" } } },
					message: "邮箱格式不正确",
				},
			]),
		).toBeNull();

		model.set("/user/email", "invalid-address");
		expect(
			evaluateChecks(model, [
				{
					condition: { "@call": "email", args: { value: { "@path": "/user/email" } } },
					message: "邮箱格式不正确",
				},
			]),
		).toBe("邮箱格式不正确");
	});

	test("URL validators enforce A2UI scheme allowlists", () => {
		expect(isSafeMediaUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
		expect(isSafeMediaUrl("ftp://example.com/file.png")).toBeNull();
		expect(isSafeMediaUrl("//other-host.example/x.png")).toBeNull();
		expect(isSafeExternalUrl("https://a2ui.org/")).toBe("https://a2ui.org/");
		expect(isSafeExternalUrl("ftp://example.com/doc")).toBeNull();
	});
});
