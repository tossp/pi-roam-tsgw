import assert from "node:assert/strict";
import { createServer } from "node:http";
import { it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, defineFacet, until, uuidv7 } from "@earendil-works/pi-roam/v1";
import { flowOf } from "@earendil-works/pi-roam/v1/auth";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { CredentialSignIns } from "@earendil-works/pi-roam/v1/server/auth";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import {
	builtInPlugin,
	ids,
	kindServer,
	modelProviderCases,
	pluginFacet,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { TsgwKind } from "../../contract.ts";
import { tsgwPlugin } from "../../plugin.ts";
import server from "../../server.ts";
import { definitions } from "../../src/provider/index.ts";

function secretsStub(mock: { beforeRead?: () => Promise<void> }) {
	return {
		name: "pi.secrets",
		facet: defineFacet((host) => {
			const entries = new Map<string, Uint8Array>();
			const unused = async (): Promise<never> => {
				throw Error("非预期的凭据操作");
			};
			host.serve(Secrets, () => ({
				put: async ({ thing, value }) => {
					const token = uuidv7();
					entries.set(thing + token, Uint8Array.from(value));
					return token;
				},
				get: async ({ thing, token }) => {
					const bytes = Uint8Array.from(entries.get(thing + token)!);
					await mock.beforeRead?.();
					return bytes;
				},
				remove: async ({ thing, token }) => {
					entries.delete(thing + token);
					return null;
				},
				replace: unused,
				keepOnly: unused,
				seal: unused,
				unseal: unused,
				stageRecoveryKey: unused,
				unstageRecoveryKey: unused,
			}));
		}),
	};
}
const root = fileURLToPath(new URL("../../", import.meta.url));
async function setup(t: TestContext) {
	const mock: { revoked: boolean; beforeRead?: () => Promise<void> } = { revoked: false };
	const gateway = createServer((req, res) => {
		if (mock.revoked || req.url !== "/v1/models" || !req.headers.authorization?.startsWith("Bearer synthetic-")) {
			res.writeHead(401).end();
			return;
		}
		res.writeHead(200, { "Content-Type": "application/json" }).end(
			JSON.stringify({
				data: [
					{ id: "deepseek-flash" },
					{ id: "jev-1.14", kind: "decision" },
					{ id: "gpt-image-2", kind: "image" },
					{ id: "other" },
				],
			}),
		);
	});
	await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
	t.after(() => {
		gateway.close();
		gateway.closeAllConnections();
	});
	const addr = gateway.address();
	assert.ok(addr && typeof addr === "object");
	const address = `http://127.0.0.1:${addr.port}`;
	const k = await kindServer({ name: tsgwPlugin.name, root, server }, TsgwKind, context, [
		secretsStub(mock),
		...(await Promise.all(["auth", "providers"].map((p) => pluginFacet(builtInPlugin(p), "server", context)))),
	]);
	t.after(() => k.close());
	const maker = await k.person("创建者"),
		reader = await k.person("读者"),
		outsider = await k.person("外部用户");
	const session = ids.session("test-session"),
		workspace = await k.workspace(session);
	for (const p of [maker, reader]) await k.role(workspace, workspace, { kind: "person", person: p.person }, "editor");
	await k.role(k.pi, k.pi, { kind: "person", person: outsider.person }, undefined);
	const hold = (key: string, origin = address) =>
		k.host.root(
			async (ctx) =>
				(await ctx.get(CredentialSignIns, { person: maker.person })).hold(
					{ flow: flowOf(TsgwKind), credential: { key, address: origin } },
					ctx,
				),
			context,
		);
	const attempt = await hold("synthetic-1");
	const provider = (await k.things.make(
		{
			kind: TsgwKind.name,
			name: "测试",
			workspace,
			input: { attempt },
			by: { kind: "person", person: maker.person },
		},
		context,
	)) as ProviderId;
	return {
		host: k.host,
		Kind: TsgwKind,
		workspace,
		provider,
		maker,
		reader,
		outsider,
		agent: { kind: "worker" as const, session },
		k,
		gateway,
		mock,
		hold,
	};
}
it("拒绝把密钥作为网关路径保存", async (t) => {
	const { k, hold, maker, workspace } = await setup(t);
	const attempt = await hold("synthetic-2", "https://example.invalid/%73ynthetic-2");
	await assert.rejects(
		k.things.make(
			{
				kind: TsgwKind.name,
				name: "无效地址",
				workspace,
				input: { attempt },
				by: { kind: "person", person: maker.person },
			},
			context,
		),
		/网关凭据无效/,
	);
});
modelProviderCases("砼砼的AI网关", setup);
it("登录后分开列出聊天和分类模型，更新过滤并保留刷新失败前的快照", async (t) => {
	const { k, provider, workspace, maker, gateway, hold } = await setup(t);
	await k.holding(maker, workspace, provider, async (ref, ctx) => {
		const watch = await ref.models.watch(ctx);
		assert.deepEqual(
			watch.value.rows.map((r) => r.model),
			["deepseek-flash"],
		);
		await watch.stop();
		assert.deepEqual(
			(await definitions.typed?.(provider, ctx))?.map((m) => m.model),
			["jev-1.14", "gpt-image-2"],
		);
		assert.ok(await definitions.definition(provider, "jev-1.14" as ModelId, ctx));
		await assert.rejects(ref.signInAgain!({ attempt: await hold("synthetic-2", "https://other.example") }, ctx));
		await ref.signInAgain!({ attempt: await hold("synthetic-2") }, ctx);
		await ref.setFilter!({ previous: { include: [], exclude: [] }, include: [], exclude: ["*"] }, ctx);
		await until(ref.exclude!, (a) => a.length === 1, within("过滤", ctx));
		assert.equal(await definitions.definition(provider, "deepseek-flash" as ModelId, ctx), undefined);
		gateway.close();
		gateway.closeAllConnections();
		await assert.rejects(ref.refreshModels!({}, ctx));
		await until(ref.lastError!, (e) => !!e, within("刷新错误", ctx));
		await assert.rejects(
			ref.setFilter!({ previous: { include: [], exclude: [] }, include: [], exclude: [] }, ctx),
			/过滤规则已变更/,
		);
		await ref.setFilter!({ previous: { include: [], exclude: ["*"] }, include: [], exclude: [] }, ctx);
		assert.ok(await definitions.definition(provider, "deepseek-flash" as ModelId, ctx));
	});
});

it("目录返回 401 后撤下模型、停止授权，同地址重新登录后恢复", async (t) => {
	const { k, provider, workspace, maker, mock, hold, agent } = await setup(t);
	await k.holding(maker, workspace, provider, async (ref, ctx) => {
		mock.revoked = true;
		await assert.rejects(ref.refreshModels!({}, ctx));
		await until(ref.info, (v) => v.status === "signInAgain", within("凭据失效", ctx));
		assert.equal(await definitions.definition(provider, "deepseek-flash" as ModelId, ctx), undefined);
		await k.holding(agent, workspace, provider, async (r, c) => {
			await assert.rejects(r.authorize!({}, c));
		});
		mock.revoked = false;
		await ref.signInAgain!({ attempt: await hold("synthetic-2") }, ctx);
		await until(ref.info, (v) => v.status === "signedIn", within("重新登录", ctx));
		assert.ok(await definitions.definition(provider, "deepseek-flash" as ModelId, ctx));
	});
});

it("并发刷新只发一次目录请求，重新登录后忽略旧凭据的迟到响应", async (t) => {
	const { k, provider, workspace, maker, gateway, hold } = await setup(t);
	const started = Promise.withResolvers<void>(),
		resume = Promise.withResolvers<void>();
	let hits = 0;
	gateway.removeAllListeners("request");
	gateway.on("request", async (req, res) => {
		const old = req.headers.authorization === "Bearer synthetic-1";
		if (old) {
			hits++;
			started.resolve();
			await resume.promise;
		}
		res.end(JSON.stringify({ data: [{ id: old ? "glm-5.3" : "deepseek-flash" }] }));
	});
	await k.holding(maker, workspace, provider, async (ref, ctx) => {
		const requests = Promise.allSettled([ref.refreshModels!({}, ctx), ref.refreshModels!({}, ctx)]);
		await started.promise;
		try {
			await ref.signInAgain!({ attempt: await hold("synthetic-2") }, ctx);
		} finally {
			resume.resolve();
		}
		const results = await requests;
		assert.equal(hits, 1);
		assert.ok(results.every((r) => r.status === "rejected"));
		assert.equal(await definitions.definition(provider, "glm-5.3" as ModelId, ctx), undefined);
		assert.ok(await definitions.definition(provider, "deepseek-flash" as ModelId, ctx));
	});
});

it("读取凭据期间目录返回 401，等待中的授权也必须拒绝", async (t) => {
	const { k, provider, agent, maker, workspace, mock } = await setup(t);
	const started = Promise.withResolvers<void>(),
		resume = Promise.withResolvers<void>();
	await k.holding(maker, workspace, provider, async (ref, ctx) => {
		await k.holding(agent, workspace, provider, async (r, c) => {
			mock.beforeRead = async () => {
				delete mock.beforeRead;
				started.resolve();
				await resume.promise;
			};
			const denied = assert.rejects(r.authorize!({}, c));
			try {
				await started.promise;
				mock.revoked = true;
				await assert.rejects(ref.refreshModels!({}, ctx));
				await until(r.info, (v) => v.status === "signInAgain", within("等待撤销", c));
			} finally {
				resume.resolve();
			}
			await denied;
		});
	});
});
