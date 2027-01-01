"""Run the shipped recorder package inside Home Assistant on simulated outages.

Only the clock is simulated: the time_pattern trigger becomes a test event and
utcnow() follows it. Triggers, templates, persistence and restarts are real.
"""

import asyncio
import copy
import json
import re
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from homeassistant import bootstrap, config_entries, loader
from homeassistant.components.template.config import async_validate_config
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import restore_state
from homeassistant.setup import async_setup_component
from homeassistant.util.yaml import load_yaml

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "battery_forecast_recorder.yaml"
SOC = "sensor.inverter_battery"
POWER = "sensor.inverter_battery_power"
LOAD = "sensor.inverter_load_power"
GRID = "binary_sensor.inverter_grid"
RESERVE = "number.inverter_battery_shutdown_soc"
WINDOW = "input_select.inverter_runtime_avg_window"
TRACKER = "sensor.battery_forecast_recorder"
HORIZONS = {15: "15_min", 60: "1_h", 180: "3_h", 360: "6_h"}
RATE = 100 * 720 * 1.07 / 14400  # percentage points per hour at 720 W


class Clock:
    def __init__(self):
        self.now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)

    def __call__(self):
        return self.now


class House:
    """One Home Assistant process with synthetic source sensors."""

    def __init__(self, directory, clock):
        self.directory, self.clock = directory, clock

    async def start(self, **states):
        self.hass = hass = HomeAssistant(self.directory)
        hass.config.skip_pip = True
        loader.async_setup(hass)
        hass.config_entries = config_entries.ConfigEntries(hass, {})
        await bootstrap.async_load_base_functionality(hass)
        hass.set_state(CoreState.not_running)
        config = load_yaml(str(FILE))
        triggers = config["template"][0]["triggers"]
        assert triggers[0] == {"trigger": "time_pattern", "minutes": "/1"}
        checked = await async_validate_config(hass, copy.deepcopy(config))
        assert len(checked["template"]) == 2, "shipped file must validate unmodified"
        triggers[0] = {"trigger": "event", "event_type": "test_tick"}
        self.put(**{"soc": 90, "power": 800, "load": 720, "grid": "off", "reserve": 10,
                    "window": "15 min", "avg": 720, **states})
        assert await async_setup_component(hass, "template", config)
        await hass.async_start()
        await hass.async_block_till_done()
        return self

    async def stop(self):
        await restore_state.async_get(self.hass).async_dump_states()
        await self.hass.async_stop(force=True)

    def put(self, **values):
        ids = {"soc": SOC, "power": POWER, "load": LOAD, "grid": GRID, "reserve": RESERVE,
               "window": WINDOW, "avg": "sensor.inverter_load_power_15m_avg",
               "avg60": "sensor.inverter_load_power_60m_avg"}
        for key, value in values.items():
            self.hass.states.async_set(ids[key], str(value))

    async def set(self, **values):
        self.put(**values)
        await self.hass.async_block_till_done()

    async def tick(self, seconds=60, **values):
        self.clock.now += timedelta(seconds=seconds)
        if values:
            await self.set(**values)
        self.hass.bus.async_fire("test_tick")
        await self.hass.async_block_till_done()

    async def discharge(self, minutes, soc, rate):
        for minute in range(1, minutes + 1):
            await self.tick(soc=round(soc - rate * minute / 60, 3))

    def attr(self, entity, name):
        return self.hass.states.get(entity).attributes.get(name)

    @property
    def pending(self):
        return self.attr(TRACKER, "pending")

    def count(self, minutes):
        return int(self.hass.states.get(f"sensor.battery_forecast_checks_{HORIZONS[minutes]}").state)

    def results(self, minutes):
        return self.attr(f"sensor.battery_forecast_checks_{HORIZONS[minutes]}", "results")

    def interrupted(self, minutes):
        return self.attr(f"sensor.battery_forecast_checks_{HORIZONS[minutes]}", "interrupted")

    def error(self, minutes):
        return self.hass.states.get(f"sensor.battery_forecast_error_{HORIZONS[minutes]}")

    @property
    def reason(self):
        return (self.attr(TRACKER, "last_interruption") or {}).get("reason")


async def full_outage(house):
    assert set(house.pending) == {"15", "60", "180", "360"}
    for minutes in HORIZONS:
        assert house.pending[str(minutes)]["predicted"] == round(90 - RATE * minutes / 60, 2)
        assert house.error(minutes).state == "unknown"
    first = copy.deepcopy(house.pending["360"])
    # The battery drains 1 pp per hour faster than predicted while the average stays put.
    await house.discharge(180, 90, RATE + 1)
    assert house.pending["360"] == first, "a prediction must stay fixed"
    await house.discharge(180, 90 - 3 * (RATE + 1), RATE + 1)
    for minutes, checks in {15: 24, 60: 6, 180: 2, 360: 1}.items():
        assert house.count(minutes) == len(house.results(minutes)) == checks
        assert house.interrupted(minutes) == 0
        error = house.error(minutes)
        assert abs(float(error.state) - minutes / 60) < 0.02, error
        assert error.attributes["checks"] == checks
        assert abs(error.attributes["bias"] - minutes / 60) < 0.02
        assert error.attributes["unit_of_measurement"] == "pp"
    assert house.results(360)[0]["predicted"] == first["predicted"]
    assert house.results(360)[0]["settings"] == "15 min, 14400 Wh, x1.07"
    print("PASS all four horizons with fixed predictions and no overlap")


async def interruptions(house):
    async def fresh():
        await house.set(grid="off", power=800, load=720, soc=80, reserve=10, avg=720)
        await house.tick()
        assert set(house.pending) == {"15", "60", "180", "360"}

    async def dropped(reason, before):
        assert house.reason == reason, (house.reason, reason)
        assert [house.interrupted(m) for m in HORIZONS] == [n + 1 for n in before]
        assert [house.count(m) for m in HORIZONS] == counts

    counts = [house.count(m) for m in HORIZONS]
    cases = [
        ("grid changed", {"grid": "on"}, {"grid": "off"}),
        ("invalid reading or no discharge", {"soc": "unavailable"}, {"soc": 80}),
        ("invalid reading or no discharge", {"power": -500}, {"power": 800}),
        ("invalid reading or no discharge", {"load": "unknown"}, {"load": 720}),
        ("invalid reading or no discharge", {"reserve": "unavailable"}, {"reserve": 10}),
        ("charge rose", {"soc": 81}, {"soc": 81}),
    ]
    for reason, change, back in cases:
        await fresh()
        before = [house.interrupted(m) for m in HORIZONS]
        # Both changes happen between two minute samples.
        await house.set(**change)
        await house.set(**back)
        await dropped(reason, before)
        await house.set(grid="on")
        assert house.pending == {} and house.hass.states.get(TRACKER).state == "idle"
    await fresh()
    before = [house.interrupted(m) for m in HORIZONS]
    await house.tick(reserve=20)
    await dropped("reserve changed", before)
    for seconds in (91, 7200, -5):
        await house.set(grid="on")
        await fresh()
        before = [house.interrupted(m) for m in HORIZONS]
        await house.tick(seconds)
        await dropped("observation gap", before)
    await house.set(grid="on")

    # Raise the reserve 15 seconds after a sample and restore it 15 seconds later.
    await fresh()
    before = [house.interrupted(m) for m in HORIZONS]
    house.clock.now += timedelta(seconds=15)
    await house.set(reserve=20)
    await dropped("reserve changed", before)
    house.clock.now += timedelta(seconds=15)
    await house.set(reserve=10)
    await house.tick(30)
    assert house.pending["15"]["due"] == int(house.clock.now.timestamp()) + 900, "a new check starts with the next sample"
    for _ in range(14):
        await house.tick()
    await dropped("reserve changed", before)  # the original deadline passes without a result
    await house.set(grid="on")
    # Both changes can arrive before the first one is handled.
    await fresh()
    before = [house.interrupted(m) for m in HORIZONS]
    house.put(reserve=20)
    house.put(reserve=10)
    await house.hass.async_block_till_done()
    await dropped("reserve changed", before)
    await house.set(grid="on")
    # The same value in another form, new attributes or a new entity are no change.
    await fresh()
    before = [house.interrupted(m) for m in HORIZONS]
    pending = copy.deepcopy(house.pending)
    house.hass.states.async_set(RESERVE, "10", {"friendly_name": "Reserve"})
    await house.hass.async_block_till_done()
    await house.set(reserve="10.0")
    await house.set(reserve=10)
    await house.tick(30)
    assert house.pending == pending and [house.interrupted(m) for m in HORIZONS] == before
    # An unavailable reserve is an invalid reading. Its return is no second interruption.
    await house.set(reserve="unavailable")
    await dropped("invalid reading or no discharge", before)
    await house.set(reserve=10)
    await house.tick(30)
    await dropped("invalid reading or no discharge", before)
    assert set(house.pending) == {"15", "60", "180", "360"}
    before = [house.interrupted(m) for m in HORIZONS]
    house.hass.states.async_remove(RESERVE)
    await house.hass.async_block_till_done()
    await dropped("invalid reading or no discharge", before)
    await house.set(reserve=10)
    await house.tick(30)
    await dropped("invalid reading or no discharge", before)
    assert set(house.pending) == {"15", "60", "180", "360"}
    await house.set(grid="on")
    print("PASS brief and long interruptions, gaps and clock changes discard checks")

    # A sample more than 60 seconds after the deadline is not a result.
    await fresh()
    for _ in range(13):  # fresh() already used the first minute
        await house.tick()
    before = house.interrupted(15)
    await house.tick(59)
    await house.tick(62)
    assert house.count(15) == counts[0] and house.interrupted(15) == before + 1
    assert house.reason == "observation gap" and "60" in house.pending
    await house.set(grid="on")
    print("PASS late observations are not scored")


async def eligibility(house):
    states = house.hass.states
    before = states.get(TRACKER)
    for _ in range(3):
        await house.tick()
    assert states.get(TRACKER) is before, "no state writes while the grid is on"
    # The grid change itself starts a check, so the other readings go first.
    await house.set(soc=12, avg=720, grid="off")
    await house.tick()
    assert house.pending == {"15": house.pending["15"]}, "only 15 min stays above reserve"
    for avg in ("unavailable", "nan", 0):
        await house.set(grid="on")
        await house.set(avg=avg, grid="off")
        await house.tick()
        assert house.pending == {}
    await house.set(grid="on", avg=720, soc=80)
    print("PASS reserve limit, missing averages and a quiet idle state")


async def settings(house):
    old = float(house.error(15).state)
    counts = house.count(15)
    await house.set(soc=80, avg60=1440, grid="off")
    await house.tick()
    # The pending check keeps the settings it was made with.
    await house.set(window="60 min")
    for _ in range(15):
        await house.tick()
    assert house.count(15) == counts + 1
    assert house.results(15)[-1]["settings"] == "15 min, 14400 Wh, x1.07"
    assert house.error(15).state == "unknown", "results must not mix averaging windows"
    for _ in range(15):
        await house.tick()
    assert house.results(15)[-1]["settings"] == "60 min, 14400 Wh, x1.07"
    assert house.error(15).attributes["checks"] == 1
    assert float(house.error(15).state) == round(RATE / 2, 2)
    await house.set(window="15 min", grid="on")
    await house.tick()
    assert house.error(15).attributes["checks"] == counts + 1 and float(house.error(15).state) != old
    print("PASS averaging windows keep separate results")


async def restart(house, directory, clock):
    await house.set(window="5 min", grid="off", soc=80)
    await house.set(window="15 min")
    await house.tick()
    assert house.pending
    saved = {m: (house.count(m), house.results(m), house.interrupted(m)) for m in HORIZONS}
    # No result exists for this window, so the error sensors are unknown when saved.
    await house.set(window="30 min")
    await house.tick()
    assert house.error(15).state == "unknown"
    await house.stop()
    clock.now += timedelta(seconds=20)
    house = await House(directory, clock).start(soc=80)
    for minutes, (count, results, dropped) in saved.items():
        assert house.count(minutes) == count and house.results(minutes) == results
        assert house.interrupted(minutes) == dropped + 1, "even a 20 second restart interrupts"
    assert house.reason == "restart"
    assert house.error(15).attributes["checks"] > 0
    due = int(clock.now.timestamp()) + 900
    assert house.pending["15"]["due"] == due, "a new check starts from the restart"
    print("PASS restart keeps results and discards unfinished checks")
    return house


async def bounded(house):
    await house.set(avg=10, soc=100)
    before = house.count(15)
    for _ in range(100 * 15):
        await house.tick()
    assert house.count(15) >= before + 99 and len(house.results(15)) == 96
    for minutes in HORIZONS:
        entity = house.hass.states.get(f"sensor.battery_forecast_checks_{HORIZONS[minutes]}")
        assert len(json.dumps(dict(entity.attributes))) < 16384, "Recorder attribute limit"
    print("PASS 96 result limit within the Recorder attribute size")


def read_only():
    text = FILE.read_text(encoding="utf-8")
    config = load_yaml(str(FILE))
    assert set(config) == {"template"}
    steps = config["template"][0]["actions"]
    assert all(set(step) == {"variables"} for step in steps), "no actions may be called"
    assert steps[0]["variables"] == {"capacity_wh": 14400, "loss": 1.07}
    package = load_yaml(str(ROOT / "battery_forecast.yaml"))
    runtime = next(row for row in package["template"][0]["sensor"] if row["name"] == "Inverter Battery Runtime")
    assert steps[0]["variables"] == runtime["variables"], "both files must ship with the same calibration"
    names = {row["name"].lower().replace(" ", "_") for block in config["template"] for row in block["sensor"]}
    used = set(re.findall(r"\b(?:sensor|binary_sensor|number|input_select)\.[a-z0-9_]+", text))
    own = {entity for entity in used if entity.startswith("sensor.battery_forecast_")}
    assert {entity.removeprefix("sensor.") for entity in own} <= names
    assert used - own == {SOC, POWER, LOAD, GRID, RESERVE, WINDOW, "sensor.inverter_load_power_"}
    print("PASS read-only package with the documented calibration and sources")


async def run(directory):
    read_only()
    clock = Clock()
    with patch("homeassistant.util.dt.utcnow", clock):
        house = await House(directory, clock).start()
        await full_outage(house)
        await house.set(grid="on")
        await interruptions(house)
        await eligibility(house)
        await settings(house)
        house = await restart(house, directory, clock)
        await bounded(house)
        await house.stop()


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    with tempfile.TemporaryDirectory(dir=ROOT, prefix=".recorder-test-") as directory:
        asyncio.run(run(directory))
