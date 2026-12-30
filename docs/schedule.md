# Compare the battery with the outage schedule

During an outage the dashboard card can show when the schedule says power is due back and whether the battery should last until then. While the grid is on, it shows the next planned outage and whether the present charge would cover it. It reads the sensors of the [Yasno Outages](https://github.com/denysdovhan/ha-yasno-outages) integration. The card itself makes no extra requests.

**A schedule is not a promise.** Power may return earlier, later or not at all as planned. Do not rely on it for medical equipment or other critical loads.

![Simulated outage with a battery that falls short of the scheduled return](schedule.png)

The screenshot uses synthetic readings.

## Turn it on

1. Install and set up Yasno Outages.
2. Edit the card in the visual editor and choose the **Electricity** sensor of your address or group under **Outage schedule**. The field appears once the integration has sensors.
3. Click **Apply settings** and save the dashboard.

In YAML, set `outage_schedule` to that sensor. The card finds the other schedule sensors on the same device, so keep them enabled. Remove the line to turn the comparison off.

## What it shows

### While the grid is off

- **Power due back** is the end of the planned outage in the Home Assistant time zone.
- If the battery should last, the card shows the charge expected at that time. **Little margin** means it would fall short at 20% higher load.
- If it falls short, the card shows by how much and the average load that would reach the scheduled time. **Reducing the load alone is not enough** means that even a very small load would not.
- **Power off at least until** means the outage reaches midnight and no schedule applies to the day after yet.

### While the grid is on

- **Next planned outage**, **Planned end** and **Length** describe the next outage in the schedule.
- The card compares the whole length with the charge now. It does not predict charging or discharging before the outage, so check again shortly before it starts.
- If the charge falls short, the card shows by how much and the average load that would last.
- **Planned until at least** means the outage reaches midnight and no schedule applies to the day after yet. The outage may be longer than shown.
- **An outage is planned now, but the grid is still on** means the planned start has passed. The card then compares the charge with the time left.

Both comparisons use the same load, capacity, losses and reserve as the backup time above the panel.

## When there is no time

| Message | Meaning |
|---|---|
| Emergency shutdowns. The schedule does not apply. | The utility suspended the schedule for today. |
| Today's schedule is not published yet. | Wait for the integration to receive it. |
| Today's schedule status is unknown. | Yasno sent no status that the integration recognizes. |
| Waiting for the schedule to move to the new day. | Shortly after midnight in Kyiv the sensors may still describe yesterday. |
| No outage is scheduled now, so the return time is unknown. | The grid is off outside the planned hours, for example because of a fault. |
| The scheduled return time has passed. | The grid is still off after the planned end. After the next refresh the card says that no outage is scheduled now. |
| The schedule has no return time. | The integration reports an outage without an end. |
| No outage is planned in the next 24 hours. | The integration looks only 24 hours ahead. A later outage tomorrow appears closer to its start. |
| No more outages are planned today. | The message also says why tomorrow is unknown: its schedule is not published, does not apply or has no status. |
| Waiting for the schedule sensors to refresh. | The sensors still describe an earlier outage or day. |
| The schedule does not cover the current time. | The integration has no schedule entry for now. |
| The outage continues into a day whose schedule does not apply. | Tomorrow's part of the current or next outage is not confirmed. |
| Schedule unavailable. Check the Yasno Outages sensors. | A sensor is missing, disabled or unavailable. |

## Limitations

- The integration refreshes every 15 minutes by default, so a changed schedule appears with a delay.
- If Yasno cannot be reached, the integration keeps its last schedule. The card cannot detect that. If this lasts past midnight in Kyiv, or the integration refreshes less often than every 30 minutes, yesterday's status can be taken for today's and the time shown may be wrong.
- Outages often start and end some minutes away from the planned time.
