import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { NeurologyIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { TsgwKind } from "./contract.ts";
import { messages } from "./src/messages.ts";
import { SETTINGS_READ, TsgwMake, TsgwSettings, TsgwStatus } from "./src/provider/settings.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, TsgwKind, {
		title: messages.message("title"),
		icon: NeurologyIcon,
		configuration: true,
		views: [],
		make: { component: TsgwMake },
		status: { component: TsgwStatus, read: ["info"] },
		settings: { component: TsgwSettings, read: SETTINGS_READ },
	});
	self.contribute(Translations, messages.translations);
});
