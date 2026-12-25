import { type Ctx, invalid, type PersonId, type PiRoamPrincipal, type ThingId } from "@earendil-works/pi-roam/v1";
import { type AttemptId, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { type CredentialFlow, saveSignInCredential } from "@earendil-works/pi-roam/v1/server/auth";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { messages } from "../messages.ts";
import { fetchGatewayCatalog, normalizeRoot } from "./catalog/catalog.ts";
import { TsgwKind } from "./contract.ts";

type ServerContext = Ctx<PiRoamPrincipal>;
const refused = () => invalid("args", "网关凭据无效", { message: messages.message("invalid") });
function validKey(key: unknown): key is string {
	return typeof key === "string" && /^[!-~]+$/.test(key);
}
export const gatewayFlow: CredentialFlow = {
	flow: flowOf(TsgwKind),
	methods: [{ method: "api_key", label: messages.message("key") }],
	failures: "own",
	async run(interaction) {
		const address = normalizeRoot(
			await interaction.prompt({
				type: "text",
				message: "网关地址（重新登录时请填写原地址）",
				placeholder: "https://gateway.example",
			}),
		);
		const key = (await interaction.prompt({ type: "secret", message: `请输入 ${address} 的网关 API 密钥` })).trim();
		if (!validKey(key)) throw refused();
		return { address, key };
	},
};

export async function snapshot(address: string, key: string, ctx: ServerContext) {
	const catalog = await fetchGatewayCatalog(address, key, { signal: ctx.abortSignal });
	const data = JSON.stringify(catalog);
	// 不持久化意外回显了凭据的目录。
	if (data.includes(JSON.stringify(key).slice(1, -1))) throw refused();
	return data;
}

export async function login(
	thing: ThingId,
	by: { kind: string; person?: PersonId },
	attempt: AttemptId,
	ctx: ServerContext,
	expected?: string,
) {
	if (by.kind !== "person" || !by.person) throw refused();
	const { token, metadata } = await saveSignInCredential(
		{ thing, person: by.person, attempt, flow: gatewayFlow.flow, binding: "unbound" },
		async (raw) => {
			if (
				!raw ||
				typeof raw !== "object" ||
				!("address" in raw) ||
				typeof raw.address !== "string" ||
				!("key" in raw) ||
				!validKey(raw.key)
			)
				throw refused();
			const address = normalizeRoot(raw.address);
			if (expected !== undefined && address !== expected) throw refused();
			if (address.includes(raw.key) || decodeURIComponent(address).includes(raw.key)) throw refused();
			try {
				return {
					value: { address, key: raw.key },
					metadata: { address, data: await snapshot(address, raw.key, ctx) },
				};
			} catch {
				ctx.abortSignal?.throwIfAborted();
				throw invalid("args", "目录验证失败", { message: messages.message("failed") });
			}
		},
		ctx,
	);
	return { token, ...metadata };
}

export async function withGatewayKey<T>(
	thing: ThingId,
	account: { token: string; address: string },
	ctx: ServerContext,
	use: (key: string) => Promise<T>,
) {
	const secrets = await ctx.get(Secrets, {});
	return withSecret(
		secrets,
		{ thing, token: account.token },
		(bytes) => {
			let raw: unknown;
			try {
				raw = JSON.parse(new TextDecoder().decode(bytes));
			} catch {
				throw refused();
			}
			if (
				!raw ||
				typeof raw !== "object" ||
				!("address" in raw) ||
				raw.address !== account.address ||
				!("key" in raw) ||
				!validKey(raw.key)
			)
				throw refused();
			return use(raw.key);
		},
		ctx,
	);
}
