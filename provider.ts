import type { ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";

/** The stable pi-ai provider id owned by this plugin. */
export const TSGW_PROVIDER_ID = "tsgw" as ProviderTypeId;

/** The provider name shown to people. */
export const TSGW_PROVIDER_NAME = "TSGW";

/** The first provider registration owned by this plugin. */
export const TSGW_PROVIDER = {
	providerType: TSGW_PROVIDER_ID,
	name: TSGW_PROVIDER_NAME,
} as const;
