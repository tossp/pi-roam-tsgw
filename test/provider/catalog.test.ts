import assert from "node:assert/strict";
import { it } from "node:test";
import {
	fetchGatewayCatalog,
	MAGPIE_MODEL_HEADERS,
	normalizeRoot,
	parseGatewayCatalog,
} from "../../src/provider/catalog/catalog.ts";

it("按类型分组并保留 Magpie 模型元数据", () => {
	const catalog = parseGatewayCatalog({
		data: [
			{
				id: "chat-1",
				name: "Chat",
				owned_by: "vendor",
				modalities: { input: ["text"], output: ["text"] },
				context_window: 1000,
			},
			{ id: "judge-1", name: "Judge", kind: "decision", native_endpoints: ["/v1/systemone"] },
			{ id: "embed-1", name: "Embed", kind: "embedding", native_endpoints: ["/v1/embeddings"] },
			{ id: "ignored", kind: "unknown" },
		],
	});
	assert.deepEqual(
		catalog?.chat.map((model) => model.id),
		["chat-1"],
	);
	assert.deepEqual(catalog?.decision[0]?.nativeEndpoints, ["/v1/systemone"]);
	assert.deepEqual(catalog?.embedding[0]?.nativeEndpoints, ["/v1/embeddings"]);
	assert.equal(catalog?.chat[0]?.contextWindow, 1000);
});

it("单次请求全部 Magpie 目录扩展", async () => {
	let request: Request | undefined;
	const catalog = await fetchGatewayCatalog("https://gateway.example/v1/", "synthetic", {
		fetcher: async (input, init) => {
			request = new Request(input, init);
			return Response.json({ data: [{ id: "chat-1" }] });
		},
	});
	assert.deepEqual(Object.fromEntries(request!.headers), {
		authorization: "Bearer synthetic",
		"x-magpie-deciders": MAGPIE_MODEL_HEADERS["X-Magpie-Deciders"],
		"x-magpie-drawers": MAGPIE_MODEL_HEADERS["X-Magpie-Drawers"],
		"x-magpie-prices": MAGPIE_MODEL_HEADERS["X-Magpie-Prices"],
		"x-magpie-serving": MAGPIE_MODEL_HEADERS["X-Magpie-Serving"],
		"x-magpie-videomakers": MAGPIE_MODEL_HEADERS["X-Magpie-Videomakers"],
	});
	assert.equal(request!.redirect, "error");
	assert.equal(request!.url, "https://gateway.example/v1/models");
	assert.equal(catalog.chat.length, 1);
});

it("规范化地址并保留路径前缀", () => {
	for (const [raw, root] of [
		[" https://GATEWAY.example:443/v1/// ", "https://gateway.example"],
		["https://gateway.example/prefix/v1/v1", "https://gateway.example/prefix"],
		["https://gateway.example/v10/", "https://gateway.example/v10"],
		["http://localhost:8080/", "http://localhost:8080"],
		["http://127.1.2.3/v1", "http://127.1.2.3"],
		["http://[::1]/v1", "http://[::1]"],
	] as const)
		assert.equal(normalizeRoot(raw), root);
});

it("在发送凭据之前拒绝不安全或无效地址", async () => {
	let calls = 0;
	for (const raw of [
		"bad",
		"https:///host",
		"https://example.org/%zz",
		"https://example.org/%C0%80",
		"http://gateway.example",
		"http://localhost.example",
		"http://127.0.0.1.example",
		"ftp://localhost",
		"https://synthetic:secret@example.org",
		"https://@example.org",
		"https://example.org/?",
		"https://example.org/?secret",
		"https://example.org/#",
		"https://example.org/#secret",
	]) {
		await assert.rejects(
			fetchGatewayCatalog(raw, "synthetic", {
				fetcher: async () => {
					calls++;
					return new Response();
				},
			}),
			{ message: /^网关地址须使用 HTTPS 或本机回环 HTTP，且不能包含凭据、查询参数或片段$/ },
		);
	}
	assert.equal(calls, 0);
});

it("按类型去重，忽略无效价格、限制与模态，保留免费价格", () => {
	const catalog = parseGatewayCatalog({
		data: [
			{
				id: " a ",
				magpie_price: { input: 0, output: -1, cache_read: 0.25, cache_write: Infinity },
				context_window: 0,
				max_input_tokens: -1,
				max_output_tokens: 1.5,
				modalities: { input: ["text"], output: [1] },
			},
			{ id: "a", name: "duplicate" },
			{
				id: "a",
				kind: "image",
				context_window: Number.MAX_SAFE_INTEGER + 1,
				magpie_price: { input: -2 },
				modalities: {},
				max_output_tokens: 42,
			},
		],
	});
	assert.deepEqual(catalog?.chat, [
		{ id: "a", name: "a", kind: "chat", price: { input: 0, cacheRead: 0.25 }, modalities: { input: ["text"] } },
	]);
	assert.deepEqual(catalog?.image, [{ id: "a", name: "a", kind: "image", maxOutputTokens: 42 }]);
	assert.deepEqual(catalog, JSON.parse(JSON.stringify(catalog)));
});

const root = "https://gateway.example/v1/";

it("拒绝空目录和全部无效的目录", async () => {
	for (const payload of [
		null,
		{},
		{ data: {} },
		{ data: [] },
		{ data: [null, { id: "  " }, { id: "bad", kind: "unknown" }] },
	]) {
		assert.equal(parseGatewayCatalog(payload), undefined);
		await assert.rejects(
			fetchGatewayCatalog(root, "synthetic", { fetcher: async () => Response.json(payload) }),
			/无效或为空/,
		);
	}
});

it("不跟随重定向，不泄漏响应、密钥或网络错误详情", async () => {
	for (const [fetcher, message] of [
		[async () => Response.redirect("https://example.org/secret"), "TSGW 模型目录请求失败（HTTP 302）"],
		[async () => new Response("secret", { status: 401, statusText: "secret" }), "TSGW 模型目录请求失败（HTTP 401）"],
		[async () => new Response("secret"), "TSGW 模型目录无效或为空"],
		[
			async () => {
				throw new Error("secret");
			},
			"TSGW 模型目录请求失败",
		],
	] as const) {
		await assert.rejects(fetchGatewayCatalog(root, "secret", { fetcher }), { message });
	}
});

it("已取消时不发起请求，进行中取消时不暴露原因", async () => {
	for (const before of [true, false]) {
		const controller = new AbortController();
		if (before) controller.abort("secret");
		let calls = 0;
		const pending = fetchGatewayCatalog(root, "synthetic", {
			signal: controller.signal,
			fetcher: async () => {
				calls++;
				return new Promise<Response>(() => {});
			},
		});
		controller.abort("secret");
		await assert.rejects(pending, { name: "AbortError", message: "TSGW 模型目录请求已取消" });
		assert.equal(calls, before ? 0 : 1);
	}
});

it("请求和响应体读取超时时中止底层请求", async () => {
	for (const reading of [false, true]) {
		let signal: AbortSignal | null | undefined;
		await assert.rejects(
			fetchGatewayCatalog(root, "synthetic", {
				timeoutMs: 10,
				fetcher: async (_, init) => {
					signal = init?.signal;
					return reading ? new Response(new ReadableStream()) : new Promise<Response>(() => {});
				},
			}),
			{ name: "TimeoutError" },
		);
		assert.equal(signal?.aborted, true);
	}
});
