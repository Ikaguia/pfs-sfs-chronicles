/**
 * ChronicleSheetApp
 * A Foundry VTT v12/v13 ApplicationV2 class for viewing and editing
 * Pathfinder 2e and Starfinder 2e Organized Play Chronicle Sheets.
 */
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
import { TemplateBuilderApp } from "./TemplateBuilderApp.js";
import { SocietyEarnIncomeDialog } from "./EarnIncomeDialog.js";
import { exportChronicleAsAdventureTemplate } from "./main.js";
import { config } from "./Config.js";
import { objectMap, clamp, openTargetCompendium } from "./Utils.js";

export class ChronicleSheetApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {Object} options
   * @param {Actor} options.actor - The Foundry Actor owning this chronicle
   * @param {string} options.chronicleId - The unique ID of the chronicle in actor flags
   * @param {boolean} [options.editMode=false] - Whether to open directly in Edit mode
   */
  constructor(options = {}) {
    super(options);
    this.actor = options.actor;
    this.chronicleId = options.chronicleId;
    this.editMode = options.editMode ?? false;
    this.activeTab = "reporting"; // "reporting" | "fixed"
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "pfs-sfs-chronicle-sheet",
    classes: ["pfs-sfs-chronicles", "chronicle-sheet-app"],
    tag: "form",
    window: {
      title: "Society Chronicle Sheet",
      icon: "fa-solid fa-scroll",
      resizable: true,
      controls: [
        {
          icon: "fa-solid fa-pen-to-square",
          label: "Toggle Edit / View Mode",
          action: "toggleMode"
        },
        {
          icon: "fa-solid fa-file-export",
          label: "Save Fixed Data as Adventure Template",
          action: "exportAsTemplate"
        }
      ]
    },
    position: {
      width: 820,
      height: 920
    },
    form: {
      handler: ChronicleSheetApp.#onSubmitForm,
      submitOnChange: true,
      closeOnSubmit: false
    },
    actions: {
      toggleMode: ChronicleSheetApp.#onToggleMode,
      switchTab: ChronicleSheetApp.#onSwitchTab,
      resetOverride: ChronicleSheetApp.#onResetOverride,
      addBoon: ChronicleSheetApp.#onAddBoon,
      removeBoon: ChronicleSheetApp.#onRemoveBoon,
      addItem: ChronicleSheetApp.#onAddItem,
      removeItem: ChronicleSheetApp.#onRemoveItem,
      addKeepsake: ChronicleSheetApp.#onAddKeepsake,
      removeKeepsake: ChronicleSheetApp.#onRemoveKeepsake,
      browseCompendium: ChronicleSheetApp.#onBrowseCompendium,
      addFaction: ChronicleSheetApp.#onAddFaction,
      removeFaction: ChronicleSheetApp.#onRemoveFaction,
      addReportedFaction: ChronicleSheetApp.#onAddReportedFaction,
      removeReportedFaction: ChronicleSheetApp.#onRemoveReportedFaction,
      addDowntimeActivity: ChronicleSheetApp.#onAddDowntimeActivity,
      removeDowntimeActivity: ChronicleSheetApp.#onRemoveDowntimeActivity,
      rollEarnIncome: ChronicleSheetApp.#onRollEarnIncome,
      addSummaryCheckbox: ChronicleSheetApp.#onAddSummaryCheckbox,
      removeSummaryCheckbox: ChronicleSheetApp.#onRemoveSummaryCheckbox,
      copyCheckboxTag: ChronicleSheetApp.#onCopyCheckboxTag,
      autoDetectCheckboxes: ChronicleSheetApp.#onAutoDetectCheckboxes,
      openItemSheet: ChronicleSheetApp.#onOpenItemSheet,
      exportAsTemplate: ChronicleSheetApp.#onExportAsTemplate,
      syncFromCompendium: ChronicleSheetApp.#onSyncFromCompendium
    }
  };

  /** @override */
  static PARTS = {
    sheet: {
      template: "modules/pfs-sfs-chronicles/templates/chronicle-sheet.hbs",
      scrollable: [".chronicle-scroll-container"]
    }
  };

  /**
   * Retrieve the chronicle data from the Actor's flags and run auto-calculations.
   * @override
   */
  async _prepareContext(options) {
    const isSF2e = game.system.id === "sf2e";
    const sysConfig = isSF2e ? config.sf2e : config.pf2e;
    const chronicles = this.actor.getFlag("pfs-sfs-chronicles", "chronicles") || [];
    const rawChronicle = chronicles.find((c) => c.id === this.chronicleId);

    if (!rawChronicle) {
      throw new Error(`Chronicle ID ${this.chronicleId} not found on Actor ${this.actor.name}`);
    }

    // Clone to avoid mutating flag reference directly before save
    const chronicle = foundry.utils.deepClone(rawChronicle);

    // Normalize any flag arrays that Foundry stored as indexed objects
    if (chronicle.fixed.summaryCheckboxes && !Array.isArray(chronicle.fixed.summaryCheckboxes)) {
      chronicle.fixed.summaryCheckboxes = Object.values(chronicle.fixed.summaryCheckboxes);
    }
    if (chronicle.fixed.reputation?.additionalFactions && !Array.isArray(chronicle.fixed.reputation.additionalFactions)) {
      chronicle.fixed.reputation.additionalFactions = Object.values(chronicle.fixed.reputation.additionalFactions);
    }
    if (chronicle.fixed.items && !Array.isArray(chronicle.fixed.items)) {
      chronicle.fixed.items = Object.values(chronicle.fixed.items);
    }
    if (chronicle.fixed.keepsakes && !Array.isArray(chronicle.fixed.keepsakes)) {
      chronicle.fixed.keepsakes = Object.values(chronicle.fixed.keepsakes);
    }
    if (chronicle.reporting.downtimeActivities && !Array.isArray(chronicle.reporting.downtimeActivities)) {
      chronicle.reporting.downtimeActivities = Object.values(chronicle.reporting.downtimeActivities);
    }

    // Ensure levelMin / levelMax are initialized from levelRange if missing
    if (chronicle.fixed.type === "ap") {
      chronicle.fixed.levelMin = 1;
      chronicle.fixed.levelMax = 20;
      chronicle.fixed.levelRange = "1-20";
    } else if (chronicle.fixed.levelMin === undefined || chronicle.fixed.levelMax === undefined) {
      const match = String(chronicle.fixed.levelRange || "1-4").match(/(\d+)\s*-\s*(\d+)/);
      if (match) {
        chronicle.fixed.levelMin = Number(match[1]);
        chronicle.fixed.levelMax = Number(match[2]);
      } else if (Number(chronicle.fixed.levelRange)) {
        chronicle.fixed.levelMin = Number(chronicle.fixed.levelRange);
        chronicle.fixed.levelMax = Number(chronicle.fixed.levelRange);
      } else {
        chronicle.fixed.levelMin = 1;
        chronicle.fixed.levelMax = 4;
      }
    }

    // Run auto-calculations for non-overridden fields
    this._calculateDerivedFields(chronicle);

    // Resolve UUIDs for Boons, Items, and Keepsakes so we can display icons/links
    const resolvedBoons = await this._resolveUuids(chronicle.fixed.boons?.compendiumUuids || []);
    const resolvedItems = await this._resolveItemEntries(chronicle.fixed.items || []);
    const resolvedKeepsakes = await this._resolveItemEntries(chronicle.fixed.keepsakes || []);

    // Parse inline checkboxes in summary text for View Mode
    const formattedSummary = this._formatSummaryWithCheckboxes(
      chronicle.fixed.summaryText || "",
      chronicle.fixed.summaryCheckboxes || [],
      this.editMode
    );

    // Available Adventure Types & Dynamic Placeholders based on system/type
    const adventureTypes = sysConfig.labelByType;

    const typeConfig = sysConfig.adventureTypes[chronicle.fixed.type] ?? sysConfig.adventureTypes.scenario;
    const adventureIdPlaceholder = typeConfig.idPlaceholder || "#1-01";
    const mainFactionRepPlaceholder = typeConfig.rep ?? 4;
    const downtimePlaceholder = typeConfig.downtime ?? 8;
    const societyFactions = sysConfig.factions || {};

    // Compute list of levels inside [levelMin, levelMax] for the Payout Table
    const minLvl = clamp(Number(chronicle.fixed.levelMin) || 1, 1, 20);
    const maxLvl = clamp(Number(chronicle.fixed.levelMax) || minLvl, minLvl, 20);
    const payoutLevels = [];
    for (let lvl = minLvl; lvl <= maxLvl; lvl++) {
      const defaultPayout = this._getDefaultPayoutForLevel(lvl, typeConfig, sysConfig);
      payoutLevels.push({
        level: lvl,
        placeholder: Math.round(defaultPayout * 100) / 100
      });
    }

    // Determine Subtier/Level payout display (top-right box of official sheets)
    const levelPayouts = this._getSubtierPayouts(chronicle, typeConfig, sysConfig);

    // Check if a matching template exists in the Compendium / World Journals (only needed in Edit Mode)
    const matchingTemplateDoc = this.editMode
      ? await findMatchingCompendiumTemplate(chronicle.fixed)
      : null;

    // Effective Downtime Days (uses fixed value or type default, halved on Slow Track)
    const rawDowntime = chronicle.fixed.downtimeDays;
    const baseDowntime = (rawDowntime !== null && rawDowntime !== undefined && rawDowntime !== "")
      ? Number(rawDowntime)
      : (typeConfig.downtime ?? 8);
    const effectiveDowntime = chronicle.reporting.slowTrack
      ? Math.floor(baseDowntime * 0.5)
      : baseDowntime;

    // Calculate spent and remaining ("Downtime Saved") days
    const downtimeActivities = chronicle.reporting.downtimeActivities || [];
    const downtimeSpent = downtimeActivities.reduce((sum, act) => sum + (Number(act.days) || 0), 0);
    const downtimeRemaining = effectiveDowntime - downtimeSpent;

    const pf2eSkills = Object.fromEntries(
      Object.entries(CONFIG.PF2E?.skills || {}).map(([slug, data]) => [slug, game.i18n.localize(data.label)])
    );
    const proficiencyRanks = {
      1: "Trained",
      2: "Expert",
      3: "Master",
      4: "Legendary"
    };
    const degreeOptions = {
      3: "Critical Success",
      2: "Success",
      1: "Failure",
      0: "Critical Failure"
    };

    return {
      chronicle,
      isSF2e,
      config,
      sysConfig,
      currencyLabel: sysConfig.currencyLabel,
      currencyShort: sysConfig.currencyShort,
      editMode: this.editMode,
      activeTab: this.activeTab,
      canEdit: this.actor.isOwner,
      adventureTypes,
      adventureIdPlaceholder,
      mainFactionRepPlaceholder,
      downtimePlaceholder,
      effectiveDowntime,
      downtimeSpent,
      downtimeRemaining,
      pf2eSkills,
      proficiencyRanks,
      degreeOptions,
      societyFactions,
      payoutLevels,
      resolvedBoons,
      resolvedItems,
      resolvedKeepsakes,
      formattedSummary,
      levelPayouts,
      hasMatchingTemplate: Boolean(matchingTemplateDoc)
    };
  }

  /**
   * Computes the default PFS2e/SFS2e payout for a given character level and adventure type.
   */
  _getDefaultPayoutForLevel(level, typeConfig, sysConfig) {
    if (typeConfig.standardizedRewards !== undefined) {
      return (typeConfig.standardizedRewards[level] ?? 0) * sysConfig.currencyScale;
    }
    const bundleVal = (sysConfig.treasureBundleGp[level] ?? 0) * sysConfig.currencyScale;
    const bundleCnt = typeConfig.bundleCount ?? 10;
    return bundleVal * bundleCnt;
  }

  /**
   * Auto-calculates reporting fields unless manually overridden by the user.
   */
  _calculateDerivedFields(chronicle) {
    const { fixed, reporting } = chronicle;
    const ov = reporting.overrides || {};
    const slowMultiplier = reporting.slowTrack ? 0.5 : 1;

    const isSF2e = game.system.id === "sf2e";
    const sysConfig = isSF2e ? config.sf2e : config.pf2e;
    const typeConfig = sysConfig.adventureTypes[fixed.type] ?? sysConfig.adventureTypes.scenario;

    // 1. Actor Snapshot Fields
    if (!ov.characterName) reporting.characterName = this.actor.name;
    if (!ov.orgPlayNumber) reporting.orgPlayNumber = this.actor.system?.pfs?.playerNumber ?? "";
    if (!ov.characterNumber) reporting.characterNumber = this.actor.system?.pfs?.characterNumber ?? "";
    if (!ov.characterLevel) reporting.characterLevel = this.actor.system?.details?.level?.value ?? 1;

    // 2. Base XP by Adventure Type
    if (!ov.xpGained) {
      const baseXp = typeConfig.xp ?? 4;
      reporting.xpGained = baseXp * slowMultiplier;
    }

    // 3. Final XP Total
    reporting.finalXp = (Number(reporting.startingXp) || 0) + (Number(reporting.xpGained) || 0);

    // 4. Currency Gained (Lookup from payoutTable or fallback to official default), applied in steps of up to 4 exp
    if (!ov.currencyGained) {
      const stepSize = 4 * slowMultiplier;
      const steps = Math.max(1, Math.ceil((Number(reporting.xpGained) || 0) / stepSize));
      let lvl = Number(reporting.characterLevel) || 1;
      let accumulatedCurrency = 0;
      let xpPartial = (Number(reporting.startingXp) || 0) % 12;
      for (let step = 1; step <= steps; step++) {
        const rawOverride = fixed.payoutTable?.[lvl];
        const levelBase = (rawOverride !== null && rawOverride !== undefined && rawOverride !== "")
          ? Number(rawOverride)
          : this._getDefaultPayoutForLevel(lvl, typeConfig, sysConfig);

        const stepPayout = levelBase / steps;
        accumulatedCurrency += Math.floor(stepPayout * slowMultiplier * 100) / 100;

        xpPartial += Math.min(stepSize, Number(reporting.xpGained) || 0);
        if (xpPartial >= 12) {
          lvl++;
          xpPartial -= 12;
        }
      }
      reporting.currencyGained = Math.round(accumulatedCurrency * 100) / 100;
    }

    // 5. Final Currency Total (includes Earned Income from Downtime)
    const start = Number(reporting.startingCurrency) || 0;
    const gained = Number(reporting.currencyGained) || 0;
    const earnedIncome = (reporting.downtimeActivities || []).reduce(
      (sum, act) => sum + (act.type === "earnIncome" ? (Number(act.earnedCurrency) || 0) : 0),
      0
    );
    reporting.earnedIncome = Math.round(earnedIncome * 100) / 100;
    const spent = Number(reporting.currencySpent) || 0;
    reporting.finalCurrency = Math.round((start + gained + reporting.earnedIncome - spent) * 100) / 100;

    // 6. Reputation Gained
    if (!ov.reputationGained) {
      const repMap = {};
      const currentFaction = this.actor.system?.pfs?.currentFaction;
      const rawMainGain = fixed.reputation?.mainFactionGain;
      const mainGain = (rawMainGain !== null && rawMainGain !== undefined && rawMainGain !== "")
        ? Number(rawMainGain)
        : (typeConfig.rep ?? 4);

      if (currentFaction) repMap[currentFaction] = Math.floor(mainGain * slowMultiplier);

      for (const fac of Object.values(fixed.reputation?.additionalFactions ?? {})) {
        repMap[fac.name] = (repMap[fac.name] ?? 0) + Math.floor(fac.amount * slowMultiplier);
      }

      reporting.reputationGained = repMap;
    } else if (typeof reporting.reputationGained !== "object" || reporting.reputationGained === null) {
      reporting.reputationGained = {};
    }
  }

  /**
   * Formats the top-right Level/Payout table seen on Paizo Chronicle Sheets.
   */
  _getSubtierPayouts(chronicle, typeConfig, sysConfig) {
    const minLvl = clamp(Number(chronicle.fixed.levelMin) || 1, 1, 20);
    const maxLvl = clamp(Number(chronicle.fixed.levelMax) || minLvl, minLvl, 20);

    const entries = [];
    for (let lvl = minLvl; lvl <= maxLvl; lvl++) {
      const customVal = chronicle.fixed.payoutTable[lvl];
      const baseVal = (customVal !== null && customVal !== undefined && customVal !== "")
        ? Number(customVal)
        : this._getDefaultPayoutForLevel(lvl, typeConfig, sysConfig);

      if (baseVal > 0) {
        const finalVal = chronicle.reporting.slowTrack ? Math.floor(baseVal * 0.5 * 100) / 100 : baseVal;
        entries.push({
          level: lvl,
          payout: Math.round(finalVal * 100) / 100
        });
      }
    }

    // Always return at least 2 rows to preserve the authentic Paizo header box layout
    while (entries.length < 2) {
      entries.push({ level: "—", payout: "—" });
    }
    return entries;
  }

  /**
   * Replaces {{check:id}} tokens in summaryText with interactive HTML checkboxes.
   */
  _formatSummaryWithCheckboxes(text, checkboxes, isEditMode) {
    if (!text) return "";
    let escaped = Handlebars.escapeExpression(text);

    return escaped.replace(/\{\{check:([a-zA-Z0-9_-]+)\}\}/g, (match, cbId) => {
      const cb = checkboxes.find((c) => c.id === cbId);
      const checkedAttr = cb?.checked ? "checked" : "";
      const disabledAttr = !this.actor.isOwner ? "disabled" : "";
      return `<input type="checkbox" class="inline-summary-checkbox" data-cb-id="${cbId}" ${checkedAttr} ${disabledAttr} />`;
    });
  }

  /**
   * Resolves an array of Compendium UUIDs into displayable document objects.
   */
  async _resolveUuids(uuids) {
    const results = [];
    for (const uuid of uuids) {
      try {
        const doc = await fromUuid(uuid);
        results.push({
          uuid,
          name: doc?.name ?? "Unknown Document",
          img: doc?.img ?? "icons/svg/item-bag.svg",
          valid: !!doc
        });
      } catch (e) {
        results.push({ uuid, name: "Broken Link", img: "icons/svg/hazard.svg", valid: false });
      }
    }
    return results;
  }

  /**
   * Resolves item/keepsake objects containing { uuid, note, maxPurchases, purchasedCount }.
   */
  async _resolveItemEntries(entries) {
    const results = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      let doc = null;
      try {
        if (entry.uuid) doc = await fromUuid(entry.uuid);
      } catch (e) {
        console.warn("Failed to resolve chronicle item UUID:", entry.uuid);
      }

      results.push({
        ...entry,
        index: i,
        name: doc?.name ?? entry.customName ?? "Unknown Item",
        img: doc?.img ?? "icons/svg/item-bag.svg",
        level: doc?.system?.level?.value ?? "",
        price: doc?.system?.price?.value?.toString() ?? "",
        valid: !!doc
      });
    }
    return results;
  }

  /**
   * Bind drag-and-drop listeners and inline checkbox listeners after render.
   * @override
   */
  _onRender(context, options) {
    super._onRender(context, options);

    // Inline checkboxes inside View Mode narrative text
    const inlineBoxes = this.element.querySelectorAll(".inline-summary-checkbox");
    inlineBoxes.forEach((box) => {
      box.addEventListener("change", async (event) => {
        const cbId = event.target.dataset.cbId;
        await this._toggleSummaryCheckbox(cbId, event.target.checked);
      });
    });

    // Setup Drag-and-Drop zones in Edit Mode
    if (this.editMode && this.actor.isOwner) {
      const dropZones = this.element.querySelectorAll(".chronicle-drop-zone");
      dropZones.forEach((zone) => {
        zone.addEventListener("dragover", (e) => {
          e.preventDefault();
          zone.classList.add("drag-hover");
        });
        zone.addEventListener("dragleave", () => zone.classList.remove("drag-hover"));
        zone.addEventListener("drop", (e) => this._onDropDocument(e, zone.dataset.dropTarget));
      });
    }
  }

  /**
   * Handles dropping Items/Boons from Compendiums onto Boons, Items, or Keepsakes lists.
   */
  async _onDropDocument(event, targetList) {
    event.preventDefault();
    event.currentTarget.classList.remove("drag-hover");

    let data;
    try {
      data = JSON.parse(event.dataTransfer.getData("text/plain"));
    } catch (err) {
      return;
    }

    if (data.type !== "Item" || !data.uuid) {
      ui.notifications.warn("Only Items or Boons can be dropped onto this section.");
      return;
    }

    await this._updateChronicle((chronicle) => {
      if (targetList === "boons") {
        chronicle.fixed.boons.compendiumUuids.push(data.uuid);
      } else if (targetList === "items") {
        chronicle.fixed.items.push({ uuid: data.uuid, note: "" });
      } else if (targetList === "keepsakes") {
        chronicle.fixed.keepsakes.push({
          uuid: data.uuid,
          note: "",
          maxPurchases: 1,
          purchasedCount: 0
        });
      }
    });
  }

  /**
   * Updates a specific summary checkbox state immediately.
   */
  async _toggleSummaryCheckbox(cbId, isChecked) {
    await this._updateChronicle((chronicle) => {
      const cb = chronicle.fixed.summaryCheckboxes?.find((c) => c.id === cbId);
      if (cb) cb.checked = isChecked;
    });
  }

  /**
   * Helper to safely mutate the chronicle inside the Actor's flags and re-render.
   */
  async _updateChronicle(mutatorFn) {
    const chronicles = foundry.utils.deepClone(
      this.actor.getFlag("pfs-sfs-chronicles", "chronicles") || []
    );
    const index = chronicles.findIndex((c) => c.id === this.chronicleId);
    if (index === -1) return;

    mutatorFn(chronicles[index]);
    await this.actor.setFlag("pfs-sfs-chronicles", "chronicles", chronicles);
    this.render();
  }

  // =========================================================================
  // FORM SUBMISSION & ACTION HANDLERS
  // =========================================================================

  static async #onSubmitForm(event, form, formData) {
    const expanded = foundry.utils.expandObject(formData.object);

    await this._updateChronicle((chronicle) => {
      // Detect if the user manually edited any auto-calculated field
      const autoFields = [
        "characterName",
        "chronicleNumber",
        "orgPlayNumber",
        "characterNumber",
        "characterLevel",
        "xpGained",
        "currencyGained",
        "reputationGained",
      ];

      if (expanded.reporting) {
        const slowTrackChanged =
          expanded.reporting.slowTrack !== undefined &&
          Boolean(expanded.reporting.slowTrack) !== Boolean(chronicle.reporting.slowTrack);

        if (expanded.reporting.applied !== undefined) {
          chronicle.reporting.applied = Boolean(expanded.reporting.applied);
        }

        // Apply Slow Track, Starting values, and Spent values first so auto-calculated baselines update
        if (expanded.reporting.slowTrack !== undefined) {
          chronicle.reporting.slowTrack = Boolean(expanded.reporting.slowTrack);
        }
        if (expanded.reporting.startingXp !== undefined) {
          chronicle.reporting.startingXp = expanded.reporting.startingXp;
        }
        if (expanded.reporting.startingCurrency !== undefined) {
          chronicle.reporting.startingCurrency = expanded.reporting.startingCurrency;
        }
        if (expanded.reporting.currencySpent !== undefined) {
          chronicle.reporting.currencySpent = expanded.reporting.currencySpent;
        }
        if (expanded.reporting.downtimeActivities) {
          const currentActivities = Array.isArray(chronicle.reporting.downtimeActivities)
            ? chronicle.reporting.downtimeActivities
            : Object.values(chronicle.reporting.downtimeActivities || {});
          for (const [idxStr, actPatch] of Object.entries(expanded.reporting.downtimeActivities)) {
            const idx = Number(idxStr);
            if (currentActivities[idx]) {
              foundry.utils.mergeObject(currentActivities[idx], actPatch);
            } else {
              currentActivities[idx] = actPatch;
            }
          }
          chronicle.reporting.downtimeActivities = currentActivities;
          delete expanded.reporting.downtimeActivities;
        }

        // Recalculate auto-derived baselines with the updated Slow Track / starting state
        this._calculateDerivedFields(chronicle);

        // If Slow Track was toggled, strip stale DOM values for un-overridden auto fields
        // so they don't overwrite the newly halved/doubled values or trigger false overrides
        if (slowTrackChanged) {
          for (const field of autoFields) {
            if (!chronicle.reporting.overrides?.[field]) {
              delete expanded.reporting[field];
            }
          }
        }

        for (const field of autoFields) {
          if (expanded.reporting[field] === undefined) continue;
          const prevVal = typeof chronicle.reporting[field] === "object"
            ? JSON.stringify(chronicle.reporting[field])
            : String(chronicle.reporting[field]);
          const nextVal = typeof expanded.reporting[field] === "object"
            ? JSON.stringify(expanded.reporting[field])
            : String(expanded.reporting[field]);
          if (nextVal !== prevVal) {
            chronicle.reporting.overrides[field] = true;
          }
        }
        foundry.utils.mergeObject(chronicle.reporting, expanded.reporting);
      }

      if (expanded.fixed) {
        // Merge indexed arrays entry-by-entry so partial tab edits (e.g. only .checked or .label) don't wipe out other properties
        if (expanded.fixed.summaryCheckboxes) {
          const currentBoxes = Array.isArray(chronicle.fixed.summaryCheckboxes)
            ? chronicle.fixed.summaryCheckboxes
            : Object.values(chronicle.fixed.summaryCheckboxes || {});
          for (const [idxStr, boxPatch] of Object.entries(expanded.fixed.summaryCheckboxes)) {
            const idx = Number(idxStr);
            if (currentBoxes[idx]) {
              foundry.utils.mergeObject(currentBoxes[idx], boxPatch);
            } else {
              currentBoxes[idx] = boxPatch;
            }
          }
          chronicle.fixed.summaryCheckboxes = currentBoxes;
          delete expanded.fixed.summaryCheckboxes;
        }

        if (expanded.fixed.reputation?.additionalFactions) {
          chronicle.fixed.reputation ??= {};
          const currentFactions = Array.isArray(chronicle.fixed.reputation.additionalFactions)
            ? chronicle.fixed.reputation.additionalFactions
            : Object.values(chronicle.fixed.reputation.additionalFactions || {});
          for (const [idxStr, facPatch] of Object.entries(expanded.fixed.reputation.additionalFactions)) {
            const idx = Number(idxStr);
            if (currentFactions[idx]) {
              foundry.utils.mergeObject(currentFactions[idx], facPatch);
            } else {
              currentFactions[idx] = facPatch;
            }
          }
          chronicle.fixed.reputation.additionalFactions = currentFactions;
          delete expanded.fixed.reputation.additionalFactions;
        }

        if (expanded.fixed.items) {
          const currentItems = Array.isArray(chronicle.fixed.items)
            ? chronicle.fixed.items
            : Object.values(chronicle.fixed.items || {});
          for (const [idxStr, itemPatch] of Object.entries(expanded.fixed.items)) {
            const idx = Number(idxStr);
            if (currentItems[idx]) {
              foundry.utils.mergeObject(currentItems[idx], itemPatch);
            } else {
              currentItems[idx] = itemPatch;
            }
          }
          chronicle.fixed.items = currentItems;
          delete expanded.fixed.items;
        }

        if (expanded.fixed.keepsakes) {
          const currentKeepsakes = Array.isArray(chronicle.fixed.keepsakes)
            ? chronicle.fixed.keepsakes
            : Object.values(chronicle.fixed.keepsakes || {});
          for (const [idxStr, ksPatch] of Object.entries(expanded.fixed.keepsakes)) {
            const idx = Number(idxStr);
            if (currentKeepsakes[idx]) {
              foundry.utils.mergeObject(currentKeepsakes[idx], ksPatch);
            } else {
              currentKeepsakes[idx] = ksPatch;
            }
          }
          chronicle.fixed.keepsakes = currentKeepsakes;
          delete expanded.fixed.keepsakes;
        }

        foundry.utils.mergeObject(chronicle.fixed, expanded.fixed);

        // Adventure Paths always span levels 1-20
        if (chronicle.fixed.type === "ap") {
          chronicle.fixed.levelMin = 1;
          chronicle.fixed.levelMax = 20;
          chronicle.fixed.levelRange = "1-20";
        } else {
          // Keep formatted levelRange string in sync with min/max inputs
          const minLvl = clamp(Number(chronicle.fixed.levelMin) || 1, 1, 20);
          const maxLvl = clamp(Number(chronicle.fixed.levelMax) || minLvl, minLvl, 20);
          chronicle.fixed.levelMin = minLvl;
          chronicle.fixed.levelMax = maxLvl;
          chronicle.fixed.levelRange = minLvl === maxLvl ? `${minLvl}` : `${minLvl}-${maxLvl}`;
        }
      }
    });
  }

  static #onToggleMode(event, target) {
    this.editMode = !this.editMode;
    this.render();
  }

  static #onSwitchTab(event, target) {
    this.activeTab = target.dataset.tab;
    this.render();
  }

  static async #onResetOverride(event, target) {
    const field = target.dataset.field;
    await this._updateChronicle((chronicle) => {
      chronicle.reporting.overrides[field] = false;
    });
  }

  static async #onOpenItemSheet(event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid) return;
    const doc = await fromUuid(uuid);
    doc?.sheet?.render(true);
  }

  static async #onExportAsTemplate(event, target) {
    const chronicles = this.actor.getFlag("pfs-sfs-chronicles", "chronicles") || [];
    const current = chronicles.find((c) => c.id === this.chronicleId);
    if (!current) return;

    await exportChronicleAsAdventureTemplate(current);
  }

  static async #onSyncFromCompendium(event, target) {
    const chronicles = this.actor.getFlag("pfs-sfs-chronicles", "chronicles") || [];
    const current = chronicles.find((c) => c.id === this.chronicleId);
    if (!current) return;

    const matchedDoc = await findMatchingCompendiumTemplate(current.fixed);
    if (!matchedDoc) {
      ui.notifications.warn("No matching Adventure Template found in the Compendium or World Journals.");
      return;
    }

    const templateData = foundry.utils.deepClone(matchedDoc.getFlag("pfs-sfs-chronicles", "templateData"));
    if (!templateData) return;

    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: {
        title: "Update Fixed Data from Compendium",
        icon: "fa-solid fa-arrows-rotate"
      },
      content: `
        <p>Replace this chronicle's <strong>Fixed Adventure Data</strong> with the latest template from <strong>${Handlebars.escapeExpression(matchedDoc.name)}</strong>?</p>
        <p style="font-size: 0.85em; opacity: 0.85; margin-bottom: 0;">
          Session reporting fields (XP, gold/credits, reputation, notes, event info) will be kept. Existing checked summary checkboxes and keepsake purchase counts will be preserved where IDs/UUIDs match.
        </p>
      `,
      rejectClose: false
    });
    if (!confirmed) return;

    await this._updateChronicle((c) => {
      // Preserve existing checked states for summary checkboxes by ID
      const prevCheckedById = new Map();
      const prevBoxes = Array.isArray(c.fixed.summaryCheckboxes)
        ? c.fixed.summaryCheckboxes
        : Object.values(c.fixed.summaryCheckboxes || {});
      for (const cb of prevBoxes) {
        if (cb?.id) prevCheckedById.set(cb.id, Boolean(cb.checked));
      }

      if (templateData.summaryCheckboxes) {
        const newBoxes = Array.isArray(templateData.summaryCheckboxes)
          ? templateData.summaryCheckboxes
          : Object.values(templateData.summaryCheckboxes);
        templateData.summaryCheckboxes = newBoxes.map((cb) => ({
          ...cb,
          checked: prevCheckedById.get(cb.id) ?? Boolean(cb.checked)
        }));
      }

      // Preserve keepsake purchase counts by UUID
      const prevPurchasedByUuid = new Map();
      const prevKeepsakes = Array.isArray(c.fixed.keepsakes)
        ? c.fixed.keepsakes
        : Object.values(c.fixed.keepsakes || {});
      for (const ks of prevKeepsakes) {
        if (ks?.uuid) prevPurchasedByUuid.set(ks.uuid, Number(ks.purchasedCount) || 0);
      }

      if (templateData.keepsakes) {
        const newKeepsakes = Array.isArray(templateData.keepsakes)
          ? templateData.keepsakes
          : Object.values(templateData.keepsakes);
        templateData.keepsakes = newKeepsakes.map((ks) => ({
          ...ks,
          purchasedCount: prevPurchasedByUuid.get(ks.uuid) ?? 0
        }));
      }

      c.fixed = foundry.utils.mergeObject(c.fixed, templateData, { overwrite: true });
    });

    ui.notifications.info(`Updated fixed data from "${matchedDoc.name}".`);
  }

  static #onBrowseCompendium(event, target) {
    openTargetCompendium(target.dataset.target, this.actor);
  }

  /**
   * Prompts the user for a Compendium Item/Boon UUID and adds it to the specified list.
   * @param {"boons"|"items"|"keepsakes"} targetList
   */
  async _promptAddByUuid(targetList) {
    const labels = {
      boons: "Add Boon via UUID",
      items: "Add Unlocked Item via UUID",
      keepsakes: "Add Keepsake via UUID"
    };

    const uuid = await foundry.applications.api.DialogV2.prompt({
      window: { title: labels[targetList] },
      content: `
        <div class="form-group">
          <label>Compendium UUID</label>
          <input type="text" name="uuid" placeholder="Compendium.pf2e.equipment-srd.Item.xyz" autofocus />
          <p class="notes" style="font-size: 0.8em; color: #666;">Tip: You can also drag and drop items directly onto the drop zone.</p>
        </div>
      `,
      ok: {
        label: "Add",
        callback: (event, button) => button.form.elements.uuid.value.trim()
      },
      rejectClose: false
    });

    if (!uuid) return;

    const doc = await fromUuid(uuid).catch(() => null);
    if (!doc) {
      ui.notifications.warn(`Could not resolve document for UUID: ${uuid}`);
      return;
    }

    await this._updateChronicle((chronicle) => {
      if (targetList === "boons") {
        chronicle.fixed.boons.compendiumUuids.push(uuid);
      } else if (targetList === "items") {
        chronicle.fixed.items.push({ uuid, note: "" });
      } else if (targetList === "keepsakes") {
        chronicle.fixed.keepsakes.push({
          uuid,
          note: "",
          maxPurchases: 1,
          purchasedCount: 0
        });
      }
    });
  }

  static async #onAddBoon(event, target) {
    await this._promptAddByUuid("boons");
  }

  static async #onRemoveBoon(event, target) {
    const index = Number(target.dataset.index);
    await this._updateChronicle((c) => c.fixed.boons.compendiumUuids.splice(index, 1));
  }

  static async #onAddItem(event, target) {
    await this._promptAddByUuid("items");
  }

  static async #onRemoveItem(event, target) {
    const index = Number(target.dataset.index);
    await this._updateChronicle((c) => c.fixed.items.splice(index, 1));
  }

  static async #onAddKeepsake(event, target) {
    await this._promptAddByUuid("keepsakes");
  }

  static async #onRemoveKeepsake(event, target) {
    const index = Number(target.dataset.index);
    await this._updateChronicle((c) => c.fixed.keepsakes.splice(index, 1));
  }

  static async #onAddFaction(event, target) {
    const isSF2e = game.system.id === "sf2e";
    const factions = isSF2e ? config.sf2e.factions : config.pf2e.factions;
    const defaultFaction = Object.keys(factions)[0] || "";
    await this._updateChronicle((c) => {
      c.fixed.reputation ??= {};
      const list = Array.isArray(c.fixed.reputation.additionalFactions)
        ? c.fixed.reputation.additionalFactions
        : Object.values(c.fixed.reputation.additionalFactions || {});
      list.push({ name: defaultFaction, amount: 0 });
      c.fixed.reputation.additionalFactions = list;
    });
  }

  static async #onRemoveFaction(event, target) {
    const index = Number(target.dataset.index);
    await this._updateChronicle((c) => {
      c.fixed.reputation ??= {};
      const list = Array.isArray(c.fixed.reputation.additionalFactions)
        ? c.fixed.reputation.additionalFactions
        : Object.values(c.fixed.reputation.additionalFactions || {});
      list.splice(index, 1);
      c.fixed.reputation.additionalFactions = list;
    });
  }

  static async #onAddReportedFaction(event, target) {
    const isSF2e = game.system.id === "sf2e";
    const factions = isSF2e ? config.sf2e.factions : config.pf2e.factions;
    await this._updateChronicle((c) => {
      if (typeof c.reporting.reputationGained !== "object" || c.reporting.reputationGained === null) c.reporting.reputationGained = {};
      const nextFaction = Object.keys(factions).find((k) => !(k in c.reporting.reputationGained)) || Object.keys(factions)[0] || "EA";
      c.reporting.overrides.reputationGained = true;
      c.reporting.reputationGained[nextFaction] = 0;
    });
  }

  static async #onRemoveReportedFaction(event, target) {
    const factionKey = target.dataset.faction;
    await this._updateChronicle((c) => {
      c.reporting.overrides.reputationGained = true;
      if (c.reporting.reputationGained && factionKey in c.reporting.reputationGained) delete c.reporting.reputationGained[factionKey];
    });
  }

  static async #onAddDowntimeActivity(event, target) {
    await this._updateChronicle((c) => {
      c.reporting.downtimeActivities ??= [];
      if (!Array.isArray(c.reporting.downtimeActivities)) {
        c.reporting.downtimeActivities = Object.values(c.reporting.downtimeActivities);
      }
      c.reporting.downtimeActivities.push({
        id: foundry.utils.randomID(6),
        type: "activity",
        name: "Downtime Activity",
        notes: "",
        days: 1
      });
    });
  }

  static async #onRemoveDowntimeActivity(event, target) {
    const index = Number(target.dataset.index);
    await this._updateChronicle((c) => {
      c.reporting.downtimeActivities ??= [];
      if (!Array.isArray(c.reporting.downtimeActivities)) {
        c.reporting.downtimeActivities = Object.values(c.reporting.downtimeActivities);
      }
      c.reporting.downtimeActivities.splice(index, 1);
    });
  }

  /**
   * Launches the PF2e / SF2e Earn Income macro / action with prefilled Task Level
   * (Character Level - 2, or Character Level if "Storied Talent" boon is present)
   * and Days (min of remaining downtime and 8), then records the result on completion.
   */
  static async #onRollEarnIncome(event, target) {
    const isSF2e = game.system.id === "sf2e";
    const sysConfig = isSF2e ? config.sf2e : config.pf2e;
    const chronicles = this.actor.getFlag("pfs-sfs-chronicles", "chronicles") || [];
    const chronicle = chronicles.find((c) => c.id === this.chronicleId);
    if (!chronicle) return;

    const typeConfig = sysConfig.adventureTypes[chronicle.fixed.type] ?? sysConfig.adventureTypes.scenario;
    const rawDowntime = chronicle.fixed.downtimeDays;
    const baseDowntime = (rawDowntime !== null && rawDowntime !== undefined && rawDowntime !== "")
      ? Number(rawDowntime)
      : (typeConfig.downtime ?? 8);
    const effectiveDowntime = chronicle.reporting.slowTrack
      ? Math.floor(baseDowntime * 0.5)
      : baseDowntime;

    const activities = Array.isArray(chronicle.reporting.downtimeActivities)
      ? chronicle.reporting.downtimeActivities
      : Object.values(chronicle.reporting.downtimeActivities || {});
    const spent = activities.reduce((sum, act) => sum + (Number(act.days) || 0), 0);
    const remainingDays = Math.max(0, effectiveDowntime - spent);
    const defaultDays = remainingDays > 0 ? Math.min(remainingDays, 8) : 8;

    const charLevel = Number(chronicle.reporting.characterLevel) || Number(this.actor.system?.details?.level?.value) || 1;
    const hasStoriedTalent = this.actor.items?.some((i) => i.name?.toLowerCase().includes("storied talent"));
    const defaultTaskLevel = hasStoriedTalent ? charLevel : Math.max(0, charLevel - 2);

    new SocietyEarnIncomeDialog({
      actor: this.actor,
      level: defaultTaskLevel,
      days: defaultDays,
      onComplete: async (result) => {
        await this._updateChronicle((c) => {
          c.reporting.downtimeActivities ??= [];
          if (!Array.isArray(c.reporting.downtimeActivities)) {
            c.reporting.downtimeActivities = Object.values(c.reporting.downtimeActivities);
          }
          c.reporting.downtimeActivities.push({
            id: foundry.utils.randomID(6),
            type: "earnIncome",
            name: "Earn Income",
            skill: result.skill,
            proficiency: result.proficiency,
            taskLevel: result.level,
            degree: result.degree,
            earnedCurrency: result.earnedCurrency,
            days: result.days
          });
        });
      }
    }).render({ force: true });
  }

  static async #onAddSummaryCheckbox(event, target) {
    const id = `cb_${foundry.utils.randomID(4)}`;
    await this._updateChronicle((c) => {
      const list = Array.isArray(c.fixed.summaryCheckboxes)
        ? c.fixed.summaryCheckboxes
        : Object.values(c.fixed.summaryCheckboxes || {});
      list.push({ id, label: "Condition", checked: false });
      c.fixed.summaryCheckboxes = list;
      c.fixed.summaryText = `${c.fixed.summaryText || ""} {{check:${id}}}`.trim();
    });
  }

  static async #onRemoveSummaryCheckbox(event, target) {
    const index = Number(target.dataset.index);
    await this._updateChronicle((c) => {
      const list = Array.isArray(c.fixed.summaryCheckboxes)
        ? c.fixed.summaryCheckboxes
        : Object.values(c.fixed.summaryCheckboxes || {});
      const removed = list.splice(index, 1)[0];
      c.fixed.summaryCheckboxes = list;
      if (removed) c.fixed.summaryText = c.fixed.summaryText.replace(`{{check:${removed.id}}}`, "");
    });
  }

  static async #onCopyCheckboxTag(event, target) {
    const tag = target.dataset.tag;
    if (!tag) return;
    await game.clipboard.copyPlainText(tag);
    ui.notifications.info(`Copied ${tag} to clipboard.`);
  }

  static async #onAutoDetectCheckboxes(event, target) {
    const textarea = this.element.querySelector('textarea[name="fixed.summaryText"]');
    const currentText = textarea ? textarea.value : "";
    const parsed = parseSummaryCheckboxesFromText(currentText);

    if (!parsed.detected.length) {
      ui.notifications.warn("No checkbox symbols (such as □, ☐, or []) were found in the summary text.");
      return;
    }

    const previewListHtml = parsed.detected
      .map(
        (cb, i) => `
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
            <code style="flex-shrink: 0;">&#123;&#123;check:${cb.id}&#125;&#125;</code>
            <input type="text" name="label_${i}" value="${Handlebars.escapeExpression(cb.label)}" style="flex: 1;" />
          </div>
        `
      )
      .join("");

    const previewTextHtml = Handlebars.escapeExpression(parsed.updatedText).replace(
      /\{\{check:([a-zA-Z0-9_-]+)\}\}/g,
      `<strong style="color: #5e0000;">[☑]</strong>`
    );

    const confirmed = await foundry.applications.api.DialogV2.wait({
      window: {
        title: `Auto-Detected ${parsed.detected.length} Checkbox(es)`,
        icon: "fa-solid fa-wand-magic-sparkles"
      },
      position: { width: 580 },
      content: `
        <p style="margin-top: 0;">Review the detected checkboxes and adjust any labels before applying:</p>
        <div style="max-height: 220px; overflow-y: auto; padding: 8px; background: rgba(0,0,0,0.04); border-radius: 4px; margin-bottom: 10px;">
          ${previewListHtml}
        </div>
        <label style="font-weight: 700; display: block; margin-bottom: 4px;">Summary Text Preview:</label>
        <div style="max-height: 150px; overflow-y: auto; padding: 8px; border: 1px solid #ccc; border-radius: 4px; font-size: 0.9em; line-height: 1.4; white-space: pre-wrap;">${previewTextHtml}</div>
      `,
      buttons: [
        {
          action: "apply",
          label: "Confirm & Apply",
          icon: "fa-solid fa-check",
          default: true,
          callback: (_ev, button) => {
            return parsed.detected.map((cb, i) => ({
              ...cb,
              label: button.form.elements[`label_${i}`]?.value?.trim() || cb.label
            }));
          }
        },
        {
          action: "revert",
          label: "Cancel / Revert",
          icon: "fa-solid fa-rotate-left",
          callback: () => null
        }
      ],
      rejectClose: false
    });

    if (!confirmed) return;

    await this._updateChronicle((c) => {
      const existing = Array.isArray(c.fixed.summaryCheckboxes)
        ? c.fixed.summaryCheckboxes
        : Object.values(c.fixed.summaryCheckboxes || {});
      c.fixed.summaryText = parsed.updatedText;
      c.fixed.summaryCheckboxes = [...existing, ...confirmed];
    });
  }
}

/**
 * Scans raw summary text for checkbox symbols (□, ☐, ☑, ■, [], [ ], [x], [X]),
 * replaces them with {{check:id}} tokens, and infers each checkbox's label
 * from the text immediately following it up to the next punctuation, conjunction, or glyph.
 */
export function parseSummaryCheckboxesFromText(rawText) {
  const glyphRegex = /(?:[□☐☑■▪▫]|\[[ xX✓✔]?\])/g;
  const detected = [];
  let updatedText = "";
  let lastIndex = 0;
  let match;

  while ((match = glyphRegex.exec(rawText)) !== null) {
    const id = `cb_${foundry.utils.randomID(4)}`;
    const preChecked = /[\[☑✓✔xX]/.test(match[0]) && !/^\[\s*\]$/.test(match[0]);

    // Extract text after the glyph up to the next punctuation, glyph, or conjunction
    const afterText = rawText.slice(match.index + match[0].length);
    const segmentMatch = afterText.match(
      /^\s*([\s\S]*?)(?=[.,;:!?()[\]{}"“”'’\n\r□☐☑■▪▫]|\s+(?:and\/or|and|or)\b|$)/i
    );
    let label = (segmentMatch?.[1] || "").replace(/\s+/g, " ").trim();
    if (!label) label = `Condition ${detected.length + 1}`;
    else label = label.charAt(0).toUpperCase() + label.slice(1);

    detected.push({ id, label, checked: preChecked });
    updatedText += rawText.slice(lastIndex, match.index) + `{{check:${id}}}`;
    lastIndex = match.index + match[0].length;
  }

  updatedText += rawText.slice(lastIndex);
  return { updatedText, detected };
}

/**
 * Finds a matching Adventure Template JournalEntry in World Journals or the
 * `pfs-sfs-chronicles.adventure-chronicles` compendium, respecting the active
 * system folder (Pathfinder vs Starfinder) and normalizing Unicode dashes to `-`.
 *
 * @param {Object} fixed - The chronicle's `fixed` data object
 * @returns {Promise<JournalEntry|null>}
 */
async function findMatchingCompendiumTemplate(fixed) {
  if (!fixed) return null;

  const isSF2e = game.system.id === "sf2e";
  const expectedRootFolder = isSF2e ? "starfinder" : "pathfinder";
  const excludedRootFolder = isSF2e ? "pathfinder" : "starfinder";
  const normalizeKey = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .trim();

  const targetId = normalizeKey(fixed.adventureId);
  const targetName = normalizeKey(fixed.adventureName);
  if (!targetId && !targetName) return null;

  const belongsToCurrentSystemFolder = (doc) => {
    let folder = doc?.folder;
    while (folder) {
      const fName = folder.name?.toLowerCase().trim();
      if (fName === excludedRootFolder) return false;
      if (fName === expectedRootFolder) return true;
      folder = folder.folder;
    }
    const tplSystem = doc?.getFlag("pfs-sfs-chronicles", "templateData")?.system;
    if (tplSystem && tplSystem !== game.system.id) return false;
    return true;
  };

  const matchesDoc = (doc) => {
    if (!belongsToCurrentSystemFolder(doc)) return false;
    const tpl = doc?.getFlag("pfs-sfs-chronicles", "templateData");
    if (!tpl) return false;
    if (targetId && tpl.adventureId && normalizeKey(tpl.adventureId) === targetId) return true;
    if (targetName && tpl.adventureName && normalizeKey(tpl.adventureName) === targetName) return true;
    return false;
  };

  // Check Compendium first, then World Journals
  const pack = game.packs.get("pfs-sfs-chronicles.adventure-chronicles");
  if (pack) {
    const docs = await pack.getDocuments();
    const match = docs.find(matchesDoc);
    if (match) return match;
  }

  return game.journal.find(matchesDoc) ?? null;
}
