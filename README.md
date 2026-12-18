![Foundry v14](https://img.shields.io/badge/Foundry-v14-informational)
![Systems: PF2e & SF2e](https://img.shields.io/badge/Systems-PF2e%20%7C%20SF2e-darkred)

<!--- Downloads @ Latest Badge -->
![Latest Release Download Count](https://img.shields.io/github/downloads/Ikaguia/pfs-sfs-chronicles/latest/module.zip) 

<!--- Forge Bazaar Install % Badge -->
<!--- replace <your-module-name> with the `name` in your manifest -->
![Forge Installs](https://img.shields.io/badge/dynamic/json?label=Forge%20Installs&query=package.installs&suffix=%25&url=https%3A%2F%2Fforge-vtt.com%2Fapi%2Fbazaar%2Fpackage%2Fpfs-sfs-chronicles&colorB=4aa94a) 

# FoundryVTT Module

# Society Chronicle Sheet Tracker ([`pfs-sfs-chronicles`](https://foundryvtt.com/packages/pfs-sfs-chronicles))

A Foundry VTT module for **Pathfinder Second Edition (`pf2e`)** and **Starfinder Second Edition (`sf2e`)** that integrates Organized Play Chronicle Sheets directly into the character sheet's **Society** tab. Track scenarios, quests, bounties, one-shots, and Adventure Paths with authentic Paizo-styled sheet views, automatic reward calculations, downtime & Earn Income logging, milestone boon notifications, and **pfstracker.net** CSV imports.

---

## Features

### 1. Integrated Character Sheet Section
* Seamlessly injects a **Chronicle Sheets** list directly into the **Society (`pfs`)** tab of PF2e and SF2e character sheets.
* **Chronicle to Chat:** Click any chronicle's `#` badge to post a native-styled chat card displaying rewards, resolved summary checkboxes, unlocked boons/items/keepsakes, and event details.
* **Drag-and-Drop Support:** Drag pre-built Adventure Templates from the World Journal or the **Society Adventure Chronicles** compendium directly onto a character's Society tab to create a new chronicle prefilled with that adventure's data.
<img width="759" height="760" alt="image" src="https://github.com/user-attachments/assets/c4fafdaa-5efa-4d3a-884f-5f7480d37042" />

### 2. Dual-Mode Chronicle Viewer & Editor
* **Official Sheet View:** Displays a Paizo-inspired Chronicle Sheet layout featuring the Adventure Summary (with clickable inline checkboxes), Boons, Unlocked Items & Keepsakes, Lined Session Notes, Level Payout Table, XP & Gold/Credits math sidebars, and the GM Sign-Off footer.
* **Edit Mode (Session Reporting & Adventure Template):**
  * **Session Reporting Tab:** Manages Slow Track toggling, Chronicle #, Character Snapshot, XP & Gold/Credits math, Faction Reputation gains, Infamy, Session Notes, and Event/GM metadata. <img width="828" height="932" alt="image" src="https://github.com/user-attachments/assets/775b09da-4f85-4828-9f43-6d00d932b4d9" />

  * **Smart Auto-Calculation & Overrides:** Automatically calculates XP, subtier currency payouts, downtime days, and faction reputation based on adventure type and character level. Any field can be manually overridden and reset back to its auto-calculated value with one click.
  * **Adventure Template Tab:** Configures fixed scenario details, inline summary checkboxes (`{{check:id}}`), level payout tables, downtime days, and drag-and-drop Compendium Boons, Items, and Keepsakes. <img width="826" height="928" alt="image" src="https://github.com/user-attachments/assets/0a38b380-9a43-4d0a-8b40-b87d389844a0" />


### 3. Downtime Tracking & Built-In Earn Income Roller
* Tracks total available Downtime Days (automatically halved on Slow Track) and remaining **Downtime Saved**.
* **Register Downtime:** Log custom downtime activities with notes and days spent.
* **Earn Income Integration:** Launches a dedicated Earn Income roll dialog prefilled with the character's default task level (`Character Level - 2`, or `Character Level` if the character owns the *Storied Talent* boon) and remaining downtime days (in batches of up to 8 days). Automatically logs the roll outcome, skill, proficiency rank, and earned Gold/Credits into the chronicle's math. <img width="809" height="805" alt="image" src="https://github.com/user-attachments/assets/eeb0b158-e44e-4508-b062-3a84e13a84c8" />


### 4. One-Click Apply / Revert & Milestone Popups
* **Apply / Revert Rewards:** Apply a chronicle's XP, net Gold/Credits (including Earned Income or purchases), Faction Reputation, and Compendium Boons directly to the character sheet—or revert them with out-of-order protection warnings.
* **Automatic Level Progression:** Updates character level automatically when crossing a 12-XP threshold. <img width="410" height="335" alt="image" src="https://github.com/user-attachments/assets/3aed109e-76a3-4aff-b836-0cdac3fb9a4b" />

* **Society Milestone & Boon Unlock Popups:** Detects when a character crosses a Faction Reputation threshold (**Liked** at 20, **Admired** at 60, **Revered** at 120) or completes their **2nd adventure chronicle** (unlocking the free **Wayfinder** boon), separating free boons from AcP-cost boons and offering a one-click **Apply All Free Boons** button. <img width="558" height="369" alt="image" src="https://github.com/user-attachments/assets/86437a9e-c3b9-4019-b4be-184bac2ef244" />


### 5. PFSTracker.net CSV Importer
* Characters with no recorded chronicles can click **Import PFSTracker CSV** to import their full chronicle history exported from [pfstracker.net](https://pfstracker.net/).
* Automatically sorts and groups entries by Chronicle #, merges *Earn Income* and *Buy* rows into their parent chronicles, maps faction reputation JSON entries, links matching Compendium Adventure Templates when available, and chains XP and wealth totals.


### 6. GM Adventure Template Builder
* GMs can click **Create Society Adventure Template** in the Journal Directory sidebar (or export from any existing Chronicle Sheet) to author reusable Adventure Templates and save them to the World or export them directly into the **Society Adventure Chronicles** compendium pack. <img width="1047" height="880" alt="image" src="https://github.com/user-attachments/assets/358e48b7-4f18-4c43-afb1-8c9d29104a20" />


### 7. Safe to plug in and out
* Characters with chronicles applied can be exported and used in servers without this module. As all of the data is saved in character flags, no data is lost, when the module is not enabled, the chronicles are simply not shown.


### 8. Society Summary
* Quickly summarize all your characters, with a list of completed scenarios (and repeats), as well as your total exp gained. <img width="668" height="750" alt="image" src="https://github.com/user-attachments/assets/51c48421-e8ce-4115-a2d9-e586ddcec3e0" />


### 9. Sync to Campaign Notes
* Optionally save to your campaign notes all your unlocked items and completed scenarios (these are hidden for convenience while the module is enabled), so you can quickly reference in other servers. <img width="547" height="535" alt="image" src="https://github.com/user-attachments/assets/be7aeb02-cab6-4d5d-b43c-3abac6c73765" />


---

## Compatibility & Installation

* **Foundry VTT:** Version 14+
* **Supported Game Systems:**
  * `pf2e` (Pathfinder Second Edition `8.7.0+`)
  * `sf2e` (Starfinder Second Edition `1.7.0+`) - needs testing

### Manual Installation
1. In Foundry VTT, navigate to the **Add-on Modules** tab and click **Install Module**.
2. Paste `https://github.com/Ikaguia/pfs-sfs-chronicles/releases/latest/download/module.json` into the **Manifest URL** field and click **Install**.
3. Enable **Society Chronicle Sheet Tracker** inside your world's **Manage Modules** settings.

---

## Quick Start Guide

1. **Create or Import a Chronicle:**
   * Open a character sheet and go to the **Society** tab.
   * Click **+ Create Chronicle** to start a blank sheet, **Browse** to drag an Adventure Template from the compendium, or **Import PFSTracker CSV** to import an existing character history.
2. **Fill Out Session Details:**
   * Switch to **Edit Chronicle** to enter event info, check off summary conditions, log Downtime / Earn Income rolls, or record purchases.
3. **Apply to Character Sheet:**
   * Click the **Apply** (`✓✓`) icon on the chronicle row in the Society tab to add the XP, Gold/Credits, Reputation, and Boons to your character and receive any unlocked milestone boon prompts.

---

## AI Disclosure

This module was made with help from generative AI (namely Gemini). I am a software developer, but I personally dislike dealing with UIs, which was most of what it did.

## Changelog


### [0.1.0]

- Initial Release.

### [0.1.1]

- Added many PFS2 chronicles to the compendium.
- Clicking on a checkbox tag will copy it to the clipboard.
- Added autorecognize button to adventure summary, to automatically replace checkbox symbols for the tags, and populate the labels.

### [0.1.2]

- Added "Browse" buttons to open the appropriate compendiums.
- Slight UI Restructuring.
- Checkboxes on JournalEntry preview will use checkbox symbols instead of the tags.
- SFS2 minimum version fixed.
- Removed all mentions of Factions on SFS2, as well as the Wayfinder / Faction boon notifications.

### [0.1.3]

- Added many chronicles to the compendium.
- When importing SF2e characters, the importer should no longer try to use PF2e chronicles, and vice versa.
- Added PFS2E Printables support.
- Added "Sync Chronicles to Campaign Notes" button. While the module is enabled, only the chronicle items will be displayed, while it's disabled, the list of adventures will also be displayed. Also added a checkbox to do this automatically when applying a chronicle.
- Replaced Em-Dashes and similar characters in chronicles with regular hyphens, also applies to the importer.
- Added "Reload fixed adventure data from compendium" button.
- Changed "Export to Compendium" to "Update Compendium" when the chronicle already exists in the compendium.
- Added "Society Summary", to gather information from all characters with the same OPID.
- Earn income fixes (includes fix for low lvl sf2e earn income).
