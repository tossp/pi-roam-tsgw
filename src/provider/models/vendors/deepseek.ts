import type { ModelSpec } from "../spec.ts";

const compat = { supportsDeveloperRole: false, supportsLongCacheRetention: false } as const;
const thinkingLevelMap = {
	off: "none",
	minimal: "low",
	low: "low",
	medium: "high",
	high: "high",
	xhigh: "high",
	max: "max",
} as const;

export const deepseekModels: ModelSpec[] = [
	{
		id: "deepseek-flash",
		name: "DeepSeek V4.1 Flash",
		api: "openai-responses",
		reasoning: true,
		input: ["text", "image"],
		cost: { input: 0.295, output: 1.18, cacheRead: 0.0059, cacheWrite: 0 },
		contextWindow: 1000000,
		maxTokens: 384000,
		compat: compat,
		thinkingLevelMap: thinkingLevelMap,
		path: "/v1",
	},
	{
		id: "deepseek-v4-pro",
		name: "DeepSeek V4 Pro",
		api: "openai-responses",
		reasoning: true,
		input: ["text"],
		cost: { input: 1.3275, output: 3.9825, cacheRead: 0.04425, cacheWrite: 0 },
		contextWindow: 1000000,
		maxTokens: 384000,
		compat: compat,
		thinkingLevelMap: thinkingLevelMap,
		path: "/v1",
	},
];
