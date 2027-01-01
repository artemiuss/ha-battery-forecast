"""Render the shipped templates against synthetic Home Assistant states."""

import asyncio
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from homeassistant.components.automation.config import PLATFORM_SCHEMA as AUTOMATION
from homeassistant.components.statistics.sensor import PLATFORM_SCHEMA as STATISTICS
from homeassistant.components.template.sensor import SENSOR_YAML_SCHEMA
from homeassistant.core import HomeAssistant
from homeassistant.helpers.template import Template
from homeassistant.util import dt as dt_util
from homeassistant.util.yaml import load_yaml

ROOT = Path(__file__).resolve().parents[1]


async def run(directory):
    hass = HomeAssistant(directory)
    package = load_yaml(str(ROOT / "battery_forecast.yaml"))
    AUTOMATION(package["automation"][0])
    windows = package["input_select"]["inverter_runtime_avg_window"]["options"]
    assert windows == ["5 min", "10 min", "15 min", "30 min", "60 min"]
    assert len(package["sensor"]) == len(windows)
    templates = {}
    for row in package["template"][0]["sensor"]:
        SENSOR_YAML_SCHEMA(row)
        templates[row["name"]] = Template(row["state"], hass)
    row = next(row for row in package["template"][0]["sensor"] if row["name"] == "Inverter Battery Runtime")
    runtime, calibration = templates["Inverter Battery Runtime"], row["variables"]
    usable = Template(row["attributes"]["usable_wh"], hass)
    full = templates["Inverter Battery Time to Full"]
    status = templates["Last Grid Outage"]
    summary = templates["Inverter Battery Time"]
    card = load_yaml(str(ROOT / "card.yaml"))
    markdown = Template(card["cards"][0]["content"], hass)
    widget = Template((ROOT / "android-widget.jinja").read_text(encoding="utf-8"), hass)
    put = hass.states.async_set
    soc = "sensor.inverter_battery"
    load = "sensor.inverter_load_power"
    power = "sensor.inverter_battery_power"
    grid = "binary_sensor.inverter_grid"
    window = "input_select.inverter_runtime_avg_window"
    put(soc, "76")
    put(load, "720")
    put("number.inverter_battery_shutdown_soc", "10")
    put(power, "-3800")
    for index, (option, row) in enumerate(zip(windows, package["sensor"], strict=True)):
        STATISTICS(row)
        minutes = int(option.split()[0])
        assert row["max_age"]["minutes"] == minutes
        assert row["state_characteristic"] == "average_step" and row["keep_last_sample"]
        assert row["name"] == f"Inverter Load Power {minutes}m Avg"
        watts = 720 + index * 100
        put(f"sensor.inverter_load_power_{minutes}m_avg", str(watts))
        put(window, option)
        expected = round(9504 / (watts * 1.07), 2)
        assert runtime.async_render(calibration) == expected
        assert usable.async_render(calibration) == 9504
        print("PASS", option, expected, "hours")

    put(window, windows[0])
    for value, expected in [("76", 61), ("93", 13), ("100", 0), ("unavailable", None)]:
        put(soc, value)
        assert full.async_render() == expected
        print("PASS time to full at", value)
    assert runtime.async_render(calibration) is None and usable.async_render(calibration) is None
    put(soc, "5")
    assert runtime.async_render(calibration) == 0 and usable.async_render(calibration) == 0
    put(soc, "76")
    put(load, "unknown")
    assert runtime.async_render(calibration) is None
    put(load, "720")
    put(power, "10")
    assert full.async_render() is None
    print("PASS cutoff, unavailable load and no charging")

    # The setup page permits a taper time of zero. Only a measured 100% is full.
    row = next(row for row in package["template"][0]["sensor"] if row["name"] == "Inverter Battery Time to Full")
    no_taper = Template(row["state"].replace("set tail_min = 13", "set tail_min = 0"), hass)
    put(grid, "on")
    put(power, "-500")
    for value, expected, shown in (("92", 22, "Full in 0h 22m"), ("93", None, "No estimate"),
                                   ("99", None, "No estimate"), ("100", 0, "Fully charged")):
        put(soc, value)
        assert no_taper.async_render() == expected, (value, no_taper.async_render())
        put("sensor.inverter_battery_time_to_full", str(no_taper.async_render()))
        assert summary.async_render() == shown, (value, summary.async_render())
    put(soc, "76")
    print("PASS no time to full without a taper time")

    put("sensor.inverter_battery_runtime", str(runtime.async_render(calibration)))
    put(grid, "off")
    put("input_select.backup_last_grid", "off")
    yesterday = (datetime.now() - timedelta(days=1)).timestamp()
    put("input_datetime.grid_outage_start", "yesterday", {"timestamp": yesterday})
    assert status.async_render().startswith("Off since ")
    assert summary.async_render() == "Runtime 12h 20m"
    put("sensor.last_grid_outage", status.async_render())
    put("sensor.inverter_battery_time", summary.async_render())
    assert "Remaining backup" in markdown.async_render()
    assert "76%" in widget.async_render() and "Runtime 12h 20m" in widget.async_render()
    put(grid, "on")
    put("sensor.inverter_battery_time_to_full", "61")
    assert status.async_render() == "Grid unknown"
    assert summary.async_render() == "Full in 1h 01m"
    assert "Backup if power fails" in markdown.async_render()
    put(grid, "unavailable")
    assert "Waiting for inverter data" in markdown.async_render()
    print("PASS status transitions, dashboard and Android template")

    # Kyiv changes its clocks at 01:00 UTC, two hours into this four-hour forecast.
    put(grid, "off")
    put("sensor.inverter_battery_runtime", "4")
    await hass.config.async_set_time_zone("Europe/Kyiv")
    for start, cutoff in (("2026-03-28T23:00+00:00", "Sun 29 Mar, 06:00"), ("2026-10-24T22:00+00:00", "Sun 25 Oct, 04:00"),
                          ("2026-01-15T20:30+00:00", "Fri 16 Jan, 02:30")):
        local = datetime.fromisoformat(start).astimezone(ZoneInfo("Europe/Kyiv"))
        with patch.object(dt_util, "now", lambda time_zone=None, local=local: local):
            shown = markdown.async_render()
        assert f"Estimated cutoff **{cutoff}**" in shown, (start, shown)
    print("PASS cutoff across clock changes")
    await hass.async_stop(force=True)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    with tempfile.TemporaryDirectory() as directory:
        asyncio.run(run(directory))
