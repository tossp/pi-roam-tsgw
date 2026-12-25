import type { ModelSpec } from "../spec.ts";

const compat = { supportsDeveloperRole: false } as const;

export const mimoModels: ModelSpec[] = [
	{
		id: "mimo-v2.6-pro",
		name: "MiMo V2.6 Pro",
		api: "openai-completions",
		reasoning: true,
		input: ["text", "image"],
		cost: { input: 0.4425, output: 0.885, cacheRead: 0.0036875, cacheWrite: 0 },
		contextWindow: 1000000,
		maxTokens: 131072,
		compat: compat,
		path: "/v1",
	},
	{
		id: "mimo-v2.6-flash",
		name: "MiMo V2.6 Flash",
		api: "openai-completions",
		reasoning: true,
		input: ["text", "image"],
		cost: { input: 0.1475, output: 0.295, cacheRead: 0.00295, cacheWrite: 0 },
		contextWindow: 1000000,
		maxTokens: 131072,
		compat: compat,
		path: "/v1",
	},
];
