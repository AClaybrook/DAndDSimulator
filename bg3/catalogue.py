""" The build catalogue behind the Builds page: every example build with how it plays (styles, classes), the reference set with its
    one line pitches, and one place that works out a build's numbers under a set of rules.

    numbers() is what the Builds page and the Party page both show, so a build has the same damage on both """
import json
from dataclasses import replace
from functools import cache
from pathlib import Path

from bg3.defence import armour_class, attack_bonus_for
from bg3.leaderboard import all_builds, fingerprint, source_of
from bg3.scenarios import REFERENCE_ATTACK, ROUNDS_PER_FIGHT, best_by_count, ready_enemy
from bg3.score import score

# How a build fights, in the order the filters show them
STYLES = ["Two-handed", "Shadow Blade", "One-handed", "Dual wield", "Smites", "Archer", "Thrown", "Unarmed", "Blaster", "Sorlock", "Druid", "Support",
          "Themed", "Single class"]
ROUTINE_STYLE = {"two_handed": "Two-handed", "polearm": "Two-handed", "one_handed": "One-handed", "dual_wield": "Dual wield", "ranged": "Archer",
                 "dual_hand_crossbows": "Archer", "unarmed": "Unarmed", "thrown": "Thrown", "cantrip": "Blaster", "shadow_blade": "Shadow Blade",
                 "shadow_blade_shield": "Shadow Blade"}
# Class presets have no routine of their own
PRESET_STYLE = {"fighter_gwm": "Two-handed", "fighter_battle_master": "Two-handed", "fighter_two_weapon": "Dual wield", "fighter_archer": "Archer",
                "barbarian_berserker": "Two-handed", "paladin_smite": "Two-handed", "paladin_crit_fish": "Two-handed", "rogue_dual_wield": "Dual wield",
                "rogue_assassin": "Dual wield", "rogue_thief": "Dual wield", "ranger_gloom_stalker": "Archer", "ranger_archer": "Archer",
                "monk_open_hand": "Unarmed", "warlock_eb": "Blaster", "warlock_hexblade": "Two-handed", "sorlock": "Blaster", "fighter_rogue": "Dual wield",
                "sorcadin": "Two-handed", "hexadin": "One-handed", "sorcerer_fire_bolt": "Blaster", "wizard_fireball": "Blaster"}
SUPPORT = {"Life Domain", "Circle of the Land", "Transmutation School"}
SAVED = "Saved party"

@cache
def reference():
    """ {build name: {"tagline", "themed"}} for the reference set """
    return json.loads((Path(__file__).parent / "data" / "reference_builds.json").read_text(encoding="utf-8"))["builds"]

def classes(build):
    """ {class: levels} at the end """
    if build.character:
        out = {}
        for cls, _, n in build.character["classes"]:
            out[cls] = out.get(cls, 0) + int(n)
        return out
    multi = {"sorlock": {"warlock": 2, "sorcerer": 10}, "fighter_rogue": {"fighter": 2, "rogue": 10}, "sorcadin": {"paladin": 6, "sorcerer": 6},
             "hexadin": {"warlock": 1, "paladin": 11}}
    return multi.get(build.preset, {build.preset.split("_")[0]: 12})

def styles(build, name=""):
    """ How the build plays, from STYLES """
    levels = classes(build)
    found = {ROUTINE_STYLE.get(build.character["routine"]) if build.character else PRESET_STYLE.get(build.preset)}
    if levels.get("paladin", 0) >= 2:
        found.add("Smites")
    if {"warlock", "sorcerer"} <= set(levels):
        found.add("Sorlock")
    if levels.get("druid", 0) >= 2:
        found.add("Druid")
    subclasses = {sub for _, sub, _ in build.character["classes"]} if build.character else set()
    if subclasses & SUPPORT or "RadOrb" in name:
        found.add("Support")
    if reference().get(name, {}).get("themed"):
        found.add("Themed")
    if len(levels) == 1:
        found.add("Single class")
    return [s for s in STYLES if s in found]

@cache
def catalogue_builds():
    """ {name: (source, build)}: every example build, and the builds written out in full for the saved parties """
    from bg3.parties import saved_parties # pylint: disable=import-outside-toplevel
    builds = {name: (source_of(name), b) for name, b in all_builds().items()}
    for party in saved_parties():
        for b in party["builds"]:
            builds.setdefault(b.name, (SAVED, b))
    return builds

_NUMBERS = {}

def numbers(build, act, enemy=None, rounds=ROUNDS_PER_FIGHT, attack_bonus=None, ready=False):
    """ The build's numbers at an act under its own scenario and Honour Mode setting: {"damage": against 1 to 4 enemies, "area": {enemies:
        the area spell used instead}, "ac", "score" (bg3.score.Score)}. enemy None: the act's typical enemy. The
        build's own every-fight synergies count (scenarios.ready_enemy), unless the enemy already has a whole party's (ready). Remembered by fingerprint, so
        an edit to one character only works that one out again """
    act = str(act)
    key = (fingerprint(build), build.scenario, build.honour, act, rounds, attack_bonus, ready, repr(enemy))
    if key not in _NUMBERS:
        if len(_NUMBERS) > 20000:
            _NUMBERS.clear()
        foe = enemy if ready else ready_enemy(build, act, enemy)
        bonus = attack_bonus if attack_bonus is not None else attack_bonus_for(enemy) if enemy else REFERENCE_ATTACK[act]
        by_count, area = best_by_count(build, build.scenario, act, foe, rounds)
        _NUMBERS[key] = {"damage": [round(v, 2) for v in by_count.values()], "area": area, "ac": armour_class(build, act)[0],
                         "score": score(replace(build, scenario="planned"), act, foe, rounds, bonus)}
    return _NUMBERS[key]
