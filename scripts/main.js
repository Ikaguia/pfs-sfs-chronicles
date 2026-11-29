import { ChronicleSheetApp } from "./ChronicleSheetApp.js";
import { TemplateBuilderApp } from "./TemplateBuilderApp.js";
import { config } from "./Config.js";

const MODULE_ID = "pfs-sfs-chronicles";

/* ==========================================================================
 * 1. INITIALIZATION & HANDLEBARS HELPERS
 * ========================================================================== */

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initializing Society Chronicle Sheet Tracker`);

  // Register custom Handlebars helper used in chronicle-sheet.hbs (e.g. levels 1..20)
  Handlebars.registerHelper("array", function (...args) {
    args.pop(); // Remove Handlebars options object
    return args;
  });

  // Preload templates
  foundry.applications.handlebars.loadTemplates([
    `modules/${MODULE_ID}/templates/chronicle-sheet.hbs`,
    `modules/${MODULE_ID}/templates/actor-chronicle-section.hbs`,
    `modules/${MODULE_ID}/templates/template-builder.hbs`
  ]);
});

/* ==========================================================================
 * 1B. JOURNAL SIDEBAR & TEMPLATE BUILDER HOOKS
 * ========================================================================== */

Hooks.on("renderJournalDirectory", (app, html) => {
  if (!game.user.isGM) return;

  // Normalize to jQuery for Foundry v12 (jQuery) & v13+ (ApplicationV2 HTMLElement) compatibility
  const $html = html instanceof jQuery ? html : $(html);
  const headerActions = $html.find(".header-actions");
  if (!headerActions.length || headerActions.find(".create-chronicle-template-btn").length) return;

  const btn = $(`
    <button type="button" class="create-chronicle-template-btn" style="flex-basis: 100%; margin-top: 4px;">
      <i class="fa-solid fa-scroll"></i> Create Society Adventure Template
    </button>
  `);

  btn.on("click", () => new TemplateBuilderApp().render(true));
  headerActions.append(btn);
});

Hooks.on("getJournalEntryContextOptions", (html, options) => {
  const getEntry = (li) => {
    const el = li instanceof jQuery ? li[0] : li;
    const id = el?.dataset?.documentId || el?.dataset?.entryId;
    return game.journal.get(id);
  };

  options.push({
    label: "Edit as Society Adventure Template",
    icon: '<i class="fa-solid fa-scroll"></i>',
    visible: (li) => {
      const entry = getEntry(li);
      return game.user.isGM && !!entry?.getFlag(MODULE_ID, "templateData");
    },
    onClick: (ev, li) => {
      const entry = getEntry(li);
      if (entry) new TemplateBuilderApp({ journalEntry: entry }).render(true);
    }
  });
});

/* ==========================================================================
 * 2. CHRONICLE DATA FACTORY & AUTO-CALCULATION HELPERS
 * ========================================================================== */

/**
 * Creates a brand new Chronicle object initialized with the Actor's current
 * Organized Play stats, XP, wealth, and next sequential Chronicle #.
 *
 * @param {Actor} actor - The PF2e or SF2e Character Actor
 * @param {Object} [fixedTemplate={}] - Optional fixed adventure template data
 * @returns {Object} Complete Chronicle object ready to save to actor flags
 */
export function createChronicleForActor(actor, fixedTemplate = {}) {
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const existingChronicles = actor.getFlag(MODULE_ID, "chronicles") || [];

  // Calculate next Chronicle # based on highest existing chronicleNumber
  const maxNum = existingChronicles.reduce((max, c) => {
    const num = Number(c.reporting?.chronicleNumber) || 0;
    return num > max ? num : max;
  }, 0);
  const nextChronicleNumber = maxNum + 1;

  // Extract Actor's current XP and Wealth safely across PF2e / SF2e structures
  const currentXp = Number(actor.system?.details?.xp?.value ?? actor.system?.pfs?.xp ?? 0);
  const currentLevel = Number(actor.system?.details?.level?.value ?? 1);

  // Extract starting gold (PF2e) or credits (SF2e)
  let startingCurrency = 0;
  if (isSF2e) {
    startingCurrency = Number(actor.system?.currency?.credits ?? actor.inventory?.coins?.goldValue ?? 0);
  } else {
    startingCurrency = Number(actor.inventory?.coins?.goldValue ?? 0);
  }

  // Merge default fixed structure with any provided template (e.g., from Compendium)
  const fixed = foundry.utils.mergeObject(
    {
      system: game.system.id,
      type: "scenario",
      adventureName: "New Adventure",
      adventureId: "#1-01",
      chronicleCode: "",
      levelRange: "1-4",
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
    foundry.utils.deepClone(fixedTemplate)
  );
  const typeConfig = sysConfig.adventureTypes[fixed.type];

  // Calculate initial derived gains
  const xpGained = typeConfig.xp ?? 4;
  const currencyGained = Number(fixed.payoutTable?.[currentLevel]) || (sysConfig.treasureBundleGp[currentLevel] * sysConfig.currencyScale);
  const currentFaction = actor.system?.pfs?.currentFaction;
  const rawMainGain = fixed.reputation?.mainFactionGain;
  const mainGain = (rawMainGain !== null && rawMainGain !== undefined && rawMainGain !== "") ? Number(rawMainGain) : (typeConfig.rep ?? 4);

  const reputationGained = {};
  if (currentFaction) reputationGained[currentFaction] = mainGain;
  for (const fac of Object.values(fixed.reputation?.additionalFactions) || []) {
    const facId = Array.isArray(fac) ? fac[0] : fac?.name;
    const facAmt = Number(Array.isArray(fac) ? fac[1] : fac?.amount) || 0;
    if (!facId) continue;
    reputationGained[facId] = (reputationGained[facId] || 0) + facAmt;
  }

  return {
    id: foundry.utils.randomID(),
    fixed,
    reporting: {
      slowTrack: false,
      characterName: actor.name,
      chronicleNumber: nextChronicleNumber,
      orgPlayNumber: String(actor.system?.pfs?.playerNumber ?? ""),
      characterNumber: String(actor.system?.pfs?.characterNumber ?? ""),
      characterLevel: currentLevel,

      startingXp: currentXp,
      xpGained,
      finalXp: currentXp + xpGained,

      startingCurrency,
      currencyGained,
      currencySpent: 0,
      finalCurrency: startingCurrency + currencyGained,

      reputationGained,
      infamyGained: 0,

      notes: "",
      eventName: "",
      eventCode: "",
      date: new Date().toISOString().split("T")[0],
      gmOrgPlayNumber: "",

      overrides: {
        characterName: false,
        chronicleNumber: false,
        orgPlayNumber: false,
        characterNumber: false,
        characterLevel: false,
        xpGained: false,
        currencyGained: false,
        reputationGained: false
      }
    }
  };
}

/* ==========================================================================
 * 3. INJECT SECTION INTO ACTOR SOCIETY TAB (PF2e & SF2e)
 * ========================================================================== */

Hooks.on("renderCharacterSheetPF2e", async (sheet, html, data) => {
  const actor = sheet.actor;
  if (!actor || actor.type !== "character") return;

  // Locate the Society Tab inside the PF2e / SF2e character sheet
  const societyTab = html.find('.tab[data-tab="pfs"]');
  if (!societyTab.length) return;

  // Prevent duplicate injection if re-rendered partially
  societyTab.find(".pfs-sfs-chronicles-section").remove();

  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const rawChronicles = actor.getFlag(MODULE_ID, "chronicles") || [];

  // Sort chronicles descending by Chronicle # (newest at top)
  const chronicles = foundry.utils
    .deepClone(rawChronicles)
    .sort((a, b) => (Number(b.reporting?.chronicleNumber) || 0) - (Number(a.reporting?.chronicleNumber) || 0));

  const templateHtml = await foundry.applications.handlebars.renderTemplate(
    `modules/${MODULE_ID}/templates/actor-chronicle-section.hbs`,
    {
      chronicles,
      isSF2e,
      currencyShort: sysConfig.currencyShort,
      canEdit: sheet.isEditable
    }
  );

  societyTab.append(templateHtml);
  activateSocietyTabListeners(societyTab, actor);
});

/**
 * Binds click and drag-and-drop listeners to the injected Society Tab section.
 */
function activateSocietyTabListeners(societyTab, actor) {
  const header = societyTab.find(".chronicles-section-header");
  if (!header.length) return;

  // 1. Create New Blank Chronicle
  header.find('[data-action="create-chronicle"]').on("click", async (ev) => {
    ev.preventDefault();
    const newChronicle = createChronicleForActor(actor);
    const current = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "chronicles") || []);
    current.push(newChronicle);
    await actor.setFlag(MODULE_ID, "chronicles", current);

    // Open immediately in Edit Mode
    new ChronicleSheetApp({ actor, chronicleId: newChronicle.id, editMode: true }).render(true);
  });

  // 2. Open Adventure Compendium Pack
  header.find('[data-action="browse-compendium"]').on("click", (ev) => {
    ev.preventDefault();
    const pack = game.packs.get(`${MODULE_ID}.adventure-chronicles`);
    if (pack) {
      pack.render(true);
    } else {
      ui.notifications.warn("Adventure Chronicles compendium pack not found.");
    }
  });

  const list = societyTab.find(".chronicles-list");
  if (!list.length) return;

  // 3. View Chronicle (Official Paizo Sheet View)
  list.find('[data-action="view-item"]').on("click", (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    new ChronicleSheetApp({ actor, chronicleId, editMode: false }).render(true);
  });

  // 4. Edit Chronicle
  list.find('[data-action="edit-item"]').on("click", (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    new ChronicleSheetApp({ actor, chronicleId, editMode: true }).render(true);
  });

  // 5. Delete Chronicle (Using Foundry DialogV2 instead of browser confirm)
  list.find('[data-action="delete-item"]').on("click", async (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    const chronicles = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "chronicles") || []);
    const target = chronicles.find((c) => c.id === chronicleId);
    if (!target) return;

    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Delete Chronicle Sheet" },
      content: `<p>Are you sure you want to delete <strong>#${target.reporting.chronicleNumber} - ${target.fixed.adventureName}</strong>?</p>`,
      rejectClose: false
    });

    if (confirmed) {
      const updated = chronicles.filter((c) => c.id !== chronicleId);
      await actor.setFlag(MODULE_ID, "chronicles", updated);
    }
  });

  // 7. Chronicle to Chat
  list.find('[data-action="item-to-chat"]').on("click", async (ev) => {
  // TODO
  });

  // 7. Drag-and-Drop Adventure Template from Compendium onto Society Tab
  const dropZone = societyTab;
  dropZone.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    dropZone.classList.add("chronicle-list-dragover");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("chronicle-list-dragover");
  });

  dropZone.addEventListener("drop", async (ev) => {
    ev.preventDefault();
    dropZone.classList.remove("chronicle-list-dragover");

    let dropData;
    try {
      dropData = JSON.parse(ev.dataTransfer.getData("text/plain"));
    } catch (e) {
      return;
    }

    if (!dropData?.uuid) return;
    const doc = await fromUuid(dropData.uuid);
    if (!doc) return;

    // Check if the dropped JournalEntry or Item contains fixed chronicle template data
    const templateFlag = doc.getFlag(MODULE_ID, "templateData");
    if (!templateFlag) {
      ui.notifications.warn(`"${doc.name}" does not contain Society Chronicle template data.`);
      return;
    }

    const newChronicle = createChronicleForActor(actor, templateFlag);
    const current = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "chronicles") || []);
    current.push(newChronicle);
    await actor.setFlag(MODULE_ID, "chronicles", current);

    ui.notifications.info(`Added Chronicle #${newChronicle.reporting.chronicleNumber}: ${newChronicle.fixed.adventureName}`);
    new ChronicleSheetApp({ actor, chronicleId: newChronicle.id, editMode: true }).render(true);
  });
}
