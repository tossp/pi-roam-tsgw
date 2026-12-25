import { defineFacet } from "@earendil-works/pi-roam/v1";
import { CredentialFlows } from "@earendil-works/pi-roam/v1/server/auth";
import { ModelDefinitions } from "@earendil-works/pi-roam/v1/server/providers";
import { gatewayFlow } from "./src/provider/credential.ts";
import { definitions, serveProvider } from "./src/provider/index.ts";
export default defineFacet((host, self) => {
	self.contribute(CredentialFlows, [gatewayFlow]);
	self.contribute(ModelDefinitions, [definitions]);
	serveProvider(host);
});
