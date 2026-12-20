"""/intelligence showed article summaries that stopped mid-word: the news worker kept the first 200
characters and nothing marked the cut. A longer summary now ends at a whole word, always with an ellipsis."""

from workers.intelligence_worker.news_provider import SUMMARY_LIMIT, clip_summary


def test_a_summary_that_fits_is_kept_as_written():
    assert clip_summary("Nvidia beat estimates.") == "Nvidia beat estimates."
    assert clip_summary("") == ""
    assert clip_summary(None) == ""


def test_a_long_summary_drops_the_word_the_limit_fell_inside_and_shows_the_cut():
    text = "word " * 39 + "extraordinary end."
    clipped = clip_summary(text)
    assert clipped == ("word " * 39).rstrip() + "\u2026"
    assert len(clipped) <= SUMMARY_LIMIT


def test_a_cut_on_a_word_boundary_keeps_that_word():
    assert clip_summary("w" * 199 + " tail") == "w" * 199 + "\u2026"


def test_every_cut_shows_its_ellipsis_even_on_a_full_stop():
    # A cut summary always has more after it, and a full stop where it falls may be an abbreviation's.
    assert clip_summary("word " * 38 + "done. More words follow here.") == "word " * 38 + "done.\u2026"
    for ending in ("Apple Inc.", "the U.S.", "Comcast Corp.", "Smith & Co."):
        head = "x" * (194 - len(ending)) + " "
        clipped = clip_summary(head + ending + " shares rose on the news")
        assert clipped == head + ending + "\u2026"
        assert len(clipped) <= SUMMARY_LIMIT


def test_trailing_punctuation_does_not_sit_before_the_ellipsis():
    assert clip_summary("word " * 38 + "dones, more words") == "word " * 38 + "dones\u2026"
