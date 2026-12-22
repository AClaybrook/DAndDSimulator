""" A damage leaderboard of every example build (presets, imported doc builds, Reddit approximations) and gear variants of each, at each act
    checkpoint, under the same conditions for everyone. Runs are saved in the local database (bg3.db).

    python -m bg3.leaderboard    -> a run in local_data/bg3.sqlite and docs/leaderboard.md
                                    (about a minute on 4 cores: the gear variants try every item)

    Fair by construction:
      - one reference enemy per act (AC and saves typical for the act, no resistances), 3 round fights, 1 to 4 enemies in reach
      - scenarios give everyone the same outside help: none, advantage, Bless, Bless and advantage. A build's own buffs are removed except
        spells it casts on itself (SELF_BUFFS). "Reliable" is what a party can count on every fight: Bless, the build's own planned buffs, and
        advantage only for builds with a dependable source (hiding, Shadow Blade in dim light, Reckless Attack, Trip Attack...).
        "Max nova" is the best case first round: Bless, Haste, Phalar Aluve's Sing, advantage, the target held (melee hits crit) and every
        limited resource spent in that round. "As planned" keeps the build exactly as written
      - gear: as planned, or the variants bg3.optimize finds (max damage, max AC, best overall score)
    A build's fingerprint is a hash of its spec (classes, feats, gear, buffs, toggles; not its name), so a changed build shows up as
    changed, and the same fingerprint with different numbers means the damage model changed """
import hashlib
import json
import sys
from dataclasses import replace
from pathlib import Path

from bg3.build import ACT_KEYS, equipment_at
from bg3.character import Bg3Character
from bg3.checkpoints import act_level
from bg3.defence import armour_class
from bg3.items import catalog
from bg3.optimize import VARIANTS, ac_objective, variant
from bg3.scenarios import (ENEMY_COUNTS, REFERENCE_ATTACK, REFERENCE_ENEMIES, ROUNDS_PER_FIGHT, SCENARIO_NOTES, SCENARIOS, best_by_count,
                           damage_by_count, reference_enemy, reliable_advantage)
from bg3.score import score

DOC = Path(__file__).parent.parent / "docs" / "leaderboard.md"

def view(scenario, enemies=1):
    """ The key of a damage column: a scenario against a number of enemies """
    return f"{scenario}@{enemies}"

def spec(build):
    """ What makes the build itself: everything but its name and its variants """
    data = build.to_dict()
    for k in ("name", "variants", "player", "claims", "honour", "scenario"): # Who plays it, and the rules the numbers are taken under
        data.pop(k, None)
    if not data.get("assumptions"): # Only when changed, so builds saved before the field existed keep their fingerprint
        data.pop("assumptions", None)
    if data.get("character"):
        data["character"] = {k: v for k, v in data["character"].items() if k != "name"}
    return data

def fingerprint(build):
    return hashlib.sha1(json.dumps(spec(build), sort_keys=True).encode()).hexdigest()[:8]

def damage(build, scenario, act, enemies=1):
    return damage_by_count(build, scenario, act, (enemies,))[enemies]

def describe(build):
    """ A one line spec: classes, feats, routine and the gear at each act """
    items = catalog()
    parts = []
    if build.character:
        character = Bg3Character.from_dict(build.character)
        parts.append(" / ".join(f"{cls.title()} {n}" + (f" ({sub})" if sub else "") for cls, sub, n in character.classes))
        parts.append(f"{character.race}; routine {character.routine}" + (f", {character.cantrip}" if character.routine == "cantrip" else "") +
                     (f", spell {character.spell}" if character.spell else ""))
        feats = [f for f in character.feats if "+" not in f]
        if feats or character.fighting_styles:
            parts.append("feats " + ", ".join([*feats, *character.fighting_styles]))
    else:
        parts.append(f"class preset {build.preset}")
    for act in ACT_KEYS:
        gear = [items[k].name for k in equipment_at(build, act).values() if k in items]
        if gear:
            parts.append(f"Act {act}: {', '.join(gear)}")
    return ". ".join(parts)

def gear_changes(build, planned):
    """ 'Act 1: Item, Item; Act 3: ...' for the items a variant wears that the planned build doesn't """
    items, parts = catalog(), []
    for act in ACT_KEYS:
        mine, theirs = equipment_at(build, act), equipment_at(planned, act)
        changed = [items[k].name for s, k in mine.items() if k in items and theirs.get(s) != k]
        if changed:
            parts.append(f"Act {act}: {', '.join(changed)}")
    return "; ".join(parts)

def source_of(name):
    from bg3.presets import PRESETS # pylint: disable=import-outside-toplevel
    from bg3.reddit_builds import REDDIT # pylint: disable=import-outside-toplevel
    if name in PRESETS:
        return "Preset"
    if name in REDDIT:
        return "Reddit (approx.)"
    return "Build doc"

def all_builds():
    """ Every example build by name: presets, the build doc import and the Reddit approximations """
    from bg3.presets import examples # pylint: disable=import-outside-toplevel
    from bg3.reddit_builds import REDDIT # pylint: disable=import-outside-toplevel
    return {**examples(), **REDDIT}

def entry(name, build, source=None, variant_kind="planned", planned=None):
    """ One leaderboard row: damage for every scenario, enemy count and act, AC, overall score and why advantage is reliable """
    build = replace(build, honour=False, scenario="planned") # A run is always the standard rules, so runs can be compared
    values, area = {}, {}
    for scenario in SCENARIOS:
        for act in ACT_KEYS:
            try:
                by_count, choice = best_by_count(build, scenario, act)
            except Exception: # pylint: disable=broad-exception-caught
                by_count, choice = dict.fromkeys(ENEMY_COUNTS), {} # A build that doesn't compile is listed without numbers
            for n, value in by_count.items():
                values.setdefault(view(scenario, n), {})[act] = round(value, 2) if value is not None else None
                if n in choice:
                    area.setdefault(view(scenario, n), {})[act] = choice[n]
    ac, overall_score = {}, {}
    for act in ACT_KEYS:
        try:
            ac[act] = armour_class(build, act)[0]
            overall_score[act] = score(build, act, reference_enemy(act), ROUNDS_PER_FIGHT, REFERENCE_ATTACK[act]).total
        except Exception: # pylint: disable=broad-exception-caught
            ac[act], overall_score[act] = None, None
    return {"name": name, "source": source or source_of(name), "variant": variant_kind, "fingerprint": fingerprint(build),
            "spec": describe(build), "area": area, "gear_changes": gear_changes(build, planned) if planned is not None else "", "damage": values,
            "ac": ac, "score": overall_score, "advantage_source": {act: reliable_advantage(build, act) for act in ACT_KEYS},
            "levels": {act: act_level(act, build.levels) for act in ACT_KEYS}}

def objective(kind, act):
    """ What a gear variant maximises at an act """
    enemy = reference_enemy(act)
    def reliable(b):
        return damage(b, "reliable", act)
    if kind == "max_damage":
        return reliable
    if kind == "max_ac":
        return ac_objective(act, reliable)
    return lambda b: score(b, act, enemy, ROUNDS_PER_FIGHT, REFERENCE_ATTACK[act]).total

def variants_of(build):
    """ {variant kind: build} for the planned gear and each gear variant """
    return {kind: variant(build, kind, lambda act, kind=kind: objective(kind, act)) for kind in VARIANTS}

def entries_for(name, build, source=None, with_variants=True):
    """ The planned row and, with_variants, a row per gear variant; also returns {fingerprint: build} for the database """
    builds = variants_of(build) if with_variants else {"planned": build}
    rows = [{**entry(name, b, source, kind, None if kind == "planned" else build), "base": fingerprint(build)} for kind, b in builds.items()]
    return rows, {fingerprint(b): b for b in builds.values()}

def _entries_for_name(name):
    return entries_for(name, all_builds()[name])

def leaderboard(builds=None, with_variants=False, processes=1):
    """ Entries for the builds (default: all_builds()); returns (entries, {fingerprint: build}) """
    every = builds is None
    builds = all_builds() if every else builds
    if processes > 1 and with_variants and every: # Workers look the builds up by name
        from multiprocessing import Pool # pylint: disable=import-outside-toplevel
        with Pool(processes) as pool:
            results = pool.map(_entries_for_name, list(builds))
    else:
        results = [entries_for(name, b, with_variants=with_variants) for name, b in builds.items()]
    entries, specs = [], {}
    for rows, fps in results:
        entries += rows
        specs.update(fps)
    return entries, specs

def ranked(entries, view_key, act):
    """ Entries with a number for the view and act, best first """
    rows = [e for e in entries if e["damage"].get(view_key, {}).get(act) is not None]
    return sorted(rows, key=lambda e: -e["damage"][view_key][act])

def key(entry_):
    """ Entries are told apart by name, source and gear variant: a party member can share an example's name """
    return f"{entry_['name']}|{entry_['source']}|{entry_.get('variant', 'planned')}"

def overall(entries, view_key):
    """ {key(entry): average share of the act's best damage over the three acts}, so every act counts the same """
    best = {act: max([e["damage"].get(view_key, {}).get(act) or 0 for e in entries] + [1e-9]) for act in ACT_KEYS}
    return {key(e): sum((e["damage"].get(view_key, {}).get(act) or 0) / best[act] for act in ACT_KEYS) / len(ACT_KEYS) for e in entries}

_CACHE = {}

def cached_entry(name, build, source=None):
    """ entry(), remembered by name and fingerprint: the example builds don't change while the app runs """
    k = (name, fingerprint(build), source)
    if k not in _CACHE:
        _CACHE[k] = entry(name, build, source)
    return _CACHE[k]

def compare(entry_, saved, view_key=None):
    """ How an entry differs from its saved version: (status, change in damage per act for the view) """
    if saved is None:
        return "new", {}
    view_key = view_key or view("plain")
    delta = {act: round((entry_["damage"].get(view_key, {}).get(act) or 0) - (saved["damage"].get(view_key, {}).get(act) or 0), 2)
             for act in ACT_KEYS}
    if entry_["fingerprint"] != saved["fingerprint"]:
        return "build changed", delta
    if any(abs(d) > 0.05 for d in delta.values()):
        return "model changed", delta
    return "same", delta

def example_entries():
    """ The example builds' rows, with gear variants: the latest database run, else computed (planned gear only) """
    from bg3 import db # pylint: disable=import-outside-toplevel
    _, entries = db.latest("examples")
    return entries or [cached_entry(name, b) for name, b in all_builds().items()]

def _rank_table(entries, view_key, title, note):
    totals = overall(entries, view_key)
    places = {act: {key(r): ii for ii, r in enumerate(ranked(entries, view_key, act), start=1)} for act in ACT_KEYS}
    lines = [f"## {title}", "", note, "", "| # | Build | Source | Act 1 | Act 2 | Act 3 | Overall |", "|---|---|---|---|---|---|---|"]
    for rank, e in enumerate(sorted(entries, key=lambda e: -totals[key(e)]), start=1):
        acts = [f"{e['damage'][view_key][a]:.1f} (#{places[a][key(e)]})" if e["damage"][view_key][a] is not None else "?" for a in ACT_KEYS]
        lines.append(f"| {rank} | {e['name']} | {e['source']} | {' | '.join(acts)} | {100 * totals[key(e)]:.0f} |")
    return lines + [""]

def write_doc(entries):
    planned = [e for e in entries if e["variant"] == "planned"]
    lines = ["# Damage leaderboard", "",
             f"Expected damage per round of every example build ({len(planned)}) at each act checkpoint, against one reference enemy per act "
             f"({', '.join(v['name'] for v in REFERENCE_ENEMIES.values())}; no resistances), {ROUNDS_PER_FIGHT} round fights. "
             "Generated by `python -m bg3.leaderboard`; every run is kept with each build's full spec in `local_data/bg3.sqlite`, and the planner "
             "has the same leaderboard with your party in it, other scenarios and 1 to 4 enemies.", "",
             "Reddit (approx.) builds are rebuilt from the Reddit index (classes and key items only), and build doc builds without ability scores "
             "use a guessed point buy, so treat both as rough. Overall: the average over the three acts of the build's damage as a share of the "
             "best build at that act (100 = best in every act).", ""]
    for scenario, n in (("plain", 1), ("reliable", 1), ("nova", 1), ("reliable", 3)):
        title = f"{SCENARIOS[scenario]}" + (f", {n} enemies in reach" if n > 1 else "")
        lines += _rank_table(planned, view(scenario, n), title, SCENARIO_NOTES[scenario] + ("." if n == 1 else
                             ". Area spells and auras hit up to their size, weapon attacks one enemy."))
    lines += ["## Gear variants", "", "Each build with gear found by search for every act (weapons stay as planned): max damage (Reliable buffs, "
              "1 enemy), max armour class, and the best overall score (docs/scoring.md). Damage is Reliable buffs against 1 enemy.", "",
              "| Build | Gear | Damage 1 / 2 / 3 | AC 1 / 2 / 3 | Score 1 / 2 / 3 | Items that change |", "|---|---|---|---|---|---|"]
    for e in sorted(entries, key=lambda e: (e["name"], list(VARIANTS).index(e["variant"]))):
        dmg = " / ".join(f"{e['damage'][view('reliable')][a]:.1f}" if e["damage"][view("reliable")][a] is not None else "?" for a in ACT_KEYS)
        ac = " / ".join(str(e["ac"][a]) for a in ACT_KEYS)
        sc = " / ".join(f"{e['score'][a]:.0f}" if e["score"][a] is not None else "?" for a in ACT_KEYS)
        lines.append(f"| {e['name']} | {VARIANTS[e['variant']]} | {dmg} | {ac} | {sc} | {e['gear_changes'] or '-'} |")
    lines += ["", "## Build specs", "", "| Build | Fingerprint | Spec |", "|---|---|---|"]
    lines += [f"| {e['name']} | `{e['fingerprint']}` | {e['spec'].replace('|', '/')} |" for e in sorted(planned, key=lambda e: e["name"])]
    DOC.write_text("\n".join(lines) + "\n", encoding="utf-8")

def main(processes=4):
    from bg3 import db # pylint: disable=import-outside-toplevel
    entries, specs = leaderboard(with_variants=True, processes=processes)
    run_id = db.save_run(entries, specs, "examples", "python -m bg3.leaderboard",
                         {"rounds_per_fight": ROUNDS_PER_FIGHT, "enemies": REFERENCE_ENEMIES, "scenarios": SCENARIOS})
    write_doc(entries)
    return run_id, entries

if __name__ == "__main__":
    RUN, ENTRIES = main(int(sys.argv[1]) if len(sys.argv) > 1 else 4)
    print(f"Run {RUN}: {len(ENTRIES)} rows")
