# Home Assistant ambient screensaver

This is a small Android screensaver app that shows a Home Assistant dashboard, plus two full-screen dashboard cards to show on it. It is for people who run Home Assistant and want an idle Fire TV or Android tablet to show the time, weather and their own sensors.

Not affiliated with Home Assistant, Amazon or Samsung.

![The TV card: time, weather, room temperatures, energy, car charge and a seven-day forecast](docs/screenshots/tv.png)

![The kitchen card by day and by night](docs/screenshots/kitchen.png)

*Sample readings.*

| Part | What it is |
|---|---|
| `app/` | Android app "HA Screensaver" (`io.github.ajokerst.hatvdream`). A system screensaver that shows one web page, and a setup screen for signing in |
| `ha/www/tv-ambient-card.js` | TV card: clock, weather and forecast, room temperatures, freezer, energy, cars, now playing |
| `ha/www/kitchen-ambient-card.js` | Tablet card: clock, hourly and 5-day forecast, commute, calendar, rooms, daylight, cars, energy, freezer, camera snapshot, now playing |
| `ha/*.yaml` | Dashboard configuration to paste into Home Assistant |

The app can show any web page, and the cards work in any browser with Home Assistant. You can use either without the other.

## Requirements

- A working Home Assistant that the screen can reach on your network. A recent version is needed for `weather/subscribe_forecast` (2023.9 or later).
- A screen: a Fire TV (Fire OS 5 or later) or an Android 5.1+ device that still lets you choose a screensaver.
- A computer with `adb` (Android SDK Platform-Tools) to install the app.
- A copy of the app: built by GitHub Actions in your fork, or built yourself (JDK 17, Android SDK Platform 34, Gradle 8.9).

## Install

Do the steps in order. Text in `<angle brackets>` is yours to replace.

### 1. Get the APK

**Option A: GitHub Actions (nothing to install)**

1. Sign in to GitHub and open this repository's page. Click **Fork**, then **Create fork**.
2. In your fork, click the **Actions** tab. If asked, click **I understand my workflows, go ahead and enable them**.
3. In the left list click **Build and test**, then **Run workflow**, then the green **Run workflow** button.
4. Wait for the run to get a green check mark. Click the run.
5. Under **Artifacts**, click **ha-ambient-screensaver** to download a zip.
6. Unzip it. You get `app-debug.apk`.

**Option B: build it yourself**

1. Install JDK 17, Android Studio (or the Android command-line tools) with **Android SDK Platform 34**, and Gradle 8.9.
2. Set the `ANDROID_HOME` environment variable to your SDK folder, or create a file `local.properties` in this folder containing `sdk.dir=<path to SDK>` (use forward slashes).
3. Open a terminal in this folder and run `gradle assembleDebug`.
4. The APK is `app/build/outputs/apk/debug/app-debug.apk`.

There is no Gradle wrapper in the repository, so use an installed Gradle. Before building you may change `DEFAULT_URL` in `app/src/main/java/io/github/ajokerst/hatvdream/Prefs.java` to your own dashboard address.

### 2. Create a Home Assistant user for the screen

The screen stays signed in, so give it its own non-administrator account.

1. In Home Assistant open **Settings > People**, then the **Users** tab. If you do not see it, turn on **Advanced mode** in your user profile.
2. Click **Add user**. Enter a name such as `screen`, a username and a password.
3. Leave **Administrator** off. Turn on **Can only log in from the local network**.
4. Click **Create**.

### 3. Add the cards

1. Find your Home Assistant `config` folder, for example with the **File editor** or **Samba share** add-on, or on the host disk.
2. If `config/www` does not exist, create it, then restart Home Assistant (**Settings > System**, power icon, **Restart Home Assistant**). The `/local/` address only starts working after that restart.
3. Copy `ha/www/tv-ambient-card.js` and/or `ha/www/kitchen-ambient-card.js` into `config/www`.
4. Open **Settings > Dashboards**, click the three dots (top right), then **Resources**. If you do not see Resources, turn on **Advanced mode** in your profile.
5. Click **Add resource**. URL: `/local/tv-ambient-card.js`. Type: **JavaScript module**. Click **Create**.
6. For the tablet card, add `/local/kitchen-ambient-card.js` the same way.
7. Reload the browser page.

### 4. Create the dashboard

1. **Settings > Dashboards > Add dashboard > New dashboard from scratch**.
2. Title: `TV Ambient`. URL: `tv-ambient`. Turn **Show in sidebar** off if you like. Click **Create**.
3. Open the dashboard. Click the pencil icon (top right). If asked about taking control, confirm it.
4. Click the three dots, then **Raw configuration editor**.
5. Select all the text, delete it, and paste the contents of `ha/tv-ambient-dashboard.yaml`. Click **Save**, then close the editor.
6. For the tablet, repeat with title `Kitchen Ambient`, URL `kitchen-ambient` and `ha/kitchen-ambient-dashboard.yaml`.

The card covers the whole screen, including Home Assistant's own top bar. To edit again, add `?edit=1` to the address, for example `http://<ha-ip>:8123/tv-ambient/0?edit=1`. The card then sits in a box so the menu is reachable, and it stops reloading itself.

### 5. Choose your entities

1. In Home Assistant open **Developer tools > States** to see your entity IDs.
2. Open the dashboard's raw configuration editor again (step 4) and replace each placeholder ID with yours.
3. To remove a tile, set its entity to `""` (or a list to `[]`), or add its name to `hide`.
4. Click **Save**.

A tile whose entity is missing, `unknown` or `unavailable` is not shown. The camera and calendar tiles are off until you name an entity. All options are in [docs/Card-options.md](docs/Card-options.md).

### 6. Install adb on your computer

1. Download **SDK Platform-Tools** from the Android developer website and unzip it.
2. Open a terminal in the unzipped `platform-tools` folder. In the commands below, use `.\adb` in PowerShell or `./adb` on macOS and Linux if `adb` is not on your PATH.

### 7a. Fire TV

On the TV:

1. **Settings > My Fire TV > About**. Highlight the device name and press Select 7 times, until it says you are a developer.
2. Go back to **My Fire TV > Developer options** and turn **ADB debugging** on.
3. Find the TV's IP address under **Settings > My Fire TV > About > Network**.

On the computer:

4. `adb connect <tv-ip>:5555`
5. On the TV a box asks whether to allow debugging. Tick **Always allow from this computer** and choose **OK**. Run step 4 again if it said `unauthorized`.
6. Note the current screensaver so you can put it back later: `adb shell settings get secure screensaver_components`
7. `adb install -r <path>/app-debug.apk`
8. Make it the screensaver, one command at a time:
   ```
   adb shell settings put secure screensaver_components io.github.ajokerst.hatvdream/.WebDream
   adb shell settings put secure screensaver_enabled 1
   adb shell settings put secure screensaver_activate_on_sleep 1
   adb shell settings put system screen_off_timeout 120000
   adb shell settings put secure sleep_timeout 14400000
   ```
   The last two start the screensaver after 2 idle minutes and let it run for 4 hours before standby.
9. Set the page to show:
   ```
   adb shell am start -S -n io.github.ajokerst.hatvdream/.MainActivity --es url "http://<ha-ip>:8123/tv-ambient/0"
   ```
10. On the TV, sign in with the user from step 2. Leave **Keep me logged in** ticked. A phone with the Fire TV app can act as the keyboard.
11. Test: leave the remote alone for 2 minutes. Press any button to close the screensaver.
12. When finished, turn **ADB debugging** off again if you do not need it.

To change the address later without a computer: open **HA Screensaver** from **Your Apps**, press the **Menu** button and choose **Change dashboard URL**.

A Fire OS update can reset the screensaver settings. If so, repeat steps 4 and 8.

### 7b. Android tablet

Menu names below are Samsung's and differ on other devices.

1. **Settings > About tablet > Software information**, tap **Build number** 7 times.
2. **Settings > Developer options > Wireless debugging**: on. Tap the words to open it.
3. Tap **Pair device with pairing code**. On the computer run `adb pair <tablet-ip>:<pairing-port>` and type the 6-digit code.
4. Read **IP address & Port** at the top of the Wireless debugging screen (a different port from pairing). Run `adb connect <tablet-ip>:<port>`.
5. `adb install -r <path>/app-debug.apk`. If Samsung blocks it, turn off **Settings > Security and privacy > Auto Blocker** for the install and turn it back on straight after.
6. ```
   adb shell settings put secure screensaver_components io.github.ajokerst.hatvdream/.WebDream
   adb shell settings put secure screensaver_enabled 1
   adb shell am start -S -n io.github.ajokerst.hatvdream/.MainActivity --es url "http://<ha-ip>:8123/kitchen-ambient/0"
   ```
7. Sign in on the tablet with the user from step 2.
8. **Settings > Display > Screen saver**: check **Home Assistant** is selected, set it to start while charging, and tap **Preview**.
9. Turn **Wireless debugging** off.
10. Optional, for day and night colours when the app has no reading: in the Home Assistant Companion app, enable the **Light sensor** under its sensor settings, and set `light_sensor` to the new entity.

If the URL contains `&`, wrap it in single quotes inside the double quotes (`"'http://...?a=1&b=2'"`), because the device's shell reads `&` itself.

## Updating

- **Card:** copy the new file into `config/www`. An open screen checks every 10 minutes and reloads itself.
- **App:** install the new APK with `adb install -r`. Each GitHub Actions run signs with a new throwaway debug key, so you will usually get `INSTALL_FAILED_UPDATE_INCOMPATIBLE`. Run `adb uninstall io.github.ajokerst.hatvdream`, then install, set the screensaver and sign in again. Builds from your own computer keep the same key and update in place.

## Uninstall

1. `adb uninstall io.github.ajokerst.hatvdream`
2. Restore the old screensaver with the value you noted: `adb shell settings put secure screensaver_components <old value>`
3. In Home Assistant, delete the screen's user, the dashboards, the resources and the files in `config/www`.

## Permissions

| Where | Permission | Why |
|---|---|---|
| App | `INTERNET` | Load the dashboard. It asks for no other permission |
| App | Screensaver service (`BIND_DREAM_SERVICE`) | Only the system can start it |
| Home Assistant | A non-administrator user | The cards read states, forecasts, calendars and camera snapshots |
| Computer | adb access to the screen | Installing and changing system settings |

## Safety notes

- **Where the login is kept.** The app never sees or stores your password itself. After you sign in, Home Assistant's web page keeps its login tokens in the app's private WebView storage on the device. They are not additionally encrypted. The app is built non-debuggable and with Android backup off, but someone with root access or physical control of the device may still reach them or simply use the signed-in screen.
- **What that login can do.** A non-administrator user can still see and control your entities. To cut a screen off, delete its user in Home Assistant. **Sign out of Home Assistant** in the app menu clears the data on the device but does not by itself revoke the token on the server.
- **Plain HTTP.** The app allows `http://` so that it works with a local Home Assistant. On HTTP, your password and tokens cross the network unencrypted. Use HTTPS if you can.
- **Certificates.** The app does not override certificate errors: a bad HTTPS certificate blocks the page.
- **Web view.** JavaScript and local storage are on. There is no JavaScript-to-Android bridge. Links and redirects stay inside the app and are not limited to your server, so only point it at pages you trust. The only data the app passes to the page is the light sensor reading.
- **Other apps.** The setup screen is exported, so another app on the device could send it a different `http`/`https` address. Other address types are refused.
- **What is on screen.** Anyone in the room can see the dashboard, including calendar titles and camera snapshots if you turn those on.
- **What is written.** The app stores the dashboard address and the web view's data. The cards store two `localStorage` entries, `ambient-heal-last` and `ambient-heal-why` (when and why a card last reloaded itself).
- **Never commit** tokens, keystores or your own dashboard files with private addresses to a public fork.

## How it behaves

- The screensaver closes on any key press or touch and reloads the page every 6 hours. If the page fails to load it retries after 30 seconds.
- On devices with a light sensor the app passes the reading to the page (`window.__ambientLux` and an `ambient-lux` event).
- Each card reloads the page if its own file changed, if there were no updates for 20 minutes, if the connection was down for 5 minutes, or if drawing kept failing. At most once per 10 minutes.

## Known limitations

- Debug builds only. There is no release signing setup and no app store listing.
- The card text is in English and dates use US formatting. Money is shown as `$`, gas as `CCF`, and car range is converted from km to miles.
- `freezer_alert_above` defaults to 15, which assumes Fahrenheit.
- Some Fire OS and Android TV versions ignore or restrict third-party screensavers. These steps were not tested on every device or version.
- The default address `homeassistant.local` may not resolve on Android devices. Use your server's IP address, and give it a fixed address in your router.
- The app does not restart itself if the Android web view process is killed by the system.

## Troubleshooting

| Problem | What to try |
|---|---|
| The stock screensaver appears | `adb shell settings get secure screensaver_components` should print `io.github.ajokerst.hatvdream/.WebDream`. If not, set it again |
| "Custom element doesn't exist" | Check the resource URL and type, that the file is in `config/www`, restart Home Assistant if you just created `www`, and reload the page |
| Login fails or repeats | A local-only user must use the local address, not a remote one. Keep **Keep me logged in** ticked |
| Page never loads | Open the same address in a browser on another device. Use the IP address instead of a name |
| A tile is missing | Check the entity ID in **Developer tools > States**. The commute tile only shows on the chosen days and hours |
| Old card still showing | Wait 10 to 20 minutes, or add `?v=2` to the resource URL and reload |
| Forecast is empty | In **Developer tools > Actions**, run `weather.get_forecasts` for your weather entity |
| `adb` says `unauthorized` | Accept the box on the screen, then connect again |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Uninstall first (see Updating) |

## Development

`node --test tests/cards.test.mjs` tests the card logic with a stubbed `hass` object (Node 20 or later, no packages needed).

## License

MIT, see [LICENSE](LICENSE). Third-party material is listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
