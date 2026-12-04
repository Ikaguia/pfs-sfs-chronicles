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
