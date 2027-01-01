"""Parse the actual downloads produced by the offline browser."""

import json
from pathlib import Path
import subprocess

import yaml

ROOT = Path(__file__).resolve().parents[1]
if not __debug__:
    raise RuntimeError("Enable assertions")
result = json.loads(subprocess.check_output(["node", str(ROOT / "tests/setup.cjs")]))
original = result["defaults"]
custom = result["custom"]
assert set(original) == set(custom) == {"battery_forecast.yaml", "card.yaml", "android-widget.jinja"}
for name, text in original.items():
    assert text == (ROOT / name).read_text()
pkg = custom["battery_forecast.yaml"]
config = yaml.safe_load(pkg)
assert all(sensor["entity_id"] == "sensor.load" for sensor in config["sensor"])
assert "states('sensor.inverter_load_power')" in pkg
assert "states('sensor.inverter_load_power_'" in pkg
assert "states('binary_sensor.utility')" in pkg
assert "states('sensor.charge_power')" in pkg
runtime = next(row for row in config["template"][0]["sensor"] if row["name"] == "Inverter Battery Runtime")
assert runtime["variables"] == {"capacity_wh": 12000, "loss": 1.07} and "set knee = 90" in pkg
assert "input_number.reserve" in runtime["attributes"]["usable_wh"]
card = yaml.safe_load(custom["card.yaml"])
assert "input_number.reserve" in card["cards"][0]["content"]
assert "sensor.inverter_load_power" in custom["android-widget.jinja"]
print("PASS offline setup, mobile layout, validation and all three downloads")
