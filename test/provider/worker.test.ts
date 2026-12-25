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

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
test("通过 Pi 图片入口生成和编辑，使用同一供应商凭据和渠道 ID", async () => {
	const catalog = parseGatewayCatalog({
		data: [{ id: "route/gpt-image-2", kind: "image", modalities: { input: ["text", "image"], output: ["image"] } }],
	});
	assert.ok(catalog);
	const [model] = selectModels("https://gateway.invalid", catalog, [], []);
	assert.ok(model?.type === "image");
	const models = await mockModels();
	const requests: Request[] = [];
	for (const edit of [false, true]) {
		const image = { type: "image" as const, data: png, mimeType: "image/png" };
		const result = await models.generateImages(
			model,
			{ input: [{ type: "text", text: "测试" }, ...(edit ? [image] : [])] },
			{
				aspectRatio: "3:2",
				fetch: async (input, init) => {
					requests.push(new Request(input, init));
					return Response.json({ data: [{ b64_json: png }] });
				},
			},
		);
		assert.equal(result.stopReason, "stop", result.errorMessage);
		assert.deepEqual(result.output, [image]);
		const req = requests.at(-1);
		assert.ok(req);
		assert.equal(req.url, `https://gateway.invalid/v1/images/${edit ? "edits" : "generations"}`);
		assert.equal(req.headers.get("authorization"), "Bearer synthetic");
		assert.equal(req.redirect, "error");
		assert.deepEqual(await req.json(), {
			model: model.id,
			prompt: "测试",
			size: "1536x1024",
			n: 1,
			output_format: "png",
			...(edit ? { images: [{ image_url: `data:image/png;base64,${png}` }] } : {}),
		});
	}
	assert.equal(requests.length, 2);
});
test("未开放编辑时拒绝参考图，错误响应不泄漏、不重试", async () => {
	const model = modelFor("gpt-image-2", "image");
	assert.equal(model.type, "image");
	const models = await mockModels();
	let calls = 0;
	const fetch = async () => {
		calls++;
		return Response.json({ error: "private-text" }, { status: 503 });
	};
	const prompt = { type: "text" as const, text: "测试" };
	const unsupported = await models.generateImages(
		model,
		{ input: [prompt, { type: "image", data: png, mimeType: "image/png" }] },
		{ fetch },
	);
	assert.equal(unsupported.stopReason, "error");
	assert.equal(calls, 0);
	const failed = await models.generateImages(model, { input: [prompt] }, { fetch, maxRetries: 3 });
	assert.equal(failed.stopReason, "error");
	assert.doesNotMatch(failed.errorMessage ?? "", /private-text/);
	assert.equal(calls, 1);
	const malformed = await models.generateImages(
		model,
		{ input: [prompt] },
		{ fetch: async () => Response.json({ data: [{ b64_json: "bad" }] }) },
	);
	assert.equal(malformed.stopReason, "error");
});
