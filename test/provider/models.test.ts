import assert from "node:assert/strict";
import { test } from "node:test";
import { parseGatewayCatalog } from "../../src/provider/catalog/catalog.ts";
import { selectModels } from "../../src/provider/models/select.ts";

function selected(data: unknown[], include: string[] = [], exclude: string[] = []) {
	const catalog = parseGatewayCatalog({ data });
	assert.ok(catalog);
	return selectModels("https://gateway.invalid/sub/", catalog, include, exclude);
}

test("按类型取交集，拒绝未知、错误类型和不兼容的原生端点", () => {
	const models = selected([
		{ id: "unknown" },
		{ id: "jev-1.14" },
		{ id: "glm-5.4", kind: "decision" },
		{ id: "gpt-6-sol", kind: "image" },
		{ id: "deepseek-flash", native_endpoints: ["/v1/chat/completions"] },
		{ id: "jev-preview", kind: "decision", native_endpoints: ["/v1/messages"] },
		{ id: "glm-5.3", modalities: { input: ["audio"] } },
		{ id: "claude-opus-5", native_endpoints: ["/v1/messages", "/v1/responses"] },
		{ id: "claude-opus-5" },
		{ id: "gemini-4-neon", native_endpoints: ["/v1beta/models/{model}:streamGenerateContent"] },
	]);
	assert.deepEqual(
		models.map((m) => [m.id, m.baseUrl]),
		[
			["claude-opus-5", "https://gateway.invalid/sub"],
			["gemini-4-neon", "https://gateway.invalid/sub/v1beta"],
		],
	);
});
test("保留路由前缀，按完整 ID 或静态 ID 排除并拉回，精确匹配规格", () => {
	const data = ["a/gpt-6-sol", "b/gpt-6-sol", "B/GPT-6-SOL", "c/glm-5.4", "d/glm-5.3", "e/k3"].map((id) => ({ id }));
	assert.deepEqual(
		selected(data, ["A/GPT-6-SOL", "GLM-5.4"], ["GPT-*", "c/*", "d/glm-5.3"]).map((m) => m.id),
		["a/gpt-6-sol", "c/glm-5.4", "e/k3"],
	);
});
test("网关能力只能收窄静态规格，费用采用独立的静态参考价", () => {
	const [model] = selected([
		{
			id: "deepseek-flash",
			context_window: 8192,
			max_output_tokens: 256,
			reasoning: false,
			modalities: { input: ["text"] },
			magpie_price: { input: 900 },
		},
	]);
	assert.ok(model && !model.type);
	assert.equal(model.provider, "tosspig.tsgw");
	assert.equal(model.cost.input, 0.295);
	assert.deepEqual(model.input, ["text"]);
	assert.equal(model.contextWindow, 8192);
	assert.equal(model.maxTokens, 256);
	assert.equal(model.reasoning, false);
	assert.equal(model.thinkingLevelMap, undefined);
	model.cost.input = 1;
	assert.equal(selected([{ id: model.id }])[0]?.cost.input, 0.295);
});
test("五个 System One 决策模型只注册为文本分类，保留分档价格", () => {
	const ids = ["jev-1.14", "jev-latest", "jev-preview", "gemini-decision-2", "gpt-6-luna-decision"];
	const models = selected(ids.map((id) => ({ id, kind: "decision", native_endpoints: ["/v1/systemone"] })));
	assert.deepEqual(
		models.map((m) => m.id),
		ids,
	);
	for (const model of models) {
		assert.equal(model.type, "classifier");
		assert.equal(model.api, "typesafe-system-one");
		assert.deepEqual(model.input, ["text"]);
	}
	assert.equal(models.at(-1)?.cost.tiers?.[0]?.input, 0.2);
});

test("Gemini 要求目录原生端点匹配版本、模型和流式方法", () => {
	for (const endpoint of [
		"/v1beta/models/{model}:generateContent",
		"/gemini/models/{model}:streamGenerateContent",
		"/v1beta/models/other:streamGenerateContent",
	]) {
		assert.equal(selected([{ id: "gemini-4-neon", native_endpoints: [endpoint] }]).length, 0);
	}
});
test("输入窗口不超过网关上限，输出不超过窗口", () => {
	const [model] = selected([{ id: "gpt-6-sol", max_input_tokens: 4096 }]);
	assert.ok(model && !model.type);
	assert.equal(model.contextWindow, 4096);
	assert.equal(model.maxTokens, 4096);
});
test("仅兼容旧版无类型的 Jev 别名，不从显式聊天条目推断分类", () => {
	const models = selected([
		{ id: "a/jev-latest" },
		{ id: "jev-preview" },
		{ id: "b/jev-preview", kind: "chat" },
		{ id: "jev-1.14" },
	]);
	assert.deepEqual(
		models.map((m) => [m.id, m.type]),
		[
			["a/jev-latest", "classifier"],
			["jev-preview", "classifier"],
		],
	);
});
