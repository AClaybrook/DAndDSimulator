""" Analytic (exact) computations, used to validate the numerical simulation and to explain where damage comes from """
from dataclasses import asdict, replace
from functools import lru_cache
import numpy as np
import pandas as pd

from computations.models import calculate_attack_and_damage_context
from computations.numerical_simulation import attack_windows, has_fight_limits

# Analytic Values
def expected_value(die_size):
    """ Returns the expected value of a die roll, which is a uniform distribution"""
    return (1 + die_size)/2

def avg_damage(num_die, die_size):
    """Average damage of multiple dice rolls"""
    ev = expected_value(die_size)
    return num_die * ev

def die_pmf(die_size, reroll_on=0):
    """ Probability mass function of a single die (index 0 is a roll of 1), rerolling once on reroll_on or lower """
    pmf = np.full(die_size, 1/die_size)
    if reroll_on > 0:
        r = min(reroll_on, die_size)
        pmf = np.where(np.arange(1, die_size+1) <= r, 0, 1/die_size) + r/die_size * (1/die_size)
    return pmf

def adv_dis_pmf(pmf, advantage=False, disadvantage=False):
    """ Probability mass function of the higher (advantage) or lower (disadvantage) of two rolls """
    if advantage == disadvantage:
        return pmf
    cdf = np.cumsum(pmf)
    if advantage:
        new_cdf = cdf**2
    else:
        new_cdf = 1 - (1 - cdf)**2
    return np.diff(np.concatenate([[0], new_cdf]))

def dice_sum_pmf(num_die, die_size, reroll_on=0, advantage=False, disadvantage=False):
    """ Probability mass function of a sum of dice, index i is a total of i. Advantage/disadvantage here is per die """
    pmf = np.array([1.0])
    for nd, ds in zip(num_die, die_size):
        single = np.concatenate([[0], adv_dis_pmf(die_pmf(ds, reroll_on), advantage, disadvantage)])
        for _ in range(nd):
            pmf = np.convolve(pmf, single)
    return pmf

def expected_dice(num_die, die_size, reroll_on=0, advantage=False, disadvantage=False, per_die=False):
    """ Expected total of a set of dice, optionally rolling the whole set twice and keeping the higher/lower total,
        or with per_die, keeping the higher/lower of two rolls for each die """
    return _expected_dice(tuple(num_die), tuple(die_size), reroll_on, bool(advantage), bool(disadvantage), bool(per_die))

@lru_cache(maxsize=50_000)
def _expected_dice(num_die, die_size, reroll_on, advantage, disadvantage, per_die):
    if per_die:
        pmf = dice_sum_pmf(num_die, die_size, reroll_on, advantage, disadvantage)
    else:
        pmf = adv_dis_pmf(dice_sum_pmf(num_die, die_size, reroll_on), advantage, disadvantage)
    return float(np.dot(np.arange(len(pmf)), pmf))

def hit_and_crit_chance(num_die=(), die_size=(), modifier=0, difficulty_class=15, crit_on=20, advantage=False, disadvantage=False,
                        advantage_chance=0.0, reroll_on=0, saving_throw=False, always_hit=False, always_crit=False, hits_crit=False, **_):
    """ Exact probability to hit (including crits) and to crit for an attack roll or a saving throw (hit = failed save) """
    if always_crit:
        return 1.0, 1.0
    if always_hit:
        return 1.0, 0.0
    return _hit_and_crit_chance(tuple(num_die), tuple(die_size), modifier, difficulty_class, crit_on, bool(advantage), bool(disadvantage),
                                advantage_chance, reroll_on, bool(saving_throw), bool(hits_crit))

@lru_cache(maxsize=50_000)
def _hit_and_crit_chance(num_die, die_size, modifier, difficulty_class, crit_on, advantage, disadvantage, advantage_chance, reroll_on, saving_throw,
                         hits_crit):
    d20 = adv_dis_pmf(die_pmf(20, reroll_on), advantage, disadvantage)
    if advantage_chance and not advantage:
        # Advantage on a share of the rolls (it cancels disadvantage on those)
        d20 = (1 - advantage_chance) * d20 + advantage_chance * adv_dis_pmf(die_pmf(20, reroll_on), True, disadvantage)
    bonus = dice_sum_pmf(num_die, die_size)
    p_hit = 0.0
    p_crit = 0.0
    for face, p_face in enumerate(d20, start=1):
        # Probability the bonus dice push the roll over (or under for a save) the difficulty class
        needed = difficulty_class - face - modifier
        if saving_throw:
            p_success = bonus[:max(needed, 0)].sum() if needed > 0 else 0.0
            p_hit += p_face * p_success
            continue
        if face == 1:
            continue
        if face >= crit_on:
            p_hit += p_face
            p_crit += p_face
            continue
        p_hit += p_face * bonus[max(needed, 0):].sum()
    return float(p_hit), float(p_hit if hits_crit else p_crit)

def extra_dice(d, num_die, die_size):
    """ Expected total of rider or once per turn dice: rerolled like the weapon's dice, and with BG3 Savage Attacker the higher of two
        rolls per die """
    return expected_dice(num_die, die_size, d["reroll_on"], advantage=bool(d.get("rider_advantage")), per_die=True)

def expected_attack_damage(attack_context, damage_context, auto_crit=False):
    """ Expected damage of a single attack without once per turn damage (before damage reduction, resistances are applied linearly).
        With auto_crit every hit is a crit (i.e. Assassinate against a surprised enemy) """
    a = attack_context if isinstance(attack_context, dict) else asdict(attack_context)
    d = damage_context if isinstance(damage_context, dict) else asdict(damage_context)
    p_hit, p_crit = hit_and_crit_chance(**a)
    if auto_crit:
        p_crit = p_hit
    p_miss = 1 - p_hit

    per_die = d.get("per_die_advantage", False)
    base = expected_dice(d["num_die"], d["die_size"], d["reroll_on"], d["advantage"], d["disadvantage"], per_die) + d["modifier"]
    crit_extra = expected_dice(d["num_die"], d["die_size"], d["reroll_on"], d["advantage"], d["disadvantage"], per_die) \
        + expected_dice(d["crit_num_die"], d["crit_damage_die"], d["reroll_on"]) + d["crit_damage_modifier"]
    miss = expected_dice(d["miss_num_die"], d["miss_damage_die"]) + d["miss_damage_modifier"] + d["save_success_multiplier"] * base

    expected = (p_hit * base + p_crit * crit_extra + p_miss * miss) * d["damage_multiplier"]
    # Extra damage of other types on a hit, dice doubled on a crit
    for n, s, m, mult in zip(d.get("rider_num_die") or [], d.get("rider_die_size") or [], d.get("rider_modifier") or [], d.get("rider_multiplier") or []):
        dice = extra_dice(d, n, s)
        expected += (p_hit * (dice + m) + p_crit * dice) * mult
    return expected

def _uses_realizations(averages):
    """ Every combination of integer uses for average uses per fight (None = unlimited), with its probability.
        i.e. an average of 1.5 is 1 or 2 uses with equal chance, like the simulation """
    combos = [(1.0, [])]
    for average in averages:
        if not average:
            options = [(1.0, None)]
        else:
            base = int(np.floor(average))
            options = [(1 - (average - base), base), (average - base, base + 1)]
        combos = [(p * q, uses + [u]) for p, uses in combos for q, u in options if q > 0]
    return combos

def expected_by_attack(character, enemy, rounds_per_fight=None):
    """ Exact expected damage of each attack, averaged per round.
        With rounds_per_fight, attacks and once per turn damage limited per fight are averaged over fights of that many rounds,
        otherwise resources are unlimited (every round is the same) """
    attack_contexts, damage_contexts = calculate_attack_and_damage_context(character, enemy)

    def profile(a, d, first_round):
        """ Expected damage without once per turn damage, and for each once per turn pool the attack can carry:
            {pool id: (chance to trigger it, its expected damage when it does)} """
        a = dict(vars(a)) # Shallow copies, asdict is slow and the contexts are only read
        if first_round and d.first_round_advantage:
            a["advantage"] = True
        auto_crit = first_round and d.first_round_auto_crit
        p_hit, p_crit = hit_and_crit_chance(**a)
        p_crit = p_hit if auto_crit else p_crit
        context = vars(d)
        once = {}
        for pool in d.once_pools:
            p = p_crit if pool["crit_only"] else p_hit
            if p <= 0:
                continue
            dice = extra_dice(context, pool["num_die"], pool["die_size"])
            multiplier = d.damage_multiplier if pool["multiplier"] is None else pool["multiplier"]
            # Given that this attack used the once per turn damage, the chance it was a crit is p_crit/p
            once[pool["id"]] = (p, (dice + pool["modifier"] + p_crit / p * dice) * multiplier)
        return expected_attack_damage(a, context, auto_crit=auto_crit), once

    later_rounds = [profile(a, d, False) for a, d in zip(attack_contexts, damage_contexts)]
    pool_uses = {pool["id"]: pool["uses"] for d in damage_contexts for pool in d.once_pools}
    limited = bool(rounds_per_fight) and has_fight_limits([vars(d) for d in damage_contexts])
    first_round = [profile(a, d, True) for a, d in zip(attack_contexts, damage_contexts)] if limited else later_rounds
    num_rounds = rounds_per_fight if limited else 1
    pool_ids = sorted(pool_uses)
    averages = [d.uses_per_fight if limited else 0 for d in damage_contexts] + [pool_uses[p] if limited else 0 for p in pool_ids]

    totals = np.zeros(len(attack_contexts))
    for probability, uses in _uses_realizations(averages):
        attack_uses = uses[:len(damage_contexts)]
        once_uses = dict(zip(pool_ids, uses[len(damage_contexts):]))
        # Per pool: the distribution of the number of rounds it was used so far (pools are independent in expectation)
        triggered_rounds = {p: np.array([1.0]) for p in pool_ids}
        windows = attack_windows(attack_uses, [d.fallback_index for d in damage_contexts])
        for r in range(num_rounds):
            p_none_yet = {p: 1.0 for p in pool_ids}
            for k in range(len(damage_contexts)):
                # Limited attacks in the first rounds, fallbacks once the attack they replace has run out
                if not windows[k][0] <= r < windows[k][1]:
                    continue
                base, once = (first_round if r == 0 else later_rounds)[k]
                totals[k] += probability * base
                for p, (p_trigger, once_value) in once.items():
                    p_available = 1.0 if once_uses[p] is None else triggered_rounds[p][:once_uses[p]].sum()
                    totals[k] += probability * p_available * p_none_yet[p] * p_trigger * once_value
                    p_none_yet[p] *= 1 - p_trigger
            for p in pool_ids:
                if once_uses[p] is not None:
                    # Only rounds where it was still available can spend a use
                    dist = triggered_rounds[p]
                    can = np.arange(len(dist)) < once_uses[p]
                    step = np.where(can, dist * (1 - p_none_yet[p]), 0)
                    triggered_rounds[p] = np.concatenate([dist - step, [0]]) + np.concatenate([[0], step])
    totals = totals / num_rounds
    setup = getattr(character, "setup_turns", None) or {}
    if rounds_per_fight and setup:
        # Turns spent setting up don't attack with that action type
        totals = totals * np.array([max(0.0, 1 - setup.get(getattr(a, "action", "action"), 0) / rounds_per_fight) for a in character.attacks])
    return totals

def attack_breakdown(character, enemy, rounds_per_fight=None):
    """ Per attack table of to hit chance, crit chance and expected damage for a character against an enemy """
    attack_contexts, damage_contexts = calculate_attack_and_damage_context(character, enemy)
    expected = expected_by_attack(character, enemy, rounds_per_fight)
    any_limited = any(a.uses_per_fight or a.fallback_for for a in character.attacks)
    rows = []
    for attack, a, d, e in zip(character.attacks, attack_contexts, damage_contexts, expected):
        p_hit, p_crit = hit_and_crit_chance(**asdict(a))
        if a.saving_throw:
            to_hit = f"DC {a.difficulty_class} vs {a.modifier:+d}"
        else:
            bonus_dice = " + ".join(f"{n}d{s}" for n, s in zip(a.num_die, a.die_size))
            to_hit = f"{a.modifier:+d}" + (f" + {bonus_dice}" if bonus_dice else "")
        dice = " + ".join(f"{n}d{s}" for n, s in zip(d.num_die, d.die_size))
        damage = dice + (f" {d.modifier:+d}" if d.modifier else "")
        row = {
            "Attack": attack.name,
            "To Hit": to_hit,
            "Damage": damage or "0",
            "Hit %": round(100 * p_hit, 1),
            "Crit %": round(100 * p_crit, 1),
        }
        if any_limited:
            row["Uses/Fight"] = f"after {attack.fallback_for}" if attack.fallback_for else f"{attack.uses_per_fight:g}" if attack.uses_per_fight else "all"
        row["Expected"] = round(float(e), 2)
        rows.append(row)
    columns = ["Attack", "To Hit", "Damage", "Hit %", "Crit %"] + (["Uses/Fight"] if any_limited else []) + ["Expected"]
    return pd.DataFrame(rows, columns=columns)

def attacks_per_round(character, rounds_per_fight=None):
    """ Average number of attacks made per round, attacks limited per fight are only made in some rounds """
    def made(uses):
        if not uses or not rounds_per_fight:
            return 1.0
        base = int(np.floor(uses))
        frac = uses - base
        return ((1 - frac) * min(base, rounds_per_fight) + frac * min(base + 1, rounds_per_fight)) / rounds_per_fight
    limited_uses = {a.name: a.uses_per_fight for a in reversed(character.attacks)} # First attack with a name wins
    total = 0.0
    for a in character.attacks:
        if a.fallback_for and a.fallback_for != a.name and a.fallback_for in limited_uses:
            # Made in the rounds after the attack it replaces is used up
            replaced = limited_uses[a.fallback_for]
            total += 1.0 - made(replaced) if replaced and rounds_per_fight else 0.0
        else:
            total += made(a.uses_per_fight)
    return float(total)

def expected_damage_per_round(character, enemy, rounds_per_fight=None):
    """ Expected (mean) damage per round, ignoring damage reduction and rounding """
    return float(expected_by_attack(character, enemy, rounds_per_fight).sum())

def enemies_hit(attack, enemies):
    """ How many of a group of identical enemies an attack damages: single target attacks one, areas and auras up to their size """
    if enemies < max(attack.min_enemies, 1):
        return 0
    return min(max(attack.targets, 1), enemies)

def expected_damage_by_enemies(character, enemy, rounds_per_fight=None, counts=(1, 2, 3, 4)):
    """ {enemies: expected_damage_vs_enemies} for several group sizes, working the attacks out once """
    expected = expected_by_attack(character, enemy, rounds_per_fight)
    # Attacks that need a kill first (Elixir of Bloodlust's action) never happen against a single enemy: its death ends the fight
    return {n: float(sum(e * enemies_hit(a, n) for a, e in zip(character.attacks, expected) if n > 1 or "on_kill" not in a.tags)) for n in counts}

def expected_damage_vs_enemies(character, enemy, rounds_per_fight=None, enemies=1):
    """ Expected damage per round summed over a group of identical enemies. Single target attacks count once (the damage doesn't spill over
        to a second enemy), area spells and auras once per enemy they reach. With one enemy this is expected_damage_per_round """
    return expected_damage_by_enemies(character, enemy, rounds_per_fight, (enemies,))[enemies]

POWER_ATTACK_FEATS = {"GWM": ("Great Weapon Master", lambda a: a.type == "weapon (melee)" and a.heavy),
                      "sharpshooter": ("Sharpshooter", lambda a: a.type == "weapon (ranged)")}

def power_attack_insights(character, enemy, armor_classes, rounds_per_fight=None):
    """ For each power attack feat (-5 to hit, +10 damage) a character has turned on, finds the armor classes where it is worth using.
        Uses the exact expected damage, so it is instant """
    insights = []
    for flag, (label, applies) in POWER_ATTACK_FEATS.items():
        if not getattr(character, flag) or not any(applies(a) for a in character.attacks):
            continue
        without = replace(character, **{flag: False})
        def gain_vs(e, without=without):
            return expected_damage_per_round(character, e, rounds_per_fight) - expected_damage_per_round(without, e, rounds_per_fight)
        gains = {ac: gain_vs(replace(enemy, armor_class=ac)) for ac in armor_classes}
        worth_it = [ac for ac, g in gains.items() if g > 0]
        if not worth_it:
            advice = "Turn it off at every armor class"
        elif len(worth_it) == len(gains):
            advice = f"Keep it on at every armor class ({min(gains)}-{max(gains)})"
        else:
            advice = f"Keep it on up to AC {max(worth_it)}, turn it off from AC {max(worth_it) + 1}"
        gain_now = gains.get(enemy.armor_class)
        if gain_now is None:
            gain_now = gain_vs(enemy)
        insights.append({
            "Character": character.name,
            "Feat": label,
            "Advice": advice,
            f"DPR Gain vs Current Enemy (AC {enemy.armor_class})": round(gain_now, 2),
        })
    return insights

def hit_chance(die=20, mod=0, ac=15, advantage=False, disadvantage=False, crit_on=20):
    """ Returns the chance to hit a target with a given armor class """
    p_hit, _ = hit_and_crit_chance(modifier=mod, difficulty_class=ac, advantage=advantage, disadvantage=disadvantage, crit_on=crit_on) if die == 20 else (None, None)
    return p_hit

# Simple crit chance calculator: https://bg3.wiki/wiki/Guide:Book%27s_Guide_to_Crits
def crit_chart():
    """ Simple crit chance DataFrame """
    crit_data = []
    for crit_on in range(20, 12, -1):
        crit_chance = (20-crit_on+1)/20
        crit_miss = 1-crit_chance
        crit_miss_w_adv = crit_miss * crit_miss
        crit_w_adv = 1-crit_miss_w_adv
        crit_data.append([crit_on, crit_chance, crit_w_adv])
    return pd.DataFrame(crit_data, columns=['crit_on', 'crit_chance', 'crit_w_adv'])
