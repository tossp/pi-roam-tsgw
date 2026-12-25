import type { ModelSpec } from "../spec.ts";

const compat = { forceAdaptiveThinking: true, supportsMessageThreads: true } as const;
const thinkingLevelMap = { low: "low", medium: "medium", high: "high", xhigh: "xhigh", max: "max" } as const;

export const anthropicModels: ModelSpec[] = [
	{
		id: "claude-opus-5",
		name: "Claude Opus 5",
		api: "anthropic-messages",
		reasoning: true,
		thinkingLevelMap: thinkingLevelMap,
		input: ["text", "image"],
		cost: { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
		contextWindow: 1000000,
		maxTokens: 128000,
		compat: compat,
		path: "",
	},
	{
		id: "claude-sonnet-5",
		name: "Claude Sonnet 5",
		api: "anthropic-messages",
		reasoning: true,
		thinkingLevelMap: thinkingLevelMap,
		input: ["text", "image"],
		cost: { input: 6, output: 30, cacheRead: 0.6, cacheWrite: 7.5 },
		contextWindow: 1000000,
		maxTokens: 128000,
		compat: compat,
		path: "",
	},
];
