export const MAGPIE_MODEL_HEADERS = {
	"X-Magpie-Deciders": "1",
	"X-Magpie-Drawers": "1",
	"X-Magpie-Videomakers": "1",
	"X-Magpie-Serving": "1",
	"X-Magpie-Prices": "1",
} as const;

export type GatewayModelKind =
	| "chat"
	| "decision"
	| "image"
	| "video"
	| "embedding"
	| "rerank"
	| "speech"
	| "transcription";

export type GatewayModel = {
	readonly id: string;
	readonly name: string;
	readonly kind: GatewayModelKind;
	readonly ownedBy?: string;
	readonly modalities?: { readonly input?: readonly string[]; readonly output?: readonly string[] };
	readonly contextWindow?: number;
	readonly maxInputTokens?: number;
	readonly maxOutputTokens?: number;
	readonly reasoning?: boolean;
	readonly supportedParameters?: readonly string[];
	readonly nativeEndpoints?: readonly string[];
	readonly price?: {
		readonly input?: number;
		readonly output?: number;
		readonly cacheRead?: number;
		readonly cacheWrite?: number;
	};
};

export type GatewayCatalog = Record<GatewayModelKind, readonly GatewayModel[]>;
export type GatewayFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

function priceAmount(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function tokenLimit(value: unknown): number | undefined {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function stringsOrUndefined(value: unknown): readonly string[] | undefined {
	if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return undefined;
	return value;
}

function price(value: unknown): GatewayModel["price"] {
	if (!value || typeof value !== "object") return undefined;
	const row = value as Record<string, unknown>;
	const input = priceAmount(row.input);
	const output = priceAmount(row.output);
	const cacheRead = priceAmount(row.cache_read);
	const cacheWrite = priceAmount(row.cache_write);
	if (input === undefined && output === undefined && cacheRead === undefined && cacheWrite === undefined)
		return undefined;
	return {
		...(input !== undefined ? { input } : {}),
		...(output !== undefined ? { output } : {}),
		...(cacheRead !== undefined ? { cacheRead } : {}),
		...(cacheWrite !== undefined ? { cacheWrite } : {}),
	};
}

function parseModel(value: unknown): GatewayModel | undefined {
	if (!value || typeof value !== "object") return undefined;
	const row = value as Record<string, unknown>;
	if (typeof row.id !== "string" || !row.id.trim()) return undefined;
	// 旧版喜鹊未标注决策类型，仅兼容当时明确支持的两个 Jev 别名。
	const legacyDecision = /(?:^|\/)jev-(latest|preview)$/.test(row.id.trim());
	const kind = row.kind === undefined ? (legacyDecision ? "decision" : "chat") : row.kind;
	const kinds: GatewayModelKind[] = [
		"chat",
		"decision",
		"image",
		"video",
		"embedding",
		"rerank",
		"speech",
		"transcription",
	];
	if (!kinds.includes(kind as GatewayModelKind)) return undefined;
	const modalities =
		row.modalities && typeof row.modalities === "object" ? (row.modalities as Record<string, unknown>) : undefined;
	const input = stringsOrUndefined(modalities?.input);
	const output = stringsOrUndefined(modalities?.output);
	const contextWindow = tokenLimit(row.context_window);
	const maxInputTokens = tokenLimit(row.max_input_tokens);
	const maxOutputTokens = tokenLimit(row.max_output_tokens);
	const supportedParameters = stringsOrUndefined(row.supported_parameters);
	const nativeEndpoints = stringsOrUndefined(row.native_endpoints);
	const modelPrice = price(row.magpie_price);
	return {
		id: row.id.trim(),
		name: typeof row.name === "string" && row.name.trim() ? row.name : row.id.trim(),
		kind: kind as GatewayModelKind,
		...(typeof row.owned_by === "string" ? { ownedBy: row.owned_by } : {}),
		...(input || output ? { modalities: { ...(input ? { input } : {}), ...(output ? { output } : {}) } } : {}),
		...(contextWindow !== undefined ? { contextWindow } : {}),
		...(maxInputTokens !== undefined ? { maxInputTokens } : {}),
		...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
		...(typeof row.reasoning === "boolean" ? { reasoning: row.reasoning } : {}),
		...(supportedParameters ? { supportedParameters } : {}),
		...(nativeEndpoints ? { nativeEndpoints } : {}),
		...(modelPrice ? { price: modelPrice } : {}),
	};
}

export function parseGatewayCatalog(payload: unknown): GatewayCatalog | undefined {
	if (!payload || typeof payload !== "object" || !Array.isArray((payload as { data?: unknown }).data))
		return undefined;
	const catalog: Record<GatewayModelKind, GatewayModel[]> = {
		chat: [],
		decision: [],
		image: [],
		video: [],
		embedding: [],
		rerank: [],
		speech: [],
		transcription: [],
	};
	const seen = new Set<string>();
	for (const item of (payload as { data: unknown[] }).data) {
		const model = parseModel(item);
		if (!model) continue;
		const key = `${model.kind}:${model.id}`;
		if (seen.has(key)) continue;
		seen.add(key);
		catalog[model.kind].push(model);
	}
	return seen.size ? catalog : undefined;
}

export function normalizeRoot(baseUrl: string): string {
	const raw = baseUrl.trim();
	const invalid = new Error("网关地址须使用 HTTPS 或本机回环 HTTP，且不能包含凭据、查询参数或片段");
	if (
		!/^https?:\/\/[^/]+/i.test(raw) ||
		/[?#\\\s]/.test(raw) ||
		raw.split("/")[2]?.includes("@") ||
		!URL.canParse(raw)
	)
		throw invalid;
	const url = new URL(raw);
	try {
		decodeURIComponent(url.pathname);
	} catch {
		throw invalid;
	}
	const loopback =
		url.hostname === "localhost" || url.hostname === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
	if (url.username || url.password || (url.protocol !== "https:" && !loopback)) throw invalid;
	return url.origin + url.pathname.replace(/\/+$/, "").replace(/(?:\/+v1)+$/, "");
}

export class CatalogAuthError extends Error {}

export async function fetchGatewayCatalog(
	baseUrl: string,
	apiKey: string,
	options: { fetcher?: GatewayFetch; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<GatewayCatalog> {
	const endpoint = `${normalizeRoot(baseUrl)}/v1/models`;
	const fetcher = options.fetcher ?? globalThis.fetch;
	const deadline = new AbortController();
	const signal = options.signal ? AbortSignal.any([options.signal, deadline.signal]) : deadline.signal;
	const timer = setTimeout(() => deadline.abort(), options.timeoutMs ?? 30_000);
	const aborted = Promise.withResolvers<never>();
	const cancel = () => aborted.reject(new Error("目录请求中止"));
	signal.addEventListener("abort", cancel, { once: true });
	let failure = "TSGW 模型目录请求失败";
	async function request() {
		signal.throwIfAborted();
		const response = await fetcher(endpoint, {
			method: "GET",
			redirect: "error",
			headers: { Authorization: `Bearer ${apiKey}`, ...MAGPIE_MODEL_HEADERS },
			signal,
		});
		signal.throwIfAborted();
		if (!response.ok || response.redirected) {
			void response.body?.cancel().catch(() => {});
			if (response.status === 401) throw new CatalogAuthError("TSGW 模型目录请求失败（HTTP 401）");
			if (!response.ok) failure += `（HTTP ${response.status}）`;
			return undefined;
		}
		failure = "TSGW 模型目录无效或为空";
		return parseGatewayCatalog(await response.json());
	}
	let catalog: GatewayCatalog | undefined;
	try {
		catalog = await Promise.race([request(), aborted.promise]);
		signal.throwIfAborted();
	} catch (error) {
		if (error instanceof CatalogAuthError) throw error;
		if (options.signal?.aborted) throw new DOMException("TSGW 模型目录请求已取消", "AbortError");
		if (deadline.signal.aborted) throw new DOMException("TSGW 模型目录请求超时", "TimeoutError");
		throw new Error(failure);
	} finally {
		clearTimeout(timer);
		signal.removeEventListener("abort", cancel);
	}
	if (!catalog) throw new Error(failure);
	return catalog;
}
