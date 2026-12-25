import { arr, editor, method, obj, str, viewer } from "@earendil-works/pi-roam/v1";
import { AttemptId } from "@earendil-works/pi-roam/v1/auth";
import { ModelProvider, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";
import { tsgwPlugin } from "../../plugin.ts";
import { messages } from "../messages.ts";

export const TSGW_PROVIDER_ID = tsgwPlugin.name as string as ProviderTypeId;
export const TSGW_PROVIDER_NAME = "砼砼的AI网关";
export const TSGW_PROVIDER = { providerType: TSGW_PROVIDER_ID, name: TSGW_PROVIDER_NAME } as const;
const filters = {
	include: arr(str({ min: 1, max: 256 }), { max: 512 }),
	exclude: arr(str({ min: 1, max: 256 }), { max: 512 }),
};
export const TsgwKind = tsgwPlugin.thing("provider", {
	implements: ModelProvider,
	version: 1,
	make: { atLeast: editor, for: "people" },
	input: obj({ attempt: AttemptId }),
	state: { address: str(), lastError: str(), ...filters },
	methods: { setFilter: method(obj({ ...filters, previous: obj(filters) })) },
	ticks: {
		details: {
			label: messages.message("details"),
			for: "people",
			atLeast: viewer,
			gives: ["address", "lastError", "include", "exclude"],
		},
		edit: { label: messages.message("edit"), for: "people", gives: ["details", "setFilter"] },
	},
});
