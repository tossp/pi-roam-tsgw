import { Button, Field, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { InputOf } from "@earendil-works/pi-roam/v1";
import { type AttemptId, flowOf } from "@earendil-works/pi-roam/v1/auth";
import {
	type Access,
	ErrorLine,
	type MakeProps,
	RefreshIcon,
	RowHeading,
	RowList,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useWatch,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { SignInForm, SignInResume } from "@earendil-works/pi-roam/v1/web/auth";
import { ModelsRefreshedRow, ModelsRow, PromptCacheSettings } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import { TSGW_PROVIDER_NAME, TsgwKind } from "../../contract.ts";

const flow = flowOf(TsgwKind);
export const SETTINGS_READ = ["info", "models", "modelsRefreshedAt", "promptCache"] as const;

export function TsgwMake({ onState, blocked }: MakeProps<InputOf<typeof TsgwKind>>) {
	const [attempt, setAttempt] = useState<AttemptId>();
	useMakeState(
		onState,
		() => (attempt === undefined ? { kind: "missing", line: "请先登录网关" } : { kind: "ready", input: { attempt } }),
		[attempt],
	);
	return (
		<div inert={blocked}>
			<SignInResume value="started-here">
				<SignInForm
					flow={flow}
					name={TSGW_PROVIDER_NAME}
					press="choices"
					onDone={setAttempt}
					onUndone={() => setAttempt(undefined)}
				/>
			</SignInResume>
		</div>
	);
}

export function TsgwStatus({ held }: ThingSettingsProps<typeof TsgwKind, readonly ["info"]>) {
	const { status, catalog } = held.data.info;
	return (
		<Text>{status === "signInAgain" ? "需要重新登录" : catalog.kind === "failed" ? "模型目录不可用" : "已登录"}</Text>
	);
}

export function TsgwSettings({ thing, held, readOnly }: ThingSettingsProps<typeof TsgwKind, typeof SETTINGS_READ>) {
	const { info, models, modelsRefreshedAt, promptCache } = held.data;
	const manage = readOnly ? undefined : held.can.manage;
	const edit = readOnly ? undefined : held.can.edit;
	const details = held.can.details;
	const address = useWatch(details?.address);
	const include = useWatch(details?.include);
	const exclude = useWatch(details?.exclude);
	const lastError = useWatch(details?.lastError);
	const action = useAction(manage);
	return (
		<Stack gap="small" align="stretch">
			<RowList>
				{address && <ValueRow label="网关地址" value={address} />}
				<ModelsRow models={models.rows} providerName={info.providerName} />
				<ModelsRefreshedRow
					refreshedAt={modelsRefreshedAt}
					refresh={
						manage === undefined
							? undefined
							: {
									pending: action.pending,
									run: () => void action.run((ctx) => manage.refreshModels({}, ctx)),
								}
					}
				/>
			</RowList>
			<ErrorLine text={action.error} />
			<ErrorLine text={lastError || (info.catalog.kind === "failed" ? "模型目录加载失败" : undefined)} />
			{manage && (
				<div key={`login-${thing}`} inert={action.pending}>
					<SignInResume value="started-here">
						<SignInForm
							flow={flow}
							name={TSGW_PROVIDER_NAME}
							label="重新登录当前网关"
							press="row"
							Icon={RefreshIcon}
							onDone={(attempt) => void action.run((ctx) => manage.signInAgain({ attempt }, ctx))}
						/>
					</SignInResume>
					<Text>重新登录时请填写相同的网关地址。</Text>
				</div>
			)}
			{include && exclude && <Filters key={thing} include={include} exclude={exclude} edit={edit} />}
			<PromptCacheSettings provider={thing} promptCache={promptCache} set={manage?.setPromptCache} />
		</Stack>
	);
}

function idsOf(text: string) {
	return Array.from(
		new Set(
			text
				.split(/[\n,，]/)
				.map((id) => id.trim())
				.filter(Boolean),
		),
	);
}

function Filters({
	include,
	exclude,
	edit,
}: {
	include: readonly string[];
	exclude: readonly string[];
	edit: Access<typeof TsgwKind.contract, "edit"> | undefined;
}) {
	const save = useAction(edit);
	const previous = { include: [...include], exclude: [...exclude] };
	const [draft, setDraft] = useState<{ include: string; exclude: string; previous: typeof previous }>();
	const conflict = draft && JSON.stringify(draft.previous) !== JSON.stringify(previous);
	const value = draft ?? { previous, include: include.join("\n"), exclude: exclude.join("\n") };
	return (
		<>
			<RowHeading>模型过滤</RowHeading>
			<Text>先排除匹配的模型，再恢复匹配“优先保留”的模型。只设置“优先保留”不会排除其他模型。</Text>
			{edit === undefined ? (
				<RowList>
					<ValueRow label="排除" value={exclude.join("、") || "无"} />
					<ValueRow label="优先保留" value={include.join("、") || "无"} />
				</RowList>
			) : (
				<>
					<Text>每行填写一个模型 ID，也可以用逗号分隔。在末尾加 * 可匹配相同前缀。</Text>
					{(["exclude", "include"] as const).map((key) => (
						<Field.Root key={key}>
							<Field.Label>{key === "include" ? "优先保留" : "排除"}</Field.Label>
							<TextArea
								disabled={save.pending}
								value={value[key]}
								onValueChange={(text) => setDraft({ ...value, [key]: text })}
							/>
						</Field.Root>
					))}
					<Button
						disabled={!draft || conflict}
						pending={save.pending}
						onClick={async () => {
							const result = await save.run((ctx) =>
								edit.setFilter(
									{ previous: value.previous, include: idsOf(value.include), exclude: idsOf(value.exclude) },
									ctx,
								),
							);
							if (result.kind === "done") setDraft(undefined);
						}}
					>
						保存过滤规则
					</Button>
					{conflict && (
						<>
							<Text>过滤规则已在其他页面更改。</Text>
							<Button onClick={() => setDraft(undefined)}>加载最新规则</Button>
						</>
					)}
					<ErrorLine text={save.error} />
				</>
			)}
		</>
	);
}
