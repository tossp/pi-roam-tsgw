import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet, ordered } from "@earendil-works/pi-roam/v1";
import { type AttemptId, flowOf } from "@earendil-works/pi-roam/v1/auth";
import {
	DEFAULT_PROMPT_CACHE,
	type ModelId,
	ModelInfo,
	ModelProviderPromptCache,
} from "@earendil-works/pi-roam/v1/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	standIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf, type MakeState, ThingPart } from "@earendil-works/pi-roam/v1/web";
import { SignInForm } from "@earendil-works/pi-roam/v1/web/auth";
import { KindMake } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { TSGW_PROVIDER_ID, TSGW_PROVIDER_NAME, TsgwKind } from "../../contract.ts";
import web from "../../web.tsx";

const workspace = ids.workspace("pi");
const thing = ids.thing("gateway", TsgwKind);
const attempt = "test-attempt" as AttemptId;
const auth = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(SignInForm, ({ flow, label, onDone, onUndone }) => (
			<>
				<button type="button" data-flow={flow} onClick={() => onDone(attempt)}>
					{label ?? "完成登录"}
				</button>
				{onUndone && (
					<button type="button" onClick={onUndone}>
						取消登录
					</button>
				)}
			</>
		)),
	]);
});
let page: PageStandIns;
beforeEach(async () => {
	const rows = standInRows("models", ordered(ModelInfo, { key: ["model"], order: ["model"] }), [
		{
			model: "model-a" as ModelId,
			name: "测试模型",
			reasoning: false,
			contextWindow: 8192,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		},
	]);
	const include = standInValue<string[]>([]);
	const exclude = standInValue<string[]>([]);
	page = await pageStandIns(
		{
			tree: {
				workspace,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				things: [
					{ thing, kind: TsgwKind.name, name: TSGW_PROVIDER_NAME, ticks: ["read", "manage", "details", "edit"] },
				],
			},
			serve: [
				rows,
				standIn(TsgwKind, ({ self }) => ({
					info: constant({
						providerType: TSGW_PROVIDER_ID,
						providerName: TSGW_PROVIDER_NAME,
						status: "signedIn",
						method: "api_key",
						catalog: { kind: "listed" },
					}),
					models: rows.list(self, "models").value,
					modelsRefreshedAt: constant({ kind: "never" }),
					promptCache: constant(DEFAULT_PROMPT_CACHE),
					address: () => constant("https://gateway.invalid"),
					lastError: () => constant("目录刷新失败"),
					include: () => include.watch(self),
					exclude: () => exclude.watch(self),
					setFilter: async (args) => {
						include.set(args.include);
						exclude.set(args.exclude);
						return null;
					},
					refreshModels: async () => null,
					signInAgain: async () => null,
					setPromptCache: async (change) => ({ ...DEFAULT_PROMPT_CACHE, ...change }),
					authorize: async () => {
						throw Error("不应请求凭据");
					},
				})),
				{
					serve(host) {
						host.serve(
							ModelProviderPromptCache,
							() => ({ tiers: constant([{ retention: "short", seconds: 300 }]) }),
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
			builtIns: ["things", "transcript", "mentions", "preferences", "providers"],
			facets: [
				{ name: "pi.auth", facet: auth },
				{ name: "tosspig.tsgw", facet: web },
			],
		},
		context,
	);
});
afterEach(async () => {
	await page.close(context);
	assert.deepEqual(page.errors, []);
});

it("创建只接收本次登录完成的 attempt，取消后恢复未完成状态", async () => {
	let state: MakeState<unknown> | undefined;
	page.render(
		<KindMake
			kind={TsgwKind.name}
			workspace={workspace}
			blocked={false}
			onState={(next) => {
				state = next;
			}}
		/>,
	);
	const login = await page.screen.findByText("完成登录");
	assert.equal(login.dataset.flow, flowOf(TsgwKind));
	assert.equal(page.screen.queryAllByRole("textbox").length, 0);
	await waitFor(() => assert.equal(state?.kind, "missing"));
	await page.user.click(login);
	await waitFor(() => assert.deepEqual(state, { kind: "ready", input: { attempt } }));
	await page.user.click(page.screen.getByText("取消登录"));
	await waitFor(() => assert.equal(state?.kind, "missing"));
});

it("显示网关和模型，保存过滤规则并响应管理权限变化", async () => {
	page.render(<ThingPart workspace={workspace} thing={thing} part="Settings" />);
	await page.screen.findByText("https://gateway.invalid");
	await page.screen.findByText("目录刷新失败");
	await page.screen.findByText(/只设置“优先保留”不会排除其他模型/);
	await page.user.type(await page.screen.findByLabelText("优先保留"), " model-a，model-b,model-a");
	await page.user.type(page.screen.getByLabelText("排除"), "model-b");
	await page.user.click(page.screen.getByText("保存过滤规则"));
	await waitFor(() =>
		assert.deepEqual(page.log.calls.find((c) => c.method === "setFilter")?.args, {
			previous: { include: [], exclude: [] },
			include: ["model-a", "model-b"],
			exclude: ["model-b"],
		}),
	);
	await page.user.click(page.screen.getByText("重新登录当前网关"));
	await waitFor(() => assert.deepEqual(page.log.calls.find((c) => c.method === "signInAgain")?.args, { attempt }));
	await page.user.click(page.screen.getByText("Refresh models"));
	await waitFor(() => assert.ok(page.log.calls.some((c) => c.method === "refreshModels")));
	await page.user.click(await page.screen.findByText("Keep cache warm"));
	await waitFor(() =>
		assert.deepEqual(page.log.calls.find((c) => c.method === "setPromptCache")?.args, { warm: false }),
	);
	page.behavior.setTicks(thing, ["read", "details"]);
	await page.screen.findByText("model-a、model-b");
	assert.equal(page.screen.queryAllByText("重新登录当前网关").length, 0);
	assert.equal(page.screen.queryAllByText("Refresh models").length, 0);
	await page.user.click(page.screen.getByText("Models"));
	await page.screen.findByText("测试模型");
});

it("只读页面隐藏所有写操作", async () => {
	page.render(<ThingPart workspace={workspace} thing={thing} part="Settings" readOnly />);
	await page.screen.findByText("模型过滤");
	assert.equal(page.screen.queryAllByRole("textbox").length, 0);
	assert.equal(page.screen.queryAllByText("重新登录当前网关").length, 0);
	assert.equal(page.screen.queryAllByText("Refresh models").length, 0);
});

it("过滤权限独立于管理权限，失去详情权限后隐藏地址和错误", async () => {
	page.render(
		<>
			<ThingPart workspace={workspace} thing={thing} part="Status" />
			<ThingPart workspace={workspace} thing={thing} part="Settings" />
		</>,
	);
	await page.screen.findByText("已登录");
	await page.screen.findByText("重新登录当前网关");
	page.behavior.setTicks(thing, ["read", "details", "edit"]);
	await waitFor(() => assert.equal(page.screen.queryAllByText("重新登录当前网关").length, 0));
	await page.screen.findByText("保存过滤规则");
	page.behavior.setTicks(thing, ["read"]);
	await waitFor(() => {
		for (const text of ["模型过滤", "https://gateway.invalid", "目录刷新失败"]) {
			assert.equal(page.screen.queryAllByText(text).length, 0, text);
		}
	});
	await page.screen.findByText("Models");
});
