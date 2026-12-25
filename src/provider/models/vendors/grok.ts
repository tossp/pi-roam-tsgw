import type { ModelSpec } from "../spec.ts";

export const grokModels: ModelSpec[] = [
	{
		id: "grok-4.7",
		name: "Grok 4.7",
		api: "openai-responses",
		reasoning: true,
		input: ["text", "image"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500000,
		maxTokens: 500000,
		compat: { supportsLongCacheRetention: false },
		thinkingLevelMap: {
			off: null,
			minimal: "low",
			low: "low",
			medium: "medium",
			high: "high",
			xhigh: "xhigh",
			max: "xhigh",
		},
		path: "/v1",
	},
	{
		id: "grok-4.5",
		name: "Grok 4.5",
		api: "openai-completions",
		reasoning: true,
		input: ["text", "image"],
		cost: { input: 2, output: 6, cacheRead: 0.3, cacheWrite: 0 },
		contextWindow: 500000,
		maxTokens: 65536,
		compat: { supportsDeveloperRole: false },
		path: "/v1",
	},
];
