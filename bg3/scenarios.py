""" How the numbers are taken: the typical enemy of each act, and scenarios that give every build the same outside help. The Builds page, the
    Party page and the leaderboard all go through best_by_count, so the same build under the same rules has one number everywhere.

    A build carries its rules with it (Bg3Build.scenario and Bg3Build.honour) and compile_build applies them, so gear advice, the gear
    solver, variants and the party fight follow them too. What a scenario changes about the enemy is scenario_enemy """
from copy import deepcopy
from dataclasses import replace

from bg3.build import ACT_KEYS, compile_build
from bg3.character import Bg3Character, class_levels, subclass_of
from bg3.checkpoints import act_level
from computations.analytic import expected_damage_by_enemies
from computations.models import Enemy

ROUNDS_PER_FIGHT = 3
ENEMY_COUNTS = (1, 2, 3, 4)
# Typical enemies by act checkpoint: AC, saving throws and attack bonus of the DMG's CR 3, 6 and 10 to 12 monsters
REFERENCE_ENEMIES = {
    "1": dict(name="Act 1 reference (AC 14)", armor_class=14, hit_points=60, strength_save=2, dexterity_save=2, constitution_save=3,
              intelligence_save=0, wisdom_save=1, charisma_save=0),
    "2": dict(name="Act 2 reference (AC 16)", armor_class=16, hit_points=110, strength_save=3, dexterity_save=3, constitution_save=5,
              intelligence_save=1, wisdom_save=3, charisma_save=1),
    "3": dict(name="Act 3 reference (AC 18)", armor_class=18, hit_points=200, strength_save=5, dexterity_save=4, constitution_save=7,
              intelligence_save=3, wisdom_save=5, charisma_save=3),
}
REFERENCE_ATTACK = {"1": 5, "2": 6, "3": 7}
SCENARIOS = {
    "plain": "No buffs",
    "advantage": "Always advantage",
    "bless": "Bless",
    "bless_advantage": "Bless + advantage",
    "reliable": "Typical party",
    "nova": "Opening round, all out",
    "best": "Everything lined up",
    "planned": "Own buffs only",
}
SCENARIO_NOTES = {
    "plain": "No outside help. Self cast Hex and Divine Favour stay, Reckless Attack still gives Barbarians advantage",
    "advantage": "Everyone attacks with advantage",
    "bless": "Everyone is Blessed",
    "bless_advantage": "Everyone is Blessed and attacks with advantage",
    "reliable": "Bless, the build's own planned buffs, and advantage only when it has a dependable source of its own",
    "nova": "Round 1, everything: Bless, Haste, Phalar Aluve's Sing, advantage, the target held (melee hits crit), every limited resource spent",
    "best": "A whole fight with everything: the build's own buffs plus Bless, Haste, Rapture and the Drakethroat Glaive's elemental weapon, "
            "the better of its own elixir and Bloodlust (whose extra action needs a kill, so only against 2+ enemies), advantage, the target held with every attack "
            "made from within 3 m (so every hit crits, bows and spells too), and Perilous Stakes making it vulnerable to all damage (the "
            "Resonance Stone and Bhaalist Armour add nothing on top). In Honour Mode Perilous Stakes only targets allies, so only psychic and "
            "piercing damage are doubled. Bleeding's 2 a turn isn't counted",
    "planned": "The build exactly as written: its buffs and toggles",
}
SELF_BUFFS = {"hex", "divine_favour"} # Cast by the character on itself, kept in every scenario
NOVA_BUFFS = ["bless", "haste", "phalar_sing"]
BEST_BUFFS = ["bless", "haste", "rapture", "drakethroat"]
ALL_DAMAGE_TYPES = ["slashing", "piercing", "bludgeoning", "acid", "cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder"]
MELEE = ("weapon (melee)", "unarmed")

def reference_enemy(act):
    return Enemy(**REFERENCE_ENEMIES[str(act)])

def reliable_advantage(build, act):
    """ Why a build can count on advantage every fight at an act, or '' """
    from bg3.synergy import casts_darkness, sees_in_darkness # pylint: disable=import-outside-toplevel
    if build.advantage or (build.character or {}).get("toggles", {}).get("advantage"):
        return "planned (advantage toggle)"
    level = act_level(act, build.levels)
    if build.character:
        character = Bg3Character.from_dict(build.character)
        levels = class_levels(character, level)
        subs = {cls: subclass_of(character, cls, n) for cls, n in levels.items()}
        routine = character.routine
    else:
        levels, subs, routine = {build.preset.split("_")[0]: level}, {}, ""
        if build.preset == "ranger_gloom_stalker":
            subs = {"ranger": "Gloom Stalker"}
        if build.preset == "monk_open_hand":
            subs = {"monk": "Way of the Open Hand"}
    if routine in ("shadow_blade", "shadow_blade_shield"):
        return "Shadow Blade in dim light or darkness"
    if levels.get("barbarian", 0) >= 2:
        return "Reckless Attack"
    if levels.get("rogue", 0) >= 2:
        return "hiding (Cunning Action), surprise rounds"
    if subs.get("fighter") == "Battle Master":
        return "Trip Attack"
    if subs.get("monk") == "Way of the Open Hand" and levels.get("monk", 0) >= 3:
        return "Topple (Flurry of Blows)"
    if casts_darkness(build, act) and sees_in_darkness(build, act):
        return "Darkness with Devil's Sight"
    if subs.get("ranger") == "Gloom Stalker":
        return "Umbral Sight in darkness"
    return ""

def scenario_build(build, scenario, act="1"):
    """ (build under the scenario, rounds the limited resources are spread over, whether the target is held) """
    if scenario == "planned":
        return (build if build.scenario == "planned" else replace(build, scenario="planned")), ROUNDS_PER_FIGHT, False
    out = deepcopy(build)
    out.scenario = "planned" # Applied: compile_build takes the result as it is
    own = {a: list(out.buffs.get(a, [])) for a in ACT_KEYS}
    if scenario == "reliable":
        buffs, advantage = (lambda a: list(dict.fromkeys(own[a] + ["bless"]))), bool(reliable_advantage(build, act))
    elif scenario == "nova":
        buffs, advantage = (lambda a: list(dict.fromkeys(own[a] + NOVA_BUFFS))), True
    elif scenario == "best":
        buffs, advantage = (lambda a: list(dict.fromkeys(own[a] + BEST_BUFFS))), True
    else:
        extra = ["bless"] if scenario.startswith("bless") else []
        buffs, advantage = (lambda a: [b for b in own[a] if b in SELF_BUFFS] + extra), "advantage" in scenario
    out.buffs = {a: buffs(a) for a in ACT_KEYS}
    if out.character:
        out.character = {**out.character, "toggles": {**out.character.get("toggles", {}), "advantage": advantage}}
    out.advantage = advantage
    return out, rounds_for(scenario), is_held(scenario)

def rounds_for(scenario, rounds=ROUNDS_PER_FIGHT):
    """ Rounds the limited resources are spread over: a nova spends them all in round 1 """
    return 1 if scenario == "nova" else rounds

def is_held(scenario):
    """ Paralysed (Hold Person): attacks have advantage, melee hits within 3 m crit, Strength and Dexterity saves fail """
    return scenario in ("nova", "best")

def scenario_enemy(enemy, scenario, honour=False):
    """ The enemy as a scenario leaves it. Best case makes it vulnerable to everything (Perilous Stakes) and Steeped in Bliss (the Resonance
        Stone's disadvantage on mental saves). In Honour Mode Perilous Stakes only targets allies, so the vulnerabilities left are the
        Resonance Stone's (psychic) and Bhaalist Armour's (piercing) """
    if not is_held(scenario):
        return enemy
    enemy = deepcopy(enemy)
    enemy.strength_save = enemy.dexterity_save = -100
    if scenario == "best":
        found = ["psychic", "piercing"] if honour else ALL_DAMAGE_TYPES
        enemy.vulnerabilities = list(dict.fromkeys([*(enemy.vulnerabilities or []), *found]))
        enemy.save_disadvantage = list(dict.fromkeys([*(enemy.save_disadvantage or []), "intelligence", "wisdom", "charisma"]))
    return enemy

def ready_enemy(build, act, enemy=None):
    """ An enemy (None: the act's typical one) as the build leaves it on its own every fight: a Resonance Stone it carries doubles psychic
        damage, its Reverberation lowers saves (bg3.synergy) """
    from bg3.synergy import party_enemy # pylint: disable=import-outside-toplevel
    return party_enemy([build], act, enemy or reference_enemy(act))[0]

def scenario_character(build, act, items=None):
    """ compile_build for a build that carries a scenario """
    changed, _, held = scenario_build(build, build.scenario, act)
    character = compile_build(changed, act, items)
    if held:
        character = deepcopy(character)
        for attack in character.attacks:
            if not attack.saving_throw:
                attack.advantage = True
                attack.hits_crit = attack.hits_crit or attack.type in MELEE or build.scenario == "best" # Best case: everything from within 3 m
    return character

def damage_by_count(build, scenario, act, counts=ENEMY_COUNTS, enemy=None, rounds=ROUNDS_PER_FIGHT):
    """ {enemies: expected damage per round} for a scenario at an act, against the act's typical enemy as the build leaves it (ready_enemy) or another one. Best case takes the
        better of the build's own elixir and Bloodlust for each number of enemies (Bloodlust's extra action only comes against a group) """
    build = replace(build, scenario=scenario)
    if scenario == "best" and "elixir:elixir_of_bloodlust" not in build.buffs.get(str(act), []):
        own = _damage_by_count(build, act, counts, enemy, rounds)
        lust = deepcopy(build)
        lust.buffs = {a: [b for b in lust.buffs.get(a, []) if not b.startswith("elixir:")] + ["elixir:elixir_of_bloodlust"] for a in ACT_KEYS}
        other = _damage_by_count(lust, act, counts, enemy, rounds)
        return {n: max(own[n], other[n]) for n in counts}
    return _damage_by_count(build, act, counts, enemy, rounds)

def _damage_by_count(build, act, counts, enemy, rounds):
    character = compile_build(build, act)
    enemy = scenario_enemy(enemy or ready_enemy(build, act), build.scenario, build.honour)
    return expected_damage_by_enemies(character, enemy, rounds_for(build.scenario, rounds), counts)

# Area spells each class can cast in the builder (BG3 spell lists, subclass expanded lists)
AREA_SPELLS = {"wizard": ["Burning Hands", "Thunderwave", "Shatter", "Fireball", "Lightning Bolt", "Cone of Cold", "Chain Lightning"],
               "sorcerer": ["Burning Hands", "Thunderwave", "Shatter", "Fireball", "Lightning Bolt", "Cone of Cold", "Chain Lightning"],
               "bard": ["Thunderwave", "Shatter"], "druid": ["Thunderwave"], "warlock": ["Shatter"],
               ("warlock", "The Fiend"): ["Burning Hands", "Fireball"], ("cleric", "Light Domain"): ["Burning Hands", "Fireball"],
               ("cleric", "Tempest Domain"): ["Thunderwave", "Shatter"]}

def area_options(build):
    """ [(label, build)] ways a build can hit more enemies than its planned routine: an area spell for casters, Spirit Guardians for
        clerics (an aura on top of any routine), Horde Breaker for Hunters. Martial cleaves (Cleave, Whirlwind) aren't modelled yet """
    from game_data import spells # pylint: disable=import-outside-toplevel
    character = build.character
    if not character:
        return []
    classes = [(cls, sub) for cls, sub, _ in character["classes"]]
    levels = {cls: int(n) for cls, _, n in character["classes"]}
    def learns(cls, spell):
        # A class learns spells of a level its own levels reach (level 3 spells at class level 5), multiclass slots don't teach spells
        return levels.get(cls, 0) >= 2 * spells()[spell]["level"] - 1
    options = []
    def changed(**fields):
        out = deepcopy(build)
        out.character = {**out.character, **fields}
        return out
    if learns("cleric", "Spirit Guardians") and character.get("spell") != "Spirit Guardians":
        options.append(("Spirit Guardians", changed(spell="Spirit Guardians")))
    if character["routine"] == "cantrip":
        found = []
        for cls, sub in classes:
            found += [sp for sp in AREA_SPELLS.get(cls, []) + AREA_SPELLS.get((cls, sub), []) if learns(cls, sp)]
        options += [(spell, changed(spell=spell)) for spell in dict.fromkeys(found) if spell != character.get("spell")]
    if any(sub == "Hunter" for _, sub in classes) and not character.get("toggles", {}).get("horde_breaker"):
        options.append(("Horde Breaker", changed(toggles={**character.get("toggles", {}), "horde_breaker": True})))
    return options

def best_by_count(build, scenario, act, enemy=None, rounds=ROUNDS_PER_FIGHT):
    """ ({enemies: damage}, {enemies: what it used}): against 2+ enemies the best of the build as planned and its area options """
    best = damage_by_count(build, scenario, act, ENEMY_COUNTS, enemy, rounds)
    choice = {}
    for label, option in area_options(build):
        try:
            values = damage_by_count(option, scenario, act, ENEMY_COUNTS[1:], enemy, rounds)
        except Exception: # pylint: disable=broad-exception-caught
            continue
        for n, value in values.items():
            if value > best[n] + 0.05:
                best[n], choice[n] = value, label
    return best, choice

