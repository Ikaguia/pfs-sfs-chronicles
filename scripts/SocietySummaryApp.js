/**
 * SocietySummaryApp
 * An ApplicationV2 popup displaying a consolidated Organized Play summary
 * across all character Actors sharing a selected Paizo OP ID.
 */
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "pfs-sfs-chronicles";

export class SocietySummaryApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {Object} [options]
   * @param {string} [options.selectedOpId] - Optional initial OP ID to display
   */
  constructor(options = {}) {
    super(options);
    this.selectedOpId = options.selectedOpId ?? null;
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "pfs-sfs-society-summary",
    classes: ["pfs-sfs-chronicles", "society-summary-app"],
    window: {
      title: "Society Summary",
      icon: "fa-solid fa-clipboard-list",
      resizable: true
    },
    position: {
      width: 680,
      height: 760
    }
  };

  /** @override */
  static PARTS = {
    summary: {
      template: `modules/${MODULE_ID}/templates/society-summary.hbs`,
      scrollable: [".summary-scroll-container"]
    }
  };

  /** @override */
  async _prepareContext(options) {
    const isSF2e = game.system.id === "sf2e";

    // Gather all character actors the user has at least OBSERVER permission on
    const allowedActors = game.actors.filter(
      (a) => a.type === "character" && a.testUserPermission(game.user, "OBSERVER")
    );

    // Collect unique non-empty Paizo OP IDs
    const opIdSet = new Set();
    for (const actor of allowedActors) {
      const opId = String(actor.system?.pfs?.playerNumber ?? "").trim();
      if (opId) opIdSet.add(opId);
    }

    const opIds = [...opIdSet].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
    );

    if (!this.selectedOpId || !opIdSet.has(this.selectedOpId)) {
      this.selectedOpId = opIds[0] ?? "";
    }

    const matchingActors = this.selectedOpId
      ? allowedActors.filter(
          (a) => String(a.system?.pfs?.playerNumber ?? "").trim() === this.selectedOpId
        )
      : [];

    const categoryDefs = [
      { key: "scenarios", label: "Scenarios", types: ["scenario"] },
      { key: "quests", label: "Quests", types: ["quest1", "quest2", "quest"] },
      { key: "bounties", label: "Bounties", types: ["bounty"] },
      { key: "oneshots", label: "One-Shots", types: ["oneshot"] },
      { key: "aps", label: "Adventure Paths", types: ["ap"] },
      { key: "printables", label: "Printables", types: ["printablesEncounter", "printablesAdventure"] }
    ];

    const groupedMaps = Object.fromEntries(categoryDefs.map((c) => [c.key, new Map()]));
    let totalXp = 0;

    for (const actor of matchingActors) {
      const chronicles = actor.getFlag(MODULE_ID, "chronicles") || [];
      for (const c of chronicles) {
        const fixed = c.fixed || {};
        const reporting = c.reporting || {};
        const typeLower = String(fixed.type || "scenario").toLowerCase();

        // Sum total XP gained across all chronicles (including non-creation chronicles)
        const xpVal = Number(reporting.xpGained) || 0;
        totalXp += xpVal;

        if (
          typeLower === "character creation" ||
          String(fixed.adventureName || "").toLowerCase() === "character creation"
        ) {
          continue;
        }

        const cat = categoryDefs.find((def) => def.types.includes(typeLower));
        if (!cat) continue;

        const normId = String(fixed.adventureId || "")
          .replace(/[\u2010-\u2015\u2212]/g, "-")
          .trim();
        const advName = String(fixed.adventureName || "Unnamed Adventure").trim();
        const key = (normId || advName).toLowerCase();

        const catMap = groupedMaps[cat.key];
        if (!catMap.has(key)) {
          catMap.set(key, {
            adventureId: normId,
            adventureName: advName,
            storeUrl: fixed.storeUrl || "",
            normalCount: 0,
            slowCount: 0
          });
        }

        const entry = catMap.get(key);
        if (!entry.storeUrl && fixed.storeUrl) entry.storeUrl = fixed.storeUrl;
        if (reporting.slowTrack) {
          entry.slowCount += 1;
        } else {
          entry.normalCount += 1;
        }
      }
    }

    // Natural sort inside each category (#1-01, #1-02, ..., #1-10, #1-11)
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

    const categories = categoryDefs
      .map((def) => {
        const items = [...groupedMaps[def.key].values()]
          .sort((a, b) => {
            const cmp = collator.compare(a.adventureId || a.adventureName, b.adventureId || b.adventureName);
            return cmp !== 0 ? cmp : collator.compare(a.adventureName, b.adventureName);
          })
          .map((item) => {
            const parts = [];
            if (item.normalCount > 1 || (item.normalCount > 0 && item.slowCount > 0)) {
              parts.push(`x${item.normalCount}`);
            }
            if (item.slowCount > 0) {
              parts.push(`x${item.slowCount} Slow Track`);
            }
            return {
              ...item,
              countNote: parts.join(" + ")
            };
          });

        return {
          key: def.key,
          label: def.label,
          items
        };
      })
      .filter((cat) => cat.items.length > 0);

    return {
      isSF2e,
      opIds,
      selectedOpId: this.selectedOpId,
      characterCount: matchingActors.length,
      characterNames: matchingActors.map((a) => a.name).join(", "),
      totalXp: Math.round(totalXp * 100) / 100,
      categories
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const select = this.element.querySelector('select[name="opId"]');
    if (select) {
      select.addEventListener("change", (event) => {
        this.selectedOpId = event.target.value;
        this.render();
      });
    }
  }
}
