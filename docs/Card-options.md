# Card options

Set these under the card in the dashboard's raw configuration editor. An option in the dashboard overrides the built-in default in the card file. The defaults are placeholder entity IDs.

`hide` takes a list of section names. An entity set to `""`, or a list set to `[]`, also turns that item off.

## Kitchen card (`custom:kitchen-ambient-card`)

| Option | Default | What it does |
|---|---|---|
| `weather` | `weather.home` | Forecast source (daily or day/night forecasts) |
| `outside_temp` | `sensor.outside_temperature` | Outside temperature; falls back to the weather entity |
| `media_players` | `[media_player.living_room]` | "Now playing" tile, shown while playing |
| `solo_with` | `[]` | Hide "Now playing" while any of these is playing |
| `commute` | `sensor.commute_time` | Travel time in minutes (for example from Waze Travel Time) |
| `commute_label` | `Commute` | Tile title |
| `commute_days` | `[1,2,3,4,5]` | Days to show it (0 = Sunday) |
| `commute_from` / `commute_until` | `05:00` / `10:00` | Time window |
| `arrive_by` | `08:00` | Used for the "leave by" time |
| `calendars` | `[]` | Calendar entities for "Coming up" |
| `calendar_days` / `calendar_max` | `30` / `6` | How far ahead, and most events (3 while the commute tile shows) |
| `rooms` | Living room, Bedroom | List of `{name, temp, humidity}` |
| `cars` | Car | List of `{name, battery, range, charging}` |
| `electric_day` / `electric_rate` | `sensor.electricity_today` / `input_number.electricity_rate` | kWh and price per kWh |
| `furnace_runtime` / `furnace_gas` | `sensor.furnace_runtime_today` / `sensor.furnace_gas_today` | Runtime in hours, gas in CCF |
| `freezer` / `freezer_alert_above` | `sensor.freezer_temperature` / `15` | Turns red above this |
| `doorbell` / `doorbell_refresh_seconds` | `""` / `60` | Camera entity for a snapshot tile |
| `light_sensor` | `sensor.tablet_light_sensor` | Fallback room-light source |
| `lux_night_below` / `lux_day_above` | `6` / `9` | Day and night switch points; tune for your device |
| `theme` | `auto` | `auto`, `day` or `night` |
| `hide` | `[]` | `outside`, `hourly`, `daily`, `playing`, `commute`, `calendar`, `rooms`, `daylight`, `cars`, `energy`, `freezer`, `doorbell` |

Colours follow, in order: the app's light reading (if under 5 minutes old), `light_sensor`, then `sun.sun`.

## TV card (`custom:tv-ambient-card`)

| Option | Default | What it does |
|---|---|---|
| `title` | `""` | Place name shown after "Outside" |
| `weather` | `weather.home` | Forecast source |
| `outside_temp` / `outside_humidity` | `sensor.outside_temperature` / `sensor.outside_humidity` | Outside readings |
| `rooms` | Living room, Bedroom | List of `{name, temp, humidity}` |
| `freezer` / `freezer_alert_above` | `sensor.freezer_temperature` / `15` | Turns red above this |
| `electric_day` / `electric_month` / `electric_rate` | `sensor.electricity_today` / `sensor.electricity_this_month` / `input_number.electricity_rate` | kWh and price per kWh |
| `furnace_runtime` / `furnace_gas` | `sensor.furnace_runtime_today` / `sensor.furnace_gas_today` | Runtime in hours, gas in CCF |
| `cars` | Car | List of `{name, battery, range, charging}` |
| `media_players` / `solo_with` | `[media_player.living_room]` / `[]` | "Now playing" tile |
| `forecast_days` | `7` | Forecast columns |
| `dim_start` / `dim_end` / `dim_opacity` | `23:00` / `06:00` / `0.55` | Overnight dimming; `dim_start: ""` turns it off |
| `hide` | `[]` | `outside`, `rooms`, `energy`, `cars`, `freezer`, `forecast`, `playing` |
