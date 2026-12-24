// Tests for the card logic with a stubbed DOM and hass object. Run: node --test tests/cards.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const NOW = new Date("2026-06-15T12:00:00Z"); // a Monday

function load(file) {
  const src = fs.readFileSync(new URL(`../ha/www/${file}`, import.meta.url), "utf8")
    .replaceAll("import.meta.url", '"http://ha.test/local/card.js"');
  const defined = {};
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [NOW.getTime()])); }
    static now() { return NOW.getTime(); }
  }
  const el = () => ({ style: { setProperty() {} }, classList: { toggle() {} }, innerHTML: "", clientWidth: 1280 });
  const ctx = {
    Date: FakeDate, Intl, URL, console,
    HTMLElement: class {
      attachShadow() {
        const nodes = {};
        this.shadowRoot = { innerHTML: "", getElementById: (id) => (nodes[id] ??= el()) };
      }
    },
    customElements: { define: (n, c) => (defined[n] = c) },
    window: { location: { search: "" }, innerWidth: 1280, innerHeight: 800 },
    document: { documentElement: { clientWidth: 1280, clientHeight: 800 } },
    location: { search: "" },
    requestAnimationFrame() {},
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: file });
  return { defined, ctx };
}

const st = (state, attributes = {}) => ({ state: String(state), attributes });
const hassOf = (states, extra = {}) => ({ states, config: { time_zone: "UTC" }, ...extra });

function card(file, tag, states, config = {}, setup = () => {}, extra = {}) {
  const { defined } = load(file);
  const c = new defined[tag]();
  c.setConfig(config);
  c._hass = hassOf(states, extra);
  setup(c);
  c._draw();
  return { c, html: c.shadowRoot.getElementById("stage").innerHTML };
}
const tv = (s, cfg, setup) => card("tv-ambient-card.js", "tv-ambient-card", s, cfg, setup).html;
const kitchen = (s, cfg, setup) => card("kitchen-ambient-card.js", "kitchen-ambient-card", s, cfg, setup).html;

const full = {
  "weather.home": st("sunny", { temperature: 71, humidity: 40, wind_speed: 5, wind_speed_unit: "<b>" }),
  "sensor.living_room_temperature": st(70.4),
  "sensor.car_battery": st(80),
  "sensor.furnace_runtime_today": st(1.999),
  "sensor.freezer_temperature": st(20),
  "media_player.living_room": st("playing", { media_title: "<img src=x>", friendly_name: "Room" }),
};

test("an empty Home Assistant shows no sections and does not throw", () => {
  for (const html of [tv({}), kitchen({})]) {
    for (const label of ["Outside", "Inside", "Energy", "Garage", "freezer", "Now playing", "forecast", "wx", "Coming up", "Commute", "Front door", "Daylight"])
      assert.ok(!html.includes(label), `unexpected ${label}`);
  }
});

test("present entities show, unavailable ones hide", () => {
  const html = tv(full);
  for (const s of ["Outside", "Living room", "Garage", "Too warm", "Now playing"]) assert.ok(html.includes(s), s);
  assert.ok(!html.includes("Bedroom"));
  assert.ok(!tv({ ...full, "sensor.car_battery": st("unavailable") }).includes("Garage"));
});

test("hide and empty entity IDs remove sections", () => {
  const html = tv(full, { hide: ["outside", "cars", "playing"], freezer: "" });
  for (const s of ["Outside", "Garage", "freezer", "Now playing"]) assert.ok(!html.includes(s), s);
  const k = kitchen(full, { hide: ["outside", "rooms", "cars", "energy", "freezer", "playing"] });
  for (const s of ['class="wx"', "Inside", "Garage", "Energy", "freezer", "Now playing"]) assert.ok(!k.includes(s), s);
});

test("entity text is escaped", () => {
  for (const html of [tv(full), kitchen(full)]) {
    assert.ok(!html.includes("<img src=x>"));
    assert.ok(!html.includes("<b></i>") && !html.includes("Wind 5 <b>"));
    assert.ok(html.includes("&lt;img src=x&gt;"));
  }
});

test("furnace runtime never reads 60 minutes", () => {
  for (const html of [tv(full), kitchen(full)]) {
    assert.ok(html.includes("2h 00m"));
    assert.ok(!html.includes("60m"));
  }
});

test("twice-daily forecasts fold into whole days", () => {
  const { ctx } = load("tv-ambient-card.js");
  const days = ctx.foldTwiceDaily([
    { datetime: "2026-06-15T10:00:00Z", is_daytime: true, temperature: 80, condition: "sunny", precipitation_probability: 10 },
    { datetime: "2026-06-15T22:00:00Z", is_daytime: false, temperature: 60, condition: "rainy", precipitation_probability: 40 },
  ], "UTC");
  assert.equal(days.length, 1);
  assert.deepEqual([days[0].temperature, days[0].templow, days[0].condition, days[0].precipitation_probability], [80, 60, "sunny", 40]);
});

test("calendar keeps events that are still running", async () => {
  const events = [
    { summary: "Long trip", start: { date: "2026-06-13" }, end: { date: "2026-06-18" } },
    { summary: "Workshop", start: { dateTime: "2026-06-15T09:00:00Z" }, end: { dateTime: "2026-06-15T15:00:00Z" } },
    { summary: "Finished", start: { dateTime: "2026-06-15T08:00:00Z" }, end: { dateTime: "2026-06-15T09:00:00Z" } },
  ];
  const run = async (callApi) => {
    const { c } = card("kitchen-ambient-card.js", "kitchen-ambient-card", { "calendar.a": st("off") }, { calendars: ["calendar.a"] }, () => {}, { callApi });
    await c._loadEvents();
    c._draw();
    return c.shadowRoot.getElementById("stage").innerHTML;
  };
  const html = await run(async () => events);
  assert.ok(html.includes("Long trip") && html.includes("Workshop"));
  assert.ok(!html.includes("Finished"));
  const failed = await run(async () => { throw new Error("403"); });
  assert.ok(!failed.includes("Coming up"));
});

test("no camera or calendar is read unless configured", () => {
  const k = kitchen({ "camera.front_door": st("idle", { entity_picture: "/api/x" }), "calendar.family": st("on") });
  assert.ok(!k.includes("/api/x") && !k.includes("Coming up"));
  const on = kitchen({ "camera.front_door": st("idle", { entity_picture: "/api/x" }) }, { doorbell: "camera.front_door" });
  assert.ok(on.includes("/api/x?t="));
});

test("kitchen commute line has a dot only between two parts", () => {
  const at = (route) => card("kitchen-ambient-card.js", "kitchen-ambient-card",
    { "sensor.commute_time": st(24, route ? { route } : {}) },
    { commute_from: "00:00", commute_until: "23:59", commute_days: [0, 1, 2, 3, 4, 5, 6], arrive_by: "13:00" }).html;
  assert.match(at(""), /<p class="sub">leave by 12:34 PM for 13:00<\/p>/);
  assert.match(at("I-71 & Main"), /<p class="sub">via I-71 &amp; Main · leave by 12:34 PM/);
});
