export function objectMap(object, mapFn) {
  return Object.fromEntries(Object.keys(object).map(function(key) {
    return [key, mapFn(object[key])];
  }, {}));
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Opens the appropriate Compendium pack (or Compendium Browser tab) for Boons, Items, or Keepsakes.
 * @param {"boons"|"items"|"keepsakes"} targetType
 * @param CharacterPF2E actor
 */
export async function openTargetCompendium(targetType, actor) {
  const tab = game.pf2e.compendiumBrowser.tabs[targetType === "boons" ? "feat" : "equipment"];
  const filters = targetType === "boons" ? { categories: ["pfsboon"] } : {};
  const maxLevel = actor?.level;

  const filter = await tab.getFilterData();
  filter.traits.conjunction = filters?.conjunction ?? "or";

  // Assign levels
  if (typeof maxLevel === "number") {
    const level = filter.level;
    level.to = Math.min(maxLevel, level.max);
    level.isExpanded = level.to !== level.max;
  }

  // Assign categories
  const category = filter.checkboxes.category;
  for (const value of filters.categories ?? []) {
    category.isExpanded = true;
    category.options[value].selected = true;
    category.selected.push(value);
  }

  // Assign traits
  const traits = filter.traits;
  const filterTraits = [
    (filters?.traits ?? []).map((trait) => ({ trait, not: false })),
    (filters?.omitTraits ?? []).map((trait) => ({ trait, not: true })),
  ].flat();
  for (const { trait, not } of filterTraits) {
    const data = traits.options.find((t) => t.value === trait);
    if (data) {
      traits.selected.push({ ...fu.deepClone(data), not });
    }
  }

  return tab.open({ filter });
}

/**
 * Finds a matching Adventure Template JournalEntry in World Journals or the
 * `pfs-sfs-chronicles.adventure-chronicles` compendium, respecting the active
 * system folder (Pathfinder vs Starfinder) and normalizing Unicode dashes to `-`.
 *
 * @param {Object} fixed - The chronicle's `fixed` data object
 * @returns {Promise<JournalEntry|null>}
 */
export async function findMatchingCompendiumTemplate(fixed) {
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
