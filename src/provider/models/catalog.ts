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
	readonly price?: { readonly input?: number; readonly output?: number; readonly cacheRead?: number; readonly cacheWrite?: number };
};

export type GatewayCatalog = Record<GatewayModelKind, readonly GatewayModel[]>;
export type GatewayFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

function numberOrUndefined(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringsOrUndefined(value: unknown): readonly string[] | undefined {
	if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return undefined;
	return value;
}

function price(value: unknown): GatewayModel["price"] {
	if (!value || typeof value !== "object") return undefined;
	const row = value as Record<string, unknown>;
	const parsed = {
		input: numberOrUndefined(row.input),
		output: numberOrUndefined(row.output),
		cacheRead: numberOrUndefined(row.cache_read),
		cacheWrite: numberOrUndefined(row.cache_write),
	};
	return Object.values(parsed).some((item) => item !== undefined) ? parsed : undefined;
}

function parseModel(value: unknown): GatewayModel | undefined {
	if (!value || typeof value !== "object") return undefined;
	const row = value as Record<string, unknown>;
	if (typeof row.id !== "string" || !row.id.trim()) return undefined;
	const kind = row.kind === undefined ? "chat" : row.kind;
	const kinds: GatewayModelKind[] = ["chat", "decision", "image", "video", "embedding", "rerank", "speech", "transcription"];
	if (!kinds.includes(kind as GatewayModelKind)) return undefined;
	const modalities = row.modalities && typeof row.modalities === "object" ? row.modalities as Record<string, unknown> : undefined;
	const contextWindow = numberOrUndefined(row.context_window);
	const maxInputTokens = numberOrUndefined(row.max_input_tokens);
	const maxOutputTokens = numberOrUndefined(row.max_output_tokens);
	const supportedParameters = stringsOrUndefined(row.supported_parameters);
	const nativeEndpoints = stringsOrUndefined(row.native_endpoints);
	const modelPrice = price(row.magpie_price);
	return {
		id: row.id.trim(), name: typeof row.name === "string" && row.name.trim() ? row.name : row.id.trim(),
		kind: kind as GatewayModelKind,
		...(typeof row.owned_by === "string" ? { ownedBy: row.owned_by } : {}),
		...(modalities ? { modalities: { input: stringsOrUndefined(modalities.input), output: stringsOrUndefined(modalities.output) } } : {}),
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
	if (!payload || typeof payload !== "object" || !Array.isArray((payload as { data?: unknown }).data)) return undefined;
	const catalog: Record<GatewayModelKind, GatewayModel[]> = {
		chat: [], decision: [], image: [], video: [], embedding: [], rerank: [], speech: [], transcription: [],
	};
	for (const item of (payload as { data: unknown[] }).data) {
		const model = parseModel(item);
		if (model) catalog[model.kind].push(model);
	}
	return catalog;
}

export async function fetchGatewayCatalog(
	baseUrl: string,
	apiKey: string,
	options: { fetcher?: GatewayFetch; signal?: AbortSignal } = {},
): Promise<GatewayCatalog> {
	const fetcher = options.fetcher ?? globalThis.fetch;
	const response = await fetcher(`${baseUrl.replace(/\/$/, "")}/v1/models`, {
		method: "GET",
		headers: { Authorization: `Bearer ${apiKey}`, ...MAGPIE_MODEL_HEADERS },
		signal: options.signal,
	});
	if (!response.ok) throw new Error(`TSGW model catalog request failed: HTTP ${response.status}`);
	const catalog = parseGatewayCatalog(await response.json());
	if (!catalog) throw new Error("TSGW model catalog response is invalid");
	return catalog;
}
