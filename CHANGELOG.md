# Changelog

## v0.19.3

- Fix the load advice in the battery shortfall notification. It could suggest a load that is still too high or call an achievable target impossible. Import the blueprint again and update `battery_forecast.yaml`, where `capacity_wh` and `loss` moved to `variables`. This file is tested with Home Assistant 2026.11.3 and newer. The blueprint also works with an older file, but rounds the advice down.
- Show no return time while the grid is off and the Yasno **Electricity** sensor is `unknown`. The card now says that the schedule does not cover the current time, as it does with the grid on. The notification also stays silent unless **Electricity** is `normal` or `outage`.
- Keep a long outage in the 30-day and all-time records when a short one follows in the same hour at the edge of the seven-day history.
- Show the right cutoff time in the Markdown card (`card.yaml`) when the clocks change before the cutoff. Copy the new card to get the fix.
- Name the date of a midnight return time in the shortfall notification on the day the clocks go forward.
- Show **Full** only at 100% charge. With a taper time of zero the card said so from the start of the taper, and the package sensor reported zero minutes. They now show **No taper time set** and no estimate.
- Keep **at least** in the shortfall notification when an outage reaches midnight in Kyiv after a clock change and Home Assistant uses another time zone. Import the blueprint again to get the fixes of the notification.
- Discard forecast checks of the recorder when the reserve changes and returns between two samples. Update `battery_forecast_recorder.yaml` to get the fix.

[Compare with v0.19.2](https://github.com/artemiuss/ha-battery-forecast/compare/v0.19.2...v0.19.3)

## v0.19.2

- Use the Home Assistant font. On Windows the card used the system font next to cards in Roboto.
- Keep the red **Grid off** badge visible in browsers without `color-mix()`, such as old wall tablets.
- Keep keyboard focus in the Grid Outages card during live updates.
- Keep the separator next to its date on narrow cards.

[Compare with v0.19.1](https://github.com/artemiuss/ha-battery-forecast/compare/v0.19.1...v0.19.2)

## v0.19.1

- Show the outage chart and the longest outages side by side when the Grid Outages card is at least 640 px wide. Narrow cards look as before.
- Show the grid state as a badge with an icon: green for on, red for off, amber for unknown. The card also gets a red outline while the grid is off.
- Show the planned outage in one line with its length, and mark whether the charge would last. Repeated notes moved to the documentation.
- Show one row when the longest outage in 7 and 30 days is the same.
- Enlarge the touch areas of buttons without changing their look.

[Compare with v0.19.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.19.0...v0.19.1)

## v0.19.0

- Fold the ±20% load, the projected charge and the forecast checks of the Battery Forecast card into **Details**.
- Leave out the time to full while the grid is off and the battery is not charging.
- Use plainer words for the forecast checks.

[Compare with v0.18.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.18.0...v0.19.0)

## v0.18.0

- Fix the battery shortfall notification stopping after about three hours of an outage. It checked about 50 times a minute instead of once and reached Home Assistant's limit for repeats. If you use the notification, import the blueprint again and reload automations.
- Show the outages of the last seven days as a chart with one row for each day. Choose an outage to see its times and charge change.
- Mark time without a grid reading in the chart instead of leaving it out.
- Keep the exact list, folded away. Remove the net charge change and the general note about battery time.

[Compare with v0.17.1](https://github.com/artemiuss/ha-battery-forecast/compare/v0.17.1...v0.18.0)

## v0.17.1

- Name the longest outages by period: in 7 days, in 30 days and on record. Show the date of each and when the records begin.
- When the grid or charge reading is lost for up to 10 minutes just as the grid fails or returns, use the nearest reading instead of an unknown start, end or charge change.
- Say in plain words why the real start or end of a period is unknown.

[Compare with v0.17.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.17.0...v0.17.1)

## v0.17.0

- Keep an outage in one piece when the grid reading is lost for up to 10 minutes with the grid off before and after. The list, totals, longest outage, charge change and restoration estimate use the whole outage. The card notes how long the reading was missing.

[Compare with v0.16.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.16.0...v0.17.0)

## v0.16.0

- Show the estimated cutoff time in the Battery Forecast card.
- Optionally switch the averaging window with buttons on the card. They write to a dropdown helper, so sensors and other cards use the same window. One card can replace a set of cards with different windows.

[Compare with v0.15.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.15.0...v0.16.0)

## v0.15.0

- Show the length and start of the current outage at the top of the Grid Outages card, updated live. A loss of the grid reading for up to 10 minutes does not restart the count.

[Compare with v0.14.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.14.0...v0.15.0)

## v0.14.0

- Add a separate [Grid Outages card](README.md#grid-outages-card) with the seven-day history always expanded. It needs only a grid availability sensor. The history in the Battery Forecast card stays and can be turned off.
- In the new card, optionally show the longest outage of the last 30 days and since long-term statistics began, estimated from a grid frequency sensor.
- Show or hide the short periods with a button in the outage list.
- Reload the list in the new card soon after the grid fails or returns.
- Test the new card with shared history, grid changes, missing sensors and statistics in Chromium.

[Compare with v0.13.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.13.0...v0.14.0)

## v0.13.0

- Hide grid outages shorter than 10 minutes from the seven-day list and its totals. A note shows how many are hidden. Change the limit in the visual editor or with `min_outage_minutes`; `0` shows every period, as before.
- Test the limit, the totals and cards with different limits in Chromium.

[Compare with v0.12.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.12.0...v0.13.0)

## v0.12.0

- While the grid is on, show the next planned outage and whether the charge now would cover its whole length. If not, show the shortfall and the average load that would last. Charging before the outage is not predicted.
- Optionally [send a notification](docs/notification.md) when the battery should not last until the scheduled return. The new `battery_shortfall_notification.yaml` automation blueprint only runs the action you choose.
- Fix a definite return time being shown for an outage that lasts until midnight in Kyiv when no schedule can apply to the day after yet: during the first half hour of the day, and when it lasts until the end of tomorrow.
- Test the notification in Home Assistant Core on simulated outages, an unstable grid, midnight, clock changes, reloads and restarts, and the next planned outage in Chromium.

[Compare with v0.11.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.11.0...v0.12.0)

## v0.11.0

- During an outage, optionally compare the battery with the [Yasno Outages](docs/schedule.md) schedule. The card shows when power is due back, the expected charge or shortfall, and the average load that would last until then.
- Show no return time during emergency shutdowns, unscheduled outages or when the schedule is missing, unpublished or already past.
- Test the comparison at midnight, across days, with delayed sensors and with several addresses in Chromium.

[Compare with v0.10.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.10.0...v0.11.0)

## v0.10.0

- Record forecast accuracy over 15 minutes, 1 hour, 3 hours and 6 hours in Home Assistant with the dashboard closed. The new `battery_forecast_recorder.yaml` package is optional and only reads entities. Existing files need no changes.
- Keep the latest 96 results per horizon across restarts, with separate averages for each window and calibration. Count discarded checks and show the reason for the last interruption.
- Optionally compare an ongoing outage with similar past ones and show how much longer they lasted. This [experimental estimate](docs/restoration.md) is off by default, needs at least seven comparable outages and is not a schedule.
- Test the recorder in Home Assistant Core on simulated outages, brief interruptions, gaps, late samples, changed settings and a restart.

[Compare with v0.9.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.9.0...v0.10.0)

## v0.9.0

- Review seven days of grid outages, total grid-off time, the longest observed period and net changes in battery charge.
- Mark unknown boundaries, interruptions and ongoing outages. Exclude gaps from totals and show when charge history is missing.
- Load grid and charge history on expansion and share each 15-minute snapshot across load windows.
- Test partial records, Recorder failures, shared requests and the mobile layout in Chromium.

[Compare with v0.8.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.8.0...v0.9.0)

## v0.8.0

- Compare backup time at 20% higher and lower demand with the same reserve and losses.
- Track fixed charge forecasts over 15 minutes, 1 hour, 3 hours and 6 hours independently.
- Keep up to 96 completed errors per horizon in this browser. Clear results on the card or keep results in memory in the editor.
- Test long outages, changing demand, interruptions, storage failures, reloads and configuration changes in Chromium.

[Compare with v0.7.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.7.0...v0.8.0)

## v0.7.0

- Plot the discharge projection to the configured reserve at constant load.
- Compare 15-minute charge predictions with later observations during an outage. Show mean absolute error and the number of completed checks in the current session.
- Test changing loads, interruptions, session resets and mobile layouts.

[Compare with v0.6.1](https://github.com/artemiuss/ha-battery-forecast/compare/v0.6.1...v0.7.0)

## v0.6.1

- Recognize additional GoodWe and Fronius naming patterns and leave conflicting battery sources for manual review.
- Add browser compatibility tests, an installation checklist and HACS validation.

[Compare with v0.6.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.6.0...v0.6.1)

## v0.6.0

- Restrict the offline setup page to the scripts and styles bundled at build time. Measure browser function coverage and check narrow light and dark layouts.
- Link to the [collection site](https://artemiuss.github.io/ha-power-suite/).
- Configure weekly Dependabot checks for the repository workflows.

[Compare with v0.5.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.5.0...v0.6.0)

## v0.5.0

- Estimate battery capacity and effective charging rate from recent Home Assistant statistics.
- Ignore gaps and outliers, retain manual fallback settings and show the sample counts.
- Test missing history, interrupted sessions, stale responses and calibration math in Chromium.

[Compare with v0.4.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.4.0...v0.5.0)

## v0.4.0

- Install a dashboard card through Marketplace or HACS as a custom repository.
- Discover compatible sensors, review assignments and validate in the dashboard editor.
- Run browser tests for the card, editor, rejected inputs and unavailable states.

[Compare with v0.3.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.3.0...v0.4.0)

## v0.3.0

- Set inverter IDs and calibration once for the package, dashboard and Android template.
- Download setup.html from the release and generate files locally without a token.
- Test mobile layout, invalid inputs and downloaded files in offline Chromium on both CI versions of Home Assistant.

[Compare with v0.2.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.2.0...v0.3.0)

## v0.2.0

- Run checks against Home Assistant Core 2026.11.3 and 2026.12.3.
- Test all five averaging windows, cutoff, missing inputs, charging thresholds, grid transitions, dashboard and widget templates.
- Publish tested assets with SHA-256 checksums when a version tag passes CI.
- Document upgrades, rollback, contributions and private security reporting.

The packaged files match v0.1.0 byte for byte. Existing installations can keep their current configuration.

[Compare with v0.1.0](https://github.com/artemiuss/ha-battery-forecast/compare/v0.1.0...v0.2.0)

## v0.1.0

Load windows, runtime and charge estimates, grid timestamps, a dashboard card and an Android widget template.

[Initial release](https://github.com/artemiuss/ha-battery-forecast/releases/tag/v0.1.0)
