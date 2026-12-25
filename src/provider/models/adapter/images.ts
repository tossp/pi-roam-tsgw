import type { AssistantImages, ProviderImages } from "@earendil-works/pi-roam/v1/worker";
import { magpieImagesApi } from "../vendors/openai.ts";

const sizes: Record<string, string> = { "1:1": "1024x1024", "3:2": "1536x1024", "2:3": "1024x1536" };
function imageSize(size?: string, ratio?: string) {
	const byRatio = ratio && Object.hasOwn(sizes, ratio) ? sizes[ratio] : undefined;
	if (ratio && !byRatio) return undefined;
	if (!size || size === "auto" || size === "1K") return byRatio ?? (size === "1K" ? "1024x1024" : "auto");
	if (!Object.values(sizes).includes(size) || (byRatio && size !== byRatio)) return undefined;
	return size;
}

// 只处理喜鹊的单张、非流式 PNG。Pi 的内置图片 API 使用其他路径及消息格式。
async function readPng(response: Response, signal: AbortSignal) {
	const chunks: Uint8Array[] = [];
	let length = 0;
	if (!response.body) throw Error();
	for await (const chunk of response.body) {
		signal.throwIfAborted();
		length += chunk.byteLength;
		if (length > 32 * 1024 * 1024) throw Error();
		chunks.push(chunk);
	}
	const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
	const data = payload?.data?.[0]?.b64_json;
	if (payload?.error || !Array.isArray(payload?.data) || payload.data.length !== 1 || typeof data !== "string")
		throw Error();
	const bytes = Buffer.from(data, "base64");
	if (
		bytes.length < 45 ||
		bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
		bytes.toString("ascii", 12, 16) !== "IHDR" ||
		bytes.subarray(-12).toString("hex") !== "0000000049454e44ae426082" ||
		bytes.toString("base64") !== data
	)
		throw Error();
	return data;
}

export const generateImages: ProviderImages["generateImages"] = async (model, context, options = {}) => {
	const result: AssistantImages = {
		api: model.api,
		provider: model.provider,
		model: model.id,
		timestamp: Date.now(),
		output: [],
		stopReason: "error",
	};
	const fail = (errorMessage: string): AssistantImages => ({ ...result, errorMessage });
	if (options.signal?.aborted) return { ...result, stopReason: "aborted" };
	if (model.api !== magpieImagesApi || !options.apiKey) return fail("图片模型或登录凭据无效。");
	const size = imageSize(options.size, options.aspectRatio);
	if (!size) return fail("请选择 1024x1024、1536x1024、1024x1536 或对应宽高比。");
	const prompt = context.input
		.flatMap((b) => (b.type === "text" ? [b.text] : []))
		.join("\n")
		.trim();
	if (!prompt) return fail("请填写图片提示词。");
	const refs = context.input.filter((b) => b.type === "image");
	if (refs.length && !model.input.includes("image")) return fail("此模型未开放图片编辑。");
	if (
		refs.length > 16 ||
		refs.reduce((n, b) => n + b.data.length, 0) > 32 * 1024 * 1024 ||
		refs.some((b) => !["image/png", "image/jpeg", "image/webp"].includes(b.mimeType) || !b.data)
	)
		return fail("参考图格式、数量或大小超出限制。");
	const images = refs.map((b) => ({ image_url: `data:${b.mimeType};base64,${b.data}` }));
	const body = { model: model.id, prompt, size, n: 1, output_format: "png", ...(images.length ? { images } : {}) };
	const url = `${model.baseUrl}/images/${images.length ? "edits" : "generations"}`;
	const timeout = AbortSignal.timeout(options.timeoutMs ?? 600000);
	const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
	try {
		const payload = (await options.onPayload?.(body, model)) ?? body;
		signal.throwIfAborted();
		const headers = new Headers({ "Content-Type": "application/json", Authorization: `Bearer ${options.apiKey}` });
		for (const [key, value] of Object.entries({ ...model.headers, ...options.headers }))
			if (value === null) headers.delete(key);
			else headers.set(key, value);
		const response = await (options.fetch ?? fetch)(url, {
			method: "POST",
			redirect: "error",
			headers,
			body: JSON.stringify(payload),
			signal,
		});
		await options.onResponse?.({ status: response.status, headers: Object.fromEntries(response.headers) }, model);
		if (!response.ok || response.redirected) {
			void response.body?.cancel().catch(() => {});
			return fail(`网关图片请求失败（HTTP ${response.status}），未重试。`);
		}
		const data = await readPng(response, signal);
		signal.throwIfAborted();
		return { ...result, stopReason: "stop", output: [{ type: "image", data, mimeType: "image/png" }] };
	} catch {
		if (options.signal?.aborted) return { ...result, stopReason: "aborted" };
		return fail(timeout.aborted ? "图片请求超时，未重试。" : "图片请求失败或返回内容无效，未重试。");
	}
};
