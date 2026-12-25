import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { flowOf } from "@earendil-works/pi-roam/v1/auth";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { CredentialSignIns } from "@earendil-works/pi-roam/v1/server/auth";
import { owner, testServer, thingsStore, within } from "@earendil-works/pi-roam/v1/testing";
import { TsgwKind } from "../../contract.ts";

it("通过 Pi Auth 创建网关，重启后从 Secrets 读取凭据刷新", async (t) => {
	const root = fileURLToPath(new URL("../../", import.meta.url));
	let calls = 0;
	const gateway = createServer((req, res) => {
		if (req.url !== "/v1/models" || req.headers.authorization !== "Bearer synthetic-integration") {
			res.writeHead(403).end();
			return;
		}
		calls++;
		res.writeHead(200, { "Content-Type": "application/json" }).end(
			JSON.stringify({ data: [{ id: "deepseek-flash" }] }),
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
	const copy = await mkdtemp(join(tmpdir(), "tsgw-login-"));
	t.after(() => rm(copy, { recursive: true, force: true }));
	for (const file of [
		"plugin.json",
		"package.json",
		"plugin.ts",
		"contract.ts",
		"server.ts",
		"worker.ts",
		"web.tsx",
		"src",
	])
		await cp(join(root, file), join(copy, file), { recursive: true });
	let server = await testServer({ plugins: [copy] }, context);
	t.after(() => server.close(context));
	const maker = await owner(server, context);
	const store = await thingsStore(server.host, context);
	const workspace = store.pi;
	const attempt = await server.host.root(async (ctx) => {
		const vault = await ctx.get(OneThing, { kind: FileVaultKind.name });
		await until(vault.thing, (v) => !!v, within("Vault", ctx));
		const auth = await ctx.get(CredentialSignIns, { person: maker.person });
		const id = await auth.start({ flow: flowOf(TsgwKind), method: "api_key" }, ctx);
		for (const [type, value] of [
			["text", address],
			["secret", "synthetic-integration"],
		] as const) {
			const a = await until(
				auth.attempt,
				(v) => v?.status === "working" && v.prompt?.type === type,
				within(type, ctx),
			);
			assert.ok(a?.status === "working" && a.prompt);
			await auth.answer({ prompt: a.prompt.prompt, value }, ctx);
		}
		await until(auth.attempt, (v) => v?.status === "done", within("登录", ctx));
		return id;
	}, context);
	const thing = await store.make(
		{
			kind: TsgwKind.name,
			name: "测试",
			workspace,
			input: { attempt },
			by: { kind: "person", person: maker.person },
		},
		context,
	);
	assert.equal(calls, 1);
	assert.deepEqual(server.errors, []);
	server = await server.restart(context);
	await server.host.root(
		async (ctx) => {
			const ref = await ctx.get(TsgwKind.contract, { workspace, thing });
			const watch = await ref.models.watch(ctx);
			assert.deepEqual(
				watch.value.rows.map((r) => r.model),
				["deepseek-flash"],
			);
			await watch.stop();
			await ref.refreshModels!({}, ctx);
		},
		context,
		{ principal: maker },
	);
	assert.equal(calls, 2);
	assert.deepEqual(server.errors, []);
});
