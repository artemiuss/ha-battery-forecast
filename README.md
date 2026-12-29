# Battery Forecast

[Project catalog](https://artemiuss.github.io/ha-power-suite/) · [Installation diagnostics](https://github.com/artemiuss/ha-power-suite/blob/main/docs/diagnostics.md)

Estimate how long the house could run if the grid failed now, see when charging should finish and review recent grid outages.

[![CI](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/ci.yml)
[![HACS validation](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/hacs.yml/badge.svg?branch=main)](https://github.com/artemiuss/ha-battery-forecast/actions/workflows/hacs.yml)
[![Release](https://img.shields.io/github/v/release/artemiuss/ha-battery-forecast)](https://github.com/artemiuss/ha-battery-forecast/releases/latest)

[Download the latest release](https://github.com/artemiuss/ha-battery-forecast/releases/latest) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

![Battery Forecast with simulated readings](docs/preview.png)

## Discharge projection and forecast error

The chart shows the charge now, halfway through the estimated runtime and at the configured reserve. The horizontal axis shows elapsed time. The line assumes constant household demand and no incoming energy. It uses the same averaging window, capacity and loss settings as the runtime estimate. It disappears when there is no load or less than a minute of backup remains.

### How much does the load matter?

The two rows under the runtime estimate show how long the same battery would last with **20% more** or **20% less** demand. For example, 720 W becomes 864 W or 576 W. Both scenarios use the selected load window, reserve, losses and 50 W minimum draw. They show sensitivity to a fixed change in consumption. Actual runtime can fall outside this range.

### Checking accuracy

![Simulated outage with four forecast horizons](docs/forecast-error.png)

During an outage the card predicts battery charge **15 minutes, 1 hour, 3 hours and 6 hours ahead**. It starts each check only if the current estimate reaches that horizon above or at reserve. Each prediction stays fixed as load changes. The first observation within a minute after the deadline supplies the result.

The card reports mean absolute error in percentage points (pp). A forecast of 78% and an observed 77% give an error of 1 pp. Each horizon has its own count and uses its latest 96 completed checks, with no overlap within that horizon. Consider the count when interpreting long forecasts. This measures error in remaining charge. It cannot tell you the exact time of shutdown.

Keep the card open and connected during discharge. Grid restoration, charging, nonpositive discharge power, invalid readings, rising charge, a reserve change or an observation gap over 90 seconds interrupt a check. Reloading the card discards unfinished checks. The checks require no extra Recorder queries.

**Clear history** removes the results for the current configuration. By default the browser stores only the completed absolute errors in local storage, keyed by Home Assistant user, entity IDs, averaging window, capacity, loss multiplier and calibration mode. Other browsers have separate histories. To keep results in memory only, clear existing results first and turn off **Keep completed forecast errors in this browser** in the editor (or set `remember_errors: false`). If browser storage is blocked or full, scoring continues for the session.

## Grid outages over the last seven days

Expand **Grid outages · last 7 days** at the bottom of the dashboard card. The summary shows total time with the grid off, the longest observed period and the net change in battery charge. The newest five periods appear first. Expand the older periods to see the rest.

![Mobile outage history with three simulated grid interruptions](docs/outages.png)

**Grid-off time does not establish battery runtime.** Solar power, a generator or a shutdown can change how long the battery actually supplied the house. Charge changes are in percentage points (pp). A drop from 82% to 74% contributes −8 pp. A rise contributes a positive value. The total includes only periods with valid charge history throughout. A count such as 3/4 means that three of four periods contributed.

The card treats each recorded state as active until the next change. It counts only observed portions of grid-off periods within the seven-day window. An outage already in progress at the start has an unknown start time. Unknown and unavailable grid states split periods and leave gaps in the total. If the last recorded grid state disagrees with the live reading at query time, the card excludes that final interval. Silent sensor or Recorder failures can still go undetected.

Times use the Home Assistant time zone. **Ongoing** refers to the snapshot time shown above the totals. The card reads grid and charge history from Recorder on expansion and refreshes every 15 minutes while expanded. Cards with the same sensors, user and connection share the snapshot across averaging windows. It stays in memory only. No extra configuration is required. Missing Recorder history leaves live estimates available.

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

1. In Home Assistant Marketplace or HACS, add the custom repository **https://github.com/artemiuss/ha-battery-forecast** under dashboard resources (Dashboard in HACS). Install the latest release and reload the browser. For a manual install, download [ha-battery-forecast.js](https://github.com/artemiuss/ha-battery-forecast/releases/latest/download/ha-battery-forecast.js) into config/www and register **/local/ha-battery-forecast.js** as a JavaScript module. Use just one installation method.
2. Edit the dashboard, choose **Add card** and find **Battery Forecast**. The card type is **custom:ha-battery-forecast**.
3. Review the suggested entities. **Detect sensors** replaces the draft selections. Adjust the fields, click **Apply settings**, inspect the preview and save. An invalid draft cannot replace a working configuration through Apply.

Select grid availability, battery percentage, shutdown reserve, battery power and house load from the same inverter. Review the example calibration. Power must use watts and charging must be negative. Use 0 minutes for live power. For other windows the card requests load history once per minute while open. It uses the time-weighted average when at least 90% of the window is covered. Otherwise it labels the live fallback.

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

1. Back up your configuration. Download [battery_forecast.yaml](battery_forecast.yaml) into `config/packages/`. Use a new installation or resolve existing helpers with the same names first.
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

Time to full uses a measured **157 Wh per percentage point**, a **1.15** correction below **93%** and a **13 minute** tail above that point. Replace these values with observations from your own battery. The model assumes charge power above 50 W. The grid timestamp records the first observed state and later transitions. Changes while Home Assistant is offline cannot be timed precisely.

## Checks

At 76% charge, 10% reserve, 720 W load and 3,800 W charging, expect about 12 h 20 min of backup and 61 minutes to full. At or below reserve expect zero runtime. At 100% expect zero minutes to full.

On one installation, 14 completed charges gave a mean absolute error of **7.6 minutes** and a maximum of **13.7 minutes**, sampled five minutes after grid restoration. Interrupted sessions were excluded. This small sample does not validate a full discharge or predict accuracy for other batteries.

## Upgrade and rollback

The offline setup page is optional. Existing installations can keep their current configuration. The example files are unchanged from v0.2.0.

Back up your package and dashboard YAML. Compare the new package with your installed copy and carry forward your entity IDs and calibration. Replace the file in place, check the configuration and restart Home Assistant. Compare the estimates with the example above. To revert, restore the previous package and card, validate and restart. Keep the original helper IDs.

## Verification

CI tests offline downloads, invalid inputs, outage history and mobile layout in Chromium. It also checks all five averaging windows, cutoff, missing inputs, charging thresholds, grid transitions, dashboard and widget templates. See [local test instructions](CONTRIBUTING.md) and [private security reporting](SECURITY.md).

## Home Assistant Power

[Battery Tray](https://github.com/artemiuss/ha-battery-tray) · **Battery Forecast** · [Grid Load Manager](https://github.com/artemiuss/ha-grid-load-manager) · [Power-Aware Updates](https://github.com/artemiuss/ha-power-aware-updates) · [Plug Monitoring](https://github.com/artemiuss/ha-plug-monitoring)

[Browse the collection](https://github.com/search?q=user%3Aartemiuss+topic%3Aha-power-suite&type=repositories)
