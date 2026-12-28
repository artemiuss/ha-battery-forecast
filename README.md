# Battery Forecast

Answer two questions with the same set of sensors. How long could the house run if the grid failed now? How long until charging finishes?

[Download v0.1.0](https://github.com/artemiuss/ha-battery-forecast/releases/tag/v0.1.0) · [MIT license](LICENSE)

![Battery Forecast with simulated readings](docs/preview.png)

## Install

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

## Home Assistant Power

[Battery Tray](https://github.com/artemiuss/ha-battery-tray) · **Battery Forecast** · [Grid Load Manager](https://github.com/artemiuss/ha-grid-load-manager) · [Power-Aware Updates](https://github.com/artemiuss/ha-power-aware-updates) · [Plug Monitoring](https://github.com/artemiuss/ha-plug-monitoring)

[Browse the collection](https://github.com/artemiuss?tab=repositories&q=topic%3Aha-power-suite)
