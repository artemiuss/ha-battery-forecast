"""Build a single offline setup page directly from the release templates."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = ['battery_forecast.yaml', 'card.yaml', 'android-widget.jinja']
templates = {}
for filename in FILES:
    text = (ROOT / filename).read_text(encoding="utf-8")
    templates[filename] = text
page = (ROOT / "tools/setup.html").read_text(encoding="utf-8")
payload = json.dumps(templates, ensure_ascii=True).replace("<", "\\u003c")
(ROOT / "setup.html").write_text(page.replace("__TEMPLATES__", payload), encoding="utf-8")
