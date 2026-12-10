from workers.stock_scanner import provenance_columns as pc


class _Err(Exception):
    code = "PGRST204"


class _Client:
    def __init__(self, fail_first):
        self.fail_first, self.calls = fail_first, []

    def table(self, name):
        return self

    def upsert(self, rows, on_conflict=None):
        self.calls.append(rows)
        self._fail = self.fail_first and len(self.calls) == 1
        return self

    def execute(self):
        if self._fail:
            raise _Err("Could not find the 'source_name' column of 'ipos' in the schema cache")


def test_retries_without_the_provenance_columns_when_they_are_missing():
    c = _Client(True)
    pc.upsert_with_provenance(c, "ipos", [{"symbol": "A", "source_name": "x", "source_url": "u", "read_at": "t"}], "symbol")
    assert c.calls[1] == [{"symbol": "A"}]


def test_other_errors_still_raise():
    import pytest

    class Bad(_Client):
        def execute(self):
            raise RuntimeError("42P10 on conflict")

    with pytest.raises(RuntimeError):
        pc.upsert_with_provenance(Bad(False), "ipos", {"symbol": "A"}, "symbol")
