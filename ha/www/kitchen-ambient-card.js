/*
 * Kitchen Ambient Card — info-dense idle display for a wall or counter tablet.
 * No dependencies; drop into /config/www.
 *
 * Lovelace resource:  /local/kitchen-ambient-card.js   (type: JavaScript module)
 * Card:               type: custom:kitchen-ambient-card
 *
 * Day / night colours follow the tablet's light sensor (Companion app),
 * with hysteresis so it doesn't flicker. If the sensor isn't reporting,
 * it falls back to sunrise / sunset.
 *
 * Set your own entity IDs in the card YAML (or in the SETTINGS block below).
 * Anything missing or "unavailable" is hidden.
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
 * Calendars and the camera are empty on purpose: nothing private is shown until
 * you name it.
 */
const KDEFAULTS = {
  weather: "weather.home",
  outside_temp: "sensor.outside_temperature",
  media_players: ["media_player.living_room"],
  // Now-playing tile is hidden while any of these speakers/groups is playing.
  solo_with: [],
  commute: "sensor.commute_time", // state = minutes
  commute_label: "Commute",
  commute_days: [1, 2, 3, 4, 5], // Mon–Fri
  commute_from: "05:00",
  commute_until: "10:00",
  arrive_by: "08:00",
  calendars: [], // e.g. ["calendar.family"]
  calendar_days: 30, // how far ahead "Coming up" looks
  calendar_max: 6, // most events listed
  rooms: [
    { name: "Living room", temp: "sensor.living_room_temperature", humidity: "sensor.living_room_humidity" },
    { name: "Bedroom", temp: "sensor.bedroom_temperature", humidity: "sensor.bedroom_humidity" },
  ],
  cars: [
    { name: "Car", battery: "sensor.car_battery", range: "sensor.car_range", charging: "sensor.car_charging_state" },
  ],
  electric_day: "sensor.electricity_today",
  electric_rate: "input_number.electricity_rate",
  furnace_runtime: "sensor.furnace_runtime_today", // hours
  furnace_gas: "sensor.furnace_gas_today",
  freezer: "sensor.freezer_temperature",
  freezer_alert_above: 15, // in your temperature unit; 15 suits Fahrenheit
  doorbell: "", // e.g. "camera.front_door"
  doorbell_refresh_seconds: 60,
  light_sensor: "sensor.tablet_light_sensor",
  lux_night_below: 6, // tune for your tablet: a dark room often reads 0–5
  lux_day_above: 9,
  theme: "auto", // auto | day | night
  // any of: outside, hourly, daily, playing, commute, calendar, rooms, daylight, cars, energy, freezer, doorbell
  hide: [],
};
/* ================ END SETTINGS ================ */

const KBAD = new Set(["unavailable", "unknown", "none", ""]);
const kesc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kst = (h, id) => {
  if (!id || !h || !h.states) return null;
  const s = h.states[id];
  return !s || KBAD.has(String(s.state).toLowerCase()) ? null : s;
};
const knum = (h, id) => {
  const s = kst(h, id);
  if (!s) return null;
  const n = parseFloat(s.state);
  return Number.isFinite(n) ? n : null;
};
const kunit = (h, id) => (kst(h, id) ? kst(h, id).attributes.unit_of_measurement || "" : "");
const khm = (s) => {
  if (!s) return null;
  const [a, b] = String(s).split(":").map(Number);
  return Number.isFinite(a) ? a * 60 + (b || 0) : null;
};

const KCOND = {
  "clear-night": "Clear", cloudy: "Cloudy", exceptional: "Exceptional", fog: "Fog", hail: "Hail",
  lightning: "Storms", "lightning-rainy": "Storms", partlycloudy: "Partly cloudy", pouring: "Heavy rain",
  rainy: "Rain", snowy: "Snow", "snowy-rainy": "Wintry mix", sunny: "Sunny", windy: "Windy", "windy-variant": "Windy",
};
const KSHORT = { partlycloudy: "P. cloudy", "clear-night": "Clear", "lightning-rainy": "Storms", "snowy-rainy": "Mix", "windy-variant": "Windy", pouring: "Rain" };

function kicon(cond, night) {
  const sun = `<circle cx="32" cy="32" r="11"/><g stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<line x1="32" y1="9" x2="32" y2="3" transform="rotate(${a} 32 32)"/>`).join("")}</g>`;
  const moon = `<path d="M40 12a20 20 0 1 0 12 30A16 16 0 0 1 40 12z"/>`;
  const cloud = (dy = 0) => `<path transform="translate(0 ${dy})" d="M20 48h26a10 10 0 0 0 0-20 14 14 0 0 0-27-3A11 11 0 0 0 20 48z"/>`;
  const drops = Array.from({ length: 3 }, (_, i) => `<line x1="${22 + i * 9}" y1="52" x2="${19 + i * 9}" y2="60" stroke-linecap="round"/>`).join("");
  const flakes = `<g stroke-linecap="round" stroke-width="2.4">${[22, 32, 42].map((x) => [0, 60, 120].map((a) => `<line x1="${x}" y1="53" x2="${x}" y2="61" transform="rotate(${a} ${x} 57)"/>`).join("")).join("")}</g>`;
  let b;
  switch (cond) {
    case "sunny": b = sun; break;
    case "clear-night": b = moon; break;
    case "partlycloudy": b = (night ? `<g transform="translate(-6 -6) scale(.7)">${moon}</g>` : `<g transform="translate(-4 -6) scale(.75)">${sun}</g>`) + cloud(6); break;
    case "rainy": case "pouring": b = cloud(-6) + drops; break;
    case "snowy": case "snowy-rainy": case "hail": b = cloud(-6) + flakes; break;
    case "lightning": case "lightning-rainy": b = cloud(-6) + `<path d="M34 46l-6 9h7l-4 8" stroke-linejoin="round"/>`; break;
    case "fog": b = cloud(-8) + `<g stroke-linecap="round"><line x1="14" y1="50" x2="50" y2="50"/><line x1="18" y1="57" x2="46" y2="57"/></g>`; break;
    default: b = cloud(0);
  }
  return `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">${b}</svg>`;
}

class KitchenAmbientCard extends HTMLElement {
  setConfig(config) {
    this._config = { ...KDEFAULTS, ...(config || {}) };
    this._hourly = null;
    this._daily = null;
    this._events = null;
    this._theme = null;
    this._last = "";
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>${KSTYLE}</style><div class="root night" id="root"><div class="stage" id="stage"></div><div class="dim" id="dim"></div></div>`;
  }

  set hass(h) {
    if (this._heal) this._heal.sawHass();
    const first = !this._hass;
    this._hass = h;
    if (first) {
      this._subscribe();
      this._loadEvents();
    }
    this._queue();
  }

  connectedCallback() {
    if (!this._heal) this._heal = startHealing(this, "kitchen-card");
    this._tick = setInterval(() => this._render(), 1000);
    this._drift = setInterval(() => this._moveForBurnIn(), 120000);
    this._cal = setInterval(() => this._loadEvents(), 10 * 60 * 1000);
    this._fcWatch = setInterval(() => this._checkForecast(), 60 * 1000);
    this._fit = () => this._scale();
    window.addEventListener("resize", this._fit);
    this._onLux = () => this._queue();
    window.addEventListener("ambient-lux", this._onLux);
    if (this._hass && !this._subs) this._subscribe();
    setTimeout(() => this._scale(), 0);
  }

  disconnectedCallback() {
    if (this._heal) this._heal.stop();
    this._heal = null;
    clearInterval(this._tick);
    clearInterval(this._drift);
    clearInterval(this._cal);
    clearInterval(this._fcWatch);
    window.removeEventListener("resize", this._fit);
    window.removeEventListener("ambient-lux", this._onLux);
    (this._subs || []).forEach((p) => Promise.resolve(p).then((u) => typeof u === "function" && u()).catch(() => {}));
    this._subs = null;
  }

  getCardSize() {
    return 12;
  }

  /* Forecast watchdog: after a Home Assistant restart or a dropped connection the
     subscription can die silently (e.g. it was re-sent before the weather entity
     existed). Re-subscribe when data is missing or nothing has arrived for 3 hours. */
  _checkForecast() {
    const h = this._hass;
    if (!h || !h.states || !h.states[this._config.weather]) return;
    const missing = !this._hourly || !this._daily;
    const stale = Date.now() - (this._fcAt || 0) > 3 * 3600 * 1000;
    if (missing || stale) this._subscribe();
  }

  _subscribe() {
    const h = this._hass;
    if (!h || !h.connection || !this._config.weather) return;
    (this._subs || []).forEach((p) => Promise.resolve(p).then((u) => typeof u === "function" && u()).catch(() => {}));
    this._subs = null;
    this._fcAt = Date.now(); // counts as an attempt; real messages refresh it
    const dayType = dayForecastType(h, this._config.weather);
    const tz = (h.config && h.config.time_zone) || undefined;
    this._subs = ["hourly", dayType].map((t) => {
      try {
        const p = h.connection.subscribeMessage(
          (m) => {
            const fc = (m && m.forecast) || null;
            if (fc) this._fcAt = Date.now();
            if (t === "hourly") this._hourly = fc;
            else this._daily = t === "twice_daily" ? foldTwiceDaily(fc, tz) : fc;
            this._queue();
          },
          { type: "weather/subscribe_forecast", forecast_type: t, entity_id: this._config.weather }
        );
        Promise.resolve(p).catch(() => {});
        return p;
      } catch (e) {
        return null;
      }
    });
  }

  async _loadEvents() {
    const h = this._hass;
    const cals = (this._config.calendars || []).filter((id) => h && h.states && h.states[id]);
    if (!h || !cals.length || !h.callApi) {
      this._events = null;
      return;
    }
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + this._config.calendar_days * 86400000);
    try {
      const lists = await Promise.all(
        cals.map((id) => h.callApi("GET", `calendars/${id}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`).catch(() => null))
      );
      // every request failed: hide the tile instead of claiming there is nothing coming up
      this._events = lists.every((l) => l === null) ? null : lists.filter(Boolean).flat().map((e) => {
        const allDay = !!(e.start && e.start.date && !e.start.dateTime);
        const at = (v) => (allDay ? new Date(v.date + "T00:00:00") : new Date(v.dateTime || v));
        return { title: e.summary || "Event", start: at(e.start), end: e.end ? at(e.end) : null, allDay };
      }).sort((a, b) => a.start - b.start);
    } catch (e) {
      this._events = null;
    }
    this._queue();
  }

  _queue() {
    if (this._pending) return;
    this._pending = true;
    requestAnimationFrame(() => {
      this._pending = false;
      this._render();
    });
  }

  _scale() {
    const stage = this.shadowRoot && this.shadowRoot.getElementById("stage");
    if (!stage) return;
    const editing = /[?&]edit=1/.test(window.location.search);
    const vw = editing ? this.clientWidth || 800 : document.documentElement.clientWidth || window.innerWidth;
    const vh = editing ? window.innerHeight * 0.7 : document.documentElement.clientHeight || window.innerHeight;
    this._vw = vw;
    this._vh = vh;
    this._s = Math.min(vw / 1480, vh / 924);
    this._applyTransform();
  }

  _moveForBurnIn() {
    this._dx = Math.round((Math.random() - 0.5) * 20);
    this._dy = Math.round((Math.random() - 0.5) * 14);
    this._applyTransform(true);
  }

  _applyTransform(animate) {
    const stage = this.shadowRoot && this.shadowRoot.getElementById("stage");
    if (!stage) return;
    stage.style.transition = animate ? "transform 6s ease" : "none";
    const s = this._s || 1;
    const left = ((this._vw || window.innerWidth) - 1480 * s) / 2 + (this._dx || 0) * s;
    const top = ((this._vh || window.innerHeight) - 924 * s) / 2 + (this._dy || 0) * s;
    stage.style.transform = `translate(${left}px, ${top}px) scale(${s})`;
  }

  /* Day or night: the screensaver app's own light reading (instant) first, then the
     Companion app sensor, then sunrise / sunset. Hysteresis stops flicker. */
  _pickTheme(h, now) {
    const c = this._config;
    if (c.theme === "day" || c.theme === "night") return c.theme;
    const local = window.__ambientLux;
    const lux = local && Date.now() - local.t < 5 * 60 * 1000 ? local.lux : knum(h, c.light_sensor);
    if (lux != null) {
      if (this._theme === "day" && lux < c.lux_night_below) return "night";
      if (this._theme === "night" && lux > c.lux_day_above) return "day";
      if (!this._theme) return lux >= (c.lux_night_below + c.lux_day_above) / 2 ? "day" : "night";
      return this._theme;
    }
    const sun = kst(h, "sun.sun");
    if (sun) return sun.state === "above_horizon" ? "day" : "night";
    const hr = now.getHours();
    return hr >= 7 && hr < 19 ? "day" : "night";
  }

  _render() {
    if (this._heal) this._heal.render(() => this._draw());
    else this._draw();
  }

  _draw() {
    const h = this._hass;
    const c = this._config;
    if (!h || !this.shadowRoot) return;
    const root = this.shadowRoot.getElementById("root");
    const stage = this.shadowRoot.getElementById("stage");
    if (!root || !stage) return;
    const vw = document.documentElement.clientWidth || window.innerWidth, vh = document.documentElement.clientHeight || window.innerHeight;
    if (this._s == null || vw !== this._vw || vh !== this._vh) this._scale();

    const now = new Date();
    const tz = (h.config && h.config.time_zone) || undefined;
    const f = (o, d = now) => new Intl.DateTimeFormat("en-US", { timeZone: tz, ...o }).format(d);

    /* ?edit=1 in the address: stop covering the screen so the dashboard can be edited */
    const editing = /[?&]edit=1/.test(window.location.search);
    root.classList.toggle("editing", editing);

    const theme = this._pickTheme(h, now);
    if (theme !== this._theme) {
      this._theme = theme;
      root.classList.toggle("day", theme === "day");
      root.classList.toggle("night", theme === "night");
    }

    const off = new Set(c.hide || []);
    const w = kst(h, c.weather);
    const sun = kst(h, "sun.sun");
    const dark = sun ? sun.state === "below_horizon" : now.getHours() < 7 || now.getHours() >= 18;
    const cond = w ? w.state : "cloudy";
    let outT = knum(h, c.outside_temp);
    if (outT == null && w) outT = parseFloat(w.attributes.temperature);
    if (!Number.isFinite(outT)) outT = null;
    const wind = w && w.attributes.wind_speed != null ? `Wind ${Math.round(w.attributes.wind_speed)} ${w.attributes.wind_speed_unit || "mph"}` : "";
    const today = w && this._daily && this._daily[0];
    const hiLo = today && (today.temperature != null || today.templow != null)
      ? [today.temperature != null ? `Hi ${Math.round(today.temperature)}°` : "", today.templow != null ? `Lo ${Math.round(today.templow)}°` : ""].filter(Boolean).join(" · ")
      : "";

    /* clock */
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).formatToParts(now);
    const tmain = parts.filter((p) => p.type === "hour" || p.type === "minute" || (p.type === "literal" && p.value === ":")).map((p) => p.value).join("");
    const ampm = (parts.find((p) => p.type === "dayPeriod") || {}).value || "";

    /* now playing (only when the speaker plays on its own, not as part of a group) */
    let playing = "";
    const groupBusy = (c.solo_with || []).some((id) => { const g = kst(h, id); return g && g.state === "playing"; });
    for (const id of groupBusy || off.has("playing") ? [] : c.media_players || []) {
      const mp = kst(h, id);
      if (mp && mp.state === "playing" && mp.attributes.media_title) {
        const sub = [mp.attributes.media_artist, mp.attributes.media_album_name].filter(Boolean).join(" · ");
        /* art: the player's album cover through HA's proxy (token in the URL, works for the tv user) */
        const pic = mp.attributes.entity_picture ? (h.hassUrl ? h.hassUrl(mp.attributes.entity_picture) : mp.attributes.entity_picture) : "";
        playing = `<div class="card np">
          <div class="npi"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>${pic ? `<img src="${kesc(pic)}" alt="" onerror="this.remove()">` : ""}</div>
          <div class="npt"><p class="lbl" style="margin:0 0 4px">Now playing · ${kesc(mp.attributes.friendly_name || "")}</p>
          <p class="t1">${kesc(mp.attributes.media_title)}</p><p class="t2">${kesc(sub)}</p></div></div>`;
        break;
      }
    }

    /* hourly */
    let hourly = "";
    const hrs = !off.has("hourly") && w && this._hourly
      ? this._hourly.filter((x) => new Date(x.datetime) > new Date(now.getTime() - 3600000)).slice(0, 8)
      : [];
    if (hrs.length) {
      const temps = hrs.map((x) => x.temperature);
      const lo = Math.min(...temps), hi = Math.max(...temps), span = Math.max(hi - lo, 4);
      hourly = `<div class="card"><p class="lbl">Next 8 hours</p><div class="hours">${hrs
        .map((x) => {
          const d = new Date(x.datetime);
          const lab = f({ hour: "numeric" }, d).replace(" AM", "a").replace(" PM", "p");
          const bar = Math.round(30 + ((x.temperature - lo) / span) * 110);
          const pop = x.precipitation_probability ? `${Math.round(x.precipitation_probability)}%` : KSHORT[x.condition] || KCOND[x.condition] || "";
          return `<div class="hr"><span class="hl">${lab}</span><div class="hb"><div style="height:${bar}px"></div></div><b>${Math.round(x.temperature)}°</b><span class="hc">${kesc(pop)}</span></div>`;
        })
        .join("")}</div></div>`;
    }

    /* 5-day */
    let daily = "";
    const days = !off.has("daily") && w && this._daily ? this._daily.slice(1, 6).filter((d) => d.temperature != null) : [];
    if (days.length) {
      const lo = Math.min(...days.map((d) => (d.templow != null ? d.templow : d.temperature)));
      const hi = Math.max(...days.map((d) => d.temperature));
      const span = Math.max(hi - lo, 1);
      daily = `<div class="card grow col"><p class="lbl">5-day forecast</p><div class="days">${days
        .map((d) => {
          const l = d.templow != null ? d.templow : d.temperature;
          const left = ((l - lo) / span) * 100, width = Math.max(((d.temperature - l) / span) * 100, 4);
          return `<div class="day"><span class="dn">${f({ weekday: "short" }, new Date(d.datetime))}</span>
            <span class="dc"><i class="di">${kicon(d.condition, false)}</i>${kesc(KCOND[d.condition] || d.condition)}</span>
            <div class="rng"><div style="left:${left}%;width:${width}%"></div></div>
            <span class="dt"><b>${Math.round(d.temperature)}°</b> <span>${d.templow != null ? Math.round(d.templow) + "°" : ""}</span></span></div>`;
        })
        .join("")}</div></div>`;
    }

    /* commute (weekday mornings) */
    let commute = "";
    const mins = parseInt(f({ hour: "numeric", hourCycle: "h23" }), 10) * 60 + parseInt(f({ minute: "numeric" }), 10);
    const dow = new Date(now.toLocaleString("en-US", { timeZone: tz })).getDay();
    const inWindow = (c.commute_days || []).includes(dow) && mins >= khm(c.commute_from) && mins < khm(c.commute_until);
    const cm = off.has("commute") ? null : kst(h, c.commute);
    if (cm && inWindow) {
      const dur = parseFloat(cm.state);
      const arrive = khm(c.arrive_by);
      let leave = "";
      if (Number.isFinite(dur) && arrive != null) {
        const lm = arrive - Math.ceil(dur) - 2;
        const lh = Math.floor(lm / 60), lmn = ((lm % 60) + 60) % 60;
        leave = `leave by ${((lh + 11) % 12) + 1}:${String(lmn).padStart(2, "0")} ${lh < 12 ? "AM" : "PM"} for ${c.arrive_by}`;
      }
      const dist = cm.attributes.distance != null ? `${Math.round(cm.attributes.distance)} mi` : "";
      commute = `<div class="card"><p class="lbl">${kesc(c.commute_label)} · now</p>
        <p class="big">${Number.isFinite(dur) ? Math.round(dur) : "--"}<span>min</span></p>
        <p class="sub">${[cm.attributes.route ? "via " + kesc(cm.attributes.route) : "", leave].filter(Boolean).join(" · ")}</p>
        ${dist ? `<div class="chips"><span class="chip">${dist}</span></div>` : ""}</div>`;
    }

    /* calendar: the next few events over the coming weeks */
    let cal = "";
    if (this._events && !off.has("calendar")) {
      const startToday = new Date(now);
      startToday.setHours(0, 0, 0, 0);
      // keep events that are still running, such as a multi-day trip that began earlier
      const upcoming = this._events.filter((e) => (e.allDay
        ? e.start >= startToday || (e.end && e.end > startToday)
        : e.start > new Date(now.getTime() - 3600000) || (e.end && e.end > now))).slice(0, commute ? Math.min(3, c.calendar_max) : c.calendar_max);
      const dayLabel = (d) => {
        const day = new Date(d);
        day.setHours(0, 0, 0, 0);
        const diff = Math.round((day - startToday) / 86400000);
        if (diff === 0) return "Today";
        if (diff === 1) return "Tomorrow";
        if (diff < 7) return f({ weekday: "long" }, d);
        return f({ weekday: "short", month: "short", day: "numeric" }, d);
      };
      let rows = "", lastLabel = "";
      for (const e of upcoming) {
        const lab = dayLabel(e.start < startToday ? startToday : e.start);
        if (lab !== lastLabel) {
          rows += `<p class="cg">${kesc(lab)}</p>`;
          lastLabel = lab;
        }
        rows += `<div class="row"><span>${kesc(e.title)}</span><b></b><i>${e.allDay ? "All day" : e.start < startToday ? "Ongoing" : f({ hour: "numeric", minute: "2-digit" }, e.start)}</i></div>`;
      }
      cal = `<div class="card calc"><p class="lbl">Coming up</p>${rows || `<p class="none">Nothing in the next ${c.calendar_days} days</p>`}</div>`;
    }

    /* inside */
    const rooms = ((!off.has("rooms") && c.rooms) || []).map((r) => ({ name: r.name, t: knum(h, r.temp), hu: knum(h, r.humidity) })).filter((r) => r.t != null);
    const inside = rooms.length
      ? `<div class="card"><p class="lbl">Inside</p><div class="rooms">${rooms
          .map((r) => `<div class="room"><span>${kesc(r.name)}</span><b>${r.t.toFixed(1)}°</b><i>${r.hu != null ? Math.round(r.hu) + "% humidity" : ""}</i></div>`)
          .join("")}</div></div>`
      : "";

    /* daylight: sun arc */
    let daylight = "";
    if (!off.has("daylight") && sun && sun.attributes.next_rising && sun.attributes.next_setting) {
      const nr = new Date(sun.attributes.next_rising), ns = new Date(sun.attributes.next_setting);
      const sameDay = (a, b) => f({ year: "numeric", month: "2-digit", day: "2-digit" }, a) === f({ year: "numeric", month: "2-digit", day: "2-digit" }, b);
      const rise = sameDay(nr, now) ? nr : new Date(nr.getTime() - 86400000);
      const set = sameDay(ns, now) ? ns : new Date(ns.getTime() - 86400000);
      const len = Math.max(1, set - rise);
      const up = now >= rise && now <= set;
      const p = up ? (now - rise) / len : now < rise ? 0 : 1;
      const ang = Math.PI * (1 - p);
      const cx = 160 + 130 * Math.cos(ang), cy = 120 - 100 * Math.sin(ang);
      const hm = (ms) => {
        const m = Math.max(0, Math.round(ms / 60000));
        return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
      };
      const next = up ? `Sunset in ${hm(set - now)}` : `Sunrise in ${hm((now < rise ? rise : nr) - now)}`;
      const t = (d) => f({ hour: "numeric", minute: "2-digit" }, d);
      daylight = `<div class="card col dayc"><p class="lbl">Daylight</p>
        <svg class="arc" viewBox="0 0 320 140" aria-hidden="true">
          <line x1="10" y1="120" x2="310" y2="120" class="hz"/>
          <path d="M30 120 A130 100 0 0 1 290 120" class="path"/>
          ${up ? `<path d="M30 120 A130 100 0 0 1 ${cx.toFixed(1)} ${cy.toFixed(1)}" class="done"/><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" class="sun"/>` : `<circle cx="${now < rise ? 30 : 290}" cy="120" r="6" class="sunoff"/>`}
        </svg>
        <div class="dl"><span>${t(rise)}<i>Sunrise</i></span><b>${next}<i>${hm(len)} of daylight</i></b><span>${t(set)}<i>Sunset</i></span></div></div>`;
    }

    /* garage */
    const cars = ((!off.has("cars") && c.cars) || [])
      .map((car) => {
        const pct = knum(h, car.battery);
        if (pct == null) return "";
        let r = knum(h, car.range);
        if (r != null && /km/i.test(kunit(h, car.range))) r *= 0.621371;
        const ch = kst(h, car.charging);
        const charging = ch && /charg/i.test(ch.state) && !/stop|not|complete|finish/i.test(ch.state);
        return `<div class="row"><span>${kesc(car.name)}${charging ? ' <em class="chg">charging</em>' : ""}</span><b>${Math.round(pct)}%</b><i>${r != null ? Math.round(r) + " mi" : ""}</i></div>
          <div class="bar"><div style="width:${Math.max(0, Math.min(100, pct))}%"></div></div>`;
      })
      .filter(Boolean);
    const garage = cars.length ? `<div class="card"><p class="lbl">Garage</p>${cars.join("")}</div>` : "";

    /* energy */
    const kwh = knum(h, c.electric_day), rate = knum(h, c.electric_rate), rt = knum(h, c.furnace_runtime), gas = knum(h, c.furnace_gas);
    const er = [];
    const rtMin = rt == null ? null : Math.round(rt * 60); // round once, never "1h 60m"
    if (kwh != null) er.push(`<div class="row"><span>Electric (last day)</span><b>${kwh.toFixed(1)} kWh</b><i>${rate != null ? "$" + (kwh * rate).toFixed(2) : ""}</i></div>`);
    if (rt != null) er.push(`<div class="row"><span>Furnace today</span><b>${Math.floor(rtMin / 60)}h ${String(rtMin % 60).padStart(2, "0")}m</b><i>${gas != null ? gas.toFixed(1) + " CCF" : ""}</i></div>`);
    const energy = er.length && !off.has("energy") ? `<div class="card"><p class="lbl">Energy</p>${er.join("")}</div>` : "";

    /* freezer */
    const fz = off.has("freezer") ? null : knum(h, c.freezer);
    const freezer = fz == null ? "" : `<div class="card fz ${fz > c.freezer_alert_above ? "warn" : ""}"><div><p class="lbl" style="margin:0 0 4px">Chest freezer</p><p class="ok">${fz > c.freezer_alert_above ? "Too warm, check it" : "Holding steady"}</p></div><p class="fzt">${fz.toFixed(1)}°</p></div>`;

    /* doorbell snapshot */
    let door = "";
    const cam = off.has("doorbell") ? null : kst(h, c.doorbell);
    if (cam && cam.attributes.entity_picture) {
      const slot = Math.floor(Date.now() / (c.doorbell_refresh_seconds * 1000));
      if (slot !== this._camSlot || !this._camUrl) {
        this._camSlot = slot;
        this._camUrl = cam.attributes.entity_picture + (cam.attributes.entity_picture.includes("?") ? "&" : "?") + "t=" + slot;
        this._camAt = now;
      }
      door = `<div class="card grow col door"><div class="dh"><p class="lbl" style="margin:0">Front door</p><span>${f({ hour: "numeric", minute: "2-digit" }, this._camAt)}</span></div>
        <div class="shot"><img src="${kesc(this._camUrl)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"><div class="camoff">Camera offline</div></div></div>`;
    }

    /* overnight dimming only in the night theme, after 11 pm */
    const dimEl = this.shadowRoot.getElementById("dim");
    if (dimEl) dimEl.style.opacity = theme === "night" && (mins >= 23 * 60 || mins < 5 * 60) ? "0.45" : "0";

    const html = `
      <header>
        <div class="hleft">
          <h1>${tmain}<span>${ampm}</span></h1>
          <div class="now">
            <p class="date">${f({ weekday: "long", month: "long", day: "numeric" })}</p>
            ${off.has("outside") || (!w && outT == null) ? "" : `<div class="wx">${w ? `<i class="wi">${kicon(cond, dark)}</i>` : ""}<p class="wt">${outT != null ? Math.round(outT) : "--"}°</p>
            <p class="wd">${w ? kesc(KCOND[cond] || cond) : ""}<br><span>${[hiLo, kesc(wind)].filter(Boolean).join(" · ")}</span></p></div>`}
          </div>
        </div>
        ${playing}
      </header>
      <main>
        <section>${hourly}${daily}</section>
        <section>${commute}${cal}${inside}${daylight}</section>
        <section>${garage}${energy}${freezer}${door}</section>
      </main>`;

    if (html !== this._last) {
      stage.innerHTML = html;
      this._last = html;
    }
  }
}

const KSTYLE = `
:host{display:block}
.root{position:fixed;inset:0;z-index:9999;overflow:hidden;font-family:Inter,"Segoe UI",Roboto,system-ui,sans-serif;cursor:none;transition:background-color 2s,color 2s}
.root.night{--bg:#000;--card:#0b0d12;--line:#1c2130;--div:#151a26;--tx:#e6e9f0;--t2:#c4cad8;--mut:#8b93a7;--acc:#8ab4ff;--good:#7fd99a;--warn:#ffb36b;--bar:#3b4a6b;--slot:#131826;background:var(--bg);color:var(--tx)}
.root.day{--bg:#f4f1ec;--card:#ffffff;--line:#e4dfd6;--div:#eee9e1;--tx:#1d2330;--t2:#384152;--mut:#6b7385;--acc:#2f63c9;--good:#1f8a4c;--warn:#b5600f;--bar:#a9bde6;--slot:#ece8e1;background:var(--bg);color:var(--tx)}
.root.editing{position:relative;inset:auto;height:70vh;z-index:0}
.dim{position:absolute;inset:0;background:#000;opacity:0;transition:opacity 3s;pointer-events:none}
.stage{position:absolute;left:0;top:0;width:1480px;height:924px;box-sizing:border-box;padding:28px 32px;display:flex;flex-direction:column;gap:18px;transform-origin:0 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;box-sizing:border-box;transition:background-color 2s,border-color 2s}
.lbl{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--mut);margin:0 0 10px;font-weight:600}
.row{display:grid;grid-template-columns:minmax(0,1fr) auto 72px;align-items:baseline;gap:12px;font-size:16px;padding:4px 0}
.row span{color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.row b{font-weight:600}.row i{font-style:normal;color:var(--mut);font-size:13px;text-align:right}
.bar{height:6px;border-radius:6px;background:var(--line);overflow:hidden;margin:4px 0 8px}.bar div{height:100%;border-radius:6px;background:var(--good)}
.chg{font-style:normal;color:var(--good);font-size:12px;margin-left:6px}
header{display:flex;align-items:flex-end;justify-content:space-between;gap:24px}
.hleft{display:flex;align-items:flex-end;gap:28px}
h1{margin:0;font-size:112px;font-weight:300;line-height:.9;letter-spacing:-.03em}
h1 span{font-size:30px;font-weight:400;color:var(--mut);margin-left:8px;letter-spacing:0}
.now{padding-bottom:6px}
.date{margin:0;font-size:20px;letter-spacing:.12em;text-transform:uppercase;color:var(--t2)}
.wx{display:flex;align-items:center;gap:14px;margin-top:10px}
.wi{width:44px;height:44px;display:block}.wi svg,.di svg{width:100%;height:100%}
.wt{margin:0;font-size:40px;font-weight:300}
.wd{margin:0;font-size:16px;color:var(--t2);line-height:1.35}.wd span{color:var(--mut)}
.np{display:flex;align-items:center;gap:14px;width:420px;padding:12px 16px}
.npi{position:relative;overflow:hidden;width:52px;height:52px;border-radius:10px;background:var(--slot);display:flex;align-items:center;justify-content:center;flex:none;color:var(--good)}
.npi img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.npt{min-width:0;flex:1}.t1{margin:0;font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.t2{margin:0;font-size:14px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1fr);gap:16px}
section{display:flex;flex-direction:column;gap:16px;min-height:0}
.grow{flex:1;min-height:0;overflow:hidden}.col{display:flex;flex-direction:column}
.hours{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;text-align:center}
.hr{display:flex;flex-direction:column;align-items:center;gap:6px}
.hl{font-size:13px;color:var(--mut)}.hb{height:150px;display:flex;align-items:flex-end}.hb div{width:10px;background:var(--bar);border-radius:5px}
.hr b{font-size:20px;font-weight:600}.hc{font-size:11px;color:var(--mut);white-space:nowrap}
.days{flex:1;display:flex;flex-direction:column;justify-content:space-around}
.day{display:grid;grid-template-columns:56px minmax(0,1fr) 140px 74px;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--div);font-size:18px}
.dn{color:var(--t2)}.dc{color:var(--mut);font-size:14px;display:flex;align-items:center;gap:8px;white-space:nowrap;overflow:hidden}
.di{width:22px;height:22px;display:block;flex:none;color:var(--t2)}
.rng{height:6px;border-radius:6px;background:var(--line);position:relative}.rng div{position:absolute;top:0;height:6px;border-radius:6px;background:linear-gradient(90deg,#6fa8ff,#ffb36b)}
.dt{text-align:right}.dt b{font-weight:600}.dt span{color:var(--mut);font-size:14px}
.big{margin:0;font-size:56px;font-weight:300;line-height:1}.big span{font-size:20px;color:var(--mut);margin-left:6px}
.sub{margin:8px 0 0;font-size:15px;color:var(--mut)}
.chips{display:flex;gap:8px;margin-top:12px}.chip{font-size:13px;padding:5px 10px;border-radius:999px;background:var(--slot);color:var(--t2)}
.cg{margin:12px 0 6px;font-size:13px;color:var(--acc);font-weight:600}.cg:first-of-type{margin-top:0}
.none{margin:0;font-size:15px;color:var(--mut)}
.calc{flex:0 1 auto;min-height:0;overflow:hidden}
.dayc{flex:1 0 160px;min-height:160px}
.rooms{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.room{display:flex;flex-direction:column;gap:2px}.room span{font-size:13px;color:var(--t2)}.room b{font-size:30px;font-weight:300}.room i{font-style:normal;font-size:12px;color:var(--mut)}
.arc{width:100%;flex:1;min-height:0;display:block}
.arc .hz{stroke:var(--line);stroke-width:2}.arc .path{fill:none;stroke:var(--line);stroke-width:3;stroke-dasharray:4 6}
.arc .done{fill:none;stroke:var(--warn);stroke-width:3}.arc .sun{fill:var(--warn)}.arc .sunoff{fill:var(--mut)}
.dl{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;margin-top:6px}
.dl span{font-size:16px;font-weight:600;display:flex;flex-direction:column}.dl span:last-child{text-align:right}
.dl b{font-size:15px;font-weight:600;text-align:center;display:flex;flex-direction:column}
.dl i{font-style:normal;font-weight:400;font-size:12px;color:var(--mut)}
.fz{display:flex;align-items:center;justify-content:space-between;gap:12px}.fz .ok{margin:0;font-size:14px;color:var(--good)}
.fz.warn{border-color:#e0564f}.fz.warn .ok{color:#e0564f}
.fzt{margin:0;font-size:40px;font-weight:300;line-height:1}
.door{padding:12px;gap:8px}.dh{display:flex;justify-content:space-between;align-items:baseline}.dh span{font-size:12px;color:var(--mut)}
.shot{flex:1;min-height:0;border-radius:10px;background:var(--slot);overflow:hidden;position:relative}
.camoff{display:none;position:absolute;inset:0;align-items:center;justify-content:center;font-size:14px;color:var(--mut)}.shot img{width:100%;height:100%;object-fit:cover;display:block}
`;

customElements.define("kitchen-ambient-card", KitchenAmbientCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "kitchen-ambient-card", name: "Kitchen Ambient Card", description: "Info-dense sleep display for the kitchen tablet." });
