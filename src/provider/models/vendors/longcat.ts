import type { ModelSpec } from "../spec.ts";

export const longcatModels: ModelSpec[] = [
	{
		id: "longcat-2.0",
		name: "LongCat-2.0",
		api: "openai-completions",
		reasoning: true,
		input: ["text"],
		cost: { input: 0.295, output: 1.18, cacheRead: 0.0059, cacheWrite: 0 },
		contextWindow: 1000000,
		maxTokens: 131072,
		compat: { supportsDeveloperRole: false },
		path: "/v1",
	},
	{
		id: "longcat-2.5-preview",
		name: "LongCat-2.5-Preview",
		api: "openai-completions",
		reasoning: true,
		input: ["text"],
		cost: { input: 0.295, output: 1.18, cacheRead: 0.0059, cacheWrite: 0 },
		contextWindow: 1048576,
		maxTokens: 262144,
		compat: { supportsDeveloperRole: false, maxTokensField: "max_tokens" },
		path: "/v1",
	},
];
