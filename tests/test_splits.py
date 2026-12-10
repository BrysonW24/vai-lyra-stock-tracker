import logging
from dataclasses import replace
import sys
from datetime import date

from workers.stock_scanner.models import PortfolioPosition
from workers.stock_scanner.splits import adjust_positions_for_splits

TODAY = date(2026, 12, 7)


class History:
    """A 10-for-1 split in June 2024; the restated close on the purchase date was 40."""

    def __init__(self, close=40.0, fail=False):
        self.close = close
        self.fail = fail

    def splits(self, symbol):
        if self.fail:
            raise RuntimeError("down")
        return [("2024-06-10", 10.0)]

    def close_on(self, symbol, day):
        return self.close


def position(price, bought="2023-05-01"):
    return PortfolioPosition(id="p1", symbol="NVDA", quantity=10, average_buy_price=price, brokerage_fee=5, purchase_date=bought, stop_loss_price=300)


def adjust(item, history=None):
    return adjust_positions_for_splits([item], {"NVDA": 120.0}, history or History(), TODAY)


def test_an_old_share_record_is_counted_in_new_shares_with_its_stop():
    (counted,) = adjust(position(400))
    assert (counted.quantity, counted.average_buy_price, counted.stop_loss_price, counted.brokerage_fee) == (100, 40, 30, 5)


def test_a_new_share_record_and_a_later_purchase_are_left_alone():
    assert adjust(position(41))[0].quantity == 10
    assert adjust(position(120, bought="2025-01-02"))[0].quantity == 10


def test_a_record_that_cannot_be_read_gets_no_overlay():
    assert adjust(position(130)) == []
    assert adjust(position(400), History(close=None)) == []


def test_a_failed_history_read_keeps_the_record():
    assert adjust(position(400), History(fail=True))[0].quantity == 10


def test_a_symbol_not_scanned_is_not_looked_up():
    item = position(400)
    assert adjust_positions_for_splits([item], {}, History(fail=True), TODAY) == [item]


def test_a_source_error_naming_the_symbol_prints_nothing(capsys, caplog):
    class Loud(History):
        def splits(self, symbol):
            print(f"${symbol}: possibly delisted")
            print(f"${symbol}: possibly delisted", file=sys.stderr)
            logging.getLogger("some.price.source").error("$%s: possibly delisted", symbol)
            raise RuntimeError(f"${symbol}: down")

    with caplog.at_level(logging.DEBUG):
        assert adjust(position(400), Loud())[0].quantity == 10
        printed = capsys.readouterr()
        logging.getLogger("some.price.source").error("heard again")

    assert "NVDA" not in printed.out + printed.err + caplog.text
    assert "history_unread=1" in caplog.text
    assert "heard again" in caplog.text


def test_a_lot_with_no_price_paid_converts_on_its_buy_date_alone():
    (counted,) = adjust(position(None))
    assert (counted.quantity, counted.average_buy_price, counted.stop_loss_price) == (100, None, 30)
    assert adjust(position(None, bought="2025-01-02"))[0].quantity == 10


def test_a_lot_with_no_price_and_no_date_is_left_unchecked():
    class Recent(History):
        def splits(self, symbol):
            return [("2026-06-10", 10.0)]

    # With a stop, the holding is kept and only its stop is unchecked (#267's rule); with none, it is withheld.
    (kept,) = adjust(position(None, bought=None), Recent())
    assert (kept.quantity, kept.stop_loss_price) == (10, None)
    no_stop = replace(position(None, bought=None), stop_loss_price=None)
    assert adjust(no_stop, Recent()) == []


def test_a_lot_with_a_buy_date_and_a_stop_is_converted_not_skipped():
    (counted,) = adjust(position(None))
    assert (counted.quantity, counted.stop_loss_price) == (100, 30)


def test_an_undated_holding_is_checked_against_a_split_of_any_age():
    # 2024 split, undated record: 400 against 120 today is neither a new-share price nor a clean 10x.
    assert adjust(position(400, bought=None)) == []
    assert adjust(position(115, bought=None))[0].quantity == 10
