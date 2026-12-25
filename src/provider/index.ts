import {
	arr,
	bool,
	type Ctx,
	EpochMs,
	epochNow,
	type FacetHost,
	type IdOf,
	invalid,
	type JsonValue,
	method,
	NO_TIME,
	obj,
	type PiRoamPrincipal,
	str,
	ThingId,
	unknown,
} from "@earendil-works/pi-roam/v1";
import {
	DEFAULT_PROMPT_CACHE,
	ModelId,
	type ModelProviderInfo,
	type ModelsRefreshedAt,
	PromptCache,
	TypedModelInfo,
} from "@earendil-works/pi-roam/v1/providers";
import { isModelType, thingServer } from "@earendil-works/pi-roam/v1/server";
import {
	CheckSchedule,
	type ModelDefinitionSource,
	ModelRows,
	modelDefinition,
	modelInfo,
	modelRows,
	setPromptCache,
	typedModelInfo,
} from "@earendil-works/pi-roam/v1/server/providers";
import { Secrets, valueUnavailable } from "@earendil-works/pi-roam/v1/server/secrets";
import { tsgwPlugin } from "../../plugin.ts";
import { messages } from "../messages.ts";
import { CatalogAuthError, type GatewayCatalog } from "./catalog/catalog.ts";
import { TSGW_PROVIDER_ID, TSGW_PROVIDER_NAME, TsgwKind } from "./contract.ts";
import { login, snapshot, withGatewayKey } from "./credential.ts";
import { selectModels } from "./models/select.ts";

// 同一事务替换凭据引用、地址与目录，旧请求不能覆盖新账号。
const Account = tsgwPlugin.thingValue(TsgwKind, "account", {
	version: 1,
	schema: obj({
		address: str(),
		token: str(),
		revoked: bool(),
		data: str(),
		at: EpochMs,
		include: arr(str()),
		exclude: arr(str()),
		lastError: str(),
	}),
	empty: { address: "", token: "", revoked: false, data: "", at: NO_TIME, include: [], exclude: [], lastError: "" },
});
const Cache = tsgwPlugin.thingValue(TsgwKind, "prompt-cache", {
	version: 1,
	schema: PromptCache,
	empty: DEFAULT_PROMPT_CACHE,
});
const Offered = tsgwPlugin.local("offered", {
	version: 1,
	params: { thing: ThingId },
	members: {
		refresh: method(obj({})),
		rows: ModelRows,
		typed: arr(TypedModelInfo),
		definition: method(obj({ model: ModelId }), unknown()),
	},
});
export const definitions: ModelDefinitionSource = {
	kind: TsgwKind.name,
	async definition(thing, model, ctx) {
		const offered = await ctx.get(Offered, { thing });
		return ((await offered.definition({ model }, ctx)) ?? undefined) as JsonValue | undefined;
	},
	async typed(thing, ctx) {
		return (await ctx.get(Offered, { thing })).typed.value;
	},
};
const changed = () => invalid("args", "网关目录已变更", { message: messages.message("changed") });
export function serveProvider(host: FacetHost<PiRoamPrincipal>) {
	host.serve(Offered, ({ thing }, self) => {
		const account = Account.at(self, thing as IdOf<typeof TsgwKind>);
		const current = account.value;
		// 目录按实例共享。仅在有持有者时检查，沿用旧目录的 24 小时有效期。
		const schedule = new CheckSchedule();
		const ttl = 24 * 60 * 60 * 1000;
		const retry = 15 * 60 * 1000;
		let running: { token: string; task: Promise<null> } | undefined;
		async function fetchNow(ctx: Ctx<PiRoamPrincipal>) {
			const before = current.value;
			if (before.revoked) throw invalid("args", "请重新登录网关");
			let data: string;
			try {
				data = await withGatewayKey(thing, before, ctx, (key) => snapshot(before.address, key, ctx));
			} catch (error) {
				const revoked = error instanceof CatalogAuthError || valueUnavailable(error);
				ctx.abortSignal?.throwIfAborted();
				await account.update(
					(a) =>
						a.token === before.token && a.at === before.at
							? revoked
								? {
										...a,
										revoked: true,
										data: "",
										at: NO_TIME,
										lastError: "凭据已失效，请重新登录网关。",
									}
								: { ...a, lastError: "刷新失败，保留上次成功的模型目录。" }
							: a,
					ctx,
				);
				throw invalid("args", "刷新失败", { message: messages.message("failed") });
			}
			const at = epochNow();
			return account.update((a) => {
				if (a.token !== before.token || a.at !== before.at) throw changed();
				return { ...a, data, at, lastError: "" };
			}, ctx);
		}
		function refresh(ctx: Ctx<PiRoamPrincipal>) {
			const token = current.value.token;
			if (running?.token === token) return running.task;
			const task = fetchNow(ctx).finally(() => {
				if (running?.task === task) running = undefined;
			});
			running = { token, task };
			return task;
		}
		self.on(current, ({ value }) => {
			if (!value.token || value.revoked) schedule.pause();
			else {
				schedule.dueAt(value.lastError ? Date.now() + retry : value.at + ttl);
				schedule.resume();
			}
		});
		self.onLive((ctx) =>
			schedule.run(async () => {
				schedule.dueIn(retry);
				try {
					await refresh(ctx);
				} catch {
					/* 刷新失败保留上次成功时间，页面读取 lastError。 */
				}
			}, ctx),
		);
		const models = self.derive([account.value], ([a]) => {
			const all =
				!a.revoked && a.data
					? selectModels(a.address, JSON.parse(a.data) as GatewayCatalog, a.include, a.exclude)
					: [];
			return {
				chat: all.flatMap((m) => (isModelType(m, "chat") ? [modelInfo(m)] : [])),
				typed: all.flatMap((m) => (isModelType(m, "chat") ? [] : [typedModelInfo(m)])),
				definitions: all.map((m) => ({ id: m.id, value: modelDefinition(m) })),
			};
		});
		return {
			refresh: (_args, ctx) => refresh(ctx),
			rows: modelRows(
				self,
				self.derive([models], ([all]) => all.chat),
			),
			typed: self.derive([models], ([all]) => all.typed),
			definition: async ({ model }) => models.value.definitions.find((m) => m.id === model)?.value ?? null,
		};
	});
	thingServer(host, TsgwKind, {
		policy: { restrict: {} },
		values: [Account, Cache],
		async making({ thing, by, input }, ctx) {
			const initial = await login(thing, by, input.attempt, ctx);
			await Account.start(
				thing,
				{ ...initial, revoked: false, at: epochNow(), include: [], exclude: [], lastError: "" },
				ctx,
			);
		},
		implement: ({ thing, self, caller }) => {
			const account = Account.at(self, thing),
				cache = Cache.at(self, thing);
			const current = account.value;
			const offered = self.get(Offered, { thing });
			return {
				info: self.derive(
					[current],
					([a]): ModelProviderInfo => ({
						providerType: TSGW_PROVIDER_ID,
						providerName: TSGW_PROVIDER_NAME,
						method: "api_key",
						status: a.token && !a.revoked ? "signedIn" : "signInAgain",
						catalog: { kind: "listed" },
					}),
				),
				models: self.list("models", offered.rows).value,
				modelsRefreshedAt: self.derive(
					[current],
					([a]): ModelsRefreshedAt => (a.at ? { kind: "refreshed", at: a.at } : { kind: "never" }),
				),
				promptCache: cache.value,
				setPromptCache: (change, ctx) => setPromptCache(cache, change, ctx),
				address: () => self.derive([current], ([a]) => a.address),
				lastError: () => self.derive([current], ([a]) => a.lastError),
				include: () => self.derive([current], ([a]) => a.include),
				exclude: () => self.derive([current], ([a]) => a.exclude),
				setFilter: ({ include, exclude, previous }, ctx) =>
					account.update((a) => {
						if (
							JSON.stringify(a.include) !== JSON.stringify(previous.include) ||
							JSON.stringify(a.exclude) !== JSON.stringify(previous.exclude)
						)
							throw invalid("args", "过滤规则已变更", { message: messages.message("conflict") });
						return { ...a, include, exclude };
					}, ctx),
				authorize: async (_args, ctx) => {
					const before = current.value;
					if (before.revoked) throw invalid("args", "请重新登录网关");
					return withGatewayKey(thing, before, ctx, async (apiKey) => {
						if (current.value.revoked || current.value.token !== before.token) throw changed();
						return { auth: { apiKey } };
					});
				},
				signInAgain: async ({ attempt }, ctx) => {
					const before = current.value;
					const next = await login(thing, caller, attempt, ctx, before.address);
					const secrets = await ctx.get(Secrets, {});
					const at = epochNow();
					try {
						await account.update((a) => {
							if (a.token !== before.token) throw changed();
							return { ...a, ...next, revoked: false, at, lastError: "" };
						}, ctx);
					} catch (error) {
						if (current.value.token !== next.token && !ctx.abortSignal?.aborted)
							await secrets.remove({ thing, token: next.token }, ctx);
						throw error;
					}
					await secrets.remove({ thing, token: before.token }, ctx).catch(() => undefined);
					return null;
				},
				refreshModels: (_args, ctx) => offered.refresh({}, ctx),
			};
		},
	});
}
