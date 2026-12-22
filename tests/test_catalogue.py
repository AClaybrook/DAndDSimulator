""" The build catalogue, the rules numbers are taken under (scenario, Honour Mode), and who gets what when several people want it """
from copy import deepcopy
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from api.main import app
from bg3.build import ACT_KEYS, HAIR, Bg3Build, compile_build
from bg3.catalogue import STYLES, catalogue_builds, numbers, reference, styles
from bg3.leaderboard import fingerprint
from bg3.loadout import resolve_conflicts
from bg3.party import party_conflicts
from bg3.presets import DEFAULT_PARTY, PRESETS
from bg3.scenarios import SCENARIOS, reference_enemy

client = TestClient(app)
BAND = "bg3:caustic_band"

def _godblade():
    return deepcopy(catalogue_builds()["1. The Godblade"][1])

@pytest.mark.parametrize("honour", [False, True])
@pytest.mark.parametrize("scenario", ["planned", "reliable", "best"])
def test_builds_page_and_party_page_agree(honour, scenario):
    """ The same build under the same rules has one number, whichever page asks """
    party = [{**_godblade().to_dict(), "honour": honour, "scenario": scenario}]
    rows = client.post("/api/builds", json={"party": party, "examples": False, "honour": honour, "scenario": scenario}).json()
    acts = client.post("/api/planner/evaluate", json={"party": party}).json()["members"][0]["acts"]
    variant = client.post("/api/planner/variants", json={"build": party[0]}).json()[0]
    row = next(r for r in rows if r["variant"] == "planned")
    for ii, act in enumerate(ACT_KEYS):
        assert row["damage"][act] == acts[act]["damage"] == variant["byEnemies"][ii]
        assert row["ac"][act] == acts[act]["ac"] and row["score"][act] == acts[act]["score"]

def test_catalogue_rows():
    rows = client.post("/api/builds", json={"party": [PRESETS[n].to_dict() for n in DEFAULT_PARTY]}).json()
    assert len({r["key"] for r in rows}) == len(rows)
    assert {r["source"] for r in rows} == {"Preset", "Build doc", "Reddit (approx.)", "Saved party", "Your party"}
    assert {s for r in rows for s in r["styles"]} == set(STYLES) # No empty filter
    assert all(r["styles"] and r["build"]["name"] == r["name"] for r in rows)
    assert client.post("/api/builds", json={"scenario": "nope"}).status_code == 422
    searched = client.post("/api/builds", json={"searched": True}).json()
    assert {r["variant"] for r in searched} == {"max_damage", "max_ac", "best_score"} and any(r["changes"] for r in searched)

def test_reference_set():
    builds = catalogue_builds()
    assert set(reference()) <= set(builds) and all(r["tagline"] for r in reference().values())
    shown = {s for name in reference() for s in styles(builds[name][1], name)}
    assert shown == set(STYLES) # Every style has at least one pick
    assert "Sorlock" in styles(builds["23. Eldritch Blast Sorlock"][1]) and "Two-handed" in styles(PRESETS["Karlach (Berserker)"])

def test_honour_mode():
    """ Haste's action is one attack, Pact of the Blade doesn't stack with Extra Attack, and Perilous Stakes can't target enemies """
    champion = replace(PRESETS["Lae'zel (Champion, GWM)"], buffs={"3": ["haste"]})
    def attacks(b):
        return len([a for a in compile_build(b, "3").attacks if "Haste" in a.name])
    assert attacks(champion) == 3 and attacks(replace(champion, honour=True)) == 1 # A class preset, which has no toggles
    padlock = PRESETS["Padlock: Greatsword (GWF, GWM)"]
    assert numbers(replace(padlock, honour=True), "3")["damage"][0] < numbers(padlock, "3")["damage"][0]
    fire = replace(catalogue_builds()["Fire Sorcerer (Scorching Ray)"][1], scenario="best")
    blade = replace(_godblade(), scenario="best") # Psychic is still doubled by the Resonance Stone, fire isn't
    def kept(b):
        return numbers(replace(b, honour=True), "3")["damage"][0] / numbers(b, "3")["damage"][0]
    assert kept(blade) > kept(fire)
    assert fingerprint(replace(blade, honour=True, player="Sam", claims=[BAND])) == fingerprint(_godblade())

def test_scenarios_reach_gear_advice():
    """ compile_build applies a build's scenario, so every search and suggestion follows it """
    build = PRESETS["Lae'zel (Champion, GWM)"]
    from computations.analytic import expected_damage_per_round
    def damage(b):
        return expected_damage_per_round(compile_build(b, "3"), reference_enemy("3"), 3)
    assert damage(replace(build, scenario="advantage")) > damage(build)
    assert compile_build(replace(build, scenario="planned"), "3") == compile_build(build, "3")
    assert set(SCENARIOS) >= {"planned", "reliable", "best"}

def _wearing(name, key=BAND):
    return replace(deepcopy(PRESETS[name]), equipment={"1": {"ring_1": key}})

def test_claimed_items():
    mine, theirs = _wearing("Karlach (Berserker)"), _wearing("Lae'zel (Champion, GWM)")
    assert [c.kind for c in party_conflicts([mine, theirs], acts=["1"])] == ["shared"]
    for owner in (0, 1): # Whoever called it keeps it, whatever the damage says
        party = [replace(b, claims=[BAND] if ii == owner else []) for ii, b in enumerate([mine, theirs])]
        [conflict] = party_conflicts(party, acts=["1"])
        assert conflict.members[0] == party[owner].name and "'s, but" in conflict.message
        settled, steps = resolve_conflicts(party, reference_enemy("1"))
        assert steps[0]["keeper"] == party[owner].name
        assert settled[owner].equipment["1"]["ring_1"] == BAND and settled[1 - owner].equipment["1"]["ring_1"] != BAND
        assert not [c for c in party_conflicts(settled) if c.kind == "shared"]

def test_claimed_without_wearing_it():
    """ A friend calls an item their build here doesn't have: nobody else gets it, or is offered it by the gear search """
    friend = replace(deepcopy(PRESETS["Gale (Evoker)"]), equipment={}, claims=[BAND])
    mine = _wearing("Karlach (Berserker)")
    [conflict] = party_conflicts([friend, mine], acts=["1"])
    assert conflict.members == [friend.name, mine.name]
    settled, _ = resolve_conflicts([friend, mine], reference_enemy("1"))
    assert settled[1].equipment["1"]["ring_1"] != BAND and not party_conflicts(settled, acts=["1"])
    party = [b.to_dict() for b in (friend, replace(mine, equipment={}))]
    best = client.post("/api/planner/best-gear", json={"party": party, "selected": 1, "acts": ["1"]}).json()
    assert BAND not in best["gear"].get("1", {}).values()
    evaluation = client.post("/api/planner/evaluate", json={"party": [friend.to_dict(), mine.to_dict()]}).json()
    assert friend.name not in evaluation["conflicts"][0]["gains"]

def test_hags_hair_goes_to_whoever_called_it():
    godblade, deadeye = _godblade(), deepcopy(catalogue_builds()["5. Arcane Deadeye"][1])
    def hair(party):
        return [c for c in party_conflicts(party, acts=["1"]) if c.item == HAIR]
    assert hair([godblade, deadeye])[0].members == [godblade.name, deadeye.name]
    friend = Bg3Build("Friend", "fighter_gwm", claims=[HAIR])
    assert hair([friend, godblade])[0].members == ["Friend", godblade.name]
    assert not hair([replace(godblade, claims=[HAIR])])
