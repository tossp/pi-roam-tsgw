import assert from "node:assert/strict";
import { it } from "node:test";
import { MAGPIE_MODEL_HEADERS, fetchGatewayCatalog, parseGatewayCatalog } from "../../src/provider/models/catalog.ts";

it("groups Magpie models by kind and keeps gateway metadata", () => {
	const catalog = parseGatewayCatalog({ data: [
		{ id: "chat-1", name: "Chat", owned_by: "vendor", modalities: { input: ["text"], output: ["text"] }, context_window: 1000 },
		{ id: "judge-1", name: "Judge", kind: "decision", native_endpoints: ["/v1/systemone"] },
		{ id: "embed-1", name: "Embed", kind: "embedding", native_endpoints: ["/v1/embeddings"] },
		{ id: "ignored", kind: "unknown" },
	] });
	assert.deepEqual(catalog?.chat.map((model) => model.id), ["chat-1"]);
	assert.deepEqual(catalog?.decision[0]?.nativeEndpoints, ["/v1/systemone"]);
	assert.deepEqual(catalog?.embedding[0]?.nativeEndpoints, ["/v1/embeddings"]);
	assert.equal(catalog?.chat[0]?.contextWindow, 1000);
});

it("requests every Magpie catalog extension with one request", async () => {
	let request: Request | undefined;
	const catalog = await fetchGatewayCatalog("https://gateway.example", "synthetic", {
		fetcher: async (input, init) => { request = new Request(input, init); return Response.json({ data: [{ id: "chat-1" }] }); },
	});
	assert.deepEqual(Object.fromEntries(request!.headers), {
		authorization: "Bearer synthetic",
		"x-magpie-deciders": MAGPIE_MODEL_HEADERS["X-Magpie-Deciders"],
		"x-magpie-drawers": MAGPIE_MODEL_HEADERS["X-Magpie-Drawers"],
		"x-magpie-prices": MAGPIE_MODEL_HEADERS["X-Magpie-Prices"],
		"x-magpie-serving": MAGPIE_MODEL_HEADERS["X-Magpie-Serving"],
		"x-magpie-videomakers": MAGPIE_MODEL_HEADERS["X-Magpie-Videomakers"],
	});
	assert.equal(request!.url, "https://gateway.example/v1/models");
	assert.equal(catalog.chat.length, 1);
});
