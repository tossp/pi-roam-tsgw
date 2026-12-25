import type { AnyModel } from "@earendil-works/pi-roam/v1/server";
import { TSGW_PROVIDER_ID } from "../../../contract.ts";
import type { GatewayCatalog, GatewayModel } from "../catalog/catalog.ts";
import type { ModelSpec } from "./spec.ts";
import { anthropicModels } from "./vendors/anthropic.ts";
import { deepseekModels } from "./vendors/deepseek.ts";
import { geminiModels } from "./vendors/gemini.ts";
import { glmModels } from "./vendors/glm.ts";
import { grokModels } from "./vendors/grok.ts";
import { hunyuanModels } from "./vendors/hunyuan.ts";
import { kimiModels } from "./vendors/kimi.ts";
import { longcatModels } from "./vendors/longcat.ts";
import { mimoModels } from "./vendors/mimo.ts";
import { minimaxModels } from "./vendors/minimax.ts";
import { magpieImagesApi, openaiImages, openaiModels } from "./vendors/openai.ts";
import { qwenModels } from "./vendors/qwen.ts";
import { typesafeModels } from "./vendors/typesafe.ts";

const specs = new Map(
	[
		deepseekModels,
		glmModels,
		mimoModels,
		minimaxModels,
		kimiModels,
		longcatModels,
		qwenModels,
		hunyuanModels,
		openaiModels,
		geminiModels,
		anthropicModels,
		grokModels,
		typesafeModels,
	]
		.flat()
		.map((spec) => [spec.id, spec]),
);

function compatible(spec: ModelSpec, row: GatewayModel): boolean {
	if (row.kind !== (spec.type === "classifier" ? "decision" : "chat")) return false;
	if (row.modalities?.input && !row.modalities.input.includes("text")) return false;
	if (row.kind === "chat" && row.modalities?.output && !row.modalities.output.includes("text")) return false;
	if (!row.nativeEndpoints?.length) return true;
	return row.nativeEndpoints.some((endpoint) => {
		const path = endpoint.replace(/\/+$/, "");
		if (path === spec.api) return true;
		switch (spec.api) {
			case "openai-completions":
				return path === "/v1/chat/completions";
			case "openai-responses":
				return path === "/v1/responses";
			case "anthropic-messages":
				return path === "/v1/messages";
			case "typesafe-system-one":
				return path === "/v1/systemone";
			case "google-generative-ai":
				return ["{model}", "*", spec.id, row.id].some(
					(id) => path === `${spec.path}/models/${id}:streamGenerateContent`,
				);
			default:
				return false;
		}
	});
}

function matches(patterns: string[], id: string, alias: string): boolean {
	const ids = [id.toLowerCase(), alias.toLowerCase()];
	return patterns.some((pattern) => {
		const p = pattern.trim().toLowerCase();
		return ids.some((value) => (p.endsWith("*") ? value.startsWith(p.slice(0, -1)) : value === p));
	});
}

/** 仅登记同类型且协议相容的已知模型。保留网关前缀，include 可恢复 exclude 排除项。 */
export function selectModels(root: string, catalog: GatewayCatalog, include: string[], exclude: string[]): AnyModel[] {
	const result: AnyModel[] = [];
	const seen = new Set<string>();
	for (const row of [...catalog.chat, ...catalog.decision]) {
		const { id } = row;
		const spec = specs.get(id.slice(id.lastIndexOf("/") + 1));
		if (!spec || seen.has(id) || !compatible(spec, row)) continue;
		if (matches(exclude, id, spec.id) && !matches(include, id, spec.id)) continue;
		const { path, ...model } = structuredClone(spec);
		if (row.modalities?.input && !row.modalities.input.includes("image")) model.input = ["text"];
		if (row.contextWindow && row.contextWindow > 0)
			model.contextWindow = Math.min(model.contextWindow, row.contextWindow);
		if (row.maxInputTokens) model.contextWindow = Math.min(model.contextWindow, row.maxInputTokens);
		if (model.type !== "classifier") {
			model.maxTokens = Math.min(model.maxTokens, model.contextWindow);
			if (row.maxOutputTokens && row.maxOutputTokens > 0)
				model.maxTokens = Math.min(model.maxTokens, row.maxOutputTokens);
			if (row.reasoning === false) {
				model.reasoning = false;
				delete model.thinkingLevelMap;
			}
		}
		result.push({ ...model, id, provider: TSGW_PROVIDER_ID, baseUrl: root.replace(/\/+$/, "") + path });
		seen.add(id);
	}
	for (const row of catalog.image) {
		const spec = openaiImages.find((m) => row.id === m.id || row.id.endsWith(`/${m.id}`));
		if (!spec || seen.has(row.id) || !compatibleImage(row)) continue;
		if (matches(exclude, row.id, spec.id) && !matches(include, row.id, spec.id)) continue;
		const edit =
			row.modalities?.input?.includes("image") &&
			(!row.nativeEndpoints?.length || row.nativeEndpoints.includes("/v1/images/edits"));
		result.push({
			type: "image",
			provider: TSGW_PROVIDER_ID,
			id: row.id,
			name: spec.name,
			cost: { ...spec.cost },
			api: magpieImagesApi,
			baseUrl: `${root.replace(/\/+$/, "")}/v1`,
			input: edit ? ["text", "image"] : ["text"],
			output: ["image"],
		});
		seen.add(row.id);
	}
	return result;
}

function compatibleImage(row: GatewayModel) {
	return (
		(!row.modalities?.input || row.modalities.input.includes("text")) &&
		(!row.modalities?.output || row.modalities.output.includes("image")) &&
		(!row.nativeEndpoints?.length || row.nativeEndpoints.includes("/v1/images/generations"))
	);
}
