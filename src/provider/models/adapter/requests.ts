import type { Api, Provider } from "@earendil-works/pi-roam/v1";
import {
	anthropicMessagesApi,
	googleGenerativeAIApi,
	loadProvider,
	openAICompletionsApi,
	openAIResponsesApi,
	type ProviderStreams,
} from "@earendil-works/pi-roam/v1/worker";
import { TSGW_PROVIDER_ID, TSGW_PROVIDER_NAME } from "../../../../contract.ts";
import type { ChatApi } from "../spec.ts";
import { generateImages } from "./images.ts";

// 避免重定向携带厂商专用认证头，错误响应不向会话传递原文。
function transport(request: typeof fetch = globalThis.fetch): typeof fetch {
	return async (input, init) => {
		const response = await request(input, { ...init, redirect: "error" });
		if (response.ok) return response;
		void response.body?.cancel().catch(() => {});
		return new Response(null, { status: response.status });
	};
}

export async function loadTsgwProvider(): Promise<Provider> {
	const apis = new Map<ChatApi, ProviderStreams>([
		["openai-completions", openAICompletionsApi()],
		["openai-responses", openAIResponsesApi()],
		["anthropic-messages", anthropicMessagesApi()],
		["google-generative-ai", googleGenerativeAIApi()],
	]);
	function streams(api: Api) {
		const impl = apis.get(api as ChatApi);
		if (!impl) throw new Error(`TSGW 不支持聊天协议 ${api}`);
		return impl;
	}
	return {
		id: TSGW_PROVIDER_ID,
		name: TSGW_PROVIDER_NAME,
		auth: { apiKey: { name: "网关密钥", resolve: async () => undefined } },
		getModels: () => [],
		chatApis: [...apis.keys()],
		generateImages,
		stream: (model, context, options) =>
			streams(model.api).stream(model, context, { ...options, fetch: transport(options?.fetch), maxRetries: 0 }),
		streamSimple: (model, context, options) =>
			streams(model.api).streamSimple(model, context, {
				...options,
				fetch: transport(options?.fetch),
				maxRetries: 0,
			}),
		classify: async (model, context, options) => {
			if (model.api !== "typesafe-system-one") throw new Error(`TSGW 不支持分类协议 ${model.api}`);
			const provider = await loadProvider("typesafe");
			if (!provider?.classify) throw new Error("当前 Pi Roam 未提供 System One 分类协议");
			return provider.classify(model, context, { ...options, fetch: transport(options?.fetch), maxRetries: 0 });
		},
	};
}
