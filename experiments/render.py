"""Rebuild the standalone offline HTML from the benchmark output."""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / ".local" / "mam-khoe-2026"


def render():
    payload = (OUT / "report.json").read_text(encoding="utf8").replace("<", r"\u003c")
    template = (HERE / "report.html").read_text(encoding="utf8")
    assert template.count("__PAYLOAD__") == 1
    (OUT / "report.html").write_text(template.replace("__PAYLOAD__", payload), encoding="utf8")


if __name__ == "__main__":
    render()
