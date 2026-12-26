import pytest

from app.core.gamma_map import gamma_map


def row(K, call, oi, days=5, iv=0.5, F=100.0):
    return (f"2030-01-{days:02d}", days / 365, float(K), call, iv, float(oi), F)


def test_walls_sit_on_their_own_side_of_spot():
    # The largest call position is below spot: it must not become the call wall.
    rows = [row(95, True, 900), row(105, True, 100), row(95, False, 100), row(105, False, 900)]
    lv = gamma_map(rows, 100.0)["levels"]
    assert lv["call_wall"]["price"] == 105
    assert lv["put_wall"]["price"] == 95


def test_heatmap_adds_up_to_net_gex():
    rows = [row(95, False, 50), row(100, True, 80, 10), row(105, True, 60), row(105, False, 20, 10)]
    m = gamma_map(rows, 100.0)
    assert sum(map(sum, m["heatmap"]["gex"])) == pytest.approx(m["net_gex"])
    assert m["heatmap"]["strikes"] == [105, 100, 95]


def test_agreement_drops_when_only_long_expiries_hold_the_wall():
    near = [row(104, True, 100, 5), row(96, False, 100, 5)]
    far = [row(112, True, 9000, 28), row(96, False, 100, 28)]
    lv = gamma_map(near + far, 100.0)["levels"]
    assert lv["call_wall"]["price"] == 112
    assert lv["call_wall"]["agree"] == 2 and lv["call_wall"]["windows"] == 3
    assert lv["put_wall"]["agree"] == 3


def test_gex_is_invariant_to_quoting_unit():
    # GLD-style rescale: price ×r and quantity ÷r leaves USD gamma unchanged.
    rows, r = [row(95, False, 50), row(105, True, 80)], 11.0
    scaled = [(e, T, K * r, c, iv, oi / r, F * r) for e, T, K, c, iv, oi, F in rows]
    assert gamma_map(scaled, 100.0 * r)["net_gex"] == pytest.approx(gamma_map(rows, 100.0)["net_gex"])


def test_empty_book_is_an_error():
    with pytest.raises(ValueError):
        gamma_map([], 100.0)
