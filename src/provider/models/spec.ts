import type { Model } from "@earendil-works/pi-roam/v1";
import type { ModelTypeMap } from "@earendil-works/pi-roam/v1/server";

export type ChatApi = "openai-completions" | "openai-responses" | "anthropic-messages" | "google-generative-ai";

// path 相对于网关根地址。费用按每百万 token 的静态参考价登记。
type Spec<T> = Omit<T, "provider" | "baseUrl"> & { path: string };
export type ModelSpec =
	| { [A in ChatApi]: Spec<Model<A>> }[ChatApi]
	| (Spec<ModelTypeMap["classifier"]> & { api: "typesafe-system-one" });
