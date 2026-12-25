import type { ModelSpec } from "../spec.ts";

const compat = { forceAdaptiveThinking: true, allowEmptySignature: true } as const;
const thinkingLevelMap = {
	off: null,
	minimal: "low",
	low: "low",
	medium: "medium",
	high: "high",
	xhigh: "xhigh",
	max: "max",
} as const;

export const minimaxModels: ModelSpec[] = [
	{
		api: "anthropic-messages",
		reasoning: true,
		thinkingLevelMap: thinkingLevelMap,
		input: ["text", "image"],
		contextWindow: 1000000,
		compat: compat,
		id: "MiniMax-M4",
		name: "MiniMax-M4",
		cost: { input: 0.7375, output: 2.95, cacheRead: 0.04425, cacheWrite: 0 },
		maxTokens: 262144,
		path: "",
	},
	{
		api: "anthropic-messages",
		reasoning: true,
		thinkingLevelMap: thinkingLevelMap,
		input: ["text", "image"],
		contextWindow: 1000000,
		compat: compat,
		id: "MiniMax-M3.1-Flash",
		name: "MiniMax-M3.1-Flash",
		cost: { input: 0.1475, output: 0.59, cacheRead: 0.01475, cacheWrite: 0 },
		maxTokens: 524288,
		path: "",
	},
	{
		id: "MiniMax-M3",
		name: "MiniMax-M3",
		api: "anthropic-messages",
		reasoning: true,
		input: ["text", "image"],
		cost: { input: 0.30975, output: 1.239, cacheRead: 0.06195, cacheWrite: 0 },
		contextWindow: 1000000,
		maxTokens: 524288,
		compat: compat,
		path: "",
	},
];
