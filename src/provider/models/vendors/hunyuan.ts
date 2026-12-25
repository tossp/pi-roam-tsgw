import type { ModelSpec } from "../spec.ts";

const compat = { supportsDeveloperRole: false, maxTokensField: "max_tokens", supportsReasoningEffort: true } as const;
const thinkingLevelMap = {
	off: "no_think",
	minimal: null,
	low: null,
	medium: null,
	high: "high",
	xhigh: null,
	max: null,
} as const;

export const hunyuanModels: ModelSpec[] = [
	{
		id: "hy4-flash",
		name: "Hy4 Flash",
		cost: { input: 0.07375, output: 0.295, cacheRead: 0.00295, cacheWrite: 0 },
		api: "openai-completions",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 1048576,
		maxTokens: 65536,
		compat: compat,
		thinkingLevelMap: thinkingLevelMap,
		path: "/v1",
	},
	{
		id: "hy4",
		name: "Hy4",
		cost: { input: 0.885, output: 2.655, cacheRead: 0.04425, cacheWrite: 0 },
		api: "openai-completions",
		reasoning: true,
		input: ["text", "image"],
		contextWindow: 1048576,
		maxTokens: 65536,
		compat: compat,
		thinkingLevelMap: thinkingLevelMap,
		path: "/v1",
	},
];
