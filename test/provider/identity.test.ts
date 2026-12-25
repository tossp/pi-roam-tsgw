import assert from "node:assert/strict";
import { it } from "node:test";
import { TSGW_PROVIDER, TSGW_PROVIDER_ID, TSGW_PROVIDER_NAME } from "../../contract.ts";

it("registers the TSGW provider identity", () => {
	assert.equal(TSGW_PROVIDER_ID, "tosspig.tsgw");
	assert.equal(TSGW_PROVIDER_NAME, "砼砼的AI网关");
	assert.deepEqual(TSGW_PROVIDER, {
		providerType: "tosspig.tsgw",
		name: "砼砼的AI网关",
	});
});
