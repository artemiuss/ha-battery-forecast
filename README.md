# Battery Forecast

[Project catalog](https://artemiuss.github.io/ha-power-suite/) · [Installation diagnostics](https://github.com/artemiuss/ha-power-suite/blob/main/docs/diagnostics.md)

Estimate how long the house could run if the grid failed now, see when charging should finish and review recent grid outages. The outage history is also available as a [separate card](#grid-outages-card).

[![CI](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/ci.yml)
[![HACS validation](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/hacs.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/hacs.yml)
[![Release](https://img.shields.io/github/v/release/artemiuss/ha-battery-forecast)](https://github.com/artemiuss/ha-battery-forecast/releases/latest)

[Download the latest release](https://github.com/artemiuss/ha-battery-forecast/releases/latest) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

![Battery Forecast with simulated readings](docs/preview.png)

## Discharge projection and forecast error

The chart shows the charge now, halfway through the estimated runtime and at the configured reserve. The horizontal axis shows elapsed time. The line assumes constant household demand and no incoming energy. It uses the same averaging window, capacity and loss settings as the runtime estimate. It disappears when there is no load or less than a minute of backup remains.

### How much does the load matter?

Open **Details** on the card to see two rows that show how long the same battery would last with **20% more** or **20% less** demand. For example, 720 W becomes 864 W or 576 W. Both scenarios use the selected load window, reserve, losses and 50 W minimum draw. They show sensitivity to a fixed change in consumption. Actual runtime can fall outside this range.

### Checking accuracy

![Simulated outage with four forecast horizons](docs/forecast-error.png)

During an outage the card predicts battery charge **15 minutes, 1 hour, 3 hours and 6 hours ahead**. It starts each check only if the current estimate reaches that horizon above or at reserve. Each prediction stays fixed as load changes. The first observation within a minute after the deadline supplies the result.

Under **Details** the card shows how far its forecasts are usually off. This is the mean absolute error in percentage points of charge. A forecast of 78% and an observed 77% give an error of 1%. Each horizon has its own count and uses its latest 96 completed checks, with no overlap within that horizon. Consider the count when interpreting long forecasts. This measures error in remaining charge. It cannot tell you the exact time of shutdown.

Keep the card open and connected during discharge, or use the [optional recorder](#record-forecast-accuracy-with-the-dashboard-closed). Grid restoration, charging, nonpositive discharge power, invalid readings, rising charge, a reserve change or an observation gap over 90 seconds interrupt a check. Reloading the card discards unfinished checks. The checks require no extra Recorder queries.

**Clear history** removes the results for the current configuration. By default the browser stores only the completed absolute errors in local storage, keyed by Home Assistant user, entity IDs, averaging window, capacity, loss multiplier and calibration mode. Other browsers have separate histories. To keep results in memory only, clear existing results first and turn off **Keep completed forecast errors in this browser** in the editor (or set `remember_errors: false`). If browser storage is blocked or full, scoring continues for the session.

## Record forecast accuracy with the dashboard closed

The optional package [battery_forecast_recorder.yaml](battery_forecast_recorder.yaml) runs the same 15 minute, 1 hour, 3 hour and 6 hour checks inside Home Assistant. It samples once a minute and whenever the battery percentage changes, day and night, with no browser open. It needs [battery_forecast.yaml](battery_forecast.yaml) for the load averages and window selector. It only reads entities. It calls no actions and works independently of the dashboard card, whose browser results stay separate.

### Install the recorder

1. Install the [YAML examples](#install-the-yaml-examples) first. Your existing package, helpers, card and calibration need no changes.
2. Get `battery_forecast_recorder.yaml` for your installed version. On GitHub, switch the branch selector to the release tag, or open the **Source code** archive of that release. Copy the file into `config/packages/` next to `battery_forecast.yaml`. HACS and the offline setup page do not install or customize this file.
3. Replace the five source IDs throughout the file with the ones in your package. Match whole IDs, because `sensor.inverter_battery` is also the start of `sensor.inverter_battery_power`. Leave `sensor.inverter_load_power_` in the line marked **Do not rename this prefix** unchanged. It refers to the averages created by your main package. Copy `capacity_wh` and `loss` from your **Inverter Battery Runtime** sensor. The defaults are **14400** and **1.07**. The recorder follows the averaging window you select in **Average load window**.
4. Check the configuration and restart Home Assistant. **Battery Forecast Recorder** should show `idle` while the grid is on. During an outage it should change to `checking` within a minute or two of battery discharge. If it stays `idle`, check the IDs from step 3 and that the selected load average has a value.

### See the results

| Entity | Meaning |
|---|---|
| sensor.battery_forecast_error_15_min, _1_h, _3_h, _6_h | Mean absolute error in percentage points for the current settings. `checks` is the number of results behind it. A positive `bias` means the battery drained faster than predicted. |
| sensor.battery_forecast_checks_15_min, _1_h, _3_h, _6_h | Total completed checks. `results` lists the latest 96 with time, prediction, actual charge, error and settings. `interrupted` counts discarded checks. |
| sensor.battery_forecast_recorder | `checking` or `idle`, with unfinished checks and the last interruption with its reason. |

Open an entity to see its attributes, or add a card:

```yaml
type: entities
title: Forecast error
entities:
  - sensor.battery_forecast_error_15_min
  - sensor.battery_forecast_error_1_h
  - sensor.battery_forecast_error_3_h
  - sensor.battery_forecast_error_6_h
  - sensor.battery_forecast_recorder
```

An error sensor stays `unknown` until a check completes with the current window, capacity and loss multiplier. Results from other settings are kept and count again if you switch back. All settings share the 96 result limit for each horizon.

### Restarts, gaps and limitations

- Checks run only while the grid is off and the battery is discharging. Without outages there are no results. A 6 hour result needs six uninterrupted hours.
- Each prediction uses only readings available when it starts and stays fixed. The first sample within 60 seconds after the deadline is the result. Checks for one horizon never overlap.
- A restart, a template reload, a grid change, charging, an invalid reading, rising charge, a changed reserve (even if restored at once) or more than 90 seconds between samples discards unfinished checks. Nothing is filled in afterwards. Time when Home Assistant was off or readings were unavailable was not observed.
- Completed checks tend to come from steady discharge, so the error can look better than it would across all outages. Compare `interrupted` with the number of completed checks.
- Home Assistant and the inverter connection need backup power. If a sensor silently repeats an old value, the recorder cannot tell. Sensors that report whole percentages limit the precision of each result.
- Home Assistant saves restored sensors every 15 minutes and on a normal shutdown. A crash or power loss can lose results completed since the last save.

### Remove the recorder

Delete `battery_forecast_recorder.yaml`, check the configuration and restart. Nothing else depends on it. Home Assistant forgets the saved results after about seven days without the package, so copy `results` first if you need them.

## Grid outages over the last seven days

Expand **Grid outages · last 7 days** at the bottom of the dashboard card. The chart has one row for each day, with the time without the grid in red and the hours on the right. Choose an outage in the chart to see its exact times and the change in battery charge. Hatched time has no grid reading. Expand **List of outages** to see every period.

![Mobile outage history with three simulated grid interruptions](docs/outages.png)

**Grid-off time does not establish battery runtime.** Solar power, a generator or a shutdown can change how long the battery actually supplied the house. Charge changes are in percentage points (pp). A drop from 82% to 74% contributes −8 pp. A rise contributes a positive value. The total includes only periods with valid charge history throughout, apart from losses of up to 10 minutes. A count such as 3/4 means that three of four periods contributed.

Periods shorter than **10 minutes** are hidden and left out of the count and the totals. A note shows how many. Select **Show** next to it to list and count them until you leave the dashboard. Change the limit under **Hide outages shorter than** in the visual editor or with `min_outage_minutes` in YAML. Use `0` to show every period. The ongoing outage is always shown. The limit applies to the observed part of a period, so a longer outage split by gaps in the history can also be hidden.

The card treats each recorded state as active until the next change. It counts only observed portions of grid-off periods within the seven-day window. An outage already in progress at the start has an unknown start time. If the grid reading was lost for up to 10 minutes and the grid was off before and after, the outage stays one period, the lost time counts and the card says so. If the reading was lost for up to 10 minutes while the grid failed or returned, the change counts from the moment the reading was lost. Charge uses the nearest reading in the same way. Longer unknown and unavailable states split periods and leave gaps in the total. **Real end unknown, grid reading lost** means that the sensor went offline during the outage, so the time shown is the last moment the grid was known to be off. **Real start unknown, no grid reading before** means the same for the beginning. If the last recorded grid state disagrees with the live reading at query time, the card excludes that final interval. Silent sensor or Recorder failures can still go undetected.

Times use the Home Assistant time zone. **Ongoing** refers to the snapshot time shown above the totals. The card reads grid and charge history from Recorder on expansion and refreshes every 15 minutes while expanded. Cards with the same sensors, user and connection share the snapshot across averaging windows. It stays in memory only. Missing Recorder history leaves live estimates available.

### Grid Outages card

![Grid Outages card with simulated history](docs/grid-outages.png)

The same history is available as its own card, always expanded. It needs only a grid availability sensor, so it also works without a battery or an inverter. Choose **Add card** and find **Grid Outages**. The card type is **custom:ha-grid-outages** and it comes with the same download.

```yaml
type: custom:ha-grid-outages
grid: binary_sensor.inverter_grid
soc: sensor.inverter_battery                      # Optional. Adds battery charge changes
grid_frequency: sensor.inverter_grid_frequency    # Optional. Adds the longest outages on record
min_outage_minutes: 10
estimate_restoration: false
```

During an outage the top of the card shows how long it has lasted and when it started, updated live. **At least** means that the start is unknown.

To avoid showing the history twice, turn off **Show grid outages of the last 7 days** in the Battery Forecast card (or set `show_outages: false`). Both cards share the loaded history. When the grid fails or returns, the separate card reloads the list after at least 10 seconds and no more than once a minute.

**Longest outage in 30 days and on record.** Home Assistant deletes state changes after ten days by default but keeps hourly statistics. Select a grid frequency sensor in Hz that drops to zero without grid power and has long-term statistics. The card then finds the longest outage of the last 30 days and since the statistics began. These lengths are marked **about** because they come from hourly averages. They were within a minute of the exact history for most outages on one inverter, and up to half an hour too long where short interruptions came close together. A length without **about** comes from the exact seven-day history. An outage that the exact history holds only in part, for example because it began more than seven days ago, keeps its estimate. Hours without statistics split an outage. The card loads the hourly statistics at most once in six hours while the page is open, roughly 0.8 MB for each year on record.

### Restoration and schedule

During an outage the card can also show how much longer similar past outages lasted. This [experimental restoration estimate](docs/restoration.md) is off by default and is not a schedule.

If you use the Yasno Outages integration, the card can also [compare the battery with the outage schedule](docs/schedule.md). It shows when power is due back, whether the battery should last and how much load to cut if it falls short. An optional blueprint can [send a notification](docs/notification.md) when the battery should fall short.

## Sensor compatibility

Browser tests use synthetic profiles based on Home Assistant sensor conventions. These checks cover naming, units and mapping. Confirm readings on your own hardware.

- **GoodWe ET** — use battery state of charge, battery power and house consumption. See the [GoodWe ET sensor definitions](https://github.com/marcelblijleven/goodwe/blob/master/goodwe/et.py).
- **Fronius GEN24 with storage** — select battery state of charge, SolarNet power battery and **power load consumed**. The raw load can be negative. See the [Home Assistant GEN24 storage fixture](https://github.com/home-assistant/core/blob/2026.12.3/tests/components/fronius/snapshots/test_sensor.ambr).
- Grid availability and reserve are separate inputs. Use a binary grid indicator and a percentage reserve, such as an input number. Convert kW to W first and verify that charging is negative. When battery charge and power belong to separate devices the editor leaves both blank. Select the pair manually after checking it.

## Automatic calibration in the dashboard card

In the visual editor, review your manual battery settings, enable **Learn capacity and charge rate from 7 days of history**, then apply and save. The card shows which estimates are learned and how many consistent spans it found. It recalculates hourly while open. Disable the option to use your manual settings throughout.

The card reads five-minute Recorder statistics for charge percentage and signed battery power. Both sensors need historical mean, minimum and maximum statistics. It integrates power between consecutive samples and compares watt-hours with the percentage change. Missing buckets, reversals and mixed charging and discharging break a span. Charge samples at or above the taper point are excluded.

Each estimate needs at least three consistent spans of ten percentage points or more. The card excludes values over 35% from the manual baseline, keeps values within 15% of the median and requires a majority of all spans. It falls back independently for capacity and charging. The measured charge rate includes the correction factor. Loss multiplier, reserve and taper settings stay manual. The estimates only affect this card. No history or calibration data is written back to the inverter, YAML package or Windows app.

![Automatic calibration with simulated history](docs/calibration.png)

## Dashboard card

![Battery Forecast live preview with sample readings](docs/card.png)

1. In HACS or the Home Assistant Marketplace, search for **Battery Forecast**, download it and reload the browser. If the search finds nothing, add **https://github.com/artemiuss/ha-battery-forecast** as a custom repository of type Dashboard instead. For a manual install, download [ha-battery-forecast.js](https://github.com/artemiuss/ha-battery-forecast/releases/latest/download/ha-battery-forecast.js) into config/www and register **/local/ha-battery-forecast.js** as a JavaScript module. Use just one installation method.
2. Edit the dashboard, choose **Add card** and find **Battery Forecast**. The card type is **custom:ha-battery-forecast**.
3. Review the suggested entities. **Detect sensors** replaces the draft selections. Adjust the fields, click **Apply settings**, inspect the preview and save. An invalid draft cannot replace a working configuration through Apply.

Select grid availability, battery percentage, shutdown reserve, battery power and house load from the same inverter. Review the example calibration. Power must use watts and charging must be negative. Use 0 minutes for live power. For other windows the card requests load history once per minute while open. It uses the time-weighted average when at least 90% of the window is covered. Otherwise it labels the live fallback.

The card also shows the clock time when the charge should reach the reserve. To switch the averaging window on the card, create a **Dropdown** helper with options such as `5 min`, `15 min` and `60 min` and select it under **Averaging window helper** (or set `window_entity`). The buttons write to that helper, so other cards and sensors can follow the same choice. The YAML package below already includes one, `input_select.inverter_runtime_avg_window`. With it, this one card replaces the Markdown and entity cards from card.yaml.

This standalone card calculates in the browser. Keep the package below for persistent sensors, grid transition tracking, BatteryTray and Android widgets.

To roll back, remove this card from the view and uninstall its resource. The YAML examples are independent.

### Mobile previews

![Light mobile preview](docs/mobile-light.png) ![Dark mobile preview](docs/mobile-dark.png)

These are Chromium renders of the live card area at mobile width with synthetic readings.

## Offline setup

[Download setup.html](https://github.com/artemiuss/ha-battery-forecast/releases/latest/download/setup.html) from the latest release and verify its checksum. Open the downloaded file in a recent desktop browser. It works offline, requires no token and makes no changes to Home Assistant. Save the output before closing the tab.

Enter your five source entities and check the calibration. Download the package, card and optional Android template from the preview menu. Use these files in the steps below and skip the manual replacements in step 3. You still need to enable packages, check your configuration and restart.

![Offline setup with example sensors](docs/setup.png)

## Install the YAML examples

1. Use Home Assistant 2026.11.3 or newer. Back up your configuration. Download [battery_forecast.yaml](battery_forecast.yaml) into `config/packages/`. Use a new installation or resolve existing helpers with the same names first.
2. Merge this into the existing Home Assistant configuration. Keep a single `homeassistant` block. Skip this step if packages are already enabled.

```yaml
homeassistant:
  packages: !include_dir_named packages
```

3. Replace the source IDs throughout the package and [card.yaml](card.yaml). Adjust the numeric parameters below. Check the configuration and restart Home Assistant.
4. Add a Manual card and paste the card YAML. Allow at least two load samples. The selector switches between 5, 10, 15, 30 and 60 minute averages.
5. Optionally paste [android-widget.jinja](android-widget.jinja) into a Companion App template widget. The screenshot shows the dashboard. The Android layout has not been device-tested.

| Source | Expected data |
|---|---|
| binary_sensor.inverter_grid | on when grid power is present |
| sensor.inverter_battery | 0 to 100 percent |
| sensor.inverter_load_power | Positive household consumption in watts |
| sensor.inverter_battery_power | Battery watts, negative while charging |
| number.inverter_battery_shutdown_soc | Cutoff reserve in percent |

## Calibration

Runtime in hours is usable watt-hours divided by average load including losses. The example uses **14,400 Wh**, a **1.07** power multiplier and a 50 W floor. Select a short window to see recent changes or a longer one to smooth brief loads. Generation and future changes in load are excluded. Missing inputs suppress the estimate. A sensor that keeps reporting an old number can still give a misleading result.

Time to full uses a measured **157 Wh per percentage point**, a **1.15** correction below **93%** and a **13 minute** tail above that point. With a tail of zero there is no estimate above that point. Replace these values with observations from your own battery. The model assumes charge power above 50 W. The grid timestamp records the first observed state and later transitions. Changes while Home Assistant is offline cannot be timed precisely.

## Checks

At 76% charge, 10% reserve, 720 W load and 3,800 W charging, expect about 12 h 20 min of backup and 61 minutes to full. At or below reserve expect zero runtime. At 100% expect zero minutes to full.

On one installation, 14 completed charges gave a mean absolute error of **7.6 minutes** and a maximum of **13.7 minutes**, sampled five minutes after grid restoration. Interrupted sessions were excluded. This small sample does not validate a full discharge or predict accuracy for other batteries.

## Upgrade and rollback

The offline setup page is optional. Existing installations can keep their current configuration.

Back up your package and dashboard YAML. Compare the new package with your installed copy and carry forward your entity IDs and calibration. `capacity_wh` and `loss` are now under `variables` of **Inverter Battery Runtime**. The [shortfall notification](docs/notification.md) needs that version for exact load advice. Replace the file in place, check the configuration and restart Home Assistant. Compare the estimates with the example above. To revert, restore the previous package and card, validate and restart. Keep the original helper IDs.

## Verification

CI tests offline downloads, invalid inputs, outage history and mobile layout in Chromium. It also checks all five averaging windows, cutoff, missing inputs, charging thresholds, grid transitions, dashboard and widget templates. The optional recorder runs inside Home Assistant Core on simulated outages with interruptions, gaps and a restart. See [local test instructions](CONTRIBUTING.md) and [private security reporting](SECURITY.md).

## Home Assistant Power

[Battery Tray](https://github.com/artemiuss/ha-battery-tray) · **Battery Forecast** · [Grid Load Manager](https://github.com/artemiuss/ha-grid-load-manager) · [Power-Aware Updates](https://github.com/artemiuss/ha-power-aware-updates) · [Plug Monitoring](https://github.com/artemiuss/ha-plug-monitoring)

[Browse the collection](https://github.com/search?q=user%3Aartemiuss+topic%3Aha-power-suite&type=repositories)
