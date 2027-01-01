"""Run the shipped notification blueprint inside Home Assistant on simulated outages.

Only the clock is simulated: the one-minute delay becomes a test event and
utcnow() and now() follow it. Triggers, templates, reloads and restarts are real. The
notification action is a fake service that records its calls.
"""

import asyncio
import logging
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from homeassistant import bootstrap, config, config_entries, loader
from homeassistant.components.blueprint.models import Blueprint
from homeassistant.components.blueprint.schemas import BLUEPRINT_SCHEMA
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import restore_state
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from homeassistant.util.yaml import dump, load_yaml, parse_yaml

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "battery_shortfall_notification.yaml"
TICK = 'delay: "00:01:00"'
KYIV = ZoneInfo("Europe/Kyiv")
IDS = {
    "grid": "binary_sensor.example_grid",
    "runtime": "sensor.example_runtime",
    "load": "sensor.example_load_15m_avg",
    "electricity": "sensor.example_electricity",
    "next_outage": "sensor.example_next_planned_outage",
    "next_connectivity": "sensor.example_next_connectivity",
    "status_today": "sensor.example_status_today",
    "status_tomorrow": "sensor.example_status_tomorrow",
}
APPLIES, WAITING = "schedule_applies", "waiting_for_schedule"


def kyiv(hour, minute=0, day=15, month=1):
    return datetime(2026, month, day, hour, minute, tzinfo=KYIV)


class Clock:
    now = kyiv(18).astimezone(UTC)

    def utcnow(self):
        return self.now

    def local(self, time_zone=None):
        return self.now.astimezone(time_zone or dt_util.DEFAULT_TIME_ZONE)


class House:
    """One Home Assistant process with synthetic readings and a fake notifier."""

    def __init__(self, directory, clock):
        self.directory, self.clock = Path(directory), clock
        self.calls, self.fail = [], False

    def configure(self, tick="wait_for_trigger: [{trigger: event, event_type: test_tick}]", **inputs):
        """Write the blueprint and one automation, as the UI would."""
        text = FILE.read_text(encoding="utf-8")
        assert text.count(TICK) == 1
        target = self.directory / "blueprints/automation/shortfall.yaml"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text.replace(TICK, tick), encoding="utf-8")
        action = [{"action": "test.notify", "data": {"message": "{{ message }}"}}]
        automation = {"id": "shortfall", "alias": "Shortfall", "use_blueprint": {
            "path": "shortfall.yaml", "input": {**IDS, "notify": action, **inputs}}}
        (self.directory / "configuration.yaml").write_text(dump({"automation": [automation]}), encoding="utf-8")

    async def start(self, zone="Europe/Kyiv", **states):
        self.hass = hass = HomeAssistant(str(self.directory))
        hass.config.skip_pip = True
        await hass.config.async_set_time_zone(zone)
        loader.async_setup(hass)
        hass.config_entries = config_entries.ConfigEntries(hass, {})
        await bootstrap.async_load_base_functionality(hass)
        hass.set_state(CoreState.not_running)

        async def notify(call):
            self.calls.append(call.data["message"])
            if self.fail:
                raise HomeAssistantError("the phone is offline")

        hass.services.async_register("test", "notify", notify)
        self.put(**states)
        assert await async_setup_component(hass, "automation", await config.async_hass_config_yaml(hass))
        await hass.async_start()
        await self.settle()
        assert hass.states.get("automation.shortfall").state == "on", "invalid configuration"
        return self

    async def stop(self):
        await restore_state.async_get(self.hass).async_dump_states()
        await self.hass.async_stop(force=True)

    async def reload(self):
        await self.hass.services.async_call("automation", "reload", blocking=True)
        await self.settle()

    @property
    def running(self):
        return self.hass.states.get("automation.shortfall").attributes["current"]

    async def settle(self):
        # async_block_till_done would wait for the run that lasts all outage.
        for _ in range(30):
            await asyncio.sleep(0)

    def put(self, end=None, slot_start=None, slot_end=None, **values):
        if end:
            values["next_connectivity"] = end.astimezone(UTC).isoformat()
        for key, value in values.items():
            attributes = {}
            if value in ("normal", "outage"):  # the integration reports slots in Kyiv time
                slot_end = (slot_end or self.clock.now + timedelta(minutes=30)).astimezone(KYIV)
                slot_start = (slot_start or min(self.clock.now, slot_end - timedelta(minutes=30))).astimezone(KYIV)
                attributes = {"event_start": slot_start.isoformat(), "event_end": slot_end.isoformat()}
            if isinstance(value, datetime):
                value = value.astimezone(UTC).isoformat()
            self.hass.states.async_set(IDS[key], str(value), attributes)

    async def set(self, **values):
        self.put(**values)
        await self.settle()

    async def run(self, minutes, short=None, **values):
        """Advance the clock, optionally holding the shortfall in minutes."""
        for _ in range(minutes):
            self.clock.now += timedelta(minutes=1)
            if short is not None:
                end = datetime.fromisoformat(self.hass.states.get(IDS["next_connectivity"]).state)
                values["runtime"] = (end - self.clock.now).total_seconds() / 3600 - short / 60
            await self.set(**values)
            self.hass.bus.async_fire("test_tick")
            await self.settle()

    async def outage(self, now=None, **values):
        """Restore the grid, then begin an outage one hour short of the return."""
        await self.run(11, grid="on")
        self.calls.clear()
        self.clock.now = (now or kyiv(18)).astimezone(UTC)
        state = {"electricity": "outage", "load": 720, "runtime": 1, "end": kyiv(20),
                 "next_outage": kyiv(4, day=16), "status_today": APPLIES, "status_tomorrow": WAITING}
        await self.set(**{**state, **values})
        await self.set(grid=values.get("grid", "off"))


async def real_minute():
    """Run the shipped file on the real clock past the start of a minute, without a simulated tick."""
    class Loops(logging.Handler):
        count = 0

        def emit(self, record):
            self.count += "Iteration" in record.getMessage()

    loops, log = Loops(), logging.getLogger("homeassistant.components.automation")
    clock = Clock()
    clock.now = datetime.now(UTC)
    with tempfile.TemporaryDirectory() as directory:
        house = House(directory, clock)
        house.configure(tick=TICK)
        await house.start(grid="on")
        level = log.level
        log.addHandler(loops)
        log.setLevel(logging.DEBUG)
        await house.set(grid="off")
        assert house.running == 1
        await asyncio.sleep(62 - datetime.now().second + 1)
        log.removeHandler(loops)
        log.setLevel(level)
        await house.stop()
    # Home Assistant stops a loop after 10,000 rounds, so one a minute lasts a week.
    assert 1 <= loops.count <= 3, f"{loops.count} rounds in about a minute"
    print("PASS one round a minute on the real clock")


def shipped_file():
    text = FILE.read_text(encoding="utf-8")
    data = load_yaml(str(FILE))
    blueprint = Blueprint(data, expected_domain="automation", schema=BLUEPRINT_SCHEMA)
    assert blueprint.validate() is None
    imported = parse_yaml(blueprint.yaml())  # what the import dialog saves
    assert {**imported, "blueprint": 0} == {**data, "blueprint": 0}
    assert imported["blueprint"]["input"].keys() == data["blueprint"]["input"].keys()
    defaults = {key: row["default"] for key, row in blueprint.inputs.items() if "default" in row}
    assert defaults == {"persistence": 5, "growth": 30}, "nothing may be sent by default"
    assert set(blueprint.inputs) == {*IDS, "persistence", "growth", "notify"}
    assert "action:" not in text.split("\nactions:")[1], "only the user's action may be called"
    assert text.count("!input notify") == 1
    print("PASS valid blueprint that calls nothing but the chosen action")


async def positive(house):
    await house.outage()
    await house.run(4, 60)
    assert house.calls == [], "the shortfall must persist"
    await house.run(1, 60)
    assert house.calls == [
        "The battery may run out about 1 h 00 min before power is due back at 20:00. "
        "Keep the average load under 340 W to last until then. It is 720 W now."], house.calls
    # The other sensors can lag behind an outage that has just begun.
    await house.outage(electricity="normal", next_outage=kyiv(17, 55))
    await house.run(5, 60)
    assert len(house.calls) == 1
    print("PASS alert with return time, shortfall and sustainable load")


async def silent(house):
    cases = {
        "battery lasts": {"runtime": 3},
        "grid on": {"grid": "on"},
        "grid unknown": {"grid": "unavailable"},
        "emergency shutdowns": {"status_today": "emergency_shutdowns"},
        "today unpublished": {"status_today": WAITING},
        "no outages today": {"status_today": "no_outages"},
        "status unknown": {"status_today": "unavailable"},
        "outside the planned hours": {"electricity": "normal"},
        "unscheduled, next outage today": {"electricity": "normal", "next_outage": kyiv(18, 30)},
        **{f"electricity {value}": {"electricity": value, "next_outage": kyiv(17, 55)}
           for value in ("unavailable", "unknown", "emergency")},
        "return time passed": {"end": kyiv(17, 59)},
        "return time unknown": {"next_connectivity": "unknown", "end": None},
        "tomorrow's part unconfirmed": {"end": kyiv(4, day=16)},
        "tomorrow's part suspended": {"end": kyiv(4, day=16), "status_tomorrow": "emergency_shutdowns"},
        **{f"runtime {value}": {"runtime": value} for value in ("unavailable", "unknown", "nan", "inf", -1)},
        **{f"load {value}": {"load": value} for value in ("unavailable", "unknown", "nan", "inf", 0, -5)},
    }
    for name, change in cases.items():
        await house.outage(**change)
        await house.run(8)
        assert house.calls == [], (name, house.calls)
        assert house.running == (0 if change.get("grid") else 1), name
    # The same readings without the obstacle do alert.
    await house.outage()
    await house.run(8)
    assert len(house.calls) == 1
    print(f"PASS {len(cases)} silent cases")


async def persistence(house):
    await house.outage()
    # The first sample below starts the wait, so five minutes later is the sixth.
    for change in ({"runtime": 3}, {"runtime": "unavailable"}, {"status_today": "emergency_shutdowns"},
                   {"grid": "unavailable"}):
        await house.run(4, 60)
        await house.run(1, **change)
        await house.set(status_today=APPLIES, grid="off")
        assert house.calls == [], change
    await house.run(5, 60)
    assert house.calls == []
    await house.run(1, 60)
    assert len(house.calls) == 1
    # Power can stay off past the planned return until a longer schedule arrives.
    await house.outage(end=kyiv(18, 4), runtime=0.5)
    await house.run(8)
    assert house.calls == []
    await house.set(end=kyiv(20))
    await house.run(6, 60)
    assert len(house.calls) == 1
    print("PASS persistence restarts after every interruption")


async def repeats(house):
    await house.outage(end=kyiv(23))
    await house.run(30, 60)
    # A dip, a template reload or a brief grid sensor failure is not a new outage.
    await house.run(3, 0)
    await house.run(3, runtime="unavailable")
    await house.run(1, grid="unavailable")
    await house.run(10, 60, grid="off")
    await house.run(10, 89)
    await house.run(5, 90)
    await house.run(1, 80)
    await house.run(5, 90)
    assert len(house.calls) == 1, house.calls
    await house.run(1, 90)
    assert len(house.calls) == 2 and "1 h 30 min" in house.calls[1]
    await house.run(10, 119)
    assert len(house.calls) == 2, "growth counts from the last alert"
    await house.outage()
    await house.run(5, 60)
    assert len(house.calls) == 1, "a new outage alerts again"
    # A failed notification must not end the run or repeat every minute.
    await house.outage()
    house.fail = True
    await house.run(20, 60)
    assert len(house.calls) == 1
    house.fail = False
    await house.run(6, 90)
    assert len(house.calls) == 2
    print("PASS one alert per outage unless the shortfall grows")


async def unstable(house):
    await house.outage(end=kyiv(23))
    await house.run(5, 60)
    assert len(house.calls) == 1
    for _ in range(3):
        await house.run(2, 60, grid="on")
        await house.run(7, 60, grid="off")
    # Ten minutes count from the last return, and a larger shortfall is not sent meanwhile.
    await house.run(6, 200, grid="on")
    await house.run(1, 60, grid="off")
    await house.run(10, 200, grid="on")
    assert house.running == 1
    await house.run(10, 60, grid="off")
    assert len(house.calls) == 1, "short returns are not new outages"
    # Growth still counts from the alert before the return.
    await house.run(2, 60, grid="on")
    await house.run(6, 90, grid="off")
    assert len(house.calls) == 2 and "1 h 30 min" in house.calls[1], house.calls
    await house.run(10, 200, grid="on")
    assert house.running == 1
    await house.run(1, 200)
    assert house.running == 0 and len(house.calls) == 2
    await house.set(grid="off")
    await house.run(4, 60)
    assert len(house.calls) == 2
    await house.run(1, 60)
    assert len(house.calls) == 3, "a new outage alerts again"
    print("PASS short returns keep the memory and ten minutes with the grid end it")


async def midnight(house):
    end = kyiv(0, day=16)
    until = {"Europe/Kyiv": "00:00 on 16 Jan", "UTC": "22:00"}[house.hass.config.time_zone]
    for tomorrow in (WAITING, "emergency_shutdowns", "unavailable"):
        await house.outage(kyiv(22), end=end, status_tomorrow=tomorrow)
        await house.run(5, 60)
        assert house.calls == [
            f"The battery may run out about 1 h 00 min before {until}. Power is off at least until then, "
            "possibly longer: no schedule applies after that yet. "
            "Keep the average load under 340 W to last until then. It is 720 W now."], house.calls
    # The published schedule extends the outage, so the shortfall grows.
    await house.set(end=kyiv(4, day=16), status_tomorrow=APPLIES)
    await house.run(6, 300)
    assert len(house.calls) == 2 and "power is due back at 0" in house.calls[1]
    for tomorrow in ("no_outages", APPLIES):
        await house.outage(kyiv(22), end=end, status_tomorrow=tomorrow)
        await house.run(5, 60)
        assert len(house.calls) == 1 and f"due back at {until}." in house.calls[0], house.calls
    # The day after tomorrow is never published.
    await house.outage(kyiv(22), end=kyiv(0, day=17), slot_end=end, status_tomorrow=APPLIES)
    await house.run(5, 60)
    until = {"Europe/Kyiv": "00:00 on 17 Jan", "UTC": "22:00 on 16 Jan"}[house.hass.config.time_zone]
    assert house.calls == [
        f"The battery may run out about 1 h 00 min before {until}. Power is off at least until then, "
        "possibly longer: no schedule applies after that yet. "
        "Keep the average load under 690 W to last until then. It is 720 W now."], house.calls
    # Days are Kyiv days: 01:00 there is still the previous day in UTC.
    await house.outage(kyiv(1), end=kyiv(4))
    await house.run(5, 60)
    assert len(house.calls) == 1 and "due back at" in house.calls[0]
    print(f"PASS midnight and the next day with Home Assistant in {house.hass.config.time_zone}")


async def stale_day(house):
    """Just after midnight the statuses can still describe yesterday and today."""
    old, new = kyiv(0), kyiv(4)  # the slot that ended at midnight and a current one
    for now, slot_end, tomorrow, minutes, alerts in (
        (kyiv(0, 5), new, WAITING, 24, 0),
        (kyiv(0, 5), new, "no_outages", 24, 0),
        (kyiv(0, 5), new, WAITING, 30, 1),  # the wait starts at 00:30
        (kyiv(0, 5), new, APPLIES, 5, 1),
        (kyiv(0, 5), old, APPLIES, 5, 1),
        (kyiv(1, 30), old, WAITING, 30, 0),
        (kyiv(1, 30), old, "emergency_shutdowns", 30, 0),
        (kyiv(1, 30), kyiv(1), WAITING, 5, 1),  # late refresh, but the same day
    ):
        await house.outage(now, end=new, slot_end=slot_end, status_tomorrow=tomorrow)
        await house.run(minutes, 60)
        assert len(house.calls) == alerts, (now, slot_end, tomorrow, house.calls)
    # Until the days move on, "tomorrow" may be the day that has just begun.
    for now, slot_end, certain in ((kyiv(0, 5), new, False), (kyiv(1, 30), old, False), (kyiv(0, 40), new, True)):
        await house.outage(now, end=kyiv(0, day=16), slot_end=slot_end, status_tomorrow=APPLIES)
        await house.run(5, 60)
        assert len(house.calls) == 1 and ("due back at" in house.calls[0]) == certain, (now, slot_end, house.calls)
    print(f"PASS yesterday's statuses after midnight with Home Assistant in {house.hass.config.time_zone}")


async def clock_change(house):
    """Kyiv moves to UTC+3 on 29 March and back to UTC+2 on 25 October, at 01:00 UTC."""
    zone = house.hass.config.time_zone
    spring, autumn = {"day": 29, "month": 3}, {"day": 25, "month": 10}
    for date in (spring, autumn):
        for tomorrow in (WAITING, "emergency_shutdowns"):
            slot = {"slot_start": kyiv(0, **date), "slot_end": kyiv(6, **date), "end": kyiv(6, **date)}
            for minute, silent in ((5, 29), (30, 4), (45, 4)):  # silent until 00:30, then the usual wait
                await house.outage(kyiv(0, minute, **date), **slot, status_tomorrow=tomorrow)
                await house.run(silent, 60)
                assert house.calls == [], (date, minute, tomorrow, house.calls)
                await house.run(1, 60)
                due = {"Europe/Kyiv": "06:00", "UTC": "03:00" if date is spring else "04:00"}[zone]
                assert len(house.calls) == 1 and house.calls[0].startswith(
                    f"The battery may run out about 1 h 00 min before power is due back at {due}"), house.calls
    # One slot covers the whole day, so its start has another offset than the evening.
    for date in (spring, autumn):
        end = kyiv(0, day=date["day"] + 1, month=date["month"])
        await house.outage(kyiv(23, 10, **date), slot_start=kyiv(0, **date), slot_end=end, end=end, runtime=0)
        await house.run(5, 30)
        assert len(house.calls) == 1 and "about 0 h 30 min before" in house.calls[0], house.calls
        assert "at least until then" in house.calls[0], house.calls
        # Midnight belongs to the next day, which begins 23 or 25 hours after this one.
        until = f"00:00 on {end:%d %b}" if zone == "Europe/Kyiv" else f"{end.astimezone(UTC):%H:%M}"
        assert f"before {until}. " in house.calls[0], house.calls
    print(f"PASS nights when the clocks change with Home Assistant in {zone}")


async def later_change(house):
    """The clocks change after the current slot, or only where Home Assistant is."""
    hass, zone = house.hass, house.hass.config.time_zone
    # Kyiv changes on 29 March and 25 October, New York on 8 March and 1 November.
    for day, month in ((29, 3), (25, 10), (8, 3), (1, 11), (5, 4), (18, 10)):
        midnight = kyiv(0, day=day, month=month)
        eve = midnight - timedelta(days=1)  # Same wall clock. Python adds days to local time.
        end = midnight + timedelta(days=1)
        for hour, certain in ((0, False), (23, True)):
            back = end if hour == 0 else midnight.replace(hour=hour)
            await house.outage(eve.replace(hour=22), slot_start=eve.replace(hour=20), slot_end=midnight, end=back,
                               status_tomorrow=APPLIES)
            await house.run(5, 60)
            local = back.astimezone(ZoneInfo(zone))
            today = house.clock.now.astimezone(ZoneInfo(zone)).date()
            until = f"{local:%H:%M}" if local.date() == today else f"{local:%H:%M on %d %b}"
            text = f"before power is due back at {until}. " if certain else f"before {until}. Power is off at least until then, "
            assert len(house.calls) == 1 and text in house.calls[0], (zone, back, house.calls)
    # A return time with the offset of Kyiv instead of UTC.
    await house.outage(kyiv(20, day=28, month=3), slot_start=kyiv(20, day=28, month=3), slot_end=kyiv(0, day=29, month=3),
                       status_tomorrow=APPLIES, runtime=13.08, end=None, next_connectivity="2026-03-30T00:00:00+03:00")
    assert hass.states.get(IDS["electricity"]).attributes["event_end"] == "2026-03-29T00:00:00+02:00"
    await house.run(5)
    assert len(house.calls) == 1 and "Power is off at least until then" in house.calls[0], house.calls
    print(f"PASS a clock change after the current slot with Home Assistant in {zone}")


async def floor(house):
    for load, runtime in ((45, 1), (720, 0), (90, 1)):
        await house.outage(load=load, runtime=runtime)
        await house.run(5, runtime=runtime)
        assert len(house.calls) == 1 and house.calls[0].endswith("Reducing the load alone is not enough.")
    await house.outage(load=110)
    await house.run(5, runtime=1)
    assert "under 50 W" in house.calls[0], house.calls
    print("PASS no load advice below the 50 W floor")


async def exact_energy(house):
    """Read the shipped runtime sensor, whose state is rounded to 0.01 h."""
    hass = house.hass
    sensor, load = "sensor.inverter_battery_runtime", "sensor.inverter_load_power_15m_avg"
    package = load_yaml(str(ROOT / "battery_forecast.yaml"))
    row = next(row for row in package["template"][0]["sensor"] if row["name"] == "Inverter Battery Runtime")
    hass.states.async_set("input_select.inverter_runtime_avg_window", "15 min")
    hass.states.async_set("sensor.inverter_load_power", "720")
    hass.states.async_set("number.inverter_battery_shutdown_soc", "10")
    hass.states.async_set("sensor.inverter_battery", "11")
    assert await async_setup_component(hass, "template", {"template": [{"sensor": [row]}]})
    await house.settle()
    house.configure(runtime=sensor, load=load)
    await house.reload()
    impossible = "Reducing the load alone is not enough."
    # 144 Wh last at most 2.88 h (172.8 min), because the forecast never assumes less than 50 W.
    for watts, minutes, runtime, advice in (
        (3800, 180, "0.04", impossible),
        (720, 168, "0.19", "Keep the average load under 40 W to last until then. It is 720 W now."),
        (720, 172, "0.19", "Keep the average load under 40 W to last until then. It is 720 W now."),
        (3800, 172, "0.04", "Keep the average load under 40 W to last until then. It is 3800 W now."),
        (720, 173, "0.19", impossible),
        (60, 173, "2.24", impossible),
        (3800, 60, "0.04", "Keep the average load under 130 W to last until then. It is 3800 W now."),
    ):
        hass.states.async_set(load, str(watts))
        await house.outage(end=kyiv(18, 5) + timedelta(minutes=minutes))
        await house.run(5)
        assert hass.states.get(sensor).state == runtime, hass.states.get(sensor)
        assert len(house.calls) == 1 and house.calls[0].endswith(advice), (watts, minutes, house.calls)
    # An older copy of the package has only the rounded state. Never suggest an impossible load.
    house.configure()
    await house.reload()
    for watts, minutes, runtime, advice in (
        (3800, 180, 0.04, impossible),
        (720, 120, 0.19, "Keep the average load under 60 W to last until then. It is 720 W now."),
    ):
        await house.outage(load=watts, runtime=runtime, end=kyiv(18, 5) + timedelta(minutes=minutes))
        await house.run(5)
        assert len(house.calls) == 1 and house.calls[0].endswith(advice), (watts, minutes, house.calls)
    print("PASS load advice on both sides of the longest possible runtime")


async def reload(house):
    await house.outage()
    await house.run(5, 60)
    await house.reload()
    await house.run(10, 60)
    assert len(house.calls) == 1, "reloading an unchanged automation keeps the run"
    house.configure(persistence=3)
    await house.reload()
    await house.run(2, 60)
    assert len(house.calls) == 1
    await house.run(10, 60)
    assert len(house.calls) == 2, "an edited automation starts again"
    await house.run(11, grid="on")
    house.configure(persistence=4)
    await house.reload()
    assert house.running == 0, "nothing runs while the grid is on"
    print("PASS automation reloads")


async def restart(house):
    house.configure()
    await house.reload()
    await house.outage()
    await house.run(3, 60)
    for alerts in (0, 1):
        assert len(house.calls) == alerts
        states = {key: house.hass.states.get(entity).state for key, entity in IDS.items()}
        await house.stop()
        house.calls.clear()
        await house.start(**states)
        await house.run(4, 60)
        assert house.calls == [], "persistence starts again after a restart"
        await house.run(10, 60)
        assert len(house.calls) == 1, "one alert after a restart"
    # Readings that arrive after the start are enough.
    await house.stop()
    house.calls.clear()
    await house.start(**{**states, "grid": "unavailable", "runtime": "unknown"})
    await house.run(2)
    await house.run(6, 60, grid="off")
    assert len(house.calls) == 1
    print("PASS restarts before and after an alert")


async def main(directory):
    shipped_file()
    clock = Clock()
    with patch.multiple(dt_util, utcnow=clock.utcnow, now=clock.local):
        house = House(directory, clock)
        house.configure(tick=TICK)
        try:
            await house.start(grid="on")  # the unmodified file must load
            house.configure()
            await house.reload()
            for check in (positive, silent, persistence, repeats, unstable, midnight, stale_day, clock_change, later_change, floor, exact_energy, reload, restart):
                await check(house)
            await house.hass.config.async_set_time_zone("UTC")
            await midnight(house)
            await stale_day(house)
            await clock_change(house)
            await later_change(house)
            await house.hass.config.async_set_time_zone("America/New_York")
            await later_change(house)
        finally:
            await house.stop()


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    logging.getLogger("homeassistant.components.automation").setLevel(logging.CRITICAL)
    with tempfile.TemporaryDirectory(prefix="notification-test-") as directory:
        asyncio.run(main(directory))
    asyncio.run(real_minute())
