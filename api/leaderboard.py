""" The Builds page as JSON: the build catalogue and the party ranked under one set of rules (bg3.catalogue.numbers, the Party page's
    numbers too), builds with gear found by search, and saved runs to compare against """
import functools
from dataclasses import replace

from bg3 import db
from bg3.build import ACT_KEYS, Bg3Build
from bg3.catalogue import catalogue_builds, classes, numbers, reference, styles
from bg3.checkpoints import act_level
from bg3.kits import describe_variant, variant_build
from bg3.leaderboard import cached_entry, entries_for, fingerprint, gear_changes, key
from bg3.optimize import VARIANTS
from bg3.scenarios import reliable_advantage
from computations.models import Enemy

OWN = "Your party"

def _row(name, source, build, fight, variant="planned", planned=None, changes=""):
    values = {act: numbers(build, act, **fight) for act in ACT_KEYS}
    info = reference().get(name, {})
    return {"key": key({"name": name, "source": source, "variant": variant}), "name": name, "source": source, "variant": variant,
            "fingerprint": fingerprint(build), "build": replace(build, name=name, scenario="planned", honour=False).to_dict(),
            "classes": classes(build), "styles": styles(build, name), "tagline": info.get("tagline", ""), "reference": bool(info),
            "changes": changes or (gear_changes(build, planned) if planned else ""),
            "damage": {a: v["damage"] for a, v in values.items()}, "area": {a: {str(n): s for n, s in v["area"].items()} for a, v in values.items()},
            "ac": {a: v["ac"] for a, v in values.items()}, "score": {a: v["score"].total for a, v in values.items()},
            "levels": {a: act_level(a, build.levels) for a in ACT_KEYS}, "advantage_source": {a: reliable_advantage(build, a) for a in ACT_KEYS}}

@functools.cache
def _searched():
    """ [(name, source, variant, planned build, build)]: the gear variants bg3.optimize found for the examples in the latest leaderboard run """
    _, entries = db.latest("examples")
    out = []
    for e in entries:
        found = db.build_by_fingerprint(e["fingerprint"]) if e["variant"] != "planned" and e["name"] in catalogue_builds() else None
        if found:
            out.append((e["name"], e["source"], e["variant"], catalogue_builds()[e["name"]][1], Bg3Build.from_dict(found)))
    return out

def rows(party_dicts=(), honour=False, scenario="reliable", enemy_dict=None, attack_bonus=None, examples=True, searched=False):
    """ Catalogue rows under one set of rules (Honour Mode, a scenario, the act's typical enemy or a picked one): the examples (searched:
        their searched gear instead) and the party's members with their what-ifs. Damage is against 1 to 4 enemies """
    fight = {"enemy": Enemy.from_dict(enemy_dict) if enemy_dict else None, "attack_bonus": attack_bonus}
    def ruled(build):
        return replace(build, honour=honour, scenario=scenario)
    out = []
    if searched:
        out += [_row(name, source, ruled(build), fight, kind, planned) for name, source, kind, planned, build in _searched()]
    elif examples:
        out += [_row(name, source, ruled(build), fight) for name, (source, build) in catalogue_builds().items()]
    for build in [Bg3Build.from_dict(b) for b in party_dicts]:
        out.append(_row(build.name, OWN, ruled(build), fight))
        # The member's own what-ifs, each ranked as a build of its own
        for ii, variant in enumerate(build.variants):
            row = _row(f"{build.name}: {variant.get('name') or 'variant'}", OWN, ruled(variant_build(build, variant)), fight, "saved",
                       changes=describe_variant(variant))
            out.append({**row, "key": f"{row['key']}|{ii}"})
    return out

GEAR_LABELS = {**VARIANTS, "saved": "Your what-ifs"}

def runs():
    return db.runs()

def run_entries(run_id):
    return [{**e, "key": key(e)} for e in db.load_run(run_id)]

def save(party_dicts, label="", with_variants=False):
    """ Saves the party (and, with_variants, gear variants found by search) as a run; returns its id and row count """
    builds = [Bg3Build.from_dict(b) for b in party_dicts]
    found_rows, specs = [], {}
    for b in builds:
        if with_variants:
            found, prints = entries_for(b.name, b, OWN)
        else:
            found, prints = [{**cached_entry(b.name, b, OWN), "base": fingerprint(b)}], {fingerprint(b): b}
        found_rows += found
        specs.update(prints)
    run_id = db.save_run(found_rows, specs, "party", label or ("party with gear variants" if with_variants else "party"))
    return {"id": run_id, "rows": len(found_rows)}

def build(fingerprint_):
    return db.build_by_fingerprint(fingerprint_)
