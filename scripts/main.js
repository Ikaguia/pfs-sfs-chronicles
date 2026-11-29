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
  const netCurrencyDelta =
    (Number(reporting.currencyGained) || 0) +
    (Number(reporting.earnedIncome) || 0) -
    (Number(reporting.currencySpent) || 0);
  const repEntries = Object.entries(reporting.reputationGained || {});
  const boonUuids = fixed.boons?.compendiumUuids || [];

  const repSummary = repEntries.length
    ? repEntries
        .map(([fac, amt]) => `${sysConfig.factions?.[fac] || fac} ${Number(amt) >= 0 ? `+${amt}` : amt}`)
        .join(", ")
    : "None";

  if (!isApplied) {
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: `Apply Chronicle #${currentNum}` },
      content: `
        <p>Apply rewards from <strong>#${currentNum} - ${Handlebars.escapeExpression(fixed.adventureName)}</strong> to <strong>${Handlebars.escapeExpression(actor.name)}</strong>?</p>
        <ul>
          <li><strong>XP:</strong> +${xpDelta} XP</li>
          <li><strong>Net ${sysConfig.currencyShort}:</strong> ${netCurrencyDelta >= 0 ? `+${netCurrencyDelta}` : netCurrencyDelta} ${sysConfig.currencyShort}</li>
          <li><strong>Reputation:</strong> ${repSummary}</li>
          <li><strong>Compendium Boons:</strong> ${boonUuids.length}</li>
        </ul>
      `,
      rejectClose: false
    });
    if (!confirmed) return;

    await applyChronicleRewardsToActor(actor, chronicle, 1);
    chronicle.reporting.applied = true;
    await actor.setFlag(MODULE_ID, "chronicles", chronicles);
    ui.notifications.info(`Applied Chronicle #${currentNum}: ${fixed.adventureName}`);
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
          <li><strong>Reputation:</strong> ${repEntries.length ? repEntries.map(([fac, amt]) => `${sysConfig.factions?.[fac] || fac} ${-Number(amt) >= 0 ? `+${-Number(amt)}` : -Number(amt)}`).join(", ") : "None"}</li>
          <li><strong>Compendium Boons Removed:</strong> ${(reporting.appliedItems || []).length}</li>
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
 * Applies (+1) or reverts (-1) XP, Currency, Reputation, and Compendium Boons on an Actor.
 */
async function applyChronicleRewardsToActor(actor, chronicle, direction) {
  const isSF2e = game.system.id === "sf2e";
  const { fixed, reporting } = chronicle;
  const updates = {};

  // 1. XP
  const xpDelta = (Number(reporting.xpGained) || 0) * direction;
  if (xpDelta !== 0) {
    if (actor.system?.details?.xp?.value !== undefined) {
      updates["system.details.xp.value"] = Math.max(0, (Number(actor.system.details.xp.value) || 0) + xpDelta);
    } else if (actor.system?.pfs?.xp !== undefined) {
      updates["system.pfs.xp"] = Math.max(0, (Number(actor.system.pfs.xp) || 0) + xpDelta);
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
  const netCurrency =
    ((Number(reporting.currencyGained) || 0) +
      (Number(reporting.earnedIncome) || 0) -
      (Number(reporting.currencySpent) || 0)) *
    direction;

  if (netCurrency !== 0) {
    if (isSF2e && actor.system?.currency?.credits !== undefined) {
      updates["system.currency.credits"] = Math.max(0, (Number(actor.system.currency.credits) || 0) + netCurrency);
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
