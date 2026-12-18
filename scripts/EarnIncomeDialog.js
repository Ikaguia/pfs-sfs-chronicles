/**
 * SocietyEarnIncomeDialog
 * Adapted from PF2e / SF2e's EarnIncomeDialog so the Chronicle Sheet can prefill
 * task level & downtime days and receive a direct callback with the roll outcome
 * and calculated currency without relying on chat message scraping.
 */
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
import { config } from "./Config.js";

export class SocietyEarnIncomeDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {Object} config
   * @param {Actor} config.actor - The PF2e or SF2e Character Actor
   * @param {number} [config.level] - Prefilled task level
   * @param {number} [config.days] - Prefilled downtime days
   * @param {string} [config.skill] - Optional prefilled skill slug
   * @param {Function} [config.onComplete] - Callback invoked with structured result data
   */
  constructor(config = {}) {
    super(config);
    this.#actor = config.actor;
    this.#prefillLevel = config.level;
    this.#prefillDays = config.days;
    this.#prefillSkill = config.skill;
    this.#onComplete = config.onComplete ?? null;
  }

  #actor;
  #prefillLevel;
  #prefillDays;
  #prefillSkill;
  #onComplete;

  static DEFAULT_OPTIONS = {
    id: "pfs-sfs-earn-income",
    tag: "form",
    window: {
      icon: "fa-solid fa-hand-holding-circle-dollar",
      title: "PF2E.Actions.EarnIncome.Title",
      contentClasses: ["standard-form"]
    },
    position: { width: 480 },
    actions: { cancel: SocietyEarnIncomeDialog.#onClickCancel },
    form: {
      closeOnSubmit: true,
      handler: SocietyEarnIncomeDialog.#onSubmit
    }
  };

  static get PARTS() {
    const sysId = game.system.id;
    return {
      prompt: {
        template: `systems/${sysId}/templates/macros/earn-income/prompt.hbs`,
        templates: [`systems/${sysId}/templates/macros/earn-income/result.hbs`],
        root: true
      },
      footer: { template: "templates/generic/form-footer.hbs" }
    };
  }

  static REWARDS_BY_LEVEL = {
    0: { failure: { cp: 1 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ cp: 5 }) },
    1: { failure: { cp: 2 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ sp: 2 }) },
    2: { failure: { cp: 4 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ sp: 3 }) },
    3: { failure: { cp: 8 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ sp: 5 }) },
    4: { failure: { sp: 1 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ sp: 7 }, { sp: 8 }) },
    5: { failure: { sp: 2 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ sp: 9 }, { gp: 1 }) },
    6: { failure: { sp: 3 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 1, sp: 5 }, { gp: 2 }) },
    7: { failure: { sp: 4 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 2 }, { gp: 2, sp: 5 }) },
    8: { failure: { sp: 5 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 2, sp: 5 }, { gp: 3 }) },
    9: { failure: { sp: 6 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 3 }, { gp: 4 }) },
    10: { failure: { sp: 7 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 4 }, { gp: 5 }, { gp: 6 }) },
    11: { failure: { sp: 8 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 5 }, { gp: 6 }, { gp: 8 }) },
    12: { failure: { sp: 9 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 6 }, { gp: 8 }, { gp: 10 }) },
    13: { failure: { gp: 1 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 7 }, { gp: 10 }, { gp: 15 }) },
    14: { failure: { gp: 1, sp: 5 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 8 }, { gp: 15 }, { gp: 20 }) },
    15: { failure: { gp: 2 }, rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 10 }, { gp: 20 }, { gp: 28 }) },
    16: {
      failure: { gp: 2, sp: 5 },
      rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 13 }, { gp: 25 }, { gp: 36 }, { gp: 40 })
    },
    17: {
      failure: { gp: 3 },
      rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 15 }, { gp: 30 }, { gp: 45 }, { gp: 55 })
    },
    18: {
      failure: { gp: 4 },
      rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 20 }, { gp: 45 }, { gp: 70 }, { gp: 90 })
    },
    19: {
      failure: { gp: 6 },
      rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 30 }, { gp: 60 }, { gp: 100 }, { gp: 130 })
    },
    20: {
      failure: { gp: 8 },
      rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 40 }, { gp: 75 }, { gp: 150 }, { gp: 200 })
    },
    21: {
      failure: { cp: 0 },
      rewards: SocietyEarnIncomeDialog.#buildRewards({ gp: 50 }, { gp: 90 }, { gp: 175 }, { gp: 300 })
    }
  };

  static #buildRewards(...rewards) {
    const CoinsCls = game.pf2e?.Coins;
    const toCoins = (raw) => (CoinsCls ? new CoinsCls(raw) : raw);
    const [trained, expert, master, legendary] = rewards;
    return {
      1: toCoins(trained),
      2: toCoins(expert ?? trained),
      3: toCoins(master ?? expert ?? trained),
      4: toCoins(legendary ?? master ?? expert ?? trained)
    };
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const sysId = game.system.id;
    const savedDefaults = game.settings.get(sysId, "earnIncome") || {};
    const skillOptions = Object.values(this.#actor.skills)
      .filter((s) => s.proficient)
      .map((s) => ({ value: s.slug, label: s.label }));

    return Object.assign(context, {
      maxLevel: Math.min(this.#actor.level, 20),
      defaults: {
        skill: this.#prefillSkill ?? savedDefaults.skill ?? skillOptions[0]?.value ?? "",
        level: this.#prefillLevel ?? savedDefaults.level ?? Math.max(0, this.#actor.level - 2),
        days: this.#prefillDays ?? savedDefaults.days ?? 8
      },
      skillOptions,
      buttons: [
        {
          type: "submit",
          icon: "fa-solid fa-dice-d20",
          label: "PF2E.Roll.Roll",
          default: true
        },
        {
          type: "button",
          icon: "fa-solid fa-times",
          label: "Cancel",
          action: "cancel"
        }
      ]
    });
  }

  #calculateResult({ skill, level, days, dc, roll }) {
    if (skill.rank === 0) throw new Error("Unexpected skill rank");
    const CoinsCls = game.pf2e?.Coins;

    const toCoins = (raw = {}) => {
      if (game.system.id === "sf2e") {
        raw.sp = (raw.sp || 0) + Math.ceil((raw.cp || 0) / 10);
        raw.cp = 0;
      }

      if (CoinsCls) return new CoinsCls(raw);
      const cp = (raw.pp || 0) * 1000 + (raw.gp || 0) * 100 + (raw.sp || 0) * 10 + (raw.cp || 0);
      const goldValue = cp / 100;
      const parts = [];
      if (raw.pp) parts.push(`${raw.pp} pp`);
      if (raw.gp) parts.push(`${raw.gp} gp`);
      if (raw.sp) parts.push(`${raw.sp} sp`);
      if (raw.cp || !parts.length) parts.push(`${raw.cp || 0} cp`);
      return {
        ...raw,
        goldValue,
        scale: (mult) => {
          const scaledCp = Math.floor(cp * mult);
          const gp = Math.floor(scaledCp / 100);
          const sp = Math.floor((scaledCp % 100) / 10);
          const remCp = scaledCp % 10;
          return toCoins({ gp, sp, cp: remCp });
        },
        toString: () => parts.join(", ")
      };
    };

    const incomeForLevel = (lvl) => {
      const clamped = Math.clamp(lvl, 0, 21);
      const income = SocietyEarnIncomeDialog.REWARDS_BY_LEVEL[clamped];
      return {
        failure: toCoins(income.failure),
        rewards: Object.fromEntries(
          Object.entries(income.rewards).map(([rank, val]) => [rank, toCoins(val)])
        )
      };
    };

    const experiencedSkill = this.#actor.itemTypes?.feat?.find((f) => f.slug === "experienced-professional");
    const adjustments =
      skill.lore && experiencedSkill
        ? { criticalFailure: { label: experiencedSkill.name, amount: "failure" } }
        : {};

    const degreeOfSuccess =
      roll.degreeOfSuccess ??
      this.#computeDegreeOfSuccess(roll, dc, adjustments);

    // 3 = Critical Success, 2 = Success, 1 = Failure, 0 = Critical Failure
    const rewardPerDay = (() => {
      switch (degreeOfSuccess) {
        case 3:
          return incomeForLevel(level + 1).rewards[skill.rank];
        case 2:
          return incomeForLevel(level).rewards[skill.rank];
        case 1: {
          const baseAmount = incomeForLevel(level).failure;
          return experiencedSkill ? baseAmount.scale(2) : baseAmount;
        }
        default:
          return toCoins();
      }
    })();

    const totalReward = rewardPerDay.scale(days);
    const isSF2e = game.system.id === "sf2e";
    const sysConfig = isSF2e ? config.sf2e : config.pf2e;

    const goldValue = Number(totalReward.goldValue ?? 0);
    const earnedCurrency = Math.round(goldValue * sysConfig.currencyScale * 100) / 100;

    return {
      level,
      days,
      skill: skill.slug,
      proficiency: skill.rank,
      degree: degreeOfSuccess,
      earnedCurrency,
      reward: { perDay: rewardPerDay, total: totalReward },
      roll
    };
  }

  #computeDegreeOfSuccess(roll, dc, adjustments) {
    const total = Number(roll.total) || 0;
    const die = roll.dice?.[0]?.total ?? 10;
    let deg = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
    if (die === 20) deg = Math.min(3, deg + 1);
    else if (die === 1) deg = Math.max(0, deg - 1);
    if (deg === 0 && adjustments.criticalFailure?.amount === "failure") deg = 1;
    return deg;
  }

  async #toMessage(result) {
    const sysId = game.system.id;
    const templatePath = `systems/${sysId}/templates/macros/earn-income/result.hbs`;
    const content = await foundry.applications.handlebars.renderTemplate(templatePath, {
      ...result,
      systemId: sysId
    });
    await ChatMessage.create({
      content,
      speaker: ChatMessage.getSpeaker({ actor: this.#actor })
    });
  }

  static async #onSubmit(event, _form, formData) {
    const submitData = formData.object;
    const level = Number(submitData["level"]) || 0;
    const days = Number(submitData["days"]) || 1;
    const skillSlug = typeof submitData["skill"] === "string" ? submitData["skill"] || null : null;
    if (!skillSlug) {
      ui.notifications.warn("No proficient skill selected for Earn Income.");
      return;
    }

    const skill = this.#actor.skills[skillSlug];
    if (!skill?.proficient) {
      ui.notifications.warn("Selected skill is not proficient.");
      return;
    }

    const sysId = game.system.id;
    await game.settings.set(sysId, "earnIncome", { level, days, skill: skillSlug });

    const dc = game.pf2e?.calculateDC ? game.pf2e.calculateDC(level) : 14 + level + Math.floor(level / 3);
    const label = await foundry.applications.handlebars.renderTemplate(
      `systems/${sysId}/templates/chat/action/header.hbs`,
      {
        glyph: null,
        subtitle: game.i18n.format("PF2E.ActionsCheck.x", { type: skill.label }),
        title: "PF2E.Actions.EarnIncome.Title"
      }
    );

    const roll = await skill.roll({
      event,
      action: "earn-income",
      dc,
      label,
      traits: ["downtime"]
    });
    if (!roll) return;

    const result = this.#calculateResult({ skill, level, days, dc, roll });
    await this.#toMessage(result);

    if (typeof this.#onComplete === "function") {
      await this.#onComplete(result);
    }
  }

  static #onClickCancel() {
    return this.close();
  }
}
