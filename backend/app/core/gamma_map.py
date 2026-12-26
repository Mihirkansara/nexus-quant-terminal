"""
gamma_map.py — Dealer gamma laid out for a price chart: directional walls, flip, a
strike × expiry heatmap, and how stable each level is when the expiry window changes.

Built on positioning.py (same Greeks, same sign conventions). Two differences, both because
these levels are drawn against price:
    call wall = strongest call gamma at or ABOVE spot; put wall = strongest at or BELOW spot.
    Each level is recomputed on ≤7d, ≤30d and ≤60d options. A level the three windows agree
    on does not hinge on that choice; one that jumps does.
Open interest is a daily count and who holds it is not public: levels are model output.
"""

from collections import defaultdict

import numpy as np

from .positioning import _greeks, _signs, positioning_report

WINDOWS = (7, 30, 60)


def _levels(rows, spot, convention):
    rep = positioning_report(None, None, spot, convention, rows=rows)
    above = [s for s in rep["strikes"] if s["strike"] >= spot and s["call_oi"] > 0]
    below = [s for s in rep["strikes"] if s["strike"] <= spot and s["put_oi"] > 0]
    return {
        "call_wall": max(above, key=lambda s: abs(s["call_gex"]))["strike"] if above else None,
        "put_wall": max(below, key=lambda s: abs(s["put_gex"]))["strike"] if below else None,
        "gamma_flip": rep["gamma_flip"],
    }, rep


def _agreement(values, reference, spot):
    """How many windows put the level within 0.5 % of spot of the reference."""
    return sum(v is not None and abs(v - reference) <= 0.005 * spot for v in values)


def gamma_map(rows, spot, convention="classic", n_strikes=25, n_expiries=8):
    if not rows:
        raise ValueError("no options with open interest in the horizon")
    levels, rep = _levels(rows, spot, convention)
    by_window = {}
    for d in WINDOWS:
        sub = [r for r in rows if r[1] * 365 <= d]
        by_window[d] = _levels(sub, spot, convention)[0] if sub else None
    out_levels = {}
    for name, value in levels.items():
        seen = [w[name] for w in by_window.values() if w]
        out_levels[name] = None if value is None else {
            "price": value, "agree": _agreement(seen, value, spot), "windows": len(seen)}

    exp, T, K, call, iv, oi, F = map(np.array, zip(*rows))
    gamma, *_ = _greeks(1.0, T, K, iv, F)
    gex = _signs(call, convention) * gamma * oi * spot ** 2 * 0.01
    cell = defaultdict(float)
    for k, e, g in zip(K, exp, gex):
        cell[(float(k), e)] += float(g)

    # The heaviest strikes near spot, by gross gamma so offsetting calls and puts still show.
    gross = defaultdict(float)
    for k, g in zip(K, gex):
        if abs(k / spot - 1) <= 0.15:
            gross[float(k)] += abs(float(g))
    strikes = sorted(sorted(gross, key=gross.get, reverse=True)[:n_strikes], reverse=True)
    expiries = sorted(set(exp))[:n_expiries]
    total_abs = float(np.abs(gex).sum())
    first = exp == min(exp)
    return {
        "spot": float(spot), "convention": convention, "levels": out_levels,
        "net_gex": rep["totals"]["gex"], "vex": rep["totals"]["vex"], "cex": rep["totals"]["cex"],
        "n_options": len(rows),
        "next_expiry": {"date": str(min(exp)), "share": float(np.abs(gex[first]).sum() / total_abs) if total_abs else 0.0,
                        "max_pain": rep["expiries"][0]["max_pain"], "move": rep["expiries"][0]["implied_move"]},
        "strikes": [{"strike": s["strike"], "net_gex": s["net_gex"]} for s in rep["strikes"]],
        "heatmap": {"strikes": strikes, "expiries": [str(e) for e in expiries],
                    "gex": [[cell.get((k, e), 0.0) for e in expiries] for k in strikes]},
    }
