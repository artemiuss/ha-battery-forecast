// Single-file Home Assistant module. No external scripts or credential storage.
(() => {
  "use strict";
  const type = "ha-battery-forecast", title = "Battery Forecast";
  const style = document.createElement("style");
  style.textContent = `
    :host{display:block;color:var(--primary-text-color,#193549);font:15px/1.45 var(--primary-font-family,system-ui)}
    *{box-sizing:border-box;min-width:0}
    ha-card{display:block;background:var(--ha-card-background,var(--card-background-color,#fff));border-radius:var(--ha-card-border-radius,18px);padding:20px}
    header,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
    h2{font-size:19px;margin:0;font-weight:600;letter-spacing:-.02em}
    header{margin-bottom:18px;flex-wrap:wrap}
    strong{display:block;font-size:30px;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
    small,label{display:block;color:var(--secondary-text-color,#536e80);font-size:13px}
    .accent,button{color:var(--primary-color,#087b79)}
    .line{margin-top:14px;overflow-wrap:anywhere}
    b{font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
    .track{height:8px;border-radius:5px;overflow:hidden;background:var(--divider-color,#e4edf1);margin-top:6px}
    .bar{height:100%;background:#12998b;border-radius:inherit}
    .warn{color:var(--error-color,#ad3021);overflow-wrap:anywhere}
    button,input,select{background:var(--card-background-color,#fff);font:inherit;color:inherit;border:1px solid var(--divider-color,#bcced8);border-radius:9px;padding:10px}
    input,select{display:block;width:100%;margin:4px 0 10px;color:var(--primary-text-color,#193549);font-size:15px}
    button{cursor:pointer;font-weight:600}
    button:disabled{opacity:.5;cursor:default}
    button.primary{background:var(--primary-color,#006b65);color:var(--text-primary-color,#fff);border-color:transparent}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .panel{padding:15px;border-radius:12px;background:var(--secondary-background-color,#eff6f8);margin:14px 0}
    details{margin:12px 0}summary{cursor:pointer;margin-bottom:10px}
    @media(max-width:520px){.pair{grid-template-columns:1fr}strong{font-size:25px}}
  `;
  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function group(cls, ...nodes) {
    const el = node("div", null, cls);
    el.append(...nodes);
    return el;
  }
  function bar(percent, color) {
    const fill = node("div", null, "bar");
    fill.style.width = Math.max(0, Math.min(100, percent)) + "%";
    if (color) fill.style.backgroundColor = color;
    return group("track", fill);
  }
  function button(label, fn) {
    const el = node("button", label);
    el.type = "button";
    el.onclick = fn;
    return el;
  }
  function units(hass, id) { return hass.states[id]?.attributes.unit_of_measurement; }
  function number(raw) {
    return raw == null || String(raw).trim() === "" || !Number.isFinite(+raw) ? null : +raw;
  }
  function reading(hass, id) { return number(hass.states[id]?.state); }
  function check(ok, message) { if (!ok) throw new Error(message); }
  function byUnit(hass, unit, domains = ["sensor"]) {
    return Object.keys(hass.states).filter(id => domains.includes(id.split(".")[0]) &&
      (!unit || units(hass, id) === unit)).sort();
  }
  function field(label, value, choices, edit, numeric = false) {
    const el = node("label", label);
    const input = node(choices ? "select" : "input");
    input.setAttribute("aria-label", label);
    if (choices) {
      input.add(new Option("Choose…", ""));
      if (value && !choices.includes(value)) input.add(new Option(value + " (check)", value));
      for (const id of choices) input.add(new Option(id, id));
    } else if (numeric) {
      input.type = "number";
      input.step = "any";
    }
    input.value = value ?? "";
    input.oninput = () => edit(numeric ? number(input.value) : input.value);
    el.append(input);
    return el;
  }
  class Editor extends HTMLElement {
    constructor() { super(); this.attachShadow({mode:"open"}); }
    setConfig(config) {

      this.draft = structuredClone(config);
      this.render();
    }
    set hass(value) {
      const first = !this.ha;
      this.ha = value;
      if (first) this.render();
      else if (this.validate) this.validate();
    }
    render() {
      if (!this.ha || !this.draft) return;
      const contents = node("div");
      const message = node("p");
      message.role = "status";
      const apply = button("Apply settings", () => {
        if (!this.validate()) return;
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: {config: structuredClone(this.draft)}, bubbles: true, composed: true
        }));
        message.textContent = "Applied to preview. Save the dashboard to keep these settings.";
      });
      apply.className = "primary";
      this.validate = () => {
        try {
          validate(this.ha, this.draft);
          if (apply.disabled || !message.textContent) message.textContent = "Check the suggested entities before saving.";
          message.className = "";
          apply.disabled = false;
          return true;
        } catch (err) {
          message.textContent = err.message;
          message.className = "warn";
          apply.disabled = true;
          return false;
        }
      };
      const bind = (obj, key, label, choices, numeric) => field(label, obj[key], choices, value => {
        obj[key] = value;
        message.textContent = "Apply these changes before saving.";
        this.validate();
      }, numeric);
      const detect = button("Detect sensors", () => {
        this.draft = {...this.draft, ...discover(this.ha)};
        this.render();
      });
      buildEditor(this, contents, bind);
      this.shadowRoot.replaceChildren(style.cloneNode(true), detect, contents, message, apply);
      this.validate();
    }
  }
  class Card extends HTMLElement {
    static getConfigElement() { return document.createElement(type + "-editor"); }
    static getStubConfig(hass) { return discover(hass ?? {states:{}}); }
    getCardSize() { return 5; }
    constructor() { super(); this.attachShadow({mode:"open"}); }
    connectedCallback() { this.render(); }
    disconnectedCallback() { clearTimeout(this.timer); this.pending = this.history = null; }
    setConfig(config) {
      clearTimeout(this.timer);
      this.pending = this.history = this.graph = null;
      this.config = config;
      this.render();
    }
    set hass(value) { this.ha = value; this.render(); }
    render() {
      if (!this.config || !this.ha || !this.isConnected) return;
      const body = node("ha-card");
      const head = node("header");
      head.append(node("h2", title));
      body.append(head);
      try {
        validate(this.ha, this.config);
        display(this, body, head);
      } catch (err) {
        body.append(node("div", err.message, "warn"));
      }
      this.shadowRoot.replaceChildren(style.cloneNode(true), body);
    }
  }

  const fields = [
    ["grid", "Grid availability", null, ["binary_sensor"], /(?:^|[._])(?:grid|mains)(?:_available|_presence|_connected|_power)?$/],
    ["soc", "Battery charge (%)", "%", ["sensor"], /(?:battery(?:_soc|_level|_charge)?|state_of_charge|soc)$/],
    ["reserve", "Shutdown reserve (%)", "%", ["number","input_number","sensor"], /(?:shutdown_soc|reserve(?:_soc)?|cutoff_soc|min_soc)$/],
    ["power", "Battery power (W)", "W", ["sensor"], /battery_power$/],
    ["load", "House load (W)", "W", ["sensor"], /(?:load|house|home)_power$/]
  ];
  const settings = [
    ["capacity_wh", "Capacity (Wh)", 14400, 1, 1e8],
    ["loss", "Loss multiplier", 1.07, 1, 10],
    ["wh_per_percent", "Wh per percentage point", 157, 0.01, 1e6],
    ["correction", "Charge multiplier", 1.15, 0.01, 10],
    ["knee", "Taper begins (%)", 93, 1, 99],
    ["tail_min", "Taper time (min)", 13, 0, 1440]
  ];
  const windows = ["0","5","10","15","30","60"];
  const defaults = Object.fromEntries(settings.map(([key,,initial]) => [key, initial]));
  function discover(hass) {
    const out = {};
    for (const [key,,unit,domains,pattern] of fields) {
      const ids = byUnit(hass, unit, domains).filter(id => pattern.test(id) && !/shutdown|reserve|cutoff|min_soc/.test(key === "soc" ? id : ""));
      const preferred = ids.filter(id => id.includes("inverter"));
      out[key] = preferred.length === 1 ? preferred[0] : ids.length === 1 ? ids[0] : "";
    }
    return out;
  }
  function validate(hass, c) {
    const seen = new Set();
    for (const [key,label,unit,domains] of fields) {
      const id = c[key];
      check(typeof id === "string" && domains.includes(id.split(".")[0]) && hass.states[id] &&
        (!unit || units(hass, id) === unit), "Select " + label + " in the card editor.");
      check(!seen.has(id), "Each input needs a separate entity.");
      seen.add(id);
    }
    for (const [key,label,,min,max] of settings) {
      const val = {...defaults,...c}[key];
      check(Number.isFinite(val) && val >= min && val <= max, label + " must be between " + min + " and " + max + ".");
    }
    check(windows.includes(String(c.minutes ?? 15)), "Choose a valid averaging window.");
  }
  function buildEditor(editor, root, bind) {
    const c = editor.draft;
    for (const [key, initial] of Object.entries({...defaults, minutes:"15"})) {
      if (c[key] === undefined) c[key] = initial;
    }
    root.append(node("p","Select one inverter. Battery power must be negative while charging."));
    for (const [key,label,unit,domains] of fields) root.append(bind(c,key,label,byUnit(editor.ha,unit,domains)));
    root.append(bind(c,"minutes","Average load in minutes (0 uses live power)",windows));
    const more = node("details");
    more.append(node("summary","Battery capacity and calibration"));
    for (const [key,label] of settings) more.append(bind(c,key,label,null,true));
    root.append(more);
  }
  // Weight each recorded state by the time it remained active.
  function average(rows, start, end) {
    let from = start, watts = null, sum = 0, duration = 0;
    for (const row of [...rows, {last_changed:end}]) {
      const time = Math.min(end, Math.max(start, +new Date(row.last_changed)));
      if (!Number.isFinite(time) || time < from) continue;
      if (watts !== null && watts >= 0) {
        sum += watts * (time - from);
        duration += time - from;
      }
      watts = number(row.state);
      from = time;
    }
    return duration >= (end - start) * 0.9 ? sum / duration : null;
  }
  async function updateHistory(card, minutes) {
    const request = card.pending = {};
    await Promise.resolve();
    const end = Date.now(), start = end - minutes * 60000;
    let watts = null;
    try {
      const id = encodeURIComponent(card.config.load);
      const rows = await card.ha.callApi("GET", "history/period/" + new Date(start).toISOString() +
        "?filter_entity_id=" + id + "&no_attributes&end_time=" + new Date(end).toISOString());
      watts = average(rows[0] || [], start, end);
    } catch { /* Recorder may be unavailable. Label the live fallback below. */ }
    if (card.pending !== request) return;
    card.history = {watts};
    card.pending = null;
    card.timer = setTimeout(() => { card.history = null; card.render(); }, 60000);
    card.render();
  }
  function duration(minutes) {
    const m = Math.round(minutes);
    return Math.floor(m / 60) + " h " + String(m % 60).padStart(2,"0") + " min";
  }
  function display(card, body, head) {
    const h = card.ha, c = {...defaults, ...card.config};
    const soc = reading(h,c.soc), reserve = reading(h,c.reserve);
    const power = reading(h,c.power), live = reading(h,c.load), grid = h.states[c.grid].state;
    check(["on","off"].includes(grid), "Grid reading unavailable.");
    check([soc,reserve].every(v => v !== null && v >= 0 && v <= 100), "Check battery and reserve readings.");
    check(live !== null && live >= 0, "House load unavailable.");
    const minutes = Number(c.minutes ?? 15);
    if (minutes && !card.pending && !card.history) updateHistory(card, minutes);
    const avg = card.history?.watts;
    const watts = avg ?? live;
    const runtime = c.capacity_wh * Math.max(soc - reserve,0) / 100 / Math.max(50, watts * c.loss);
    const full = soc === 100 ? 0 : power === null || power >= -50 ? null : soc < c.knee ?
      c.correction * (c.knee - soc) * c.wh_per_percent * 60 / -power + c.tail_min :
      c.tail_min * (100 - soc) / (100 - c.knee);
    head.append(node("b",grid === "on" ? "Grid on" : "Grid off",grid === "on" ? "accent" : "warn"));
    body.append(group("line",node("strong",soc + "%"),node("small","Reserve " + reserve + "%")),bar(soc));
    body.append(group("panel",node("small",grid === "on" ? "Backup if power fails" : "Remaining backup"),
      node("strong",watts > 0 ? duration(runtime * 60) : "Waiting for load"),
      node("small",Math.round(watts) + " W · " + (avg != null ? minutes + " min average" :
        minutes ? "live load (no average yet)" : "live load"))));
    body.append(group("line",node("small","Time to full"),node("b",full === null ?
      (power === null ? "Unavailable" : "Not charging") : full === 0 ? "Full" : duration(full))));
  }

  if (!customElements.get(type)) {
    customElements.define(type + "-editor", Editor);
    customElements.define(type, Card);
    window.customCards = window.customCards || [];
    window.customCards.push({type, name:title, description:"Estimate battery runtime and time to full from your inverter.", preview:true,
      documentationURL:"https://github.com/artemiuss/" + type});
  }
})();
