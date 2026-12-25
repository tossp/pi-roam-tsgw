import type { ModelSpec } from "../spec.ts";

export const typesafeModels: ModelSpec[] = [
	{
		type: "classifier",
		id: "jev-latest",
		name: "TypeSafe Jev Latest",
		api: "typesafe-system-one",
		input: ["text"],
		contextWindow: 64000,
		cost: { input: 0.042, output: 0, cacheRead: 0, cacheWrite: 0 },
		path: "/v1",
	},
	{
		type: "classifier",
		id: "jev-preview",
		name: "TypeSafe Jev Preview",
		api: "typesafe-system-one",
		input: ["text"],
		contextWindow: 64000,
		cost: { input: 0.042, output: 0, cacheRead: 0, cacheWrite: 0 },
		path: "/v1",
	},
	{
		id: "jev-1.14",
		name: "Jev 1.14",
		contextWindow: 32000,
		cost: { input: 0.042, output: 0, cacheRead: 0, cacheWrite: 0 },
		type: "classifier",
		api: "typesafe-system-one",
		input: ["text"],
		path: "/v1",
	},
];
