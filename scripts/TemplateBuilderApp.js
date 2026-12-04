/**
 * TemplateBuilderApp
 * An ApplicationV2 tool allowing GMs/Authors to create, edit, and export
 * reusable Fixed Adventure Templates as JournalEntries for the Compendium.
 */
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const MODULE_ID = "pfs-sfs-chronicles";
import { config } from "./Config.js";
import { openTargetCompendium } from "./Utils.js";
import { parseSummaryCheckboxesFromText } from "./ChronicleSheetApp.js";

export class TemplateBuilderApp extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {Object} options
   * @param {JournalEntry} [options.journalEntry] - Existing JournalEntry to edit (optional)
   * @param {Object} [options.initialFixedData] - Pre-populated fixed data (e.g., exported from a Chronicle)
   */
  constructor(options = {}) {
    super(options);
    this.journalEntry = options.journalEntry ?? null;
    this.fixedData = this._initializeFixedData(
      options.journalEntry?.getFlag(MODULE_ID, "templateData") || options.initialFixedData
    );
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    id: "pfs-sfs-template-builder",
    classes: ["pfs-sfs-chronicles", "template-builder-app"],
    tag: "form",
    window: {
      title: "Adventure Chronicle Template Builder",
      icon: "fa-solid fa-book-medical",
      resizable: true
    },
    position: {
      width: 760,
      height: 850
    },
    form: {
      handler: TemplateBuilderApp.#onSubmitForm,
      submitOnChange: true,
      closeOnSubmit: false
    },
    actions: {
      saveWorldJournal: TemplateBuilderApp.#onSaveWorldJournal,
      exportToCompendium: TemplateBuilderApp.#onExportToCompendium,
      addSummaryCheckbox: TemplateBuilderApp.#onAddSummaryCheckbox,
      removeSummaryCheckbox: TemplateBuilderApp.#onRemoveSummaryCheckbox,
      copyCheckboxTag: TemplateBuilderApp.#onCopyCheckboxTag,
      autoDetectCheckboxes: TemplateBuilderApp.#onAutoDetectCheckboxes,
      addFaction: TemplateBuilderApp.#onAddFaction,
      removeFaction: TemplateBuilderApp.#onRemoveFaction,
      browseCompendium: TemplateBuilderApp.#onBrowseCompendium,
      addBoon: TemplateBuilderApp.#onAddBoon,
      removeBoon: TemplateBuilderApp.#onRemoveBoon,
      addItem: TemplateBuilderApp.#onAddItem,
      removeItem: TemplateBuilderApp.#onRemoveItem,
      addKeepsake: TemplateBuilderApp.#onAddKeepsake,
      removeKeepsake: TemplateBuilderApp.#onRemoveKeepsake,
      openItemSheet: TemplateBuilderApp.#onOpenItemSheet
    }
  };

  /** @override */
  static PARTS = {
    form: {
      template: `modules/${MODULE_ID}/templates/template-builder.hbs`,
      scrollable: [".builder-scroll-container"]
    }
  };

  /**
   * Ensures a complete, valid fixed data structure.
   */
  _initializeFixedData(source = {}) {
    const merged = foundry.utils.mergeObject(
      {
        system: game.system.id,
        type: "scenario",
        adventureName: source?.adventureName || "New Adventure Template",
        adventureId: "",
        chronicleCode: "",
        levelRange: "1-4",
        levelMin: 1,
        levelMax: 4,
        downtimeDays: null,
        isInfinite: false,
        storeUrl: "",
        summaryText: "",
        summaryCheckboxes: [],
        boons: {
          compendiumUuids: [],
          customText: ""
        },
        items: [],
        keepsakes: [],
        reputation: {
          mainFactionGain: null,
          additionalFactions: []
        },
        payoutTable: {}
      },
      foundry.utils.deepClone(source || {})
    );

    // Parse legacy "1-4" levelRange string if explicit min/max aren't provided
    if (source?.levelMin === undefined || source?.levelMax === undefined) {
      const match = String(merged.levelRange || "1-4").match(/(\d+)\s*-\s*(\d+)/);
      if (match) {
        merged.levelMin = Number(match[1]);
        merged.levelMax = Number(match[2]);
      } else if (Number(merged.levelRange)) {
        merged.levelMin = Number(merged.levelRange);
        merged.levelMax = Number(merged.levelRange);
      }
    }

    if (merged.type === "ap") {
      merged.levelMin = 1;
      merged.levelMax = 20;
      merged.levelRange = "1-20";
    }

    return merged;
  }

  /** @override */
  async _prepareContext(options) {
    const isSF2e = game.system.id === "sf2e";
    const sysConfig = isSF2e ? config.sf2e : config.pf2e;
    const typeConfig = sysConfig.adventureTypes[this.fixedData.type] ?? sysConfig.scenario;

    const adventureTypes = sysConfig.labelByType;

    // Dynamic placeholder hint for Adventure ID based on selected type
    const adventureIdPlaceholder = typeConfig.idPlaceholder || "#1-01";
    // Default XP / Main Faction Reputation / Downtime placeholders based on Adventure Type
    const mainFactionRepPlaceholder = typeConfig.rep ?? 4;
    const downtimePlaceholder = typeConfig.downtime ?? 8;

    // Official Society Factions dropdown options
    const societyFactions = sysConfig.factions;

    const resolvedBoons = await this._resolveUuids(this.fixedData.boons?.compendiumUuids || []);
    const resolvedItems = await this._resolveItemEntries(this.fixedData.items || []);
    const resolvedKeepsakes = await this._resolveItemEntries(this.fixedData.keepsakes || []);

    // Compute list of levels inside [levelMin, levelMax] for the Payout Table
    const minLvl = Math.max(1, Math.min(20, Number(this.fixedData.levelMin) || 1));
    const maxLvl = Math.max(minLvl, Math.min(20, Number(this.fixedData.levelMax) || minLvl));
    const payoutLevels = [];
    for (let lvl = minLvl; lvl <= maxLvl; lvl++) {
      var defaultPayout = null;
      if (typeConfig.standardizedRewards !== undefined) {
        defaultPayout = (typeConfig.standardizedRewards[lvl] ?? 0) * sysConfig.currencyScale;
      } else {
        const bundleVal = (sysConfig.treasureBundleGp[lvl] ?? 0) * sysConfig.currencyScale;
        const bundleCnt = typeConfig.bundleCount;
        defaultPayout = bundleVal * bundleCnt;
      }
      payoutLevels.push({
        level: lvl,
        placeholder: Math.round(defaultPayout * 100) / 100
      });
    }

    return {
      fixed: this.fixedData,
      isSF2e,
      config,
      sysConfig,
      typeConfig,
      currencyShort: sysConfig.currencyShort,
      adventureTypes,
      adventureIdPlaceholder,
      mainFactionRepPlaceholder,
      downtimePlaceholder,
      societyFactions,
      payoutLevels,
      resolvedBoons,
      resolvedItems,
      resolvedKeepsakes,
      hasJournal: !!this.journalEntry,
      isGM: game.user.isGM
    };
  }

  async _resolveUuids(uuids) {
    const results = [];
    for (const uuid of uuids) {
      const doc = await fromUuid(uuid).catch(() => null);
      results.push({
        uuid,
        name: doc?.name ?? "Unknown Document",
        img: doc?.img ?? "icons/svg/item-bag.svg"
      });
    }
    return results;
  }

  async _resolveItemEntries(entries) {
    const results = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const doc = entry.uuid ? await fromUuid(entry.uuid).catch(() => null) : null;
      results.push({
        ...entry,
        index: i,
        name: doc?.name ?? "Unknown Item",
        img: doc?.img ?? "icons/svg/item-bag.svg"
      });
    }
    return results;
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);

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

  async _onDropDocument(event, targetList) {
    event.preventDefault();
    event.currentTarget.classList.remove("drag-hover");

    let data;
    try {
      data = JSON.parse(event.dataTransfer.getData("text/plain"));
    } catch {
      return;
    }

    if (data.type !== "Item" || !data.uuid) {
      ui.notifications.warn("Only Items or Boons can be dropped here.");
      return;
    }

    if (targetList === "boons") {
      this.fixedData.boons.compendiumUuids.push(data.uuid);
    } else if (targetList === "items") {
      this.fixedData.items.push({ uuid: data.uuid, note: "" });
    } else if (targetList === "keepsakes") {
      this.fixedData.keepsakes.push({ uuid: data.uuid, note: "", maxPurchases: 1, purchasedCount: 0 });
    }

    this.render();
  }

  /**
   * Builds a clean JournalEntry data payload with a human-readable summary page
   * plus the structured module flag so it can be dragged onto any Actor sheet.
   */
  _buildJournalPayload() {
    const title = `${this.fixedData.adventureId} - ${this.fixedData.adventureName}`.trim();
    const checkboxes = Array.isArray(this.fixedData.summaryCheckboxes)
      ? this.fixedData.summaryCheckboxes
      : Object.values(this.fixedData.summaryCheckboxes || {});
    const formattedSummary = Handlebars.escapeExpression(this.fixedData.summaryText || "").replace(
      /\{\{check:([a-zA-Z0-9_-]+)\}\}/g,
      (_, cbId) => {
        const cb = checkboxes.find((c) => c.id === cbId);
        return cb?.checked ? "☑" : "☐";
      }
    );
    const htmlSummary = `
      <p><strong>Type:</strong> ${this.fixedData.type.toUpperCase()} | <strong>Level Range:</strong> ${this.fixedData.levelRange || "Any"}</p>
      <p>${formattedSummary}</p>
      <hr/>
      <p><em>Drag this Journal Entry onto a character's Society Tab to add this Chronicle Sheet.</em></p>
    `;

    return {
      name: title,
      flags: {
        [MODULE_ID]: {
          templateData: foundry.utils.deepClone(this.fixedData)
        }
      },
      pages: [
        {
          name: "Adventure Overview",
          type: "text",
          text: { content: htmlSummary, format: 1 }
        }
      ]
    };
  }

  // =========================================================================
  // FORM & ACTION HANDLERS
  // =========================================================================

  static async #onSubmitForm(event, form, formData) {
    const expanded = foundry.utils.expandObject(formData.object);
    if (expanded.fixed) {
      const prevType = this.fixedData.type;
      const prevMin = this.fixedData.levelMin;
      const prevMax = this.fixedData.levelMax;

      // Merge indexed arrays entry-by-entry to preserve properties like checkbox IDs
      if (expanded.fixed.summaryCheckboxes) {
        const currentBoxes = Array.isArray(this.fixedData.summaryCheckboxes)
          ? this.fixedData.summaryCheckboxes
          : Object.values(this.fixedData.summaryCheckboxes || {});
        for (const [idxStr, boxPatch] of Object.entries(expanded.fixed.summaryCheckboxes)) {
          const idx = Number(idxStr);
          if (currentBoxes[idx]) {
            foundry.utils.mergeObject(currentBoxes[idx], boxPatch);
          } else {
            currentBoxes[idx] = boxPatch;
          }
        }
        this.fixedData.summaryCheckboxes = currentBoxes;
        delete expanded.fixed.summaryCheckboxes;
      }

      if (expanded.fixed.reputation?.additionalFactions) {
        this.fixedData.reputation ??= {};
        const currentFactions = Array.isArray(this.fixedData.reputation.additionalFactions)
          ? this.fixedData.reputation.additionalFactions
          : Object.values(this.fixedData.reputation.additionalFactions || {});
        for (const [idxStr, facPatch] of Object.entries(expanded.fixed.reputation.additionalFactions)) {
          const idx = Number(idxStr);
          if (currentFactions[idx]) {
            foundry.utils.mergeObject(currentFactions[idx], facPatch);
          } else {
            currentFactions[idx] = facPatch;
          }
        }
        this.fixedData.reputation.additionalFactions = currentFactions;
        delete expanded.fixed.reputation.additionalFactions;
      }

      if (expanded.fixed.items) {
        const currentItems = Array.isArray(this.fixedData.items)
          ? this.fixedData.items
          : Object.values(this.fixedData.items || {});
        for (const [idxStr, itemPatch] of Object.entries(expanded.fixed.items)) {
          const idx = Number(idxStr);
          if (currentItems[idx]) {
            foundry.utils.mergeObject(currentItems[idx], itemPatch);
          } else {
            currentItems[idx] = itemPatch;
          }
        }
        this.fixedData.items = currentItems;
        delete expanded.fixed.items;
      }

      if (expanded.fixed.keepsakes) {
        const currentKeepsakes = Array.isArray(this.fixedData.keepsakes)
          ? this.fixedData.keepsakes
          : Object.values(this.fixedData.keepsakes || {});
        for (const [idxStr, ksPatch] of Object.entries(expanded.fixed.keepsakes)) {
          const idx = Number(idxStr);
          if (currentKeepsakes[idx]) {
            foundry.utils.mergeObject(currentKeepsakes[idx], ksPatch);
          } else {
            currentKeepsakes[idx] = ksPatch;
          }
        }
        this.fixedData.keepsakes = currentKeepsakes;
        delete expanded.fixed.keepsakes;
      }

      foundry.utils.mergeObject(this.fixedData, expanded.fixed);

      // Adventure Paths always span levels 1-20
      if (this.fixedData.type === "ap") {
        this.fixedData.levelMin = 1;
        this.fixedData.levelMax = 20;
        this.fixedData.levelRange = "1-20";
      } else {
        // Keep formatted levelRange string in sync with min/max inputs
        const minLvl = Math.max(1, Math.min(20, Number(this.fixedData.levelMin) || 1));
        const maxLvl = Math.max(minLvl, Math.min(20, Number(this.fixedData.levelMax) || minLvl));
        this.fixedData.levelMin = minLvl;
        this.fixedData.levelMax = maxLvl;
        this.fixedData.levelRange = minLvl === maxLvl ? `${minLvl}` : `${minLvl}-${maxLvl}`;
      }

      // Re-render immediately when adventure type or level range changes
      if (this.fixedData.type !== prevType || this.fixedData.levelMin !== prevMin || this.fixedData.levelMax !== prevMax) {
        this.render();
      }
    }
  }

  static async #onSaveWorldJournal(event, target) {
    const payload = this._buildJournalPayload();

    if (this.journalEntry) {
      await this.journalEntry.update({
        name: payload.name,
        [`flags.${MODULE_ID}.templateData`]: payload.flags[MODULE_ID].templateData
      });
      const overviewPage = this.journalEntry.pages.find((p) => p.name === "Adventure Overview");
      if (overviewPage) {
        await overviewPage.update({ "text.content": payload.pages[0].text.content });
      }
      ui.notifications.info(`Updated Adventure Template: ${payload.name}`);
    } else {
      this.journalEntry = await JournalEntry.create(payload);
      ui.notifications.info(`Created Adventure Template Journal: ${payload.name}`);
      this.render();
    }
  }

  static async #onExportToCompendium(event, target) {
    const pack = game.packs.get(`${MODULE_ID}.adventure-chronicles`);
    if (!pack) {
      ui.notifications.error("Module Compendium 'adventure-chronicles' not found.");
      return;
    }

    if (pack.locked) {
      ui.notifications.warn("The Society Adventure Chronicles compendium is locked. Unlock it first to export.");
      return;
    }

    const payload = this._buildJournalPayload();
    await JournalEntry.create(payload, { pack: pack.collection });
    ui.notifications.info(`Exported "${payload.name}" to ${pack.metadata.label}!`);
  }

  static async #onOpenItemSheet(event, target) {
    const doc = await fromUuid(target.dataset.uuid);
    doc?.sheet?.render(true);
  }

  static #onAddSummaryCheckbox() {
    const id = `cb_${foundry.utils.randomID(4)}`;
    const list = Array.isArray(this.fixedData.summaryCheckboxes)
      ? this.fixedData.summaryCheckboxes
      : Object.values(this.fixedData.summaryCheckboxes || {});
    list.push({ id, label: "Condition", checked: false });
    this.fixedData.summaryCheckboxes = list;
    this.fixedData.summaryText = `${this.fixedData.summaryText || ""} {{check:${id}}}`.trim();
    this.render();
  }

  static #onRemoveSummaryCheckbox(event, target) {
    const idx = Number(target.dataset.index);
    const list = Array.isArray(this.fixedData.summaryCheckboxes)
      ? this.fixedData.summaryCheckboxes
      : Object.values(this.fixedData.summaryCheckboxes || {});
    const removed = list.splice(idx, 1)[0];
    this.fixedData.summaryCheckboxes = list;
    if (removed) {
      this.fixedData.summaryText = this.fixedData.summaryText.replace(`{{check:${removed.id}}}`, "");
    }
    this.render();
  }

  static async #onCopyCheckboxTag(event, target) {
    const tag = target.dataset.tag;
    if (!tag) return;
    await game.clipboard.copyPlainText(tag);
    ui.notifications.info(`Copied ${tag} to clipboard.`);
  }

  static async #onAutoDetectCheckboxes(event, target) {
    const textarea = this.element.querySelector('textarea[name="fixed.summaryText"]');
    const currentText = textarea ? textarea.value : this.fixedData.summaryText || "";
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

    const existing = Array.isArray(this.fixedData.summaryCheckboxes)
      ? this.fixedData.summaryCheckboxes
      : Object.values(this.fixedData.summaryCheckboxes || {});
    this.fixedData.summaryText = parsed.updatedText;
    this.fixedData.summaryCheckboxes = [...existing, ...confirmed];
    this.render();
  }

  static #onAddFaction() {
    const isSF2e = game.system.id === "sf2e";
    const factions = isSF2e ? config.sf2e.factions : config.pf2e.factions;
    const defaultFaction = Object.keys(factions)[0] || "EA";
    this.fixedData.reputation ??= {};
    const list = Array.isArray(this.fixedData.reputation.additionalFactions)
      ? this.fixedData.reputation.additionalFactions
      : Object.values(this.fixedData.reputation.additionalFactions || {});
    list.push({ name: defaultFaction, amount: 2 });
    this.fixedData.reputation.additionalFactions = list;
    this.render();
  }

  static #onRemoveFaction(event, target) {
    this.fixedData.reputation ??= {};
    const list = Array.isArray(this.fixedData.reputation.additionalFactions)
      ? this.fixedData.reputation.additionalFactions
      : Object.values(this.fixedData.reputation.additionalFactions || {});
    list.splice(Number(target.dataset.index), 1);
    this.fixedData.reputation.additionalFactions = list;
    this.render();
  }

  static #onBrowseCompendium(event, target) {
    openTargetCompendium(target.dataset.target, null);
  }

  async _promptAddByUuid(targetList) {
    const labels = {
      boons: "Add Boon via UUID",
      items: "Add Unlocked Item via UUID",
      keepsakes: "Add Keepsake via UUID"
    };

    const uuid = await foundry.applications.api.DialogV2.prompt({
      window: { title: labels[targetList] },
      content: `
        <div style="display: flex; flex-direction: column; gap: 6px;">
          <label style="font-weight: 700;">Compendium UUID</label>
          <input type="text" name="uuid" placeholder="Compendium.pf2e.equipment-srd.Item.xyz" autofocus />
          <p class="notes" style="font-size: 0.82em; opacity: 0.85; margin: 0;">Tip: You can also drag and drop items directly onto the drop zone.</p>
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

    if (targetList === "boons") {
      this.fixedData.boons.compendiumUuids.push(uuid);
    } else if (targetList === "items") {
      this.fixedData.items.push({ uuid, note: "" });
    } else if (targetList === "keepsakes") {
      this.fixedData.keepsakes.push({ uuid, note: "", maxPurchases: 1, purchasedCount: 0 });
    }
    this.render();
  }

  static async #onAddBoon() {
    await this._promptAddByUuid("boons");
  }

  static #onRemoveBoon(event, target) {
    this.fixedData.boons.compendiumUuids.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static async #onAddItem() {
    await this._promptAddByUuid("items");
  }

  static #onRemoveItem(event, target) {
    this.fixedData.items.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static async #onAddKeepsake() {
    await this._promptAddByUuid("keepsakes");
  }

  static #onRemoveKeepsake(event, target) {
    this.fixedData.keepsakes.splice(Number(target.dataset.index), 1);
    this.render();
  }
}
