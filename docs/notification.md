# Get a notification when the battery should fall short

This optional automation blueprint warns you during a scheduled outage when the battery is not expected to last until power is due back:

> The battery may run out about 1 h 00 min before power is due back at 20:00. Keep the average load under 340 W to last until then. It is 720 W now.

"Run out" means reaching the shutdown reserve. The blueprint only runs the action you choose. It does not switch anything.

**A schedule is not a promise.** Do not rely on it for medical equipment or other critical loads.

## Set it up

You need Home Assistant 2026.11.3 or newer, the sensors from the current [battery_forecast.yaml](../battery_forecast.yaml) and the [Yasno Outages](https://github.com/denysdovhan/ha-yasno-outages) integration.

1. Open **Settings > Automations & scenes > Blueprints** and choose **Import blueprint**.
2. Paste `https://github.com/artemiuss/ha-battery-forecast/blob/main/battery_shortfall_notification.yaml`.
3. Create an automation from the blueprint and fill in the fields.
4. As the notification action, choose for example your phone, and enter `{{ message }}` as the message.

| Input | Value |
|---|---|
| Grid | Binary sensor that is on when grid power is present |
| Battery runtime | `sensor.inverter_battery_runtime` |
| Average load | Load average for the window selected in **Average load window**, for example `sensor.inverter_load_power_15m_avg` |
| Schedule sensors | **Electricity**, **Next planned outage**, **Next connectivity**, **Status today** and **Status tomorrow** of the same address or group |
| Wait before an alert | How long the shortfall must last. 5 minutes by default |
| Repeat when the shortfall grows by | 30 minutes by default |
| Notification action | Required. Nothing is sent without it |

To write your own text, use `outage.short` (minutes), `outage.until` (time), `outage.load` and `outage.limit` (watts, `0` when no load is low enough) and `outage.open`, which is true when the return time is only the earliest possible one.

## When it notifies

It checks once a minute while the grid is off and follows the [same schedule rules](schedule.md) as the card. There is one alert per outage, and power that returns for less than about 10 minutes does not end the outage. Another alert follows only if the shortfall grows by the set amount and stays there, for example when the load rises or the schedule gets longer.

If the outage reaches midnight and no schedule applies to the day after yet, the message says that power is off **at least** until then.

It stays silent when the grid is on, the battery should last, a reading is invalid, or the schedule is suspended, unpublished, past or does not cover this outage.

For the first 30 minutes after midnight in Kyiv it also stays silent unless a schedule applies to both days, because the sensors can still describe yesterday.

## Limitations

- **Reducing the load alone is not enough** means that even the 50 W minimum draw of the forecast would empty the battery too early. This needs the unrounded energy from **Inverter Battery Runtime**. With an older `battery_forecast.yaml`, where that sensor has no `usable_wh` attribute, the blueprint still works from the rounded runtime. It then suggests a slightly lower load and can call a target impossible when a load below about 50 W would just reach it.
- If you change **Average load window**, change the **Average load** input too. Otherwise the message names the wrong current load. With an older `battery_forecast.yaml` the suggested load is wrong too.
- After a restart, or after you edit the automation, it no longer knows what it has sent. You can get one more alert for the same outage. Reloading templates or other automations does not cause this.
- If you turn the automation on during an outage, it starts with the next outage, restart or automation reload.
- The integration refreshes every 15 minutes by default and keeps its last schedule if Yasno cannot be reached. The blueprint cannot detect that. If this lasts more than 30 minutes past midnight in Kyiv, yesterday's status can be taken for today's and the alert may be wrong.
- Home Assistant stops the run after about seven days without grid power.
- Home Assistant, the router and the internet connection need backup power to deliver a message. A failed notification is not sent again.
- If the service of your action does not exist, or the action fails with an unexpected error instead of a normal Home Assistant one, the automation stops until the next outage, restart or automation reload.
- Each time the grid returns, the wait before an alert starts again. If the grid keeps returning more often than that, no alert is sent.
- The message is in English.

## Remove it

Delete the automation, then delete the blueprint under **Blueprints**. Nothing else depends on it.
