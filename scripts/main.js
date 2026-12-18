import { ChronicleSheetApp } from "./ChronicleSheetApp.js";
import { TemplateBuilderApp } from "./TemplateBuilderApp.js";
import { SocietySummaryApp } from "./SocietySummaryApp.js";
import { config } from "./Config.js";
import { findMatchingCompendiumTemplate } from "./Utils.js";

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
    `modules/${MODULE_ID}/templates/template-builder.hbs`,
    `modules/${MODULE_ID}/templates/society-summary.hbs`
  ]);
});

/* ==========================================================================
 * 1B. JOURNAL & ACTOR SIDEBAR HOOKS
 * ========================================================================== */

Hooks.on("renderActorDirectory", (app, html) => {
  const $html = html instanceof jQuery ? html : $(html);
  const footer = $html.find(".directory-footer");
  if (!footer.length || footer.find(".society-summary-btn").length) return;

  const btn = $(`
    <button type="button" class="society-summary-btn" style="width: 100%; margin-bottom: 4px;">
      <i class="fa-solid fa-clipboard-list"></i> Society Summary
    </button>
  `);

  btn.on("click", () => new SocietySummaryApp().render(true));

  const compendiumBtn = footer.find("button.compendium-browser-btn, .open-compendium-browser, button:contains('Compendium Browser')").first();
  if (compendiumBtn.length) {
    compendiumBtn.before(btn);
  } else {
    footer.prepend(btn);
  }
});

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
    foundry.utils.deepClone(fixedTemplate)
  );
  const typeConfig = sysConfig.adventureTypes[fixed.type];

  // Calculate initial derived gains
  const xpGained = typeConfig.xp ?? 4;
  const defaultCurrencyPayout =
    typeConfig.standardizedRewards !== undefined
      ? (typeConfig.standardizedRewards[currentLevel] ?? 0) * sysConfig.currencyScale
      : (sysConfig.treasureBundleGp[currentLevel] ?? 0) * sysConfig.currencyScale * (typeConfig.bundleCount ?? 10);
  const rawPayout = fixed.payoutTable?.[currentLevel];
  const currencyGained = Math.round(
    ((rawPayout !== null && rawPayout !== undefined && rawPayout !== "")
      ? Number(rawPayout)
      : defaultCurrencyPayout) * 100
  ) / 100;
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
      earnedIncome: 0,
      currencySpent: 0,
      finalCurrency: startingCurrency + currencyGained,

      applied: false,
      appliedItems: [],

      downtimeActivities: [],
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
    .sort((a, b) => (Number(b.reporting?.chronicleNumber) || 0) - (Number(a.reporting?.chronicleNumber) || 0))
    .map((c) => {
      const downtimeActivities = Array.isArray(c.reporting?.downtimeActivities)
        ? c.reporting.downtimeActivities
        : Object.values(c.reporting?.downtimeActivities || {});
      const earnedIncome = downtimeActivities.reduce(
        (sum, act) => sum + (act?.type === "earnIncome" ? (Number(act.earnedCurrency) || 0) : 0),
        0
      );
      const currencyGained = Number(c.reporting?.currencyGained) || 0;
      c.reporting = c.reporting || {};
      c.reporting.totalCurrencyGained = Math.round((currencyGained + earnedIncome) * 100) / 100;
      return c;
    });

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

  // 2B. Import PFSTracker CSV (shown when character has no chronicles)
  societyTab.find('[data-action="import-pfstracker"]').on("click", async (ev) => {
    ev.preventDefault();
    await promptPfsTrackerImport(actor);
  });

  // 2C. Sync Campaign Notes with a managed <div data-pfs-chronicles="true"> section
  header.find('[data-action="sync-campaign-notes"]').on("click", async (ev) => {
    ev.preventDefault();
    await syncChroniclesToCampaignNotes(actor);
  });

  const list = societyTab.find(".chronicles-list");
  if (!list.length) return;

  // 3. View Chronicle (Official Paizo Sheet View)
  list.find('[data-action="view-chronicle"]').on("click", (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    new ChronicleSheetApp({ actor, chronicleId, editMode: false }).render(true);
  });

  // 4. Edit Chronicle
  list.find('[data-action="edit-chronicle"]').on("click", (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    new ChronicleSheetApp({ actor, chronicleId, editMode: true }).render(true);
  });

  // 5. Delete Chronicle (Using Foundry DialogV2 instead of browser confirm)
  list.find('[data-action="delete-chronicle"]').on("click", async (ev) => {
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

  // 5B. Apply / Revert Chronicle Rewards on Character Sheet
  list.find('[data-action="toggle-apply"]').on("click", async (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    await toggleApplyChronicle(actor, chronicleId);
  });

  // 6. Chronicle to Chat (Mimics native PF2e/SF2e item-to-chat card)
  list.find('[data-action="chronicle-to-chat"]').on("click", async (ev) => {
    ev.preventDefault();
    const chronicleId = ev.currentTarget.closest("[data-chronicle-id]").dataset.chronicleId;
    const chronicles = actor.getFlag(MODULE_ID, "chronicles") || [];
    const chronicle = chronicles.find((c) => c.id === chronicleId);
    if (!chronicle) return;

    await postChronicleToChat(actor, chronicle);
  });

  // 7. Drag-and-Drop Adventure Template from Compendium onto Society Tab
  const dropZone = societyTab[0];
  dropZone.addEventListener("dragover", (ev) => {
    ev.preventDefault();
    dropZone.classList.add("chronicle-list-dragover");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("chronicle-list-dragover");
  });

  dropZone.addEventListener("drop", async (ev) => {
    ev.preventDefault();
    dropZone.classList.remove("drag-hover");

    let dropData;
    try {
      dropData = JSON.parse(ev.dataTransfer.getData("text/plain"));
    } catch (e) {
      return;
    }

    if (dropData?.type !== "JournalEntry") return;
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

/**
 * Formats and posts a Chronicle Sheet summary card to Foundry chat,
 * styled to match native PF2e / SF2e item chat cards.
 *
 * @param {Actor} actor
 * @param {Object} chronicle
 */
async function postChronicleToChat(actor, chronicle) {
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const { fixed, reporting } = chronicle;

  const typeLabel = sysConfig.labelByType?.[fixed.type] ?? "Scenario";
  const titlePrefix = fixed.adventureId ? `${Handlebars.escapeExpression(fixed.adventureId)} — ` : "";
  const title = `${titlePrefix}${Handlebars.escapeExpression(fixed.adventureName || "Chronicle Sheet")}`;

  // Format summary text with static checkbox glyphs for chat display
  const checkboxes = Array.isArray(fixed.summaryCheckboxes)
    ? fixed.summaryCheckboxes
    : Object.values(fixed.summaryCheckboxes || {});
  const formattedSummary = Handlebars.escapeExpression(fixed.summaryText || "").replace(
    /\{\{check:([a-zA-Z0-9_-]+)\}\}/g,
    (_, cbId) => {
      const cb = checkboxes.find((c) => c.id === cbId);
      return cb?.checked ? "☑" : "☐";
    }
  );

  // Format reputation & downtime strings
  const typeConfig = sysConfig.adventureTypes?.[fixed.type] ?? sysConfig.adventureTypes?.scenario;
  const rawDowntime = fixed.downtimeDays;
  const baseDowntime = (rawDowntime !== null && rawDowntime !== undefined && rawDowntime !== "")
    ? Number(rawDowntime)
    : (typeConfig?.downtime ?? 8);
  const downtimeDays = reporting.slowTrack ? Math.floor(baseDowntime * 0.5) : baseDowntime;

  const repEntries = Object.entries(reporting.reputationGained || {});
  const repSummary = repEntries.length
    ? repEntries
        .map(([facId, amt]) => `${sysConfig.factions?.[facId] || facId} ${Number(amt) >= 0 ? `+${amt}` : amt}`)
        .join(", ")
    : "";

  // Resolve linked Boons, Items, and Keepsakes as @UUID links so players can click them in chat
  const boonLinks = (fixed.boons?.compendiumUuids || []).map((uuid) => `@UUID[${uuid}]`);
  const itemEntries = Array.isArray(fixed.items) ? fixed.items : Object.values(fixed.items || {});
  const keepsakeEntries = Array.isArray(fixed.keepsakes) ? fixed.keepsakes : Object.values(fixed.keepsakes || {});

  const itemLinks = itemEntries
    .filter((i) => i?.uuid)
    .map((i) => `@UUID[${i.uuid}]${i.note ? ` (${Handlebars.escapeExpression(i.note)})` : ""}`);
  const keepsakeLinks = keepsakeEntries
    .filter((k) => k?.uuid)
    .map((k) => `@UUID[${k.uuid}] [Keepsake: Max ${k.maxPurchases ?? 1}]${k.note ? ` (${Handlebars.escapeExpression(k.note)})` : ""}`);

  const rawHtml = `
    <div class="pf2e chat-card item-card" data-actor-id="${actor.id}" data-chronicle-id="${chronicle.id}">
      <header class="card-header flexrow">
        <img src="icons/sundries/documents/document-sealed-brown-red.webp" alt="${title}" width="36" height="36" />
        <h3>${title}</h3>
      </header>

      <div class="tags" style="margin: 4px 0;">
        <span class="tag">Chronicle #${reporting.chronicleNumber}</span>
        <span class="tag">${typeLabel}</span>
        <span class="tag">Level ${reporting.characterLevel}</span>
        ${fixed.isInfinite ? `<span class="tag tag_alt">Infinite</span>` : ""}
        ${reporting.slowTrack ? `<span class="tag tag_alt">Slow Track</span>` : ""}
      </div>

      <div class="card-content">
        <p>
          <strong>Rewards:</strong> +${reporting.xpGained} XP, +${reporting.currencyGained} ${sysConfig.currencyShort}, ${downtimeDays} Downtime Days
          ${repSummary ? ` | <strong>Reputation:</strong> ${repSummary}` : ""}
          ${reporting.infamyGained ? ` | <strong>Infamy:</strong> +${reporting.infamyGained}` : ""}
        </p>

        ${formattedSummary ? `<p style="white-space: pre-wrap;">${formattedSummary}</p>` : ""}

        ${(boonLinks.length || fixed.boons?.customText) ? `
          <hr />
          <p><strong>Boons:</strong> ${boonLinks.join(", ")}${boonLinks.length && fixed.boons?.customText ? "<br/>" : ""}${Handlebars.escapeExpression(fixed.boons?.customText || "")}</p>
        ` : ""}

        ${(itemLinks.length || keepsakeLinks.length) ? `
          <hr />
          <p><strong>Unlocked Items & Keepsakes:</strong> ${[...itemLinks, ...keepsakeLinks].join(", ")}</p>
        ` : ""}
      </div>

      <footer class="card-footer">
        ${reporting.date ? `<span>Date: ${Handlebars.escapeExpression(reporting.date)}</span>` : ""}
        ${reporting.eventName ? `<span>Event: ${Handlebars.escapeExpression(reporting.eventName)}</span>` : ""}
        ${fixed.chronicleCode ? `<span>Code: ${Handlebars.escapeExpression(fixed.chronicleCode)}</span>` : ""}
      </footer>
    </div>
  `;

  const enrichedContent = await foundry.applications.ux.TextEditor.implementation.enrichHTML(rawHtml, {
    async: true
  });

  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: enrichedContent
  });
}

/**
 * Generates or updates a `<div data-pfs-chronicles="true">...</div>` block at the end
 * of the Actor's Campaign Notes (`system.details.biography.campaignNotes`), grouping
 * chronicles by type and listing all unlocked Chronicle Items & Keepsakes.
 *
 * @param {Actor} actor
 */
export async function syncChroniclesToCampaignNotes(actor) {
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const charLevel = Number(actor.system?.details?.level?.value ?? 1);
  const chronicles = (actor.getFlag(MODULE_ID, "chronicles") || [])
    .slice()
    .sort((a, b) => (Number(a.reporting?.chronicleNumber) || 0) - (Number(b.reporting?.chronicleNumber) || 0));

  const sections = [
    { key: "scenarios", label: "Scenarios:", types: ["scenario"] },
    { key: "quests", label: "Quests:", types: ["quest1", "quest2", "quest"] },
    { key: "bounties", label: "Bounties:", types: ["bounty"] },
    { key: "oneshots", label: "One Shot:", types: ["oneshot"] },
    { key: "aps", label: "Adventure Paths:", types: ["ap"] },
    { key: "printables", label: "Printables:", types: ["printablesencounter", "printablesadventure"] }
  ];

  const grouped = Object.fromEntries(sections.map((s) => [s.key, []]));
  const itemsList = [];

  for (const c of chronicles) {
    const fixed = c.fixed || {};
    const typeLower = (fixed.type || "scenario").toLowerCase();
    if (fixed.adventureName === "character creation") continue;

    const section = sections.find((s) => s.types.includes(typeLower));
    if (section) {
      const idStr = fixed.adventureId ? `${Handlebars.escapeExpression(fixed.adventureId)}: ` : "";
      const nameEsc = Handlebars.escapeExpression(fixed.adventureName || "Unnamed Adventure");
      const linkHtml = fixed.storeUrl
        ? `<a href="${Handlebars.escapeExpression(fixed.storeUrl)}">${nameEsc}</a>`
        : nameEsc;
      grouped[section.key].push(`    <li>\n        <p>${idStr}${linkHtml}</p>\n    </li>`);
    }

    // Collect unlocked items
    const rawItems = Array.isArray(fixed.items) ? fixed.items : Object.values(fixed.items || {});
    for (const item of rawItems) {
      if (!item?.uuid) continue;
      const doc = await fromUuid(item.uuid).catch(() => null);
      const name = doc?.name ?? item.customName ?? "Unknown Item";
      const level = doc?.system?.level?.value;
      const rarity = doc?.system?.traits?.rarity ?? "common";
      const note = (item.note || "").trim();

      // Omit items that are common, character level or lower, and have no notes
      if (rarity === "common" && level !== undefined && level !== "" && Number(level) <= charLevel && !note) {
        continue;
      }

      const price = doc?.system?.price?.value?.toString();
      const details = [];
      if (level !== undefined && level !== "") details.push(`item ${level}`);
      if (price) details.push(price);
      if (note) details.push(Handlebars.escapeExpression(note));
      const detailStr = details.length ? ` (${details.join("; ")})` : "";
      itemsList.push(`    <li>\n        <p>@UUID[${item.uuid}]{${Handlebars.escapeExpression(name)}}${detailStr}</p>\n    </li>`);
    }

    // Collect keepsakes
    const rawKeepsakes = Array.isArray(fixed.keepsakes) ? fixed.keepsakes : Object.values(fixed.keepsakes || {});
    for (const ks of rawKeepsakes) {
      if (!ks?.uuid) continue;
      const doc = await fromUuid(ks.uuid).catch(() => null);
      const name = doc?.name ?? ks.customName ?? "Unknown Item";
      const level = doc?.system?.level?.value;
      const rarity = doc?.system?.traits?.rarity ?? "common";
      const note = (ks.note || "").trim();

      // Omit keepsakes that are common, character level or lower, and have no notes
      if (rarity === "common" && level !== undefined && level !== "" && Number(level) <= charLevel && !note) {
        continue;
      }

      const price = doc?.system?.price?.value?.toString();
      const details = [];
      if (level !== undefined && level !== "") details.push(`item ${level}`);
      if (price) details.push(price);
      if (note) details.push(Handlebars.escapeExpression(note));
      if (ks.maxPurchases) details.push(`limit ${ks.maxPurchases}`);
      const detailStr = details.length ? ` (${details.join("; ")})` : "";
      itemsList.push(`    <li>\n        <p>@UUID[${ks.uuid}]{${Handlebars.escapeExpression(name)}}${detailStr}</p>\n    </li>`);
    }
  }

  const blockParts = [];
  const adventureParts = [];
  for (const s of sections) {
    if (!grouped[s.key].length) continue;
    adventureParts.push(`<p><strong>${s.label}</strong></p>\n<ul>\n${grouped[s.key].join("\n")}\n</ul>`);
  }

  if (adventureParts.length) {
    blockParts.push(`<div class="pfs-chronicles-adventures">\n${adventureParts.join("\n")}\n</div>`);
  }

  if (itemsList.length) {
    blockParts.push(`<p><strong>Chronicle Items:</strong></p>\n<ul>\n${itemsList.join("\n")}\n</ul>`);
  }

  const currentNotes = actor.system?.details?.biography?.campaignNotes || "";

  // Parse existing HTML so nested <div> tags inside data-pfs-chronicles are removed cleanly
  const container = document.createElement("div");
  container.innerHTML = currentNotes;
  container.querySelectorAll('[data-pfs-chronicles="true"]').forEach((el) => el.remove());

  const cleanedNotes = container.innerHTML.trim();
  const hrPrefix = cleanedNotes && blockParts.length ? `<hr class="pfs-chronicles-hr" />\n` : "";

  const sectionHtml = `<div data-pfs-chronicles="true">\n${hrPrefix}${blockParts.join("\n")}\n</div>`;
  const updatedNotes = cleanedNotes ? `${cleanedNotes}\n\n${sectionHtml}` : sectionHtml;

  await actor.update({ "system.details.biography.campaignNotes": updatedNotes });
  ui.notifications.info(`Updated Campaign Notes (${sysConfig.societyShort} Chronicles) for ${actor.name}.`);
}

/**
 * Strips all session reporting info from a Chronicle, resets summary checkboxes & keepsake
 * purchase counts, and prompts the user to save the clean Fixed Adventure Template to a
 * World Journal Entry, the Adventure Chronicles Compendium, or open it in TemplateBuilderApp.
 *
 * @param {Object} chronicle
 */
export async function exportChronicleAsAdventureTemplate(chronicle) {
  const fixedData = foundry.utils.deepClone(chronicle.fixed || {});

  // Normalize & strip reporting state from summary checkboxes and keepsakes
  if (fixedData.summaryCheckboxes) {
    const boxes = Array.isArray(fixedData.summaryCheckboxes)
      ? fixedData.summaryCheckboxes
      : Object.values(fixedData.summaryCheckboxes);
    fixedData.summaryCheckboxes = boxes.map((cb) => ({
      id: cb.id,
      label: cb.label || "",
      checked: false
    }));
  }

  if (fixedData.keepsakes) {
    const keepsakes = Array.isArray(fixedData.keepsakes)
      ? fixedData.keepsakes
      : Object.values(fixedData.keepsakes);
    fixedData.keepsakes = keepsakes.map((ks) => ({
      ...ks,
      purchasedCount: 0
    }));
  }

  const title = `${fixedData.adventureId || ""} - ${fixedData.adventureName || "Adventure Template"}`.replace(/^\s*-\s*/, "").trim();
  const formattedSummary = Handlebars.escapeExpression(fixedData.summaryText || "").replace(
    /\{\{check:([a-zA-Z0-9_-]+)\}\}/g,
    (_, cbId) => {
      const cb = (fixedData.summaryCheckboxes || []).find((c) => c.id === cbId);
      return cb?.checked ? "☑" : "☐";
    }
  );
  const buildJournalPayload = () => ({
    name: title,
    flags: {
      [MODULE_ID]: {
        templateData: foundry.utils.deepClone(fixedData)
      }
    },
    pages: [
      {
        name: "Adventure Overview",
        type: "text",
        text: {
          content: `
            <p><strong>Type:</strong> ${(fixedData.type || "scenario").toUpperCase()} | <strong>Level Range:</strong> ${Handlebars.escapeExpression(fixedData.levelRange || "Any")}</p>
            <p>${formattedSummary}</p>
            <hr/>
            <p><em>Drag this Journal Entry onto a character's Society Tab to add this Chronicle Sheet.</em></p>
          `,
          format: 1
        }
      }
    ]
  });

  const pack = game.packs.get(`${MODULE_ID}.adventure-chronicles`);
  const canExportCompendium = game.user.isGM && pack && !pack.locked;

  const existingCompendiumEntry = await findMatchingCompendiumTemplate(fixedData);

  const buttons = [
    {
      action: "journal",
      label: "Save to World Journals",
      icon: "fa-solid fa-floppy-disk",
      default: true,
      callback: async () => {
        const created = await JournalEntry.create(buildJournalPayload());
        ui.notifications.info(`Created Adventure Template Journal: ${created.name}`);
      }
    }
  ];

  if (game.user.isGM) {
    buttons.push({
      action: "compendium",
      label: existingCompendiumEntry ? "Update Compendium" : "Export to Compendium",
      icon: existingCompendiumEntry ? "fa-solid fa-arrows-rotate" : "fa-solid fa-box-archive",
      callback: async () => {
        if (!pack) {
          ui.notifications.error("Module Compendium 'adventure-chronicles' not found.");
          return;
        }
        if (pack.locked) {
          ui.notifications.warn("The Society Adventure Chronicles compendium is locked. Unlock it first to export.");
          return;
        }
        const payload = buildJournalPayload();
        if (existingCompendiumEntry) {
          await existingCompendiumEntry.update({
            name: payload.name,
            [`flags.${MODULE_ID}.templateData`]: payload.flags[MODULE_ID].templateData
          });
          const overviewPage =
            existingCompendiumEntry.pages.find((p) => p.name === "Adventure Overview") ||
            existingCompendiumEntry.pages.contents[0];
          if (overviewPage) {
            await overviewPage.update({ "text.content": payload.pages[0].text.content });
          } else {
            await existingCompendiumEntry.createEmbeddedDocuments("JournalEntryPage", payload.pages);
          }
          ui.notifications.info(`Updated "${payload.name}" in ${pack.metadata.label}!`);
        } else {
          const created = await JournalEntry.create(payload, { pack: pack.collection });
          ui.notifications.info(`Exported "${created.name}" to ${pack.metadata.label}!`);
        }
      }
    });
  }

  buttons.push({
    action: "builder",
    label: "Open in Template Builder",
    icon: "fa-solid fa-wand-magic-sparkles",
    callback: () => {
      new TemplateBuilderApp({ initialFixedData: fixedData }).render(true);
    }
  });

  await foundry.applications.api.DialogV2.wait({
    window: {
      title: "Save Adventure Template",
      icon: "fa-solid fa-file-export"
    },
    content: `
      <p>Save <strong>${Handlebars.escapeExpression(title)}</strong> as a reusable Adventure Template?</p>
      <p style="font-size: 0.85em; color: #555; margin-bottom: 0;">
        All session reporting data (XP, currency, reputation gains, notes, and checked summary boxes) will be stripped so only the fixed adventure fields are saved.${game.user.isGM && !canExportCompendium ? "<br/><em>Note: Unlock the Society Adventure Chronicles compendium first if exporting directly to the compendium.</em>" : ""}
      </p>
    `,
    buttons,
    rejectClose: false
  });
}

/**
 * Applies or reverts a Chronicle Sheet's XP, Currency, Faction Reputation,
 * and Compendium Boons on the Actor, with confirmation dialogs.
 *
 * @param {Actor} actor
 * @param {string} chronicleId
 */
async function toggleApplyChronicle(actor, chronicleId) {
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const chronicles = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "chronicles") || []);
  const index = chronicles.findIndex((c) => c.id === chronicleId);
  if (index === -1) return;

  const chronicle = chronicles[index];
  const { fixed, reporting } = chronicle;
  const isApplied = Boolean(reporting.applied);
  const currentNum = Number(reporting.chronicleNumber) || 0;

  const xpDelta = Number(reporting.xpGained) || 0;
  const downtimeActivities = Array.isArray(reporting.downtimeActivities)
    ? reporting.downtimeActivities
    : Object.values(reporting.downtimeActivities || {});
  const earnedIncomeTotal = downtimeActivities.reduce(
    (sum, act) => sum + (act?.type === "earnIncome" ? (Number(act.earnedCurrency) || 0) : 0),
    0
  );
  const netCurrencyDelta = Math.round((
    (Number(reporting.currencyGained) || 0) +
    earnedIncomeTotal -
    (Number(reporting.currencySpent) || 0)
  ) * 100) / 100;
  const repEntries = Object.entries(reporting.reputationGained || {});
  const boonUuids = fixed.boons?.compendiumUuids || [];

  const repSummary = repEntries.length
    ? repEntries
        .map(([fac, amt]) => `${sysConfig.factions?.[fac] || fac} ${Number(amt) >= 0 ? `+${amt}` : amt}`)
        .join(", ")
    : "None";

  const isCharCreation =
    (fixed.type || "").toLowerCase() === "character creation" ||
    (Number(reporting.chronicleNumber) === 0 && (fixed.adventureName || "").toLowerCase().includes("character creation"));

  const currentLevel = Number(actor.system?.details?.level?.value) || 1;
  let projectedLevel = currentLevel;
  if (isCharCreation) {
    projectedLevel = Math.max(1, Number(reporting.characterLevel) || 1);
  } else if (xpDelta !== 0 && actor.system?.details?.xp?.value !== undefined) {
    const currentXp = Number(actor.system.details.xp.value) || 0;
    const partialXp = (currentXp % 12) + xpDelta;
    if (partialXp >= 12) {
      projectedLevel = currentLevel + Math.floor(partialXp / 12);
    }
  }

  if (!isApplied) {
    const autoSyncNotes = Boolean(actor.getFlag(MODULE_ID, "autoSyncCampaignNotes"));
    const levelChangeLine =
      projectedLevel !== currentLevel
        ? `<li><strong>Level Up:</strong> Level ${currentLevel} &rarr; <strong>Level ${projectedLevel}</strong></li>`
        : "";

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: `Apply Chronicle #${currentNum}` },
      content: `
        <p>Apply rewards from <strong>#${currentNum} - ${Handlebars.escapeExpression(fixed.adventureName)}</strong> to <strong>${Handlebars.escapeExpression(actor.name)}</strong>?</p>
        <ul>
          ${levelChangeLine}
          <li><strong>XP:</strong> +${xpDelta} XP</li>
          <li><strong>Net ${sysConfig.currencyShort}:</strong> ${netCurrencyDelta >= 0 ? `+${netCurrencyDelta}` : netCurrencyDelta} ${sysConfig.currencyShort}</li>
          ` + (isSF2e ? `` : `<li><strong>Reputation:</strong> ${repSummary}</li>
          `) + `<li><strong>Compendium Boons:</strong> ${boonUuids.length}</li>
        </ul>
        <label style="display: flex; align-items: center; gap: 8px; margin-top: 10px; cursor: pointer;">
          <input type="checkbox" name="autoSyncCampaignNotes" ${autoSyncNotes ? "checked" : ""} />
          <span>Automatically sync Campaign Notes</span>
        </label>
      `,
      buttons: [
        {
          action: "apply",
          label: "Yes",
          icon: "fa-solid fa-check",
          default: true,
          callback: (_ev, button) => ({
            confirmed: true,
            autoSyncCampaignNotes: Boolean(button.form.elements.autoSyncCampaignNotes?.checked)
          })
        },
        {
          action: "cancel",
          label: "No",
          icon: "fa-solid fa-times",
          callback: () => ({ confirmed: false })
        }
      ],
      rejectClose: false
    });
    if (!result?.confirmed) return;

    // Persist the character's auto-sync preference
    if (result.autoSyncCampaignNotes !== autoSyncNotes) {
      await actor.setFlag(MODULE_ID, "autoSyncCampaignNotes", result.autoSyncCampaignNotes);
    }

    await applyChronicleRewardsToActor(actor, chronicle, 1);
    chronicle.reporting.applied = true;
    await actor.setFlag(MODULE_ID, "chronicles", chronicles);

    if (result.autoSyncCampaignNotes) {
      await syncChroniclesToCampaignNotes(actor);
    }

    ui.notifications.info(`Applied Chronicle #${currentNum}: ${fixed.adventureName}`);

    // Show combined popup for newly reached Faction Reputation tiers & Wayfinder eligibility
    await showChronicleMilestonesPopup(actor, chronicle, chronicles);
  } else {
    // Check if any applied chronicle has a higher Chronicle #
    const higherApplied = chronicles.filter(
      (c) => c.id !== chronicle.id && c.reporting?.applied && (Number(c.reporting?.chronicleNumber) || 0) > currentNum
    );

    const warningHtml = higherApplied.length
      ? `<div style="background: #fef2f2; border: 1px solid #dc2626; color: #991b1b; padding: 8px 10px; border-radius: 4px; margin-bottom: 10px;">
           <strong><i class="fa-solid fa-triangle-exclamation"></i> Warning: Out-of-Order Revert!</strong><br/>
           You already have higher-numbered Chronicle Sheets applied (${higherApplied.map((c) => `#${c.reporting.chronicleNumber}`).join(", ")}). Reverting an earlier chronicle may cause XP, level, or wealth discrepancies.
         </div>`
      : "";

    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: `Revert Chronicle #${currentNum}` },
      content: `
        ${warningHtml}
        <p>Revert rewards from <strong>#${currentNum} - ${Handlebars.escapeExpression(fixed.adventureName)}</strong> on <strong>${Handlebars.escapeExpression(actor.name)}</strong>?</p>
        <ul>
          <li><strong>XP:</strong> ${-xpDelta} XP</li>
          <li><strong>Net ${sysConfig.currencyShort}:</strong> ${-netCurrencyDelta >= 0 ? `+${-netCurrencyDelta}` : -netCurrencyDelta} ${sysConfig.currencyShort}</li>
          ` + (isSF2e ? `` : `<li><strong>Reputation:</strong> ${repEntries.length ? repEntries.map(([fac, amt]) => `${sysConfig.factions?.[fac] || fac} ${-Number(amt) >= 0 ? `+${-Number(amt)}` : -Number(amt)}`).join(", ") : "None"}</li>
          `) + `<li><strong>Compendium Boons Removed:</strong> ${(reporting.appliedItems || []).length}</li>
        </ul>
      `,
      rejectClose: false
    });
    if (!confirmed) return;

    await applyChronicleRewardsToActor(actor, chronicle, -1);
    chronicle.reporting.applied = false;
    chronicle.reporting.appliedItems = [];
    await actor.setFlag(MODULE_ID, "chronicles", chronicles);
    ui.notifications.info(`Reverted Chronicle #${currentNum}: ${fixed.adventureName}`);
  }
}

/**
 * Applies (+1) or reverts (-1) XP, Level, Currency, Reputation, and Compendium Boons on an Actor.
 * Captures pre-update reputation snapshot on `chronicle._prevRepSnapshot` when applying.
 */
async function applyChronicleRewardsToActor(actor, chronicle, direction) {
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const { fixed, reporting } = chronicle;
  const updates = {};

  const isCharCreation =
    (fixed.type || "").toLowerCase() === "character creation" ||
    (Number(reporting.chronicleNumber) === 0 && (fixed.adventureName || "").toLowerCase().includes("character creation"));

  // Snapshot reputation & level before applying so milestone popups can detect crossed thresholds
  if (direction === 1) {
    const prevRep = {};
    const pfsRep = actor.system?.pfs?.reputation || {};
    for (const code of Object.keys(sysConfig.factions || {})) {
      const lower = code.toLowerCase();
      prevRep[code] = Number(pfsRep[lower] ?? pfsRep[code] ?? 0) || 0;
    }
    chronicle._prevRepSnapshot = prevRep;
  }

  // 1. Level & XP Progression
  if (isCharCreation) {
    const targetLevel = Math.max(1, Number(reporting.characterLevel) || 1);
    if (direction === 1) {
      updates["system.details.level.value"] = targetLevel;
    } else if (direction === -1) {
      updates["system.details.level.value"] = 1;
    }
  } else {
    const xpDelta = (Number(reporting.xpGained) || 0) * direction;
    if (xpDelta !== 0) {
      const currentLevel = Number(actor.system?.details?.level?.value) || 1;
      if (actor.system?.details?.xp?.value !== undefined) {
        const currentXp = Number(actor.system.details.xp.value) || 0;
        const partialXp = currentXp % 12 + xpDelta;
        const totalXp = currentXp + xpDelta;
        if (partialXp >= 12) {
          const levelsGained = Math.floor(partialXp / 12);
          updates["system.details.level.value"] = currentLevel + levelsGained;
          updates["system.details.xp.value"] = totalXp;
        } else if (partialXp < 0) {
          const levelsLost = Math.ceil(Math.abs(totalXp) / 12);
          const newLevel = Math.max(1, currentLevel - levelsLost);
          updates["system.details.level.value"] = newLevel;
          updates["system.details.xp.value"] = Math.max(0, totalXp);
        } else {
          updates["system.details.xp.value"] = totalXp;
        }
      } else if (actor.system?.pfs?.xp !== undefined) {
        updates["system.pfs.xp"] = Math.max(0, (Number(actor.system.pfs.xp) || 0) + xpDelta);
      }
    }
  }

  // 2. Reputation (stored under system.pfs.reputation.<factionKey> in PF2e/SF2e)
  const repMap = reporting.reputationGained || {};
  for (const [facKey, amt] of Object.entries(repMap)) {
    const delta = (Number(amt) || 0) * direction;
    if (!delta) continue;
    const keyLower = facKey.toLowerCase();
    const pfsRep = actor.system?.pfs?.reputation || {};
    const targetKey = keyLower in pfsRep ? keyLower : facKey in pfsRep ? facKey : keyLower;
    const currentRep = Number(pfsRep[targetKey]) || 0;
    updates[`system.pfs.reputation.${targetKey}`] = currentRep + delta;
  }

  // 3. Currency (SF2e Credits or PF2e Coins)
  const downtimeActivities = Array.isArray(reporting.downtimeActivities)
    ? reporting.downtimeActivities
    : Object.values(reporting.downtimeActivities || {});
  const earnedIncomeTotal = downtimeActivities.reduce(
    (sum, act) => sum + (act?.type === "earnIncome" ? (Number(act.earnedCurrency) || 0) : 0),
    0
  );
  const netCurrency = Math.round((
    (Number(reporting.currencyGained) || 0) +
    earnedIncomeTotal -
    (Number(reporting.currencySpent) || 0)
  ) * 100) / 100 * direction;

  if (netCurrency !== 0) {
    if (isSF2e && actor.inventory) {
      if (netCurrency > 0 && typeof actor.inventory.addCoins === "function") {
        await actor.inventory.addCoins(netCurrency);
      } else if (netCurrency < 0 && typeof actor.inventory.removeCoins === "function") {
        await actor.inventory.removeCoins(netCurrency);
      }
      updates["system.currency.credits"] = Math.max(0, (Number(actor.inventory.coins.credits) || 0) + netCurrency);
    } else if (actor.inventory) {
      const CoinsCls = game.pf2e?.coins?.Coins ?? actor.inventory.coins?.constructor;
      if (netCurrency > 0 && typeof actor.inventory.addCoins === "function") {
        const gp = Math.floor(netCurrency);
        const remSp = Math.round((netCurrency - gp) * 100);
        const sp = Math.floor(remSp / 10);
        const cp = remSp % 10;
        const coins = CoinsCls ? new CoinsCls({ gp, sp, cp }) : { gp, sp, cp };
        await actor.inventory.addCoins(coins);
      } else if (netCurrency < 0 && typeof actor.inventory.removeCoins === "function") {
        const absVal = Math.abs(netCurrency);
        const gp = Math.floor(absVal);
        const remSp = Math.round((absVal - gp) * 100);
        const sp = Math.floor(remSp / 10);
        const cp = remSp % 10;
        const coins = CoinsCls ? new CoinsCls({ gp, sp, cp }) : { gp, sp, cp };
        await actor.inventory.removeCoins(coins);
      }
    }
  }

  if (Object.keys(updates).length) {
    await actor.update(updates);
  }

  // 4. Compendium Boons
  if (direction === 1) {
    const boonUuids = fixed.boons?.compendiumUuids || [];
    const itemsToCreate = [];
    for (const uuid of boonUuids) {
      const doc = await fromUuid(uuid).catch(() => null);
      if (doc) {
        const obj = doc.toObject();
        delete obj._id;
        itemsToCreate.push(obj);
      }
    }
    if (itemsToCreate.length) {
      const created = await actor.createEmbeddedDocuments("Item", itemsToCreate);
      reporting.appliedItems = created.map((i) => i.id);
    }
  } else if (direction === -1) {
    const createdIds = (reporting.appliedItems || []).filter((id) => actor.items.has(id));
    if (createdIds.length) {
      await actor.deleteEmbeddedDocuments("Item", createdIds);
    }
  }
}

/**
 * Displays a combined DialogV2 popup when applying a chronicle crosses one or more
 * Faction Reputation thresholds (Liked, Admired, Revered), and/or reaches the 2nd
 * applied adventure chronicle (Wayfinder boon eligibility).
 */
async function showChronicleMilestonesPopup(actor, appliedChronicle, allChronicles) {
  if (game.system.id === "sf2e") return;
  const sysConfig = config.pf2e;
  const tiers = sysConfig.reputationTiers || [];
  const factionBoons = sysConfig.boons?.factionBoons || sysConfig.factionBoons || {};
  const wayfinderBoon = sysConfig.boons?.wayfinder || sysConfig.wayfinderBoon;

  const prevRep = appliedChronicle._prevRepSnapshot || {};
  delete appliedChronicle._prevRepSnapshot;

  const getTierIndex = (repVal) => {
    const val = Number(repVal) || 0;
    for (let i = tiers.length - 1; i >= 0; i--) {
      if (val >= tiers[i].min) return i;
    }
    return 0;
  };

  // Determine the highest tier index reached across ANY faction before this chronicle
  const prevMaxTierAcrossAll = Object.values(prevRep).reduce(
    (max, val) => Math.max(max, getTierIndex(val)),
    0
  );

  const pfsRep = actor.system?.pfs?.reputation || {};
  const unlockedTierSections = [];
  let oldTotalRep = 0;
  let newTotalRep = 0;
  let highestNewTierIndex = prevMaxTierAcrossAll;

  for (const [facCode, facLabel] of Object.entries(sysConfig.factions || {})) {
    const oldVal = Number(prevRep[facCode]) || 0;
    const newVal = Number(pfsRep[facCode.toLowerCase()] ?? pfsRep[facCode] ?? oldVal) || 0;
    const oldTierIdx = getTierIndex(oldVal);
    const newTierIdx = getTierIndex(newVal);
    oldTotalRep += oldVal;
    newTotalRep += newVal;

    if (newTierIdx > oldTierIdx) {
      for (let tIdx = oldTierIdx + 1; tIdx <= newTierIdx; tIdx++) {
        const tierObj = tiers[tIdx];
        if (!tierObj || tierObj.id === "ignored") continue;

        const isFirstFactionAtTier = tIdx > highestNewTierIndex;
        if (isFirstFactionAtTier) highestNewTierIndex = tIdx;

        const boonsList = [];
        // Any Faction boons (when this is the first faction to reach this tier)
        if (isFirstFactionAtTier && factionBoons.ANY?.[tierObj.id]?.length) {
          boonsList.push(...factionBoons.ANY[tierObj.id].map((b) => ({ ...b, category: "Any Faction" })));
        }
        // Specific Faction boons
        if (factionBoons[facCode]?.[tierObj.id]?.length) {
          boonsList.push(...factionBoons[facCode][tierObj.id].map((b) => ({ ...b, category: facLabel })));
        }

        unlockedTierSections.push({
          facCode,
          facLabel,
          newVal,
          tierLabel: tierObj.label,
          boonsList
        });
      }
    }
  }

  // All Factions boons (based on total reputation)
  const oldTierIdx = getTierIndex(oldTotalRep);
  const newTierIdx = getTierIndex(newTotalRep);
  if (newTierIdx > oldTierIdx) {
    for (let tIdx = oldTierIdx + 1; tIdx <= newTierIdx; tIdx++) {
      const tierObj = tiers[tIdx];
      if (!tierObj || tierObj.id === "ignored") continue;

      const boonsList = [];
      if (factionBoons.ALL?.[tierObj.id]?.length) {
        boonsList.push(...factionBoons.ALL[tierObj.id].map((b) => ({ ...b, category: "All Factions" })));
      }

      unlockedTierSections.push({
        facCode: "ALL",
        facLabel: "Pathfinder Society",
        newVal: newTotalRep,
        tierLabel: tierObj.label,
        boonsList
      });
    }
  }

  // Helper to detect Character Creation chronicles
  const isCharacterCreationChronicle = (c) => {
    const typeLower = (c.fixed?.type || "").toLowerCase();
    const nameLower = (c.fixed?.adventureName || "").toLowerCase();
    return (
      typeLower === "character creation" ||
      (Number(c.reporting?.chronicleNumber) === 0 && nameLower.includes("character creation"))
    );
  };

  // Count applied non-creation chronicles (including the one just applied)
  const appliedAdventureCount = allChronicles.filter(
    (c) => (c.id === appliedChronicle.id || c.reporting?.applied) && !isCharacterCreationChronicle(c)
  ).length;

  const isAppliedAdventure = !isCharacterCreationChronicle(appliedChronicle);
  const unlockedWayfinder =
    Boolean(wayfinderBoon) &&
    isAppliedAdventure &&
    appliedAdventureCount === (wayfinderBoon.chronicleThreshold ?? 2);

  if (!unlockedTierSections.length && !unlockedWayfinder) return;

  const formatBoonEntry = (b) => {
    const label = Handlebars.escapeExpression(b.name);
    const acpTag = b.acp ? ` <span style="font-size: 0.85em; opacity: 0.8;">[${b.acp} AcP]</span>` : "";
    return b.uuid ? `@UUID[${b.uuid}]{${label}}${acpTag}` : `<strong>${label}</strong>${acpTag}`;
  };

  // Collect all free boons (no AcP cost) with valid UUIDs so we can offer a 1-click apply button
  const freeBoonsToApply = [];
  const seenFreeUuids = new Set();

  let bodyHtml = "";

  if (unlockedTierSections.length) {
    bodyHtml += `<h3 style="margin: 6px 0;"><i class="fa-solid fa-award"></i> Faction Reputation Threshold Reached!</h3>`;
    for (const sec of unlockedTierSections) {
      const freeBoons = sec.boonsList.filter((b) => !b.acp);
      const paidBoons = sec.boonsList.filter((b) => Number(b.acp) > 0);

      for (const fb of freeBoons) {
        if (fb.uuid && !seenFreeUuids.has(fb.uuid)) {
          seenFreeUuids.add(fb.uuid);
          freeBoonsToApply.push(fb);
        }
      }

      bodyHtml += `
        <div style="margin-bottom: 10px; padding: 8px 10px; background: rgba(0,0,0,0.04); border-left: 3px solid #5e0000; border-radius: 3px;">
          <p style="margin: 0 0 6px;">
            <strong>${Handlebars.escapeExpression(actor.name)}</strong> is now <strong>${Handlebars.escapeExpression(sec.tierLabel)}</strong> with <strong>${Handlebars.escapeExpression(sec.facLabel)}</strong> (${sec.newVal} Reputation)!
          </p>
          ${
            freeBoons.length
              ? `<p style="margin: 4px 0 2px; font-size: 0.9em; font-weight: 700; color: #15803d;">Free Boons (0 AcP):</p>
                 <ul style="margin: 0 0 6px; padding-left: 18px;">
                   ${freeBoons
                     .map(
                       (b) =>
                         `<li>${formatBoonEntry(b)} <span style="font-size: 0.85em; opacity: 0.8;">(${Handlebars.escapeExpression(b.category)})</span></li>`
                     )
                     .join("")}
                 </ul>`
              : ""
          }
          ${
            paidBoons.length
              ? `<p style="margin: 4px 0 2px; font-size: 0.9em; font-weight: 700;">Available for Purchase (AcP):</p>
                 <ul style="margin: 0; padding-left: 18px;">
                   ${paidBoons
                     .map(
                       (b) =>
                         `<li>${formatBoonEntry(b)} <span style="font-size: 0.85em; opacity: 0.8;">(${Handlebars.escapeExpression(b.category)})</span></li>`
                     )
                     .join("")}
                 </ul>`
              : ""
          }
        </div>
      `;
    }
  }

  if (unlockedWayfinder) {
    if (wayfinderBoon.uuid && !seenFreeUuids.has(wayfinderBoon.uuid)) {
      seenFreeUuids.add(wayfinderBoon.uuid);
      freeBoonsToApply.push({
        name: wayfinderBoon.name,
        uuid: wayfinderBoon.uuid,
        category: "Pathfinder Society"
      });
    }

    const wfLink = wayfinderBoon.uuid
      ? `@UUID[${wayfinderBoon.uuid}]{${Handlebars.escapeExpression(wayfinderBoon.name)}}`
      : `<strong>${Handlebars.escapeExpression(wayfinderBoon.name)}</strong>`;
    bodyHtml += `
      <div style="margin-top: 8px; padding: 8px 10px; background: rgba(11, 79, 108, 0.08); border-left: 3px solid #0b4f6c; border-radius: 3px;">
        <h3 style="margin: 0 0 4px;"><i class="fa-solid fa-compass"></i> Free Boon Unlocked: Wayfinder!</h3>
        <p style="margin: 0;">
          Having completed <strong>${appliedAdventureCount}</strong> Chronicle Sheets, <strong>${Handlebars.escapeExpression(actor.name)}</strong> now qualifies for a free ${wfLink}!
        </p>
      </div>
    `;
  }

  const enrichedHtml = await foundry.applications.ux.TextEditor.implementation.enrichHTML(bodyHtml, {
    async: true
  });

  if (freeBoonsToApply.length) {
    await foundry.applications.api.DialogV2.wait({
      window: {
        title: `Society Milestones Unlocked — ${actor.name}`,
        icon: "fa-solid fa-award"
      },
      content: enrichedHtml,
      buttons: [
        {
          action: "applyFreeBoons",
          label: `Apply All Free Boons (${freeBoonsToApply.length})`,
          icon: "fa-solid fa-wand-magic-sparkles",
          default: true,
          callback: async () => {
            const itemsToCreate = [];
            const addedNames = [];
            for (const boon of freeBoonsToApply) {
              // Avoid duplicating if the actor already owns this exact compendium boon
              const alreadyOwned = actor.items.some(
                (i) => i.flags?.core?.sourceId === boon.uuid || i._stats?.compendiumSource === boon.uuid || i.name === boon.name
              );
              if (alreadyOwned) continue;

              const doc = await fromUuid(boon.uuid).catch(() => null);
              if (doc) {
                const obj = doc.toObject();
                delete obj._id;
                itemsToCreate.push(obj);
                addedNames.push(doc.name);
              }
            }

            if (itemsToCreate.length) {
              await actor.createEmbeddedDocuments("Item", itemsToCreate);
              ui.notifications.info(`Added free boon(s) to ${actor.name}: ${addedNames.join(", ")}`);
            } else {
              ui.notifications.info(`${actor.name} already has all unlocked free boons.`);
            }
          }
        },
        {
          action: "dismiss",
          label: "Close",
          icon: "fa-solid fa-check"
        }
      ],
      rejectClose: false
    });
  } else {
    await foundry.applications.api.DialogV2.prompt({
      window: {
        title: `Society Milestones Unlocked — ${actor.name}`,
        icon: "fa-solid fa-award"
      },
      content: enrichedHtml,
      ok: {
        label: "Awesome!",
        icon: "fa-solid fa-check"
      },
      rejectClose: false
    });
  }
}

/* ==========================================================================
 * 4. PFSTRACKER.NET CSV IMPORTER
 * ========================================================================== */

/**
 * Prompts the user to select a PFSTracker .csv export file and imports its chronicles.
 * @param {Actor} actor
 */
async function promptPfsTrackerImport(actor) {
  const currentXp = Number(actor.system?.details?.xp?.value ?? actor.system?.pfs?.xp ?? 0);
  const defaultApplied = currentXp > 0;

  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Import PFSTracker CSV", icon: "fa-solid fa-file-import" },
    position: { width: 440 },
    content: `
      <div style="display: flex; flex-direction: column; gap: 10px;">
        <div>
          <label style="display: block; font-weight: 700; margin-bottom: 4px;">PFSTracker Export (.csv)</label>
          <input type="file" name="csvFile" accept=".csv,text/csv" required style="width: 100%;" />
          <p class="notes" style="font-size: 0.85em; opacity: 0.85; margin: 4px 0 0;">
            Upload a <code>.csv</code> export from <strong>pfstracker.net</strong>. Matching Compendium templates link automatically.
          </p>
        </div>
        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; margin: 0;">
          <input type="checkbox" name="markApplied" ${defaultApplied ? "checked" : ""} />
          <span>Mark chronicles as already applied</span>
        </label>
      </div>
    `,
    ok: {
      label: "Import Chronicles",
      icon: "fa-solid fa-file-import",
      callback: async (event, button) => {
        const fileInput = button.form.elements.csvFile;
        const file = fileInput?.files?.[0];
        if (!file) return null;
        const text = await file.text();
        return {
          text,
          markApplied: Boolean(button.form.elements.markApplied?.checked)
        };
      }
    },
    rejectClose: false
  });

  if (!result?.text) return;

  try {
    const imported = await importPfsTrackerCsv(actor, result.text, {
      markApplied: result.markApplied
    });
    ui.notifications.info(`Successfully imported ${imported.length} Chronicle Sheet(s) from PFSTracker!`);
  } catch (err) {
    console.error(`${MODULE_ID} | PFSTracker CSV import failed:`, err);
    ui.notifications.error(`Failed to import PFSTracker CSV: ${err.message}`);
  }
}

/**
 * Parses a PFSTracker CSV string into Chronicle objects and saves them onto the Actor.
 * @param {Actor} actor
 * @param {string} csvText
 * @param {Object} [options]
 * @param {boolean} [options.markApplied=true]
 */
export async function importPfsTrackerCsv(actor, csvText, { markApplied = true } = {}) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error("CSV file contains no data rows.");
  }

  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = (row[idx] ?? "").trim();
    });
    return obj;
  });

  // Sort rows by numeric "chronicle" field ascending, keeping "chronicle" base rows before sub-entries
  const typeOrder = { chronicle: 0, "earn income": 1, buy: 2 };
  records.sort((a, b) => {
    const numA = Number(a["chronicle"]) || 0;
    const numB = Number(b["chronicle"]) || 0;
    if (numA !== numB) return numA - numB;
    const ordA = typeOrder[(a["type"] || "").toLowerCase()] ?? 3;
    const ordB = typeOrder[(b["type"] || "").toLowerCase()] ?? 3;
    return ordA - ordB;
  });

  // Group rows sharing the same numeric "chronicle" value into a single chronicle entry
  const groupedByChronicle = new Map();
  for (const rec of records) {
    const num = Number(rec["chronicle"]) || 0;
    if (!groupedByChronicle.has(num)) {
      groupedByChronicle.set(num, []);
    }
    groupedByChronicle.get(num).push(rec);
  }

  // Build lookup index of Compendium / World Adventure Templates by adventureId or name
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;
  const expectedRootFolder = isSF2e ? "starfinder" : "pathfinder";
  const excludedRootFolder = isSF2e ? "pathfinder" : "starfinder";

  const normalizeAdvKey = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .trim();

  const belongsToCurrentSystemFolder = (doc) => {
    let folder = doc?.folder;
    while (folder) {
      const fName = folder.name?.toLowerCase().trim();
      if (fName === excludedRootFolder) return false;
      if (fName === expectedRootFolder) return true;
      folder = folder.folder;
    }
    // Also check template's stored system flag if not inside a Pathfinder/Starfinder folder
    const tplSystem = doc?.getFlag(MODULE_ID, "templateData")?.system;
    if (tplSystem && tplSystem !== game.system.id) return false;
    return true;
  };

  const templateById = new Map();
  const templateByName = new Map();
  const registerTemplate = (doc) => {
    if (!belongsToCurrentSystemFolder(doc)) return;
    const tpl = doc?.getFlag(MODULE_ID, "templateData");
    if (!tpl) return;
    if (tpl.adventureId) templateById.set(normalizeAdvKey(tpl.adventureId), tpl);
    if (tpl.adventureName) templateByName.set(normalizeAdvKey(tpl.adventureName), tpl);
  };

  for (const j of game.journal) {
    registerTemplate(j);
  }
  const pack = game.packs.get(`${MODULE_ID}.adventure-chronicles`);
  if (pack) {
    const docs = await pack.getDocuments();
    for (const d of docs) registerTemplate(d);
  }

  // Map PFSTracker faction names / abbreviations to our faction codes
  const factionNameToCode = {};
  const normalizeFactionKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [code, label] of Object.entries(sysConfig.factions || {})) {
    factionNameToCode[normalizeFactionKey(code)] = code;
    factionNameToCode[normalizeFactionKey(label)] = code;
  }

  let runningXp = 0;
  let runningCurrency = 0;
  const importedChronicles = [];
  const sortedChronicleNums = [...groupedByChronicle.keys()].sort((a, b) => a - b);

  const characterCreation = (groupedByChronicle.get(0)?.[0]?.type === "character creation") ? groupedByChronicle.get(0)[0] : null;
  const starterLevel = Number(characterCreation.level) || 1;
  const xpOffset = starterLevel * 12;

  for (const chronicleNumber of sortedChronicleNums) {
    const groupRows = groupedByChronicle.get(chronicleNumber);
    const baseRec = groupRows.find((r) => (r["type"] || "").toLowerCase() === "chronicle") || groupRows[0];

    const rawAdv = baseRec["item"] || "";
    const parsedAdv = parsePfsTrackerAdventure(rawAdv);

    const matchedTemplate =
      templateById.get(normalizeAdvKey(parsedAdv.adventureId)) ||
      templateByName.get(normalizeAdvKey(parsedAdv.adventureName)) ||
      null;
    const baseChronicle = createChronicleForActor(actor, matchedTemplate || {});

    const charLevel = starterLevel + Math.floor(runningXp / 12);
    let xpGained = 0;
    let scenarioGold = 0;
    let earnedIncome = 0;
    let currencySpent = 0;
    const repGained = {};
    const downtimeActivities = [];
    const purchaseNotes = [];

    for (const rec of groupRows) {
      const rowType = (rec["type"] || "").toLowerCase();
      const moneyVal = Number(rec["money"]) || 0;
      const xpVal = Number(rec["xp"]) || 0;

      xpGained += xpVal;

      // Parse faction reputation changes from "faction" column (e.g. "EA: 4" or "Envoy's Alliance +4" or "EA")
      if (rec["faction"]) {
        parsePfsTrackerFaction(rec["faction"], factionNameToCode, repGained);
      }

      if (rowType === "earn income") {
        const inc = Math.abs(moneyVal);
        earnedIncome += inc;
        downtimeActivities.push({
          id: foundry.utils.randomID(6),
          type: "earnIncome",
          name: rec["item"] || "Earn Income",
          skill: "society",
          proficiency: 1,
          taskLevel: Math.max(0, charLevel - 2),
          degree: 2,
          earnedCurrency: inc,
          days: 8
        });
      } else if (rowType === "buy") {
        const spentAmt = Math.abs(moneyVal);
        currencySpent += spentAmt;
        const itemLabel = rec["item"] || "Item";
        purchaseNotes.push(`Bought ${itemLabel} for ${spentAmt} ${sysConfig.currencyShort}`);
      } else if (rowType === "character creation") {
        baseChronicle.fixed.type = "character creation";
        scenarioGold += moneyVal;
        xpGained = 0;
      } else {
        // Base "chronicle" row (or any other credit/reward row)
        if (moneyVal >= 0) {
          scenarioGold += moneyVal;
        } else {
          currencySpent += Math.abs(moneyVal);
        }
      }
    }

    baseChronicle.fixed.adventureId = matchedTemplate?.adventureId || parsedAdv.adventureId;
    baseChronicle.fixed.adventureName = matchedTemplate?.adventureName || parsedAdv.adventureName;
    if (!matchedTemplate) {
      baseChronicle.fixed.type = parsedAdv.type;
    }

    const finalXp = baseRec["xp total"] ? (Number(baseRec["xp total"]) - xpOffset) : runningXp + xpGained;
    const lastRowWithTotal = [...groupRows].reverse().find((r) => r["money total"] !== "" && r["money total"] !== undefined);
    const finalCurrency = lastRowWithTotal
      ? Number(lastRowWithTotal["money total"])
      : Math.round((runningCurrency + scenarioGold + earnedIncome - currencySpent) * 100) / 100;

    const isApplied =
      markApplied &&
      groupRows.some((r) => ["yes", "true", "1", "y"].includes((r["applied"] || "").toLowerCase()));

    Object.assign(baseChronicle.reporting, {
      chronicleNumber,
      characterLevel: charLevel,
      startingXp: runningXp,
      xpGained,
      finalXp,
      startingCurrency: runningCurrency,
      currencyGained: Math.round(scenarioGold * 100) / 100,
      earnedIncome: Math.round(earnedIncome * 100) / 100,
      currencySpent: Math.round(currencySpent * 100) / 100,
      finalCurrency: Math.round(finalCurrency * 100) / 100,
      downtimeActivities,
      reputationGained: repGained,
      notes: purchaseNotes.join("\n"),
      date: "",
      applied: isApplied,
      overrides: {
        ...baseChronicle.reporting.overrides,
        chronicleNumber: true,
        characterLevel: true,
        xpGained: true,
        currencyGained: true,
        reputationGained: true
      }
    });

    importedChronicles.push(baseChronicle);
    runningXp = finalXp;
    runningCurrency = finalCurrency;
  }

  await actor.setFlag(MODULE_ID, "chronicles", importedChronicles);
  return importedChronicles;
}

/**
 * Parses PFSTracker's "faction" column (which is typically a JSON string like
 * '{"Radiant Oath":4,"Envoys Alliance":2}', or fallback "EA: 4") and accumulates
 * the reputation delta into `repGained`.
 */
function parsePfsTrackerFaction(rawFaction, factionNameToCode, repGained) {
  const str = String(rawFaction || "").trim();
  if (!str || str === "{}") return;

  const normalizeKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // 1. Handle JSON object format from PFSTracker: {"Radiant Oath":4,"Envoys Alliance":2}
  if (str.startsWith("{")) {
    try {
      const parsed = JSON.parse(str);
      if (parsed && typeof parsed === "object") {
        for (const [rawName, rawAmt] of Object.entries(parsed)) {
          const amt = Number(rawAmt) || 0;
          const code = factionNameToCode[normalizeKey(rawName)] || rawName.trim();
          if (code && amt !== 0) {
            repGained[code] = (repGained[code] || 0) + amt;
          }
        }
        return;
      }
    } catch (err) {
      console.warn(`${MODULE_ID} | Could not parse PFSTracker faction JSON:`, str, err);
    }
  }

  // 2. Fallback for plain delimiter-separated strings ("EA: 4, GA: 2")
  const parts = str
    .split(/[,;|]/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const match = part.match(/^(.+?)\s*[:=]?\s*([+-]?\d+)$/);
    if (match) {
      const namePart = match[1].trim();
      const amt = Number(match[2]) || 0;
      const code = factionNameToCode[normalizeKey(namePart)] || namePart;
      if (code && amt !== 0) {
        repGained[code] = (repGained[code] || 0) + amt;
      }
    } else {
      const code = factionNameToCode[normalizeKey(part)] || part;
      if (code && !(code in repGained)) {
        repGained[code] = 0;
      }
    }
  }
}

/**
 * Splits a PFSTracker "Adventure" string like "#6-01: Intro: Year of Immortal Influence"
 * or "Bounty #12: Somewhere Below" into { adventureId, adventureName, type }.
 */
function parsePfsTrackerAdventure(raw) {
  const isSF2e = game.system.id === "sf2e";
  const sysConfig = isSF2e ? config.sf2e : config.pf2e;

  const trimmed = String(raw || "")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .trim();
  const colonIdx = trimmed.indexOf(":");
  let adventureId = "";
  let adventureName = trimmed || "Imported Adventure";

  if (colonIdx > 0 && colonIdx <= 20) {
    adventureId = trimmed.slice(0, colonIdx).trim();
    adventureName = trimmed.slice(colonIdx + 1).trim() || adventureName;
  }

  if (adventureId.startsWith(sysConfig.societyShort2 + " ")) adventureId = adventureId.substring(sysConfig.societyShort2.length + 1);
  if (adventureName.startsWith(sysConfig.societyName +  " ")) adventureName = adventureName.substring(sysConfig.societyName.length + 1);

  const lower = `${adventureId} ${adventureName}`.toLowerCase();
  let type = "scenario";
  if (lower.includes("bounty") || /^#?b-?\d+/i.test(adventureId)) type = "bounty";
  else if (lower.includes("quest") || /^#?q-?\d+/i.test(adventureId)) type = "quest2";
  else if (lower.includes("one-shot") || lower.includes("oneshot") || /^#?os-?\d+/i.test(adventureId)) type = "oneshot";
  else if (lower.includes("adventure path") || /^ap\b/i.test(adventureId)) type = "ap";

  return { adventureId, adventureName, type };
}

/**
 * Normalizes date strings (YYYY-MM-DD or MM/DD/YYYY) into ISO YYYY-MM-DD format.
 */
function normalizeCsvDate(rawDate) {
  const s = String(rawDate || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    return `${slash[3]}-${slash[1].padStart(2, "0")}-${slash[2].padStart(2, "0")}`;
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? s : parsed.toISOString().split("T")[0];
}

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, commas, and newlines.
 * @param {string} text
 * @returns {string[][]}
 */
function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  const cleaned = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
