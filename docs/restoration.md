# Experimental grid restoration estimate

During an outage the dashboard card can compare the time already spent without grid power with your own recent outages. It shows how much longer similar outages lasted.

**This is not a schedule or a promise.** The card knows nothing about the cause of the outage, repair work or your utility's plans. Power may return sooner or much later. Do not rely on the estimate for medical equipment or other critical loads.

![Simulated outage with an experimental restoration estimate](restoration.png)

The screenshot uses synthetic readings.

## Turn it on

The estimate is off by default.

1. Edit the card in the visual editor.
2. Select **Show experimental grid restoration estimate in outage details**.
3. Click **Apply settings** and save the dashboard.

The [Grid Outages card](../README.md#grid-outages-card) has the same option.

In YAML, set `estimate_restoration: true`. Remove the line or set it to `false` to turn the estimate off.

Expand **Grid outages · last 7 days** while the grid is off to see it. The estimate is hidden while the grid is on or its state is unknown, and when grid history is unavailable.

## How it works

1. The card uses the seven-day outage history already loaded for the outage details. The option adds no Home Assistant requests and stores nothing.
2. It keeps only past outages observed from start to end. Outages with an unknown start or end are excluded, and so is the ongoing one. A loss of the grid reading for up to 10 minutes during an outage does not exclude it.
3. Of those, it keeps the outages that lasted longer than the current one so far. For each it takes the time that was still left at this point.
4. It shows the middle half of those remaining times (25th to 75th percentile) and the time within which half of them ended.

For example, 30 minutes into an outage, the past durations are 20, 60, 90, 120, 150, 180, 210 and 700 minutes. The 20-minute outage no longer applies. The other seven had 30, 60, 90, 120, 150, 180 and 670 minutes left. The card shows **about 1 h 00 min – 3 h 00 min**, with half ending within another **2 h 00 min**.

The range is rounded outwards to ten minutes and is always at least ten minutes wide. About half of similar outages fall outside it by design. The card shows no clock time for restoration.

### Why seven outages

The card needs at least **seven** past outages longer than the current one. Percentile positions use *(n + 1) × p*. Seven is the smallest sample where both ends of the range are independent of the shortest and longest values, so one extreme outage cannot stretch the range.

The number of similar outages falls as the current one continues. An estimate can therefore disappear during a long outage.

## When there is no estimate

| Reason shown | Meaning |
|---|---|
| Fully observed past outages that lasted longer than this one so far: 6 of 8 | Fewer than seven similar outages remain. |
| This outage has outlasted every fully observed past outage | Recent history has nothing comparable. |
| No past outage was observed from start to end | History has only partial outages or none before this one. |
| The start of this outage is unknown | The grid state was missing just before the outage or at the start of the recorded history. |
| This outage is not in the loaded history yet | The grid changed after the snapshot, or Recorder lags behind the live sensor. The snapshot refreshes every 15 minutes while expanded. |
| The live grid reading or browser clock is out of date | Home Assistant is disconnected, the card received no update for over 90 seconds or the browser clock moved back. |

## Limitations

- Seven days is a short record. The estimate assumes that this outage resembles recent ones. A storm or a changed outage schedule breaks that assumption.
- Several outages from the same day may share a cause and carry less information than the count suggests.
- Outages with an unknown start or end are often long ones. Excluding them can make the estimate too short.
- A brief return of power splits one outage into two.
- The estimate uses every recorded outage, including those hidden from the list by `min_outage_minutes`.
- Elapsed time uses the browser clock and the start recorded by Home Assistant. An inaccurate browser clock shifts the estimate. Time zones and daylight saving changes do not affect it.
- A grid sensor that silently keeps reporting an old state cannot be detected.
- The method has been tested with synthetic histories only. Its accuracy on real outages has not been measured.

The estimate does not change the battery runtime, calibration, forecast checks or outage totals.
