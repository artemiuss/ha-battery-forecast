// Single-file Home Assistant module. No external scripts or credential storage.
(() => {
  "use strict";
  const type = "ha-battery-forecast", title = "Battery Forecast";
  const outageType = "ha-grid-outages", outageTitle = "Grid Outages";
  const style = document.createElement("style");
  style.textContent = `
    :host{display:block;color:var(--primary-text-color,#193549);font:15px/1.45 var(--ha-font-family-body,var(--primary-font-family,system-ui))}
    *{box-sizing:border-box;min-width:0}
    ha-card{display:block;background:var(--ha-card-background,var(--card-background-color,#fff));border-radius:var(--ha-card-border-radius,18px);padding:20px}
    header,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}
    h2{font-size:19px;margin:0;font-weight:600;letter-spacing:-.02em}
    header{margin-bottom:18px;flex-wrap:wrap}
    strong{display:block;font-size:30px;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
    small,label{display:block;color:var(--secondary-text-color,#536e80);font-size:13px}
    .chip{display:inline-flex;align-items:center;gap:6px;flex:none;border-radius:99px;padding:5px 12px 5px 9px;font-size:14px;line-height:18px;font-weight:700;--tone:var(--warning-color,#b26a00);background:color-mix(in srgb,var(--tone) 22%,transparent);color:var(--primary-text-color,#193549)}
    .chip svg{width:16px;height:16px;fill:currentColor}
    .when{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 12px;margin:2px 0 8px}
    .when b,.schedule .when b{font-size:20px;letter-spacing:-.02em;text-align:left}
    .when span{color:var(--secondary-text-color,#536e80)}
    .verdict{display:flex;gap:8px;font-weight:600}
    .verdict svg{flex:none;width:20px;height:20px;margin-top:1px;fill:var(--success-color,#2e7d32)}
    .verdict.short svg{fill:var(--error-color,#ad3021)}
    .verdict~small{margin-left:28px}
    .chip.on{--tone:var(--success-color,#2e7d32)}
    .chip.on svg{fill:var(--tone)}
    .chip.off{background:var(--error-color,#ad3021) linear-gradient(#0003,#0003);color:#fff}
    ha-card:has(>header>.chip.off){outline:2px solid var(--error-color,#ad3021);outline-offset:-2px}
    .accent,button{color:var(--primary-color,#087b79)}
    .line{margin-top:14px;overflow-wrap:anywhere}
    b{font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
    .track{height:8px;border-radius:5px;overflow:hidden;background:var(--divider-color,#e4edf1);margin-top:6px}
    .bar{height:100%;background:#12998b;border-radius:inherit}
    .warn{color:var(--error-color,#ad3021);overflow-wrap:anywhere}
    button,input,select{background:var(--card-background-color,#fff);font:inherit;color:inherit;border:1px solid var(--divider-color,#bcced8);border-radius:9px;padding:10px}
    input,select{display:block;width:100%;margin:4px 0 10px;color:var(--primary-text-color,#193549);font-size:15px}
    button{cursor:pointer;font-weight:600}
    button,summary{position:relative}
    button::after,summary::after{content:"";position:absolute;inset:-7px 0}
    summary::after{inset:-10px 0}
    .date{white-space:nowrap}
    button:disabled{opacity:.5;cursor:default}
    button.primary{background:var(--primary-color,#006b65);color:var(--text-primary-color,#fff);border-color:transparent}
    .windows{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:10px}
    .windows button{font-size:13px;padding:4px 9px;background:none}
    .windows button[aria-pressed=true]{background:var(--primary-color,#006b65);color:var(--text-primary-color,#fff);border-color:transparent}
    .panel{container-type:inline-size}
    @container (max-width:300px){.windows{gap:4px}.windows button{padding:4px 6px}}
    .pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .panel{padding:15px;border-radius:12px;background:var(--secondary-background-color,#eff6f8);margin:14px 0}
    .projection{margin-top:14px;color:var(--primary-color,#087b79)}
    .projection svg{display:block;width:100%;height:66px}
    .axis{display:grid;grid-template-columns:repeat(3,1fr);margin-top:5px;font-size:13px}
    .axis :nth-child(2){text-align:center}
    .axis :last-child{text-align:right}
    .score{display:block;margin-top:10px}
    .score .line,.scenarios .line{margin-top:4px}
    .score b{display:block;margin-top:8px;font-size:14px}
    .score button{font-size:13px;padding:5px 9px}
    .scenarios{margin-top:-5px;font-size:14px}
    details{margin:12px 0}summary{cursor:pointer;margin-bottom:10px}
    .more{border-top:1px solid var(--divider-color,#e4edf1);margin:14px 0 0;padding-top:12px}
    .more summary{color:var(--primary-color,#087b79);font-weight:600;margin:0}
    .more[open] summary{margin-bottom:8px}
    .outages{border-top:1px solid var(--divider-color,#e4edf1);margin:14px 0 0;padding-top:12px;overflow-wrap:anywhere}
    .outages summary{color:var(--primary-color,#087b79);font-weight:600;margin:0}
    .outages .line{margin:4px 0;font-size:14px}
    .outages .records,.period{margin-top:10px}
    .outages .line>b,.outages .line>button{flex:none}
    .restoration .line>b{flex:initial}
    .outages button{font-size:13px;padding:5px 9px}
    .outages.always{border-top:0;margin:0;padding-top:0;container-type:inline-size}
    @container (min-width:640px){.wide{display:grid;grid-template-columns:1fr 1fr;gap:0 32px;align-items:start}}
    .period{border-top:1px solid var(--divider-color,#e4edf1);padding-top:5px}
    .days{display:grid;grid-template-columns:auto 1fr auto;gap:7px 10px;align-items:center;margin:14px 0 4px;font-size:13px}
    .days>span{color:var(--secondary-text-color,#536e80);white-space:nowrap;font-variant-numeric:tabular-nums}
    .days>span:nth-child(3n){text-align:right}
    .day{position:relative;height:16px}
    .day>*{position:absolute;top:0;bottom:0;border-radius:3px}
    .day .seen{background:var(--divider-color,#e4edf1)}
    .day .gap{background:repeating-linear-gradient(45deg,var(--secondary-text-color,#536e80) 0 1px,var(--card-background-color,#fff) 1px 5px)}
    .outages .day button{min-width:3px;padding:0;border:0;background:var(--error-color,#ad3021)}
    .outages .day button::after{content:"";position:absolute;inset:-4px -2px}
    .outages .day button[aria-pressed=true]{outline:2px solid var(--primary-text-color,#193549);outline-offset:1px;z-index:1}
    .hours{display:flex;justify-content:space-between;font-size:12px;color:var(--secondary-text-color,#536e80)}
    .restoration{margin-top:10px;padding:10px;border-radius:9px;background:var(--secondary-background-color,#eff6f8)}
    .restoration:empty{display:none}
    .restoration b,.schedule b{font-size:14px;text-align:right;white-space:normal}
    .schedule>*+*{margin-top:6px}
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
  // The words and the icon carry the state, so color is never the only sign.
  const icons = {on:"M7 2V13H10V22L17 10H13L17 2H7Z",
    off:"M17 10H13L17 2H7V4.18L15.46 12.64M3.27 3L2 4.27L7 9.27V13H10V22L13.58 15.86L17.73 20L19 18.73L3.27 3Z",
    good:"M21 7L9 19L3.5 13.5L4.91 12.09L9 16.17L19.59 5.59L21 7Z",bad:"M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z"};
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    const path = document.createElementNS(svg.namespaceURI,"path");
    svg.setAttribute("viewBox","0 0 24 24");
    svg.setAttribute("aria-hidden","true");
    path.setAttribute("d",icons[name]);
    svg.append(path);
    return svg;
  }
  function gridChip(state) {
    const known = state === "on" || state === "off";
    const chip = node("b",null,"chip" + (known ? " " + state : ""));
    if (known) chip.append(icon(state));
    chip.append("Grid " + (known ? state : "unknown"));
    return chip;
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
    get kind() { return {discover,validate,build:buildEditor}; }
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
          this.kind.validate(this.ha, this.draft);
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
        this.draft = {...this.draft, ...this.kind.discover(this.ha)};
        this.render();
      });
      this.kind.build(this, contents, bind);
      this.shadowRoot.replaceChildren(style.cloneNode(true), detect, contents, message, apply);
      this.validate();
    }
  }
  class OutageEditor extends Editor {
    get kind() { return {discover:discoverOutages,validate:validateOutages,build:buildOutageEditor}; }
  }
  class Card extends HTMLElement {
    static getConfigElement() { return document.createElement(type + "-editor"); }
    static getStubConfig(hass) { return discover(hass ?? {states:{}}); }
    getCardSize() { return 11; }
    constructor() { super(); this.attachShadow({mode:"open"}); }
    connectedCallback() { this.render(); }
    resetHistory() {
      clearTimeout(this.outageTimer);
      clearTimeout(this.restorationTimer);
      this.outages = null;
      this.score = null;
      clearTimeout(this.timer);
      clearTimeout(this.recheck);
      this.calibration = this.calibrating = null;
      this.pending = this.history = null;
    }
    disconnectedCallback() { this.resetHistory(); }
    setConfig(config) {
      this.resetHistory();
      this.config = config;
      this.render();
    }
    set hass(value) { this.ha = value; this.received = Date.now(); this.render(); }
    render() {
      if (!this.config || !this.ha || !this.isConnected) return;
      // Read this first, because Details moves to the new card below.
      const active = this.shadowRoot.activeElement, chosen = active?.dataset.window;
      const body = node("ha-card");
      const head = node("header");
      head.append(node("h2", title));
      body.append(head);
      let panel;
      try {
        validate(this.ha, this.config);
        if (this.config.show_outages !== false) panel = outagePanel(this);
        display(this, body, head);
      } catch (err) {
        for (const item of this.score?.checks || []) item.sample = null;
        body.append(node("div", err.message, "warn"));
      }
      if (panel) body.append(panel);
      this.shadowRoot.replaceChildren(style.cloneNode(true), body);
      // Live updates rebuild the card. Keep keyboard focus on the window buttons and Details.
      if (active?.isConnected) active.focus({preventScroll:true});
      if (chosen) this.shadowRoot.querySelector('[data-window="' + chosen + '"]')?.focus();
    }
  }
  // The outage history on its own. It needs no inverter and is always expanded.
  class OutageCard extends Card {
    static getConfigElement() { return document.createElement(outageType + "-editor"); }
    static getStubConfig(hass) { return discoverOutages(hass ?? {states:{}}); }
    getCardSize() { return 8; }
    render() {
      if (!this.config || !this.ha || !this.isConnected) return;
      const active = this.shadowRoot.activeElement;
      const body = node("ha-card"), head = node("header");
      head.append(node("h2",outageTitle));
      body.append(head);
      try {
        validateOutages(this.ha,this.config);
        const grid = this.ha.states[this.config.grid].state;
        head.append(gridChip(grid));
        body.append(outagePanel(this,true));
        followGrid(this);
        updateCurrent(this);
      } catch (err) {
        body.append(node("div",err.message,"warn"));
      }
      this.shadowRoot.replaceChildren(style.cloneNode(true),body);
      if (active?.isConnected) active.focus({preventScroll:true});
    }
  }

  const fields = [
    ["grid", "Grid availability", null, ["binary_sensor"], /(?:^|[._])(?:grid|mains)(?:_available|_presence|_connected|_power|_status|_online)?$/],
    ["soc", "Battery charge (%)", "%", ["sensor"], /(?:battery(?:_soc|_level|_charge)?|state_of_charge|soc)$/],
    ["reserve", "Shutdown reserve (%)", "%", ["number","input_number","sensor"], /(?:shutdown_soc|reserve(?:_soc)?|cutoff_soc|min_soc)$/],
    ["power", "Battery power (W)", "W", ["sensor"], /(?:battery_power|power_battery)$/],
    ["load", "House load (W)", "W", ["sensor"], /(?:(?:load|house|home)(?:_active)?_power|house_consumption|power_load_consumed)$/]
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
  const shortest = {key:"min_outage_minutes", label:"Hide outages shorter than (min, 0 shows all)", initial:10, max:1440};
  const defaults = Object.fromEntries(settings.map(([key,,initial]) => [key, initial]));
  function discover(hass) {
    const out = {};
    for (const [key,,unit,domains,pattern] of fields) {
      const ids = byUnit(hass, unit, domains).filter(id => pattern.test(id) && !/shutdown|reserve|cutoff|min_soc/.test(key === "soc" ? id : ""));
      const preferred = ids.filter(id => id.includes("inverter"));
      out[key] = preferred.length === 1 ? preferred[0] : ids.length === 1 ? ids[0] : "";
    }
    // Avoid mixing battery measurements from two separate devices in a new draft.
    const source = id => hass.entities?.[id]?.device_id;
    if (source(out.soc) && source(out.power) && source(out.soc) !== source(out.power)) {
      out.soc = out.power = "";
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
    check(!c.window_entity || (windowSelects(hass).includes(c.window_entity)),
      "Select an averaging window helper with options such as 5 min or leave it empty.");
    checkShortest(c);
  }
  // An optional input_select such as "5 min", "15 min" can hold the window.
  // Other sensors and cards then use the same choice.
  function windowOptions(hass, id) {
    return (hass.states[id]?.attributes.options ?? []).map(option =>
      ({option,minutes:/^\d+(?: ?min(?:utes)?)?$/.exec(option) && String(parseInt(option,10))}))
      .filter(({minutes}) => windows.includes(minutes));
  }
  function windowSelects(hass) {
    return byUnit(hass,null,["input_select"]).filter(id => windowOptions(hass,id).length > 1);
  }
  function windowButtons(card, minutes) {
    const id = card.config.window_entity;
    const row = group("windows",node("small","Average, min"));
    row.role = "group";
    row.setAttribute("aria-label","Averaging window");
    for (const {option,minutes:value} of windowOptions(card.ha,id)) {
      const el = button(value === "0" ? "Live" : value,() => {
        void card.ha.callService("input_select","select_option",{option},{entity_id:id});
      });
      el.dataset.window = value;
      el.setAttribute("aria-label",value === "0" ? "Live load" : value + " min");
      el.setAttribute("aria-pressed",String(Number(value) === minutes));
      row.append(el);
    }
    return row;
  }
  function checkShortest(c) {
    const least = c[shortest.key] === undefined ? shortest.initial : c[shortest.key];
    check(Number.isFinite(least) && least >= 0 && least <= shortest.max,
      "Shortest outage to show must be between 0 and " + shortest.max + " minutes.");
  }
  function discoverOutages(hass) {
    const {grid,soc} = discover(hass);
    const frequency = byUnit(hass,"Hz").filter(id => /(?:^|[._])(?:grid|mains)_frequency$/.test(id));
    return {grid,...(soc && {soc}),...(frequency.length === 1 && {grid_frequency:frequency[0]})};
  }
  function validateOutages(hass, c) {
    const known = (id,domain) => typeof id === "string" && id.startsWith(domain + ".") && hass.states[id];
    check(known(c.grid,"binary_sensor"), "Select Grid availability in the card editor.");
    check(!c.soc || (known(c.soc,"sensor") && units(hass,c.soc) === "%"),
      "Select a battery charge sensor in % or leave it empty.");
    check(!c.grid_frequency || (known(c.grid_frequency,"sensor") && units(hass,c.grid_frequency) === "Hz"),
      "Select a grid frequency sensor in Hz or leave it empty.");
    checkShortest(c);
  }
  function checkboxes(editor, root, items) {
    const c = editor.draft;
    for (const [key,text,checked] of items) {
      const box = node("input");
      box.type = "checkbox";
      box.checked = checked;
      box.style.cssText = "width:auto;margin:0";
      const label = node("label",text,"line");
      label.prepend(box);
      box.onchange = () => { c[key] = box.checked; editor.validate(); };
      root.append(label);
    }
  }
  function buildOutageEditor(editor, root, bind) {
    const c = editor.draft;
    if (c[shortest.key] === undefined) c[shortest.key] = shortest.initial;
    root.append(bind(c,"grid","Grid availability",byUnit(editor.ha,null,["binary_sensor"])),
      bind(c,"soc","Battery charge (%, optional)",byUnit(editor.ha,"%")),
      bind(c,"grid_frequency","Grid frequency (Hz, optional, finds the longest outages on record)",byUnit(editor.ha,"Hz")),
      bind(c,shortest.key,shortest.label,null,true));
    checkboxes(editor,root,[
      ["estimate_restoration","Show experimental grid restoration estimate",c.estimate_restoration === true]
    ]);
  }
  function buildEditor(editor, root, bind) {
    const c = editor.draft;
    for (const [key, initial] of Object.entries({...defaults, minutes:"15", [shortest.key]:shortest.initial})) {
      if (c[key] === undefined) c[key] = initial;
    }
    root.append(node("p","Select one inverter. Battery power must be negative while charging."));
    for (const [key,label,unit,domains] of fields) root.append(bind(c,key,label,byUnit(editor.ha,unit,domains)));
    root.append(bind(c,"minutes","Average load in minutes (0 uses live power)",windows));
    const selects = windowSelects(editor.ha);
    if (selects.length || c.window_entity)
      root.append(bind(c,"window_entity","Averaging window helper (optional, adds buttons to the card)",selects));
    root.append(bind(c,shortest.key,shortest.label,null,true));
    const schedules = scheduleSensors(editor.ha);
    if (schedules.length || c.outage_schedule)
      root.append(bind(c,"outage_schedule","Outage schedule (optional, Yasno Outages)",schedules));
    checkboxes(editor,root,[
      ["auto_calibrate","Learn capacity and charge rate from 7 days of history",c.auto_calibrate === true],
      ["remember_errors","Keep completed forecast errors in this browser",c.remember_errors !== false],
      ["show_outages","Show grid outages of the last 7 days",c.show_outages !== false],
      ["estimate_restoration","Show experimental grid restoration estimate in outage details",c.estimate_restoration === true]
    ]);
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
  // Treat Recorder rows as state changes. Carry an initial value into the
  // window, but never infer what happened before the first known state.
  // Bridge a loss of the grid reading for up to ten minutes. The same state on
  // both sides continues. A different one starts at the last known moment.
  const maxGap = 10 * 60000;
  function bridge(events) {
    const steady = [], bridged = [];
    let known = null, lostAt = null;
    for (const event of events) {
      if (event.state !== "on" && event.state !== "off") {
        if (lostAt === null) steady.push(event);
        lostAt ??= event.time;
        continue;
      }
      if (lostAt !== null && known && event.time - lostAt <= maxGap) {
        steady.pop();
        if (event.state !== known) steady.push({time:lostAt,state:event.state});
        if (event.state === "off") bridged.push({time:lostAt,elapsed:event.time - lostAt});
      } else steady.push(event);
      known = event.state;
      lostAt = null;
    }
    return {steady,bridged};
  }
  function outageStats(rows, c, start, end, liveGrid) {
    function changes(id) {
      const events = [];
      for (const series of rows) {
        for (const row of series) {
          if (row.entity_id !== id) continue;
          const time = Date.parse(row.last_changed);
          if (!Number.isFinite(time)) return [];
          if (time <= end) events.push({time,state:row.state});
        }
      }
      return events.sort((a,b) => a.time-b.time);
    }
    const spans = [], gaps = [];
    const {steady,bridged} = bridge(changes(c.grid));
    let grid, partial, from = start, covered = 0;
    for (const {time,state,ongoing = false} of [...steady, {time:end,ongoing:true}]) {
      // Recorder may lag behind the live sensor. A conflicting last state
      // gives no reliable time for the missing transition.
      if (ongoing && grid !== liveGrid) break;
      if (grid === state) continue;
      const until = Math.max(start,time);
      const elapsed = until - from;
      if (grid === "on" || grid === "off") covered += elapsed;
      else if (elapsed > 0) gaps.push({from,until});
      if (grid === "off" && elapsed > 0) {
        const lost = bridged.filter(b => b.time >= from && b.time < until).reduce((ms,b) => ms + b.elapsed,0);
        spans.push({from,until,elapsed,partial,ongoing,lost,interrupted:state !== "on" && !ongoing});
      }
      partial = grid !== "on" || time <= start;
      grid = state;
      from = until;
    }
    if (!covered) return null;
    if (from < end) gaps.push({from,until:end});
    const charge = changes(c.soc);
    let index = 0, soc = null, nearest = null, missing = null;
    function readUntil(time) {
      let gap = false;
      while (index < charge.length && charge[index].time <= time) {
        const row = charge[index++];
        soc = number(row.state);
        if (soc === null || soc < 0 || soc > 100) {
          soc = null;
          missing ??= row.time;
        } else {
          // The same short loss usually affects the charge reading too.
          if (missing !== null && row.time - missing > maxGap) gap = true;
          missing = null;
          nearest = soc;
        }
      }
      return gap;
    }
    // Right after a loss the last known charge still applies.
    const near = time => soc ?? (missing !== null && time - missing <= maxGap ? nearest : null);
    for (const span of spans) {
      readUntil(span.from);
      const before = near(span.from);
      const gap = readUntil(span.until), after = near(span.until);
      if (!gap && before !== null && after !== null) span.charge = {before,after};
    }
    return {spans,gaps,start,incomplete:covered < end - start};
  }

  const outageCache = new WeakMap();
  const refreshMs = 15 * 60000;
  const gridVersion = card => {
    const live = card.ha.states[card.config.grid];
    return ["on","off"].includes(live?.state) ? live.state + " " + live.last_changed : null;
  };
  // Recorder deletes state changes after ten days by default but keeps hourly
  // statistics. The frequency is zero without grid power, so an hourly mean
  // shows how much of the hour was lost. At least one whole hour without power
  // must link two hours, otherwise they may belong to separate outages.
  function longOutages(rows) {
    const usual = rows.filter(r => r.min > 0).map(r => r.mean).sort((a,b) => a-b);
    const nominal = usual[Math.floor(usual.length / 2)];
    if (!nominal) return null;
    const runs = [];
    let run = null, last = null;
    for (const row of rows) {
      const lost = row.min < nominal / 2, whole = row.max < nominal / 2;
      const linked = run && last.end === row.start && (whole || last.whole);
      if (!lost) run = null;
      else {
        if (!linked) runs.push(run = []);
        run.push({from:row.start,until:row.end,lost:Math.max(0,1 - row.mean / nominal) * (row.end - row.start)});
      }
      last = {end:row.end,whole};
    }
    return {since:rows[0].start,runs};
  }
  const recordCache = new WeakMap();
  function loadRecords(card, connection, id) {
    if (!recordCache.has(connection)) recordCache.set(connection,new Map());
    const cache = recordCache.get(connection), now = Date.now();
    let entry = cache.get(id);
    if (!entry || now - entry.time >= 6 * 3600000 || now < entry.time) {
      const result = Promise.resolve().then(() => card.ha.callWS({type:"recorder/statistics_during_period",
        start_time:"2000-01-01T00:00:00Z",statistic_ids:[id],period:"hour",types:["mean","min","max"]}))
        .then(stats => longOutages((stats[id] || []).filter(r =>
          [r.start,r.end,r.mean,r.min,r.max].every(Number.isFinite)))).catch(() => null)
        .then(records => {
          // Try again on the next refresh instead of keeping a failure for hours.
          if (!records && cache.get(id) === entry) cache.delete(id);
          return records;
        });
      cache.set(id,entry = {time:now,result});
    }
    return entry.result;
  }
  // Prefer the exact length where the recent history has the whole outage. Take
  // its time out of the estimate and keep the rest, such as an earlier outage in
  // the same hour. The grid was on before and after it, so the estimate ends there.
  function longestSince(time, records, spans) {
    const exact = spans.filter(s => !s.partial && !s.interrupted);
    const rough = records.runs.flatMap(hours => {
      const parts = [];
      let part = null;
      for (const {from,until,lost} of hours) {
        const known = exact.map(s => Math.min(until,s.until) - Math.max(from,s.from)).filter(ms => ms > 0);
        if (!part) parts.push(part = {from,until,elapsed:0,rough:true});
        part.until = until;
        part.elapsed += Math.max(0,known.reduce((left,ms) => left - ms,lost));
        if (known.length) part = null;
      }
      return parts;
    });
    return [...spans,...rough].filter(s => s.until > time)
      .reduce((a,b) => a && a.elapsed >= b.elapsed ? a : b,null);
  }

  // An expanded card must not show an old list for 15 minutes after the grid
  // changes. Give Recorder time to save the change and ask once a minute at most.
  function followGrid(card) {
    const {snapshot,refresh} = card.outages, version = gridVersion(card);
    if (!snapshot || !version || version === (card.outages.awaited ?? snapshot.version)) return;
    card.outages.awaited = version;
    clearTimeout(card.outageTimer);
    card.outageTimer = setTimeout(refresh,Math.max(10000,snapshot.end + 60000 - Date.now()));
  }
  function outagePanel(card, always = false) {
    const h = card.ha, c = card.config;
    const connection = h.connection ?? card;
    const zone = h.config?.time_zone;
    const key = JSON.stringify([h.user?.id,c.grid,c.soc]);
    const current = card.outages;
    if (current && current.connection === connection && current.key === key && current.zone === zone) {
      updateRestoration(card);
      return current.panel;
    }

    clearTimeout(card.outageTimer);
    const panel = node(always ? "div" : "details",null,always ? "outages always" : "outages");
    const content = group("records");
    const box = group("restoration");
    panel.append(always ? node("small","Last 7 days") : node("summary","Grid outages · last 7 days"),box,content);
    const live = always ? group("current") : null;
    if (always) {
      panel.open = true;
      panel.prepend(live);
    }
    const view = {least:c[shortest.key] ?? shortest.initial,charge:Boolean(c.soc),all:false,list:false,picked:null};
    card.outages = {connection,key,panel,zone,box,refresh,current:live};
    async function refresh() {
      if (card.outages?.panel !== panel) return;
      clearTimeout(card.outageTimer);
      if (!panel.open || !panel.isConnected) return;
      // Multiple load windows can use the same grid and charge history.
      if (!outageCache.has(connection)) outageCache.set(connection,new Map());
      const cache = outageCache.get(connection);
      let entry = cache.get(key);
      const end = Date.now(), start = end - 7 * 86400000;
      const version = gridVersion(card);
      if (!entry || end - entry.end >= refreshMs || end < entry.end ||
          (always && version && version !== entry.version)) {
        const liveGrid = card.ha.states[c.grid]?.state;
        const ids = encodeURIComponent(c.soc ? c.grid + "," + c.soc : c.grid);
        const url = "history/period/" + new Date(start).toISOString() +
          "?filter_entity_id=" + ids + "&no_attributes&end_time=" + new Date(end).toISOString();
        const result = Promise.resolve().then(() => card.ha.callApi("GET",url))
          .then(rows => outageStats(rows,c,start,end,liveGrid)).catch(() => null);
        entry = {end,result,version};
        cache.set(key,entry);
      }
      if (!content.childElementCount) content.textContent = "Loading grid history…";
      const stats = await entry.result;
      if (card.outages?.panel !== panel || !panel.open) return;
      if (entry !== cache.get(key)) return refresh(); // Another card loaded a newer snapshot.
      const draw = () => {
        view.list = content.querySelector("details")?.open ?? view.list;
        content.replaceChildren(outageView(stats,entry.end,zone,view,() => {
          view.all = !view.all;
          draw();
          content.querySelector(".line button").focus();
        },from => {
          view.picked = view.picked === from ? null : from;
          draw();
          content.querySelector(`.day button[data-from="${from}"]`).focus();
        }));
      };
      draw();
      if (always && c.grid_frequency) void loadRecords(card,connection,c.grid_frequency).then(records => {
        if (view.records === records || card.outages?.panel !== panel || entry !== cache.get(key)) return;
        view.records = records;
        draw();
      });
      card.outages.snapshot = {stats,end:entry.end,version:entry.version};
      card.outages.awaited = null;
      if (always) updateCurrent(card);
      updateRestoration(card);
      clearTimeout(card.outageTimer);
      card.outageTimer = setTimeout(refresh,Math.max(1000,entry.end + refreshMs - Date.now()));
    }
    if (always) queueMicrotask(refresh); // The panel is attached by then.
    else panel.ontoggle = refresh;
    return panel;
  }

  // Runs on every live update. The live state gives the start until the history
  // is loaded. A short loss of the reading resets it, the history does not.
  function updateCurrent(card) {
    const {current,snapshot,zone} = card.outages, live = card.ha.states[card.config.grid];
    let from = live?.state === "off" ? Date.parse(live.last_changed) : NaN;
    if (!Number.isFinite(from)) return current.replaceChildren();
    const last = snapshot?.stats?.spans.at(-1);
    let lost = 0, unsure = false;
    if (last?.ongoing && from <= snapshot.end) {
      from = Math.min(from,last.from);
      lost = last.lost;
      unsure = last.partial;
    }
    const since = new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"short",day:"numeric",
      hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(from);
    const minutes = (Date.now() - from) / 60000;
    const box = group("panel",node("small","Current outage"),
      node("strong",(unsure ? "At least " : "") + (minutes < 1 ? "<1 min" : duration(minutes))),
      node("small","Since " + since + (unsure ? " or earlier" : "")));
    if (lost) box.append(lostNote(lost));
    current.replaceChildren(box);
  }
  function lostNote(lost) {
    return node("small","Includes " + (lost < 60000 ? "<1 min" : duration(lost / 60000)) + " without a grid reading");
  }

  // Local midnights around the time span. A day has 23 or 25 hours when the clocks change.
  function localDays(start, end, zone) {
    const format = new Intl.DateTimeFormat("en-US",{timeZone:zone,day:"numeric",hour:"numeric",minute:"numeric",
      second:"numeric",hourCycle:"h23"});
    const midnight = ms => {
      const read = at => Object.fromEntries(format.formatToParts(at).map(p => [p.type,+p.value]));
      const now = read(ms), guess = Math.floor(ms / 1000) * 1000 - (now.hour * 3600 + now.minute * 60 + now.second) * 1000;
      return [0,-3600000,3600000].map(shift => guess + shift).find(at => {
        const {day,hour,minute} = read(at);
        return day === now.day && !hour && !minute;
      }) ?? guess;
    };
    const days = [];
    for (let from = midnight(start); from < end;) {
      const until = midnight(from + 30 * 3600000);
      days.push({from,until});
      from = until;
    }
    return days;
  }

  // One row per day. Newest first, like the list.
  function dayChart(stats, spans, end, zone, picked, pick, describe) {
    const name = new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short",day:"numeric"});
    const chart = group("days");
    for (const {from,until} of localDays(stats.start,end,zone).reverse()) {
      const track = group("day");
      const place = (el,part) => {
        const left = Math.max(from,part.from), right = Math.min(until,part.until);
        if (left >= right) return 0;
        el.style.left = 100 * (left - from) / (until - from) + "%";
        el.style.width = 100 * (right - left) / (until - from) + "%";
        track.append(el);
        return right - left;
      };
      const seen = place(node("i",null,"seen"),{from:stats.start,until:end});
      const lost = stats.gaps.reduce((ms,part) => ms + place(node("i",null,"gap"),part),0);
      let off = 0;
      for (const span of spans) {
        if (span.from >= until || span.until <= from) continue;
        const mark = button("",() => pick(span.from));
        mark.title = describe(span);
        mark.setAttribute("aria-label",describe(span));
        mark.setAttribute("aria-pressed",String(picked === span.from));
        mark.dataset.from = span.from;
        off += place(mark,span);
      }
      const hours = off / 3600000;
      const parts = Object.fromEntries(name.formatToParts(from).map(p => [p.type,p.value]));
      chart.append(node("span",parts.weekday + " " + parts.day),track,node("span",lost >= seen ? "No data" :
        !off ? "0 h" : hours < 0.1 ? "<0.1 h" : hours.toFixed(1) + " h"));
    }
    chart.append(node("span"),group("hours",...["0","6","12","18","24"].map(h => node("span",h))),node("span"));
    return chart;
  }

  // Filter here, not in the shared snapshot. Cards can use different limits and
  // the restoration estimate needs every recorded outage.
  function outageView(stats, end, zone, view, toggle, pick) {
    if (!stats) return node("small","Grid history unavailable. Check Recorder for the grid sensor.");
    // An ongoing outage may still grow, so always show it.
    const {least} = view;
    const long = stats.spans.filter(s => s.ongoing || s.elapsed >= least * 60000);
    const spans = view.all ? stats.spans : long;
    const short = stats.spans.length - long.length;
    const sum = list => list.reduce((a,b) => a + b,0);
    const total = sum(spans.map(s => s.elapsed));
    const longest = spans.reduce((a,b) => a && a.elapsed >= b.elapsed ? a : b,null);
    const options = {timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"};
    const date = new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"short",day:"numeric"});
    const clock = new Intl.DateTimeFormat("en-US",options);
    const timestamp = ms => date.format(ms) + ", " + clock.format(ms);
    const elapsed = ms => ms < 60000 ? "<1 min" : duration(ms / 60000);
    const delta = n => (n > 0 ? "+" : "") + Number(n.toFixed(2)) + " pp";
    const result = group("summary");
    result.append(node("small","As of " + timestamp(end) + (zone ? " · " + zone : "")));
    if (stats.incomplete) result.append(node("small","Partial grid history · gaps excluded.","warn"));
    const metric = (label,value,date) => {
      const line = group("line",node("small",label),node("b",value));
      if (date) line.firstChild.append(" ",node("span","· " + date,"date"));
      return line;
    };
    const year = new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric"});
    const day = ms => date.format(ms) + (year.format(ms) === year.format(end) ? "" : ", " + year.format(ms));
    function recordRows() {
      const {records} = view;
      if (records === undefined) return [];
      if (!records) return [node("small","No long-term statistics for the grid frequency sensor.","warn")];
      const month = end - 30 * 86400000, recent = longestSince(month,records,stats.spans);
      // The same outage needs only one row.
      const both = records.since < month && longest && recent === longest;
      if (both) week.firstChild.firstChild.data = "Longest in 7 and 30 days";
      return [[month,"Longest in 30 days"],[records.since,"Longest on record"]]
        .filter(([time],i) => i || (records.since < month && !both)).map(([time,label]) => {
          const top = longestSince(time,records,stats.spans);
          return metric(label,top ? (top.rough ? "about " : "") + elapsed(top.elapsed) : "None",top && day(top.from));
        }).concat(node("small","Records since " + day(records.since)));
    }
    const week = longest && metric("Longest in 7 days",elapsed(longest.elapsed),day(longest.from));
    const note = short ? group("line",node("small",(view.all ? "Including " : "") + short +
      (short === 1 ? " period" : " periods") + " shorter than " + least + " min" +
      (view.all ? "" : " not counted")),button(view.all ? "Hide" : "Show",toggle)) : "";
    if (!spans.length) {
      result.append(node("div",short ? "No outages of " + least + " min or longer." :
        "No timed outages in recorded grid history."),...recordRows(),note);
      return result;
    }
    // Side by side on a wide card, one below the other on a narrow one.
    const chart = node("div"), facts = node("div");
    result.append(group("wide",chart,facts));
    chart.append(metric("Grid off · " + spans.length + (spans.length === 1 ? " period" : " periods"),elapsed(total)));
    const rangeOf = ({from,until,ongoing}) => timestamp(from) + " – " + (ongoing ? "ongoing" :
      date.format(from) === date.format(until) ? clock.format(until) : timestamp(until));
    const describe = ({from,until,elapsed:ms,partial,ongoing,interrupted,charge,lost}) => {
      const row = group("period",metric(rangeOf({from,until,ongoing}),elapsed(ms)));
      if (partial || interrupted) row.append(node("small",[
        partial && "Real start unknown, no grid reading before",
        interrupted && "Real end unknown, grid reading lost"
      ].filter(Boolean).join(" · "),"warn"));
      if (lost) row.append(lostNote(lost));
      if (view.charge) row.append(node("small",charge ? "Charge " + charge.before + "% → " + charge.after +
        "% (" + delta(charge.after-charge.before) + ")" : "Charge change unknown"));
      return row;
    };
    const picked = spans.find(span => span.from === view.picked);
    chart.append(dayChart(stats,spans,end,zone,picked?.from,pick,span => rangeOf(span) + ", " + elapsed(span.elapsed)),
      picked ? describe(picked) : node("small","Red: grid off. Choose an outage for details."));
    if (stats.gaps.length) chart.append(node("small","Hatched: no grid reading."));
    facts.append(week,...recordRows(),note);
    const list = node("details");
    list.open = view.list;
    list.append(node("summary","List of outages"),...spans.map(describe).reverse());
    facts.append(list);
    return result;
  }

  // Experimental. Compare the ongoing outage only with past ones observed from
  // start to end that lasted longer than this one has so far. Seven is the
  // smallest sample whose quartiles do not depend on its shortest or longest value.
  const minSimilar = 7;
  function restoration(spans, now) {
    const current = spans[spans.length-1];
    if (!current?.ongoing) return {reason:"This outage is not in the loaded history yet."};
    if (current.partial) return {reason:"The start of this outage is unknown."};
    const elapsed = now - current.from;
    const observed = spans.filter(s => !s.ongoing && !s.partial && !s.interrupted);
    const left = observed.map(s => s.elapsed - elapsed).filter(ms => ms > 0).sort((a,b) => a-b);
    const count = left.length, total = observed.length;
    if (!total) return {reason:"No past outage was observed from start to end."};
    if (!count) return {reason:"This outage has outlasted every fully observed past outage (" + total + ")."};
    if (count < minSimilar) return {reason:"Fully observed past outages that lasted longer than this one so far: " +
      count + " of " + total + ". At least " + minSimilar + " are needed."};
    const quantile = p => {
      const at = (count + 1) * p - 1, i = Math.floor(at);
      return left[i] + (at - i) * (left[i+1] - left[i]);
    };
    return {count,total,low:quantile(0.25),middle:quantile(0.5),high:quantile(0.75)};
  }

  // Runs on every live update and every 30 seconds while visible. It reuses the
  // loaded snapshot and never requests history itself.
  function updateRestoration(card) {
    clearTimeout(card.restorationTimer);
    const {panel,box,snapshot} = card.outages;
    const live = card.ha.states[card.config.grid];
    if (card.config.estimate_restoration !== true || !panel.open || !snapshot?.stats || live?.state !== "off") {
      box.replaceChildren();
      return;
    }
    const now = Date.now();
    let result;
    if (card.ha.connected === false || now - card.received > 90000 || now < card.received || now < snapshot.end)
      result = {reason:"The live grid reading or browser clock is out of date."};
    // The grid may have returned and failed again since the snapshot.
    else if (!(Date.parse(live.last_changed) <= snapshot.end))
      result = {reason:"This outage is not in the loaded history yet."};
    else result = restoration(snapshot.stats.spans,now);
    box.replaceChildren(...restorationView(result));
    card.restorationTimer = setTimeout(() => updateRestoration(card),30000);
  }

  function restorationView({reason,count,total,low,middle,high}) {
    const heading = node("small","Experimental restoration estimate");
    if (reason) return [heading,node("div","No estimate"),node("small",reason)];
    // Round the range outwards to ten minutes so it never looks exact.
    const tens = (ms,round) => 10 * round(ms / 600000);
    const from = tens(low,Math.floor), to = Math.max(from + 10,tens(high,Math.ceil));
    return [heading,
      group("line",node("small","Similar outages lasted a further"),
        node("b",from ? "about " + duration(from) + " – " + duration(to) : "up to about " + duration(to))),
      group("line",node("small","Half within another"),
        node("b","about " + duration(Math.max(10,tens(middle,Math.round))))),
      node("small","Middle half of the " + count + " past outages that lasted longer than this one so far, out of " +
        total + " fully observed in 7 days."),
      node("small","Based on past durations, not a schedule. Power may return sooner or much later.")];
  }

  // Five-minute means represent the middle of each bucket. Integrate between
  // those midpoints, ending the span on gaps, reversals and mixed power signs.
  function estimate(stats, c) {
    const watts = new Map((stats[c.power] || []).map(row => [row.start, row]));
    const samples = {charge: [], discharge: []};
    let run = null;
    function finish() {
      if (!run) return;
      const points = Math.abs(run.last.soc - run.first.soc);
      if (run.count >= 4 && points >= 10) samples[run.kind].push(run.wh / points);
      run = null;
    }
    for (const row of stats[c.soc] || []) {
      const p = watts.get(row.start);
      const soc = row.mean;
      const charge = p?.mean < -50 && p.max <= 0;
      const discharge = p?.mean > 50 && p.min >= 0;
      if (!p || ![row.start,soc,p.mean,p.min,p.max].every(Number.isFinite) ||
          soc < 0 || soc > 100 || (!charge && !discharge) || (charge && soc >= c.knee)) {
        finish();
        continue;
      }
      const kind = charge ? "charge" : "discharge";
      const point = {soc, time:row.start, power:Math.abs(p.mean)};
      if (run && (run.kind !== kind || point.time - run.last.time !== 300000 ||
          (charge ? run.last.soc - soc : soc - run.last.soc) > 0.1)) finish();
      if (!run) run = {kind, first:point, last:point, wh:0, count:1};
      else {
        run.wh += (run.last.power + point.power) / 24;
        run.count++;
        run.last = point;
      }
    }
    finish();
    function robust(values, baseline) {
      const acceptable = values.filter(n => n >= baseline * 0.65 && n <= baseline * 1.35);
      const median = list => {
        const sorted = [...list].sort((a,b) => a-b);
        const i = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[i] : (sorted[i-1] + sorted[i]) / 2;
      };
      const center = median(acceptable);
      const consistent = acceptable.filter(n => Math.abs(n - center) <= center * 0.15);
      const enough = consistent.length >= 3 && consistent.length > values.length / 2;
      return {value:enough ? median(consistent) : null, count:consistent.length};
    }
    return {
      discharge:robust(samples.discharge, c.capacity_wh / 100),
      charge:robust(samples.charge, c.wh_per_percent * c.correction)
    };
  }

  async function calibrate(card, c) {
    const request = card.calibrating = {};
    await Promise.resolve();
    let result;
    try {
      const stats = await card.ha.callWS({
        type:"recorder/statistics_during_period",
        start_time:new Date(Date.now() - 7 * 86400000).toISOString(),
        statistic_ids:[c.soc,c.power], period:"5minute", types:["mean","min","max"], units:{power:"W"}
      });
      result = estimate(stats, c);
    } catch {
      result = {unavailable:true};
    }
    if (card.calibrating !== request) return;
    card.calibrating = null;
    card.calibration = result;
    card.recheck = setTimeout(() => {
      card.calibration = null;
      card.render();
    }, 3600000);
    card.render();
  }

  function calibrationLabel(result) {
    if (!result) return "Checking seven days of battery history…";
    if (result.unavailable) return "History unavailable · using manual calibration";
    const {discharge,charge} = result;
    const capacity = discharge.value ? (discharge.value / 10).toFixed(2) + " kWh" : "manual capacity";
    const rate = charge.value ? Math.round(charge.value) + " Wh/point" : "manual charge rate";
    return "7 days · " + capacity + " · " + rate + " · " +
      discharge.count + " discharge / " + charge.count + " charge spans";
  }

  function duration(minutes) {
    const m = Math.round(minutes);
    return Math.floor(m / 60) + " h " + String(m % 60).padStart(2,"0") + " min";
  }
  function projection(soc, reserve, hours) {
    const plot = node("div",null,"projection");
    const middle = (soc + reserve) / 2;
    const pct = n => Number(n.toFixed(1)) + "%";
    const labels = group("axis",node("b",pct(soc)),node("b",pct(middle)),node("b",pct(reserve)));
    const elapsed = duration(hours * 60);
    plot.setAttribute("role","img");
    plot.setAttribute("aria-label","At constant load, " + pct(soc) + " now, " + pct(middle) +
      " after " + duration(hours * 30) + ", reserve " + pct(reserve) + " after " + elapsed);
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 300 70");
    svg.setAttribute("preserveAspectRatio","none");
    function shape(tag, attrs) {
      const el = document.createElementNS(svg.namespaceURI,tag);
      for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
      svg.append(el);
    }
    shape("path",{d:"M5 6 L295 64 H5 Z",fill:"currentColor",opacity:0.12});
    shape("path",{d:"M5 64 H295 M150 35 V64",stroke:"currentColor",opacity:0.65,"stroke-dasharray":"4 4"});
    shape("path",{d:"M5 6 L295 64",stroke:"currentColor","stroke-width":2.5});
    for (const [cx,cy] of [[5,6],[150,35],[295,64]]) shape("circle",{cx,cy,r:4,fill:"currentColor"});
    plot.append(node("small","Projected charge · constant load"),labels,svg,
      group("axis",node("small","Now"),node("small",duration(hours * 30)),node("small",elapsed)));
    return plot;
  }

  function rateAt(watts, c) {
    return 100 * Math.max(50, watts * c.loss) / c.capacity_wh;
  }
  function scenarios(watts, usable, c) {
    const rows = group("scenarios");
    for (const [factor,label] of [[1.2,"+20% load"],[0.8,"−20% load"]]) {
      const load = watts * factor;
      rows.append(group("line",node("small",label + " · " + Math.round(load) + " W"),
        node("b",duration(60 * usable / rateAt(load,c)))));
    }
    return rows;
  }

  // Optional outage schedule from the Yasno Outages integration. The card stores
  // its Electricity sensor and finds the others through the same device.
  function scheduleSensors(hass) {
    return Object.keys(hass.entities || {}).filter(id => hass.states[id] &&
      hass.entities[id].platform === "yasno_outages" &&
      hass.entities[id].translation_key === "electricity").sort();
  }
  // Older browsers know this zone only as Europe/Kiev. Newer ones accept both names.
  const kyivDay = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Kiev",year:"numeric",month:"2-digit",day:"2-digit"});
  // After midnight the statuses can describe yesterday and today until Yasno
  // and the sensors move on. No sensor gives their date, so wait half an hour.
  function dayTurning({attributes}, now) {
    const slotEnd = Date.parse(attributes?.event_end), day = kyivDay.format(now);
    return kyivDay.format(now - 1800000) !== day || (slotEnd <= now && kyivDay.format(slotEnd - 1) !== day);
  }
  const turning = {reason:"Waiting for the schedule to move to the new day."};
  const uncovered = {reason:"The schedule does not cover the current time."};
  const covers = electricity => electricity === "normal" || electricity === "outage";
  function scheduledReturn(hass, id, now, gridOn = false) {
    const device = hass.entities?.[id]?.device_id;
    const read = key => {
      // A changed outage group can leave unavailable entities on the same device.
      const ids = Object.keys(hass.entities || {}).filter(other => device &&
        hass.entities[other].device_id === device && hass.entities[other].translation_key === key);
      return ids.map(other => hass.states[other]?.state).find(state => state && state !== "unavailable");
    };
    const electricity = hass.states[id]?.state;
    const today = read("status_today"), tomorrow = read("status_tomorrow");
    if (!electricity || electricity === "unavailable" || !today)
      return {reason:"Schedule unavailable. Check the Yasno Outages sensors."};
    if (today === "emergency_shutdowns") return {reason:"Emergency shutdowns. The schedule does not apply."};
    if (today === "waiting_for_schedule") return {reason:"Today's schedule is not published yet."};
    if (today !== "schedule_applies" && today !== "no_outages") return {reason:"Today's schedule status is unknown."};
    if (gridOn) return nextOutage(read,hass.states[id],now);
    if (!covers(electricity)) return tomorrow !== "schedule_applies" && dayTurning(hass.states[id],now) ? turning : uncovered;
    // Outside a planned outage both times describe the next one. The sensors
    // refresh every 15 minutes by default, so also accept an outage that has just begun.
    const start = Date.parse(read("next_planned_outage")), end = Date.parse(read("next_connectivity"));
    if (today !== "schedule_applies" || !(electricity === "outage" || (start <= now && start < end)))
      return {reason:"No outage is scheduled now, so the return time is unknown."};
    if (!Number.isFinite(end)) return {reason:"The schedule has no return time."};
    if (end <= now) return {reason:"The scheduled return time has passed.",late:true};
    // Yasno publishes each Kyiv day separately.
    const last = kyivDay.format(end - 1), applies = tomorrow === "schedule_applies";
    if (!applies && dayTurning(hass.states[id],now)) return turning;
    if (last !== kyivDay.format(now) && !applies)
      return {reason:"The outage continues into a day whose schedule does not apply."};
    // Until the days move on, "tomorrow" may be the day that has just begun.
    const known = (applies || tomorrow === "no_outages") && !dayTurning(hass.states[id],now);
    // The day after tomorrow is never published.
    return {end,open:last !== kyivDay.format(end) && (last !== kyivDay.format(now) || !known)};
  }
  // With the grid on, find the next planned outage or one that should have begun.
  function nextOutage(read, sensor, now) {
    const next = read("next_planned_outage"), back = read("next_connectivity");
    if (!next || !back) return {reason:"Schedule unavailable. Check the Yasno Outages sensors."};
    const electricity = sensor.state, tomorrow = read("status_tomorrow"), turns = dayTurning(sensor,now);
    if (turns && tomorrow !== "schedule_applies") return turning;
    if (!covers(electricity)) return uncovered;
    const start = Date.parse(next), end = Date.parse(back);
    const day = time => kyivDay.format(time), today = day(now);
    const lag = {reason:"Waiting for the schedule sensors to refresh."};
    const known = ["schedule_applies","no_outages"].includes(tomorrow);
    if (electricity === "normal" && (Number.isNaN(start) || (!known && start > now && day(start) !== today)))
      // The integration looks 24 hours ahead.
      return {reason:known ? "No outage is planned in the next 24 hours." : "No more outages are planned today. " + ({
        waiting_for_schedule:"Tomorrow's schedule is not published yet.",
        emergency_shutdowns:"Tomorrow's schedule does not apply because of emergency shutdowns."
      }[tomorrow] ?? "Tomorrow's schedule status is unknown.")};
    // During a planned outage the start already belongs to a later one.
    if (!(end > now) || (electricity === "normal" && !(start < end))) return lag;
    const begin = electricity === "outage" ? now : Math.max(start,now);
    const applies = time => read(day(time) === today ? "status_today" : "status_tomorrow") === "schedule_applies";
    if (!applies(begin)) return turns ? turning : lag;
    if (!applies(end - 1)) return {reason:"The outage continues into a day whose schedule does not apply."};
    // Only today and tomorrow are ever published, and "tomorrow" may still be today.
    return {start:begin,end,open:day(end - 1) !== day(end) && (day(end - 1) !== today || !known || turns)};
  }
  function schedulePanel(hass, c, {soc,reserve,watts,runtime}, gridOn) {
    const now = Date.now(), zone = hass.config?.time_zone;
    const {reason,late,start = now,end,open} = scheduledReturn(hass,c.outage_schedule,now,gridOn);
    if (reason) return group("panel schedule",node("small","Outage schedule"),node("div",reason,late ? "warn" : null));
    const day = new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"short",day:"numeric"});
    const clock = new Intl.DateTimeFormat("en-US",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    const time = (at,near = now) => (day.format(at) === day.format(near) ? "" : day.format(at) + ", ") + clock.format(at);
    const hours = (end - start) / 3600000, ahead = gridOn && start > now, least = open ? "at least " : "";
    const [label,when,length] = ahead ?
      ["Next planned outage",time(start) + " – " + least + time(end,start),least + duration(hours * 60)] : gridOn ?
      ["Outage planned now, but the grid is on","Until " + least + time(end),least + duration(hours * 60) + " left"] :
      [open ? "Power planned off at least until" : "Power planned back at",time(end),"in " + duration(hours * 60)];
    const panel = group("panel schedule",node("small",label),group("when",node("b",when),node("span",length)));
    const verdict = (good,text) => panel.append(group("verdict" + (good ? "" : " short"),icon(good ? "good" : "bad"),node("span",text)));
    if (watts > 0) {
      const usable = Math.max(soc - reserve,0);
      if (runtime >= hours) {
        const left = soc - rateAt(watts,c) * hours;
        verdict(true,(gridOn ? "The charge now should last" : "Battery should last until then") +
          ", about " + Math.floor(left) + "% left");
        if (usable / rateAt(watts * 1.2,c) < hours)
          panel.append(node("small","Little margin. It would fall short at +20% load."));
      } else {
        verdict(false,(gridOn ? "The charge now falls" : "Battery falls") + " about " +
          duration(Math.max(1,(hours - runtime) * 60)) + " short");
        // Round down so that the suggested load really reaches the return time.
        const limit = Math.floor(usable * c.capacity_wh / 100 / hours / c.loss / 10) * 10;
        panel.append(node("small",usable / rateAt(limit,c) >= hours ?
          "Keep the average load under " + limit + " W, at least " + Math.ceil(watts - limit) + " W less." :
          "Reducing the load alone is not enough."));
      }
    }
    if (open) panel.append(node("small","No schedule applies after that yet."));
    return panel;
  }

  const horizons = [15,60,180,360];
  const horizonLabel = minutes => minutes === 15 ? "15 min" : minutes / 60 + " h";
  function loadScores(card, c) {
    // Key by the manual settings. Hourly calibration must not reset a pending check.
    const key = type + ":errors:v1:" + JSON.stringify([card.ha.user?.id,
      ...fields.map(([field]) => c[field]),Number(c.minutes ?? 15),
      c.capacity_wh,c.loss,c.auto_calibrate === true]);
    const state = {key, persistent:c.remember_errors !== false, checks:[]};
    let saved;
    if (state.persistent) {
      try { saved = JSON.parse(localStorage.getItem(key)); }
      catch (err) { if (!(err instanceof SyntaxError)) state.persistent = false; }
    }
    for (const minutes of horizons) {
      const values = saved?.[minutes];
      const errors = Array.isArray(values) ?
        values.slice(-96).filter(n => Number.isFinite(n) && n >= 0 && n <= 100) : [];
      state.checks.push({minutes,errors});
    }
    return state;
  }
  function saveScores(state, clear = false) {
    if (!state.persistent) return;
    try {
      if (clear) localStorage.removeItem(state.key);
      else localStorage.setItem(state.key,JSON.stringify(Object.fromEntries(
        state.checks.map(({minutes,errors}) => [minutes,errors]))));
    } catch { state.persistent = false; }
  }

  // Score fixed predictions independently. Never resume a check across a data gap.
  function assess(card, soc, reserve, rate, eligible) {
    const now = card.received;
    if (!Number.isFinite(now) || Date.now() - now > 90000) eligible = false;
    const state = card.score;
    let completed = false;
    for (const item of state.checks) {
      const {minutes,errors,sample} = item;
      if (!eligible || (sample && (now < sample.last || now - sample.last > 90000 ||
          reserve !== sample.reserve || soc > sample.soc))) {
        item.sample = null;
      } else if (sample) {
        sample.last = now;
        sample.soc = soc;
        if (now >= sample.due) {
          if (now - sample.due <= 60000) {
            state.last = {minutes,actual:soc,predicted:sample.predicted};
            errors.push(Math.abs(sample.predicted - soc));
            if (errors.length > 96) errors.shift();
            completed = true;
          }
          item.sample = null;
        }
      }
      const predicted = soc - rate * minutes / 60;
      if (eligible && !item.sample && !card.pending && !card.calibrating && predicted >= reserve)
        item.sample = {last:now,due:now + minutes * 60000,predicted,reserve,soc};
    }
    if (completed) saveScores(state);
    if (!state.checks.some(item => item.errors.length || item.sample)) return null;
    const panel = group("score",node("small","Forecast checks against the real charge"));
    if (state.last) {
      const {minutes,actual,predicted} = state.last;
      panel.append(node("small","Last " + horizonLabel(minutes) + " forecast " +
        predicted.toFixed(1) + "% · actual " + actual + "%"));
    }
    const hasErrors = state.checks.some(item => item.errors.length);
    if (hasErrors) panel.append(node("b","Usually off by"));
    for (const {minutes,errors,sample} of state.checks) {
      const count = errors.length;
      if (!count && !sample) continue;
      const mean = count ? errors.reduce((a,b) => a+b,0) / count : null;
      panel.append(group("line",node("small",horizonLabel(minutes)),node("small",count ?
        mean.toFixed(1) + "% · " + count + (count === 1 ? " check" : " checks") :
        sample.predicted.toFixed(1) + "% expected")));
    }
    if (hasErrors) {
      const clear = button("Clear history",() => {
        saveScores(state,true);
        for (const item of state.checks) item.errors = [];
        state.last = null;
        card.render();
      });
      panel.append(group("line",node("small",state.persistent ? "This browser" : "This session"),clear));
    }
    return panel;
  }

  // The same element stays in use, so live updates do not close it.
  function moreDetails(card, content) {
    if (!card.more) {
      card.more = node("details",null,"more");
      card.more.append(node("summary","Details"));
    }
    card.more.replaceChildren(card.more.firstChild,...content);
    return card.more;
  }

  function display(card, body, head) {
    const h = card.ha, c = {...defaults, ...card.config};
    if (c.window_entity) {
      const chosen = windowOptions(h,c.window_entity).find(({option}) => option === h.states[c.window_entity].state);
      if (chosen) c.minutes = chosen.minutes;
    }
    const minutes = Number(c.minutes ?? 15);
    if (card.minutes !== minutes) {
      // The average and the forecast checks belong to one window.
      clearTimeout(card.timer);
      card.pending = card.history = card.score = null;
      card.minutes = minutes;
    }
    const soc = reading(h,c.soc), reserve = reading(h,c.reserve);
    const power = reading(h,c.power), live = reading(h,c.load), grid = h.states[c.grid].state;
    check(["on","off"].includes(grid), "Grid reading unavailable.");
    check([soc,reserve].every(v => v !== null && v >= 0 && v <= 100), "Check battery and reserve readings.");
    check(live !== null && live >= 0, "House load unavailable.");
    card.score ??= loadScores(card,c);
    if (c.auto_calibrate === true) {
      if (!card.calibration && !card.calibrating) void calibrate(card,c);
      const learned = card.calibration;
      if (learned?.discharge?.value) c.capacity_wh = learned.discharge.value * 100;
      if (learned?.charge?.value) {
        // Measured input energy already includes charging losses.
        c.wh_per_percent = learned.charge.value;
        c.correction = 1;
      }
    }
    if (minutes && !card.pending && !card.history) updateHistory(card, minutes);
    const avg = card.history?.watts;
    const watts = avg ?? live;
    const rate = rateAt(watts,c);
    const runtime = Math.max(soc - reserve,0) / rate;
    const full = soc === 100 ? 0 : power === null || power >= -50 ? null : soc < c.knee ?
      c.correction * (c.knee - soc) * c.wh_per_percent * 60 / -power + c.tail_min :
      c.tail_min * (100 - soc) / (100 - c.knee);
    head.append(gridChip(grid));
    body.append(group("line",node("strong",soc + "%"),node("small","Reserve " + reserve + "%")),bar(soc));
    const backup = group("panel",node("small",grid === "on" ? "Backup if power fails" : "Remaining backup"),
      node("strong",watts > 0 ? duration(runtime * 60) : "Waiting for load"));
    if (watts > 0 && runtime * 60 >= 1)
      backup.append(node("small",(grid === "on" ? "Would last until " : "Estimated cutoff ") +
        new Intl.DateTimeFormat("en-US",{timeZone:h.config?.time_zone,weekday:"short",month:"short",day:"numeric",
          hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(Date.now() + runtime * 3600000)));
    backup.append(node("small",Math.round(watts) + " W · " + (avg != null ? minutes + " min average" :
      minutes ? "live load (no average yet)" : "live load")));
    if (c.window_entity) backup.append(windowButtons(card,minutes));
    body.append(backup);
    if (c.outage_schedule)
      body.append(schedulePanel(h,c,{soc,reserve,watts,runtime},grid === "on"));
    // "Not charging" says nothing new while the grid is off.
    if (grid === "on" || (full !== null && soc < 100) || power === null)
      body.append(group("line",node("small","Time to full"),node("b",full === null ?
        (power === null ? "Unavailable" : "Not charging") : soc === 100 ? "Full" :
        full > 0 ? duration(full) : "No taper time set")));
    const details = watts > 0 && runtime * 60 >= 1 ?
      [scenarios(watts,soc-reserve,c),projection(soc,reserve,runtime)] : [];
    const score = assess(card,soc,reserve,rate,grid === "off" && power > 0 && watts > 0 &&
      h.connected !== false);
    if (score) details.push(score);
    if (c.auto_calibrate === true)
      details.push(group("line",node("small",calibrationLabel(card.calibration))));
    if (details.length) body.append(moreDetails(card,details));
  }

  if (!customElements.get(type)) {
    customElements.define(type + "-editor", Editor);
    customElements.define(type, Card);
    window.customCards = window.customCards || [];
    customElements.define(outageType + "-editor", OutageEditor);
    customElements.define(outageType, OutageCard);
    window.customCards.push({type, name:title, description:"Estimate battery runtime and time to full from your inverter.", preview:true,
      documentationURL:"https://github.com/artemiuss/" + type},
    {type:outageType, name:outageTitle, description:"Review seven days of grid outages. Works without an inverter.", preview:true,
      documentationURL:"https://github.com/artemiuss/" + type + "#grid-outages-card"});
  }
})();
