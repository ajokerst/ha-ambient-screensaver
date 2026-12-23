/*
 * TV Ambient Card — a full-screen "screensaver" dashboard for Home Assistant.
 * Made for a TV screensaver. No dependencies; drop into /config/www.
 *
 * Lovelace resource:  /local/tv-ambient-card.js   (type: JavaScript module)
 * Card:               type: custom:tv-ambient-card
 *
 * Set your own entity IDs in the card YAML (or in the SETTINGS block below).
 * Anything that is missing or "unavailable" is hidden.
 */

/* ---------- self-healing ----------
 * Keeps an unattended screen working without anyone touching it:
 *  - card file changed in /config/www  -> reload (no ?v= bump or app restart needed)
 *  - no state updates from HA for 20 min, or connection down for 5 min -> reload
 *  - drawing the card keeps throwing (about 30 s) -> reload
 * At most one reload per 10 minutes (remembered across reloads), and never while
 * editing (?edit=1). The reason for the last reload is kept in localStorage
 * ("ambient-heal-why") for troubleshooting.
 */
const HEAL_SELF = (() => {
  try {
    return new URL(import.meta.url);
  } catch (e) {
    return null;
  }
})();
function startHealing(card, name) {
  const KEY = "ambient-heal-last";
  const st = { lastHass: Date.now(), downSince: 0, renderFails: 0, fileSig: null };
  const editing = /[?&]edit=1/.test(location.search);
  const reload = async (why) => {
    if (editing) return;
    let last = 0;
    try {
      last = +localStorage.getItem(KEY) || 0;
    } catch (e) {}
    if (Date.now() - last < 10 * 60 * 1000) return;
    try {
      localStorage.setItem(KEY, String(Date.now()));
      localStorage.setItem("ambient-heal-why", `${name}: ${why} @ ${new Date().toISOString()}`);
    } catch (e) {}
    console.warn(`[${name}] reloading: ${why}`);
    // refresh the browser's cached copy of this exact resource URL first
    if (HEAL_SELF) await fetch(HEAL_SELF.href, { cache: "reload" }).catch(() => {});
    location.reload();
  };
  const checkFile = async () => {
    if (!HEAL_SELF) return;
    try {
      const r = await fetch(`${HEAL_SELF.origin}${HEAL_SELF.pathname}?_=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return;
      const t = await r.text();
      let h = 0;
      for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
      const sig = `${t.length}:${h}`;
      if (!st.fileSig) st.fileSig = sig;
      else if (sig !== st.fileSig) reload("card file changed");
    } catch (e) {}
  };
  const check = () => {
    const now = Date.now();
    const conn = card._hass && card._hass.connection;
    if (conn && conn.connected === false) {
      if (!st.downSince) st.downSince = now;
      else if (now - st.downSince > 5 * 60 * 1000) reload("connection to Home Assistant down for 5 min");
    } else st.downSince = 0;
    if (now - st.lastHass > 20 * 60 * 1000) reload("no updates from Home Assistant for 20 min");
    if (st.renderFails >= 30) reload("card failed to draw 30 times in a row");
  };
  const timers = [setInterval(check, 30 * 1000), setInterval(checkFile, 10 * 60 * 1000), setTimeout(checkFile, 15 * 1000)];
  return {
    sawHass() {
      st.lastHass = Date.now();
    },
    render(fn) {
      try {
        fn();
        st.renderFails = 0;
      } catch (e) {
        if (st.renderFails++ === 0) console.error(`[${name}] render failed`, e);
      }
    },
    stop() {
      timers.forEach((t) => (clearInterval(t), clearTimeout(t)));
    },
  };
}

/* NWS and some others only offer day/night halves ("twice_daily"); fold them into whole days. */
function foldTwiceDaily(list, tz) {
  if (!Array.isArray(list)) return null;
  const key = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const days = [];
  const byKey = {};
  for (const p of list) {
    const k = key(p.datetime);
    let d = byKey[k];
    if (!d) {
      d = byKey[k] = { datetime: p.datetime, temperature: null, templow: null, condition: p.condition, precipitation_probability: null };
      days.push(d);
    }
    if (p.is_daytime === false) d.templow = p.temperature;
    else { d.temperature = p.temperature; d.condition = p.condition; d.datetime = p.datetime; }
    if (p.precipitation_probability != null) d.precipitation_probability = Math.max(d.precipitation_probability || 0, p.precipitation_probability);
  }
  return days;
}
function dayForecastType(hass, id) {
  const s = hass && hass.states && hass.states[id];
  const sf = s ? s.attributes.supported_features || 0 : 0;
  return sf & 1 || !(sf & 4) ? "daily" : "twice_daily";
}

/* ================== SETTINGS ==================
 * Placeholder entity IDs. Every key can be overridden in the card YAML, which is
 * the better place: your edits survive a card update. Use "" (or []) to turn one off.
 */
const DEFAULTS = {
  title: "", // optional place name shown after "Outside"
  weather: "weather.home",
  outside_temp: "sensor.outside_temperature",
  outside_humidity: "sensor.outside_humidity",
  rooms: [
    { name: "Living room", temp: "sensor.living_room_temperature", humidity: "sensor.living_room_humidity" },
    { name: "Bedroom", temp: "sensor.bedroom_temperature", humidity: "sensor.bedroom_humidity" },
  ],
  freezer: "sensor.freezer_temperature",
  freezer_alert_above: 15, // in your temperature unit; 15 suits Fahrenheit
  electric_day: "sensor.electricity_today",
  electric_month: "sensor.electricity_this_month",
  electric_rate: "input_number.electricity_rate",
  furnace_runtime: "sensor.furnace_runtime_today", // hours
  furnace_gas: "sensor.furnace_gas_today",
  cars: [
    { name: "Car", battery: "sensor.car_battery", range: "sensor.car_range", charging: "sensor.car_charging_state" },
  ],
  media_players: ["media_player.living_room"],
  // Now-playing tile is hidden while any of these speakers/groups is playing.
  solo_with: [],
  hide: [], // any of: outside, rooms, energy, cars, freezer, forecast, playing
  forecast_days: 7,
  dim_start: "23:00", // dim the screen overnight ("" to disable)
  dim_end: "06:00",
  dim_opacity: 0.55,
};
/* ================ END SETTINGS ================ */

/* ---------- small helpers ---------- */

const BAD = new Set(["unavailable", "unknown", "none", ""]);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function stateObj(hass, id) {
  if (!id || !hass || !hass.states) return null;
  const s = hass.states[id];
  if (!s || BAD.has(String(s.state).toLowerCase())) return null;
  return s;
}
function num(hass, id) {
  const s = stateObj(hass, id);
  if (!s) return null;
  const n = parseFloat(s.state);
  return Number.isFinite(n) ? n : null;
}
function unit(hass, id) {
  const s = stateObj(hass, id);
  return s ? s.attributes.unit_of_measurement || "" : "";
}
const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;

function parseHM(hm) {
  if (!hm) return null;
  const [h, m] = hm.split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
}

const CONDITIONS = {
  "clear-night": "Clear",
  cloudy: "Cloudy",
  exceptional: "Exceptional",
  fog: "Fog",
  hail: "Hail",
  lightning: "Thunderstorms",
  "lightning-rainy": "Storms",
  partlycloudy: "Partly cloudy",
  pouring: "Heavy rain",
  rainy: "Rain",
  snowy: "Snow",
  "snowy-rainy": "Wintry mix",
  sunny: "Sunny",
  windy: "Windy",
  "windy-variant": "Windy",
};

/* Simple line icons, drawn with currentColor. */
function icon(cond, isNight) {
  const sun = `<circle cx="32" cy="32" r="11"/><g stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => `<line x1="32" y1="9" x2="32" y2="3" transform="rotate(${a} 32 32)"/>`)
    .join("")}</g>`;
  const moon = `<path d="M40 12a20 20 0 1 0 12 30A16 16 0 0 1 40 12z"/>`;
  const cloud = (dy = 0) =>
    `<path transform="translate(0 ${dy})" d="M20 48h26a10 10 0 0 0 0-20 14 14 0 0 0-27-3A11 11 0 0 0 20 48z"/>`;
  const drops = (n = 3) =>
    Array.from({ length: n }, (_, i) => `<line x1="${22 + i * 9}" y1="52" x2="${19 + i * 9}" y2="60" stroke-linecap="round"/>`).join("");
  const flakes = `<g stroke-linecap="round" stroke-width="2.4">${[22, 32, 42]
    .map((x) => [0, 60, 120].map((a) => `<line x1="${x}" y1="53" x2="${x}" y2="61" transform="rotate(${a} ${x} 57)"/>`).join(""))
    .join("")}</g>`;
  const bolt = `<path d="M34 46l-6 9h7l-4 8" stroke-linejoin="round"/>`;
  let body;
  switch (cond) {
    case "sunny":
      body = sun;
      break;
    case "clear-night":
      body = moon;
      break;
    case "partlycloudy":
      body = isNight
        ? `<g transform="translate(-6 -6) scale(.7)">${moon}</g>${cloud(6)}`
        : `<g transform="translate(-4 -6) scale(.75)">${sun}</g>${cloud(6)}`;
      break;
    case "rainy":
    case "pouring":
      body = cloud(-6) + drops(cond === "pouring" ? 4 : 3);
      break;
    case "snowy":
    case "snowy-rainy":
    case "hail":
      body = cloud(-6) + flakes;
      break;
    case "lightning":
    case "lightning-rainy":
      body = cloud(-6) + bolt;
      break;
    case "fog":
      body = cloud(-8) + `<g stroke-linecap="round"><line x1="14" y1="50" x2="50" y2="50"/><line x1="18" y1="57" x2="46" y2="57"/></g>`;
      break;
    case "windy":
    case "windy-variant":
      body = `<g stroke-linecap="round"><path d="M8 26h30a7 7 0 1 0-7-7"/><path d="M8 36h40a7 7 0 1 1-7 7"/><path d="M8 46h20"/></g>`;
      break;
    default:
      body = cloud(0);
  }
  return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3">${body}</svg>`;
}

/* Background palette by condition + time of day. */
function palette(cond, isNight) {
  if (isNight) return ["#0b1026", "#1b2147", "#2a1f4a"];
  switch (cond) {
    case "sunny":
      return ["#1c4f8f", "#3f86c6", "#f0b46a"];
    case "partlycloudy":
      return ["#284a73", "#4f7aa6", "#c9a77c"];
    case "rainy":
    case "pouring":
    case "lightning":
    case "lightning-rainy":
      return ["#1b2530", "#2e3d4d", "#45586b"];
    case "snowy":
    case "snowy-rainy":
    case "hail":
      return ["#3b4a5e", "#6d7f96", "#a8b6c8"];
    case "fog":
      return ["#3a4048", "#5b636d", "#80878f"];
    default:
      return ["#26313f", "#3c4b5e", "#5f6f82"];
  }
}

/* ---------- the card ---------- */

class TvAmbientCard extends HTMLElement {
  setConfig(config) {
    this._config = { ...DEFAULTS, ...(config || {}) };
    this._forecast = null;
    this._lastHtml = "";
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="root" id="root"><div class="stage" id="stage"></div><div class="dim" id="dim"></div></div>`;
  }

  set hass(hass) {
    if (this._heal) this._heal.sawHass();
    const first = !this._hass;
    this._hass = hass;
    if (first || this._fcEntity !== this._config.weather) this._subscribeForecast();
    this._scheduleRender();
  }

  connectedCallback() {
    if (!this._heal) this._heal = startHealing(this, "tv-card");
    this._tick = setInterval(() => this._render(), 1000);
    this._drift = setInterval(() => this._moveForBurnIn(), 120000);
    this._fcWatch = setInterval(() => this._checkForecast(), 60 * 1000);
    if (this._hass && !this._unsub) this._subscribeForecast();
  }

  disconnectedCallback() {
    if (this._heal) this._heal.stop();
    this._heal = null;
    clearInterval(this._tick);
    clearInterval(this._drift);
    clearInterval(this._fcWatch);
    this._unsubscribe();
  }

  getCardSize() {
    return 12;
  }

  _unsubscribe() {
    if (this._unsub) {
      Promise.resolve(this._unsub).then((u) => typeof u === "function" && u()).catch(() => {});
      this._unsub = null;
    }
  }

  /* Forecast watchdog: re-subscribe when the forecast is missing or nothing has
     arrived for 3 hours (the subscription can die after an HA restart). */
  _checkForecast() {
    const hass = this._hass;
    if (!hass || !hass.states || !hass.states[this._config.weather]) return;
    if (!this._forecast || Date.now() - (this._fcAt || 0) > 3 * 3600 * 1000) this._subscribeForecast();
  }

  _subscribeForecast() {
    const hass = this._hass;
    const id = this._config.weather;
    if (!hass || !hass.connection || !id) return;
    this._unsubscribe();
    this._fcEntity = id;
    this._fcAt = Date.now();
    const type = dayForecastType(hass, id);
    try {
      this._unsub = hass.connection.subscribeMessage(
        (msg) => {
          const fc = msg && msg.forecast ? msg.forecast : null;
          if (fc) this._fcAt = Date.now();
          this._forecast = type === "twice_daily" ? foldTwiceDaily(fc, (hass.config && hass.config.time_zone) || undefined) : fc;
          this._scheduleRender();
        },
        { type: "weather/subscribe_forecast", forecast_type: type, entity_id: id }
      );
      Promise.resolve(this._unsub).catch(() => {}); // keep the last forecast; the watchdog retries
    } catch (e) {
      /* the watchdog retries */
    }
  }

  _scheduleRender() {
    if (this._pending) return;
    this._pending = true;
    requestAnimationFrame(() => {
      this._pending = false;
      this._render();
    });
  }

  _moveForBurnIn() {
    const stage = this.shadowRoot && this.shadowRoot.getElementById("stage");
    if (!stage) return;
    const dx = Math.round((Math.random() - 0.5) * 24);
    const dy = Math.round((Math.random() - 0.5) * 16);
    stage.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  _render() {
    if (this._heal) this._heal.render(() => this._draw());
    else this._draw();
  }

  _draw() {
    const hass = this._hass;
    const c = this._config;
    if (!hass || !this.shadowRoot) return;
    const root = this.shadowRoot.getElementById("root");
    const stage = this.shadowRoot.getElementById("stage");
    const dim = this.shadowRoot.getElementById("dim");
    if (!root || !stage) return;

    /* ?edit=1 in the address: stop covering the screen so the dashboard can be edited */
    root.classList.toggle("editing", /[?&]edit=1/.test(window.location.search));

    const now = new Date();
    const tz = (hass.config && hass.config.time_zone) || undefined;
    const fmt = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: tz, ...opts }).format(now);

    const off = new Set(c.hide || []);
    const w = stateObj(hass, c.weather);
    const sun = stateObj(hass, "sun.sun");
    const isNight = sun ? sun.state === "below_horizon" : now.getHours() < 7 || now.getHours() >= 18;
    const cond = w ? w.state : "cloudy";

    /* background */
    const [a, b, d] = palette(cond, isNight);
    root.style.setProperty("--bg1", a);
    root.style.setProperty("--bg2", b);
    root.style.setProperty("--bg3", d);

    /* overnight dimming */
    const s = parseHM(c.dim_start);
    const e = parseHM(c.dim_end);
    const mins = parseInt(fmt({ hour: "numeric", hourCycle: "h23" }), 10) * 60 + parseInt(fmt({ minute: "numeric" }), 10);
    let dimOn = false;
    if (s != null && e != null) dimOn = s < e ? mins >= s && mins < e : mins >= s || mins < e;
    dim.style.opacity = dimOn ? String(c.dim_opacity) : "0";

    /* ----- hero: outside ----- */
    const tempUnit = (hass.config && hass.config.unit_system && hass.config.unit_system.temperature) || "°F";
    let outT = num(hass, c.outside_temp);
    if (outT == null && w) outT = parseFloat(w.attributes.temperature);
    if (!Number.isFinite(outT)) outT = null;
    let outH = num(hass, c.outside_humidity);
    if (outH == null && w) outH = w.attributes.humidity;
    const wind = w && w.attributes.wind_speed != null ? `${r0(w.attributes.wind_speed)} ${w.attributes.wind_speed_unit || "mph"}` : null;

    const today = w && this._forecast && this._forecast[0];
    const hiLo = today && (today.temperature != null || today.templow != null)
      ? `${today.temperature != null ? r0(today.temperature) + "°" : "–"} / ${today.templow != null ? r0(today.templow) + "°" : "–"}`
      : null;
    const precip = today && today.precipitation_probability != null ? `${r0(today.precipitation_probability)}%` : null;

    const fmtTime = (iso) =>
      iso ? new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : null;
    const rise = sun ? fmtTime(sun.attributes.next_rising) : null;
    const set = sun ? fmtTime(sun.attributes.next_setting) : null;

    const facts = [
      outH != null ? ["Humidity", `${r0(outH)}%`] : null,
      wind ? ["Wind", wind] : null,
      hiLo ? ["Today", hiLo] : null,
      precip ? ["Rain chance", precip] : null,
      rise ? ["Sunrise", rise] : null,
      set ? ["Sunset", set] : null,
    ].filter(Boolean);

    const hero = off.has("outside") || (!w && outT == null) ? "" : `
      <section class="hero">
        <div class="eyebrow">Outside${c.title ? " · " + esc(c.title) : ""}</div>
        <div class="now">
          <div class="bigtemp">${outT != null ? r0(outT) : "--"}<span>°</span></div>
          <div class="cond">
            <div class="wicon">${icon(cond, isNight)}</div>
            <div class="condtext">${esc(CONDITIONS[cond] || cond)}</div>
          </div>
        </div>
        <div class="facts">${facts.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join("")}</div>
      </section>`;

    /* ----- tiles ----- */
    const tiles = [];

    const rooms = ((!off.has("rooms") && c.rooms) || [])
      .map((r) => ({ name: r.name, t: num(hass, r.temp), h: num(hass, r.humidity) }))
      .filter((r) => r.t != null);
    if (rooms.length) {
      tiles.push(`
        <div class="tile">
          <div class="label">Inside</div>
          ${rooms
            .map(
              (r) => `<div class="row"><span>${esc(r.name)}</span><b>${r1(r.t)}°</b>${r.h != null ? `<i>${r0(r.h)}%</i>` : "<i></i>"}</div>`
            )
            .join("")}
        </div>`);
    }

    const kwhDay = num(hass, c.electric_day);
    const kwhMonth = num(hass, c.electric_month);
    const rate = num(hass, c.electric_rate);
    const runtime = num(hass, c.furnace_runtime);
    const gas = num(hass, c.furnace_gas);
    const energyRows = [];
    if (kwhDay != null) energyRows.push(`<div class="row"><span>Day</span><b>${r1(kwhDay)} kWh</b><i>${rate != null ? "$" + (kwhDay * rate).toFixed(2) : ""}</i></div>`);
    if (kwhMonth != null) energyRows.push(`<div class="row"><span>Month</span><b>${r0(kwhMonth)} kWh</b><i>${rate != null ? "$" + (kwhMonth * rate).toFixed(0) : ""}</i></div>`);
    if (runtime != null) {
      const total = Math.round(runtime * 60); // round once, so 1.999 h is 2h 00m, not 1h 60m
      const hrs = Math.floor(total / 60);
      const mm = total % 60;
      energyRows.push(`<div class="row"><span>Furnace</span><b>${hrs}h ${String(mm).padStart(2, "0")}m</b><i>${gas != null ? r1(gas) + " CCF" : ""}</i></div>`);
    }
    if (energyRows.length && !off.has("energy")) tiles.push(`<div class="tile"><div class="label">Energy</div>${energyRows.join("")}</div>`);

    const carRows = ((!off.has("cars") && c.cars) || [])
      .map((car) => {
        const pct = num(hass, car.battery);
        if (pct == null) return "";
        let range = num(hass, car.range);
        if (range != null && /km/i.test(unit(hass, car.range))) range = range * 0.621371;
        const ch = stateObj(hass, car.charging);
        const charging = ch && /charg/i.test(ch.state) && !/stop|not|complete|finish/i.test(ch.state);
        return `<div class="car">
            <div class="row"><span>${esc(car.name)}${charging ? ' <em class="chg">⚡ charging</em>' : ""}</span><b>${r0(pct)}%</b><i>${range != null ? r0(range) + " mi" : ""}</i></div>
            <div class="bar"><div style="width:${Math.max(0, Math.min(100, pct))}%"></div></div>
          </div>`;
      })
      .filter(Boolean);
    if (carRows.length) tiles.push(`<div class="tile"><div class="label">Garage</div>${carRows.join("")}</div>`);

    const fz = off.has("freezer") ? null : num(hass, c.freezer);
    if (fz != null) {
      const warn = fz > c.freezer_alert_above;
      tiles.push(`
        <div class="tile ${warn ? "warn" : ""}">
          <div class="label">Chest freezer</div>
          <div class="single"><b>${r1(fz)}°</b><span>${warn ? "Too warm — check it" : "Holding steady"}</span></div>
        </div>`);
    }

    /* ----- forecast ----- */
    let forecast = "";
    if (!off.has("forecast") && w && this._forecast && this._forecast.length) {
      const days = this._forecast.slice(0, c.forecast_days);
      forecast = `<section class="forecast" style="--days:${days.length}">${days
        .map((f, i) => {
          const name = i === 0 ? (f.temperature == null ? "Tonight" : "Today") : new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(new Date(f.datetime));
          return `<div class="day">
              <div class="dname">${esc(name)}</div>
              <div class="dicon">${icon(f.condition, false)}</div>
              <div class="dtemp"><b>${f.temperature != null ? r0(f.temperature) + "°" : "–"}</b><span>${f.templow != null ? r0(f.templow) + "°" : ""}</span></div>
              <div class="dpop">${f.precipitation_probability ? r0(f.precipitation_probability) + "% rain" : "&nbsp;"}</div>
            </div>`;
        })
        .join("")}</section>`;
    }

    /* ----- now playing (only when the speaker plays on its own, not as part of a group) ----- */
    let playing = "";
    const groupBusy = (c.solo_with || []).some((id) => { const g = stateObj(hass, id); return g && g.state === "playing"; });
    for (const id of groupBusy || off.has("playing") ? [] : c.media_players || []) {
      const mp = stateObj(hass, id);
      if (mp && mp.state === "playing" && mp.attributes.media_title) {
        /* art: the player's album cover through HA's proxy (token in the URL, works for the tv user) */
        const pic = mp.attributes.entity_picture ? (hass.hassUrl ? hass.hassUrl(mp.attributes.entity_picture) : mp.attributes.entity_picture) : "";
        const sub = [mp.attributes.media_artist, mp.attributes.friendly_name].filter(Boolean).join(" · ");
        playing = `<div class="playing">
            <div class="art"><span class="eq"><i></i><i></i><i></i></span>${pic ? `<img src="${esc(pic)}" alt="" onerror="this.remove()">` : ""}</div>
            <div class="ptxt"><div class="plbl">Now playing</div><div class="pt1">${esc(mp.attributes.media_title)}</div><div class="pt2">${esc(sub)}</div></div>
          </div>`;
        break;
      }
    }

    const tparts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).formatToParts(now);
    const timeMain = tparts.filter((p) => p.type === "hour" || p.type === "minute" || (p.type === "literal" && p.value === ":")).map((p) => p.value).join("");
    const ampmPart = tparts.find((p) => p.type === "dayPeriod");
    const ampm = ampmPart ? ampmPart.value : "";

    const html = `
      <header>
        <div class="clock">
          <div class="time">${timeMain}<span>${ampm}</span></div>
          <div class="date">${fmt({ weekday: "long", month: "long", day: "numeric" })}</div>
        </div>
      </header>
      <main class="${hero ? "" : "solo"}">
        ${hero}
        <section class="tiles">${tiles.join("")}</section>
      </main>
      ${forecast}
      ${playing}`;

    if (html !== this._lastHtml) {
      stage.innerHTML = html;
      this._lastHtml = html;
    }
  }
}

const STYLE = `
:host { display:block; }
.root {
  position: fixed; inset: 0; z-index: 9999; overflow: hidden;
  font-family: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #f4f6fb;
  background: linear-gradient(160deg, var(--bg1, #222) 0%, var(--bg2, #333) 60%, var(--bg3, #444) 100%);
  transition: background 4s ease;
  font-size: min(1vw, 1.7vh); /* scales with the screen, and never overflows a short one */
  cursor: none;
}
.root::before { /* slow drifting glow, cheap to draw */
  content: ""; position: absolute; width: 70vw; height: 70vw; left: -15vw; top: -30vw;
  background: radial-gradient(circle, rgba(255,255,255,.10), rgba(255,255,255,0) 60%);
  animation: drift 90s ease-in-out infinite alternate; pointer-events: none;
}
@keyframes drift { to { transform: translate(55vw, 35vw); } }
.root.editing { position: relative; inset: auto; z-index: 0; height: 70vh; cursor: auto; font-size: min(1vw, 1.15vh); }
.dim { position:absolute; inset:0; background:#000; opacity:0; transition: opacity 3s; pointer-events:none; }
.stage {
  position: absolute; inset: 0; padding: 2.6em 4em 3.4em;
  display: flex; flex-direction: column; transition: transform 6s ease;
}
header { display:flex; justify-content:flex-end; }
.clock { text-align: right; }
.time { font-size: 5.4em; font-weight: 300; line-height: 1; letter-spacing: -.02em; }
.time span { font-size: .32em; font-weight: 400; margin-left: .25em; opacity: .8; letter-spacing: .05em; }
.date { font-size: 1.6em; opacity: .85; margin-top: .3em; text-transform: uppercase; letter-spacing: .12em; }

main { flex: 1; display: grid; grid-template-columns: .9fr 1.1fr; gap: 3em; align-items: center; min-height: 0; padding: 1em 0; }
main.solo { grid-template-columns: 1fr; }
.eyebrow { font-size: 1.25em; letter-spacing: .2em; text-transform: uppercase; opacity: .75; }
.now { display:flex; align-items:center; gap: 2.2em; margin: .4em 0 1.2em; }
.bigtemp { font-size: 11.5em; font-weight: 200; line-height: .9; letter-spacing: -.04em; }
.bigtemp span { font-size: .55em; vertical-align: top; position: relative; top: .1em; opacity: .8; }
.cond { display:flex; flex-direction:column; align-items:flex-start; gap:.6em; }
.wicon { width: 7em; height: 7em; color: #fff; }
.wicon svg, .dicon svg { width: 100%; height: 100%; }
.condtext { font-size: 2.4em; font-weight: 400; }
.facts { display:grid; grid-template-columns: repeat(3, auto); gap: 1.1em 2.6em; justify-content:start; }
.facts div { display:flex; flex-direction:column; gap:.25em; }
.facts span { font-size: 1.05em; text-transform: uppercase; letter-spacing: .14em; opacity: .65; }
.facts b { font-size: 1.9em; font-weight: 500; }

.tiles { display:grid; grid-template-columns: 1fr 1fr; gap: 1.1em; align-content:center; }
.tile {
  background: rgba(10, 16, 30, .32); border: 1px solid rgba(255,255,255,.12);
  border-radius: 1.2em; padding: 1.1em 1.4em; backdrop-filter: blur(6px);
}
.tile.warn { background: rgba(140, 30, 30, .55); border-color: rgba(255,120,120,.6); }
.label { font-size: 1.05em; letter-spacing: .18em; text-transform: uppercase; opacity: .7; margin-bottom: .7em; }
.row { display:grid; grid-template-columns: minmax(0,1fr) auto 4.4em; align-items: baseline; gap: .8em; font-size: 1.3em; padding: .16em 0; }
.row span { opacity: .9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.row b { font-weight: 600; font-size: 1.15em; }
.row i { font-style: normal; opacity: .65; text-align: right; font-size: .9em; }
.chg { font-style: normal; color: #9be58a; font-size: .8em; }
.car + .car { margin-top: .3em; }
.bar { height: .45em; border-radius: 1em; background: rgba(255,255,255,.15); overflow: hidden; margin-top: .3em; }
.bar div { height: 100%; border-radius: 1em; background: linear-gradient(90deg, #6fd3a0, #b8f08c); }
.single { display:flex; align-items: baseline; gap: .8em; }
.single b { font-size: 3.4em; font-weight: 300; }
.single span { font-size: 1.3em; opacity: .8; }

.forecast { display:grid; grid-template-columns: repeat(var(--days, 7), 1fr); gap: 1em; margin-top: 1em; }
.day {
  background: rgba(10, 16, 30, .28); border: 1px solid rgba(255,255,255,.10); border-radius: 1em;
  padding: .7em .6em; text-align:center; display:flex; flex-direction:column; align-items:center; gap:.3em;
}
.dname { font-size: 1.2em; letter-spacing: .1em; text-transform: uppercase; opacity: .8; }
.dicon { width: 3.2em; height: 3.2em; }
.dtemp b { font-size: 1.7em; font-weight: 600; margin-right: .35em; }
.dtemp span { font-size: 1.4em; opacity: .65; }
.dpop { font-size: 1em; opacity: .75; color: #a9d4ff; }

.playing {
  position: absolute; left: 4em; top: 3.2em; max-width: 42%;
  display:flex; align-items:center; gap:.9em; padding:.55em 1.1em .55em .55em;
  background: rgba(255,255,255,.07); border-radius: .9em;
}
.art { position: relative; flex: none; width: 4.4em; height: 4.4em; border-radius: .5em; overflow: hidden;
  background: rgba(255,255,255,.08); display:flex; align-items:center; justify-content:center; }
.art img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.ptxt { min-width:0; }
.pt1, .pt2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pt1 { font-size: 1.45em; font-weight: 600; }
.plbl { font-size: .9em; letter-spacing: .14em; text-transform: uppercase; opacity: .6; margin-bottom: .3em; }
.pt2 { font-size: 1.05em; opacity: .7; margin-top: .15em; }
.eq { display:inline-flex; gap:.18em; align-items:flex-end; height: 1em; }
.eq i { width:.22em; background:#9be58a; animation: eq 1.2s ease-in-out infinite; height: 40%; }
.eq i:nth-child(2) { animation-delay: .3s; } .eq i:nth-child(3) { animation-delay: .6s; }
@keyframes eq { 50% { height: 100%; } }
`;

customElements.define("tv-ambient-card", TvAmbientCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "tv-ambient-card",
  name: "TV Ambient Card",
  description: "Full-screen ambient dashboard for a TV screensaver.",
});
