import { objectMap } from "./Utils.js";

export var config = {
	shared: {
		treasureBundleGp: {
			1: 1.4, 2: 2.2, 3: 3.8, 4: 6.4, 5: 10,
			6: 15, 7: 22, 8: 30, 9: 44, 10: 60,
			11: 86, 12: 124, 13: 188, 14: 274, 15: 408,
			16: 620, 17: 960, 18: 1560, 19: 2660, 20: 3680
		},
		adventureTypes: {
			scenario: {
				label: "Scenario",
				idPlaceholder: "#1-01",
				xp: 4,
				rep: 4,
				downtime: 8,
				bundleCount: 10,
			},
			ap: {
				label: "Adventure Path",
				idPlaceholder: "AP #001",
				xp: 12,
				rep: 12,
				downtime: 24,
				bundleCount: 30,
			},
			quest1: {
				label: "Quest: Series 1",
				idPlaceholder: "#Q-01",
				xp: 1,
				rep: 1,
				downtime: 2,
				bundleCount: 0,
				standardizedRewards: {
					1: 3.5, 2: 5.5, 3: 9.5,
					4: 16,  5: 25,  6: 37.5,
				},
			},
			quest2: {
				label: "Quest: Series 2",
				idPlaceholder: "#Q-14",
				xp: 2,
				rep: 2,
				downtime: 2,
				bundleCount: 5,
			},
			bounty: {
				label: "Bounty",
				idPlaceholder: "#B-01",
				xp: 1,
				rep: 1,
				downtime: 0,
				bundleCount: 2.5,
			},
			oneshot: {
				label: "One-Shot",
				idPlaceholder: "#OS-01",
				xp: 4,
				rep: 4,
				downtime: 8,
				bundleCount: 10,
			},
		},
	},
};
config.pf2e = {
	...config.shared,
	...{
		currencyLabel: "Gold (GP)",
		currencyShort: "GP",
		currencyScale: 1,
		factions: {
			"EA": "Envoy's Alliance",
			"GA": "Grand Archive",
			"HH": "Horizon Hunters",
			"RO": "Radiant Oath",
			"VW": "Verdant Wheel",
			"VS": "Vigilant Seal"
		},
	}
};
config.sf2e = {
	...config.shared,
	...{
		adventureTypes: {
			scenario: config.shared.adventureTypes.scenario,
			ap: config.shared.adventureTypes.ap,
			oneshot: config.shared.adventureTypes.oneshot,
		},
		currencyLabel: "Credits",
		currencyShort: "Credits",
		currencyScale: 10,
		factions: {},
	}
};

for (var sys of ["pf2e", "sf2e"]) {
	var sysConfig = config[sys];
	sysConfig.keysByType = Object.keys(sysConfig.adventureTypes);
	sysConfig.labelByType = objectMap(sysConfig.adventureTypes, function(type) { return type.label; });
	sysConfig.idPlaceholderByType = objectMap(sysConfig.adventureTypes, function(type) { return type.idPlaceholder; });
	sysConfig.xpByType = objectMap(sysConfig.adventureTypes, function(type) { return type.xp; });
	sysConfig.repByType = objectMap(sysConfig.adventureTypes, function(type) { return type.rep; });
	sysConfig.downtimeByType = objectMap(sysConfig.adventureTypes, function(type) { return type.downtime; });
	sysConfig.buncleCountByType = objectMap(sysConfig.adventureTypes, function(type) { return type.buncleCount; });
};
