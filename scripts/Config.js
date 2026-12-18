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
			printablesEncounter: {
				label: "Printables Encounter",
				idPlaceholder: "PR#1-01",
				xp: 1,
				rep: 1,
				downtime: 2,
				bundleCount: 2.5,
			},
			printablesAdventure: {
				label: "Printables Adventure",
				idPlaceholder: "PR#3-01",
				xp: 4,
				rep: 4,
				downtime: 8,
				bundleCount: 10,
			},
		},
		reputationTiers: [
			{ id: "ignored", label: "Ignored", min: 0, max: 19 },
			{ id: "liked", label: "Liked", min: 20, max: 59 },
			{ id: "admired", label: "Admired", min: 60, max: 119 },
			{ id: "revered", label: "Revered", min: 120, max: Infinity }
		],
		boons: {
			wayfinder: {
				chronicleThreshold: 2,
				name: "Wayfinder",
				uuid: "Compendium.pf2e.pathfinder-society-boons.Item.SxUBWlQj6BT5g4Rw",
			},
			factionBoons: {
				ALL: {
					liked: [
						{ name: "Bequeathal (uncommon)", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.LocOjnBuS89OVLic", acp: 4 },
						{ name: "Bequeathal (rare)", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.xUrt3LrfLHc1DS3l", acp: 8 },
						{ name: "Bequeathal (unique)", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.AULqdNRDuCIl6nUc", acp: 12 }
					],
					admired: [],
					revered: []
				},
				ANY: {
					liked: [
						{ name: "Expert Hireling", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.1VWMLe12ZFqF9jah" }
					],
					admired: [
						{ name: "Professional Hireling", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.mrlQrZd0yBwOj2lk" },
						{ name: "Treasure Bundle Insurance", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.FKFbajAqZfZPEM1S", acp: 4 },
						{ name: "Untarnished Reputation", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.Gmzby7whs5O0wuYC", acp: 12 }
					],
					revered: [
						{ name: "Master Hireling", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.ca869lJo8E51WcW4" }
					]
				},
				EA: {
					liked: [
						{ name: "Crafter's Workshop", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.gdkQ04RgMJZ0QxbZ", acp: 4 },
						{ name: "Envoy's Alliance Gear", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.fRFTGKMXsLiFqLWu" },
						{ name: "Harmonic Wayfinder", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.4O3qxD3I4LUjl2Vq", acp: 4 },
						{ name: "Skillful Mentor", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.J1hUP5SI4MJvlK36" }
					],
					admired: [
						{ name: "Bring Them Back Alive", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.SI37oVZxjwXew3E4", acp: 4 },
						{ name: "Heroic Inspiration", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.0QRG6TAVwCWL2Zr8" }
					],
					revered: []
				},
				GA: {
					liked: [
						{ name: "Esoteric Wayfinder", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.SujEcE3H5n9kx1PI", acp: 4 },
						{ name: "Grand Archive Gear", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.JNFxGm16sQBhh2fo" },
						{ name: "Magical Mentor", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.95R55tdobViU7ZWe" },
						{ name: "Off-Hours Study", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.XkNW2dq5hwWOViYg", acp: 4 }
					],
					admired: [
						{ name: "Heroic Recall", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.wkgBg5UD3bChfl4b" },
						{ name: "Steady Hand", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.JXoy329UKcfigoqk", acp: 4 }
					],
					revered: []
				},
				HH: {
					liked: [
						{ name: "Horizon Hunters Gear", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.GMcaN2g09IQcamxc" },
						{ name: "Rugged Mentor", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.DkqU67wxvbDu0Qrs" },
						{ name: "Rugged Wayfinder", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.U6QqFDstHNjEeOUS", acp: 4 },
						{ name: "Storied Talent", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.M1flDLvjKBH9QPcx", acp: 4 }
					],
					admired: [
						{ name: "Exotic Edge", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.UWZfORgk1yVNV0RF", acp: 4 },
						{ name: "Heroic Hustle", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.Wz2F0qk4rxZeH311" }
					],
					revered: []
				},
				RO: {
					liked: [
						{ name: "Practiced Medic", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.awcOD618fuXZN3rh", acp: 4 },
						{ name: "Protective Mentor", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.PXtBhRVHM28angjV" },
						{ name: "Radiant Wayfinder", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.J6lNh2fUQ6jYTRak", acp: 4 }
					],
					admired: [
						{ name: "Heroic Intervention", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.En3RdoXDAtyXdNKq" },
						{ name: "Ward Against Fiends", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.GvPWLAjLYT1dKBTL", acp: 4 }
					],
					revered: []
				},
				VW: {
					liked: [
						{ name: "Leshy Companion", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.Mu5GQ9ZEz3geAYxK", acp: 4 },
						{ name: "Naturalist", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.0FwLrQb5EeQDAUNW", acp: 4 },
						{ name: "Worldly Mentor", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.9w8TdCsGEpttXYuy" }
					],
					admired: [
						{ name: "Heroic Aegis", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.3AAzRnmJILWaaZWk" },
						{ name: "Natural Skill", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.KdR3mLBcs7OzNsiE" }
					],
					revered: []
				},
				VS: {
					liked: [
						{ name: "Adamant Wayfinder", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.BEaLe5M23Q7LKTLL", acp: 4 },
						{ name: "Adversary Lore", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.XBf4Uz3n0AwSmpXx", acp: 4 },
						{ name: "Combat Mentor", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.vYSA5M9fgBdYiGLT" },
						{ name: "Vigilant Seal Gear", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.xmvanQdHy8olyshz" }
					],
					admired: [
						{ name: "Curse Breaker", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.oOB1uKvoBMGj7ykZ", acp: 4 },
						{ name: "Heroic Defiance", uuid: "Compendium.pf2e.pathfinder-society-boons.Item.hghR0f5IetZBvyDR" }
					],
					revered: []
				},
			}
		}
	}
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
		societyName: "Pathfinder Society",
		societyShort: "PFS",
		societyShort2: "PFS2",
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
		societyName: "Starfinder Society",
		societyShort: "SFS",
		societyShort2: "SFS2",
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
