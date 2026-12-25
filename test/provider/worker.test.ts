import assert from "node:assert/strict";
import { test } from "node:test";
import { createModels } from "@earendil-works/pi-roam/v1/worker";
import { parseGatewayCatalog } from "../../src/provider/catalog/catalog.ts";
import { loadTsgwProvider } from "../../src/provider/models/adapter/requests.ts";
import { selectModels } from "../../src/provider/models/select.ts";

function modelFor(id: string, kind = "chat") {
	const catalog = parseGatewayCatalog({ data: [{ id, kind }] });
	assert.ok(catalog);
	const [model] = selectModels("https://gateway.invalid", catalog, [], []);
	assert.ok(model);
	return model;
}

async function mockModels() {
	const provider = await loadTsgwProvider();
	const models = createModels();
	models.setProvider({
		...provider,
		auth: { apiKey: { name: "mock", resolve: async () => ({ auth: { apiKey: "synthetic" }, source: "mock" }) } },
	});
	return models;
}

test("完整流式请求由 Pi 解析聊天结果", async () => {
	const model = modelFor("glm-5.3");
	assert.ok(!model.type);
	const models = await mockModels();
	const chunk = {
		id: "mock",
		object: "chat.completion.chunk",
		model: model.id,
		choices: [{ index: 0, delta: { role: "assistant", content: "你好" }, finish_reason: "stop" }],
	};
	const result = await models
		.stream(
			model,
			{ messages: [{ role: "user", content: "测试", timestamp: 0 }] },
			{
				fetch: async () =>
					new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
						headers: { "content-type": "text/event-stream" },
					}),
			},
		)
		.result();
	assert.equal(result.stopReason, "stop", result.errorMessage);
	assert.equal(result.content[0]?.type, "text");
	assert.equal(result.content[0].text, "你好");
});

for (const [id, path] of [
	["tenant/gpt-6-sol", "/v1/responses"],
	["glm-5.3", "/v1/chat/completions"],
	["claude-opus-5", "/v1/messages"],
	["gemini-4-neon", "/v1beta/models/gemini-4-neon:streamGenerateContent"],
] as const) {
	test(`${id} 通过官方协议请求，503 不重试`, async () => {
		const model = modelFor(id);
		assert.ok(!model.type);
		const requests: Request[] = [];
		const models = await mockModels();
		const result = await models
			.streamSimple(
				model,
				{ messages: [{ role: "user", content: "你好", timestamp: 0 }] },
				{
					maxRetries: 3,
					fetch: async (input, init) => {
						requests.push(new Request(input, init));
						return Response.json({ error: { message: "sensitive-response" } }, { status: 503 });
					},
				},
			)
			.result();
		assert.equal(result.stopReason, "error");
		assert.equal(requests.length, 1, result.errorMessage);
		assert.equal(requests[0]?.redirect, "error");
		assert.doesNotMatch(result.errorMessage ?? "", /sensitive-response/);
		const [request] = requests;
		assert.ok(request);
		assert.equal(new URL(request.url).pathname, path);
		if (model.api !== "google-generative-ai") assert.equal((await request.json()).model, id);
	});
}

test("System One 使用原始 ID，官方解析布尔答案，失败不重试", async () => {
	const model = modelFor("vendor/jev-latest", "decision");
	assert.equal(model.type, "classifier");
	const provider = await loadTsgwProvider();
	assert.ok(provider.classify);
	const requests: Request[] = [];
	for (const status of [200, 503]) {
		const result = await provider.classify(
			model,
			{
				state: {},
				questions: { ok: { type: "bool", instructions: "判断", criteria: { true: "是", false: "否" } } },
			},
			{
				apiKey: "synthetic",
				maxRetries: 3,
				fetch: async (input, init) => {
					requests.push(new Request(input, init));
					return Response.json({ answers: { ok: { type: "noul", noul: 0.9 } } }, { status });
				},
			},
		);
		if (status === 200) assert.deepEqual(result.answers.ok, { type: "bool", probability: 0.9 });
		else assert.equal(result.stopReason, "error");
	}
	assert.equal(requests.length, 2);
	for (const request of requests) {
		assert.equal(request.url, "https://gateway.invalid/v1/systemone");
		assert.equal((await request.json()).model, model.id);
	}
});
