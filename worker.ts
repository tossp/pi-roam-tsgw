import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { TsgwKind } from "./contract.ts";
import { loadTsgwProvider } from "./src/provider/models/adapter/requests.ts";

export default defineFacet((_host, self) => {
	thingHarness(self, TsgwKind);
	self.contribute(ModelProviderCode, [{ kind: TsgwKind.name, load: loadTsgwProvider }]);
});
