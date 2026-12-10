from tests.test_signal_engine import settings, snapshot
from workers.stock_scanner.models import PortfolioPosition, Ticker
from workers.stock_scanner.portfolio_engine import calculate_portfolio_overlays
from workers.stock_scanner.signal_engine import calculate_signal


def test_portfolio_overlay_calculates_value_and_risk_state() -> None:
    current = snapshot(rsi=46.0, histogram=-0.45, volume=1300.0, volume_ratio=1.3, close=164.0)
    previous = snapshot(rsi=42.0, histogram=-0.8, volume=1100.0, volume_ratio=1.1, close=160.0)
    _, signal = calculate_signal(Ticker("AMD", "AMD", "Advanced Micro Devices"), current, previous, previous, settings())

    overlays = calculate_portfolio_overlays(
        [PortfolioPosition(id="position-1", symbol="AMD", quantity=10, average_buy_price=170.0, brokerage_fee=5.0)],
        {"AMD": current},
        {"AMD": signal},
    )

    assert len(overlays) == 1
    assert overlays[0].market_value == 1640.0
    assert overlays[0].action_state == "buy_review"
    assert overlays[0].risk_state == "opportunity"


def test_two_lots_of_one_name_each_get_their_own_share_of_the_book() -> None:
    current = snapshot(rsi=46.0, histogram=-0.45, volume=1300.0, volume_ratio=1.3, close=100.0)
    previous = snapshot(rsi=42.0, histogram=-0.8, volume=1100.0, volume_ratio=1.1, close=100.0)
    signals = {}
    for symbol in ("NVDA", "MSFT"):
        _, signals[symbol] = calculate_signal(Ticker(symbol, symbol, symbol), current, previous, previous, settings())

    overlays = calculate_portfolio_overlays(
        [
            PortfolioPosition(id="lot-1", symbol="NVDA", quantity=10, average_buy_price=90.0, brokerage_fee=0.0),
            PortfolioPosition(id="lot-2", symbol="NVDA", quantity=5, average_buy_price=95.0, brokerage_fee=0.0),
            PortfolioPosition(id="lot-3", symbol="MSFT", quantity=10, average_buy_price=90.0, brokerage_fee=0.0),
        ],
        {"NVDA": current, "MSFT": current},
        signals,
    )

    weights = {overlay.position_id: round(overlay.portfolio_weight_pct, 1) for overlay in overlays}
    assert weights == {"lot-1": 40.0, "lot-2": 20.0, "lot-3": 40.0}
    assert round(sum(weights.values()), 1) == 100.0
