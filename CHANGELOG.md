# Changelog

## 1.0.1 - 2026-12-24

- Kitchen card: the "leave by" line no longer starts with a stray dot.

## 1.0.0 - 2026-12-23 - First public version

App version 1.1.

- Entity IDs are placeholders you set in the card configuration. Camera and calendar tiles are off until you name one.
- New `hide` option to switch off sections; sections with missing entities are no longer drawn with blank or made-up values (weather showed "Cloudy" with no weather entity).
- Security: the app now accepts only `http` and `https` addresses. Before, another app on the device could send a `javascript:` address that ran inside the signed-in page.
- Security: the debug build is no longer debuggable, so the stored login cannot be read over adb with `run-as`.
- Fixed: calendar events that were still running, such as multi-day trips, disappeared.
- Fixed: a failed calendar request showed "Nothing in the next 30 days".
- Fixed: furnace runtime could read "1h 60m".
- Fixed: the wind speed unit is now escaped before being shown.
- Fixed: the launcher banner text was cut off. App artwork is now neutral grey.
- Added `?edit=1` to the TV card so its dashboard can be edited.
- Added card tests and a GitHub-hosted build and test workflow.
