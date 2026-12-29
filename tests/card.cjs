const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const manifest = require("../hacs.json");
const type = "ha-battery-forecast";
assert.equal(manifest.filename, type + ".js");
assert.equal(manifest.content_in_root,true);

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({offline:true,viewport:{width:420,height:900}});
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on("pageerror",err => errors.push(err.message));
    await page.route("https://test.invalid/",route => route.fulfill({contentType:"text/html",body:"<!doctype html>"}));
    await page.goto("https://test.invalid/");
    await page.setContent('<body style="margin:14px;background:#eff4f7"></body>');
    await page.coverage.startJSCoverage({reportAnonymousScripts:true});
    await page.addScriptTag({path:path.resolve(__dirname, "..", manifest.filename)});
    await page.evaluate(type => {
      const Card = customElements.get(type);
      const states = {};
      const add = (id,value,unit,extra={}) => {
        states[id] = {state:String(value),attributes:{unit_of_measurement:unit,...extra}};
      };
      add("binary_sensor.inverter_grid","on");
      add("sensor.inverter_battery",76,"%");
      add("number.inverter_battery_shutdown_soc",10,"%");
      add("sensor.inverter_load_power",750,"W");
      add("sensor.inverter_battery_power",-3800,"W");
      window.ha = {states, callApi:async (_,url) => {
        if (!url.includes("filter_entity_id=sensor.inverter_load_power&")) throw Error("wrong sensor");
        return [[{state:"720",last_changed:new Date(Date.now()-3600000).toISOString()}]];
      }};
      window.config = {type:"custom:" + type,...Card.getStubConfig(ha)};
      window.card = new Card();
      card.setConfig(config);
      card.hass = ha;
      document.body.append(card);
      window.editor = Card.getConfigElement();
      editor.setConfig(config);
      editor.hass = ha;
      editor.addEventListener("config-changed",e => { window.result = e.detail.config; });
    },type);
    const text = () => page.evaluate(() => card.shadowRoot.querySelector("ha-card").innerText);
    assert.equal(await page.evaluate(() => window.customCards[0].type),type);
    const profiles = await page.evaluate(() => {
      const states = {}, entities = {};
      const add = (id, unit) => {
        entities[id] = {device_id:"hybrid"};
        states[id] = {state:"1",attributes:{unit_of_measurement:unit}};
      };
      add("binary_sensor.hybrid_grid_online");
      add("sensor.hybrid_state_of_charge","%");
      add("input_number.hybrid_min_soc","%");
      add("sensor.hybrid_home_active_power","W");
      add("sensor.hybrid_battery_power","W");
      const discover = () => card.constructor.getStubConfig({states,entities});
      const hybrid = discover();
      entities["sensor.hybrid_battery_power"].device_id = "other";
      const mixed = discover();
      states["sensor.hybrid_home_active_power"].attributes.unit_of_measurement = "kW";
      return [hybrid, mixed, discover()];
    });
    assert.deepEqual(profiles[0],{grid:"binary_sensor.hybrid_grid_online",soc:"sensor.hybrid_state_of_charge",
      reserve:"input_number.hybrid_min_soc",load:"sensor.hybrid_home_active_power",power:"sensor.hybrid_battery_power"});
    assert.equal(profiles[1].soc,"");
    assert.equal(profiles[1].power,"");
    assert.equal(profiles[2].load,"");
    // Model the names, units and sign conventions of two HA integrations.
    const models = await page.evaluate(() => {
      const fixture = (soc,power,load,extra) => {
        const states = {};
        for (const [name,value,unit] of [[soc,76,"%"],[power,-3800,"W"],[load,720,"W"],[extra,-720,"W"]]) {
          states["sensor." + name] = {state:String(value),attributes:{unit_of_measurement:unit}};
        }
        const cfg = card.constructor.getStubConfig({states});
        return [cfg.soc,cfg.power,cfg.load,cfg.grid,cfg.reserve];
      };
      return [fixture("goodwe_battery_state_of_charge","goodwe_battery_power",
        "goodwe_house_consumption","goodwe_active_power"),
        fixture("byd_state_of_charge","solarnet_power_battery",
        "solarnet_power_load_consumed","solarnet_power_load")];
    });
    assert.deepEqual(models,[
      ["sensor.goodwe_battery_state_of_charge","sensor.goodwe_battery_power","sensor.goodwe_house_consumption","",""],
      ["sensor.byd_state_of_charge","sensor.solarnet_power_battery","sensor.solarnet_power_load_consumed","",""]
    ]);
    await page.waitForTimeout(100);
    assert.match(await text(),/12 h 20 min/);
    assert.match(await text(),/1 h 01 min/);
    assert.match(await text(),/15 min average/);
    const scenarios = page.locator(".scenarios");
    assert.match(await scenarios.innerText(),/\+20% load · 864 W\s+10 h 17 min/);
    assert.match(await scenarios.innerText(),/−20% load · 576 W\s+15 h 25 min/);
    // Render the shipped component at a narrow viewport in both color schemes.
    const host = page.locator(type);
    for (const mode of ["light","dark"]) {
      await page.setViewportSize({width:360,height:800});
      await page.emulateMedia({colorScheme:mode});
      await page.evaluate(dark => {
        document.body.style.cssText = dark ?
          "margin:12px;background:#0b1720;--primary-text-color:#eef7fa;--secondary-text-color:#acc6d5;--card-background-color:#142835;--secondary-background-color:#1e3b4b;--divider-color:#345263;--primary-color:#5ed5be" :
          "margin:12px;background:#eff4f7";
      },mode === "dark");
      assert(await host.evaluate(el => el.shadowRoot.querySelector("ha-card").scrollWidth <= el.clientWidth));
      if (process.env.GALLERY) {
        await host.screenshot({path:path.join(process.env.GALLERY, type + "-" + mode + ".png")});
      }
    }
    assert.match(await host.locator(".projection").getAttribute("aria-label"),/76% now, 43% after 6 h 10 min, reserve 10% after 12 h 20 min/);
    await page.evaluate(() => {
      const realNow = Date.now;
      let now = realNow();
      Date.now = () => now;
      window.advance = (minutes, values = {}) => {
        now += minutes * 60000;
        for (const [key,value] of Object.entries(values)) ha.states[config[key]].state = String(value);
        card.hass = ha;
      };
      window.restoreClock = () => { Date.now = realNow; };
      card.setConfig({...config, minutes:0, capacity_wh:10000, loss:1});
      advance(0,{soc:80, grid:"off", load:800, power:800});
      for (let i=1;i<=15;i++) advance(1,{load:1200,soc:80-Math.floor(i/5)});
    });
    assert.match(await text(),/forecast 78.0% · actual 77%/);
    assert.match(await text(),/Mean absolute error\s+15 min\s+1.0 pp · 1 check/);
    await page.evaluate(() => {
      for (let i=1;i<=15;i++) advance(1,{soc:77-Math.floor(i/5)});
    });
    assert.match(await text(),/Mean absolute error\s+15 min\s+0.5 pp · 2 checks/);
    await page.evaluate(() => {
      // Fifteen minutes pass without new HA data. Local rerenders cannot fill the gap.
      advance(15);
      ha.connected = false;
      advance(1);
      ha.connected = true;
      advance(1,{power:-100});
      for (let i=0;i<14;i++) advance(1,{power:100});
      advance(1,{grid:"on"});
      advance(1,{grid:"off"});
      advance(1,{soc:"unavailable"});
      for (let i=0;i<14;i++) advance(1,{soc:70});
    });
    assert.match(await text(),/0.5 pp · 2 checks/);
    await page.evaluate(() => advance(1,{soc:10}));
    assert.equal(await host.locator(".projection").count(),0);
    await page.evaluate(() => advance(1,{soc:76,load:0}));
    assert.equal(await host.locator(".projection").count(),0);
    assert.equal(await scenarios.count(),0);
    // Sample error histories stay separate for each load window and user.
    await page.evaluate(() => {
      window.longConfig = {...config,minutes:0,capacity_wh:10000,loss:1};
      advance(0,{grid:"on",soc:80,power:400,load:400});
      card.setConfig(longConfig);
    });
    assert.match(await text(),/0.5 pp · 2 checks/);
    await host.getByRole("button",{name:"Clear history"}).click();
    assert.doesNotMatch(await text(),/Mean absolute/);
    await page.evaluate(() => {
      advance(0,{grid:"off"});
      for(let i=1;i<=360;i++) advance(1,{load:500,soc:80-Math.floor(i/12)});
    });
    const score = host.locator(".score");
    assert.match(await score.innerText(),/Last 6 h forecast 56.0% · actual 50%/);
    for (const [h,value] of [["15 min","24 checks"],["1 h","0.2 pp · 6 checks"],
      ["3 h","1.5 pp · 2 checks"],["6 h","6.0 pp · 1 check"]]) {
      assert.match(await score.locator(".line").filter({hasText:h}).innerText(),new RegExp(value));
    }
    if (process.env.SCORE_PNG) await host.screenshot({path:process.env.SCORE_PNG});
    await page.evaluate(() => {
      advance(0,{grid:"on"});
      card.remove();
      document.body.prepend(card);
    });
    assert.match(await score.innerText(),/6.0 pp · 1 check/);
    assert.doesNotMatch(await score.innerText(),/actual|Checking/);
    await page.evaluate(() => card.setConfig({...longConfig,minutes:5}));
    assert.doesNotMatch(await text(),/Mean absolute/);
    await page.evaluate(() => card.setConfig({...longConfig,remember_errors:false}));
    assert.doesNotMatch(await text(),/Mean absolute/);
    await page.evaluate(() => {
      const key = card.score.key;
      localStorage.setItem(key,"malformed");
      card.setConfig(longConfig);
      advance(0,{grid:"off"});
      for (let i=1;i<=59;i++) advance(1);
      advance(1,{reserve:11});
      advance(1,{reserve:10});
    });
    assert.doesNotMatch(await text(),/1 h\s+[0-9.]+ pp/);
    await page.evaluate(() => {
      advance(1,{grid:"on"});
      localStorage.setItem(card.score.key,JSON.stringify({15:Array(99).fill(1),60:[-1,null,101,"2"],180:{}}));
      card.setConfig(longConfig);
    });
    assert.match(await text(),/1.0 pp · 96 checks/);
    assert.doesNotMatch(await score.innerText(),/1 h/);
    await page.evaluate(() => {
      localStorage.clear();
      Object.defineProperty(window,"localStorage",{configurable:true,get(){ throw new DOMException("blocked","SecurityError"); }});
      card.setConfig(longConfig);
      advance(0,{grid:"off"});
      for(let i=1;i<=15;i++) advance(1);
    });
    assert.match(await text(),/This session/);
    await page.evaluate(() => {
      delete window.localStorage;
      advance(0,{soc:76});
    });
    await page.evaluate(() => {
      advance(0,{load:750,power:-3800,grid:"on"});
      restoreClock();
      card.setConfig(config);
    });
    assert.doesNotMatch(await text(),/Mean absolute error/);
    await page.waitForTimeout(100);
    if (process.env.CARD_PNG) await page.locator(type).screenshot({path:process.env.CARD_PNG});
    await page.evaluate(() => {
      ha.states["sensor.inverter_battery"].state = "unavailable";
      card.hass = ha;
    });
    assert.match(await text(),/Check battery/);
    await page.evaluate(() => {
      ha.states["sensor.inverter_battery"].state = "76";
      ha.callApi = async () => { throw Error("Recorder offline"); };
      card.setConfig(config);
    });
    assert.match(await text(),/live load/);
    await page.evaluate(() => {
      window.learn = (cycles, options={}) => {
        const soc = [], power = [];
        let start = Date.now() - 86400000;
        for (let cycle = 0; cycle < cycles; cycle++) {
          for (const sign of [1,-1]) {
            const w = sign > 0 ? 1800 : -1920;
            for (let i = 0; i <= 10; i++) {
              const mean = w * (cycle === 3 ? 4 : 1);
              soc.push({start,mean:sign > 0 ? 70-i : 60+i});
              power.push({start,mean,min:mean,max:mean});
              start += options.gap && i === 4 ? 600000 : 300000;
            }
          }
        }
        ha.callWS = async msg => {
          if (msg.period !== "5minute" || msg.statistic_ids.length !== 2) throw Error("invalid request");
          return {[config.soc]:soc,[config.power]:power};
        };
        card.setConfig({...config,auto_calibrate:true,minutes:"0"});
      };
      learn(4);
    });
    assert.match(await text(),/15.00 kWh · 160 Wh/);
    assert.match(await text(),/3 discharge .* 3 charge/);
    assert.match(await text(),/12 h 20 min/);
    assert.match(await text(),/0 h 56 min/);
    if (process.env.CALIBRATION_PNG) await page.locator(type).screenshot({path:process.env.CALIBRATION_PNG});
    await page.evaluate(() => {
      card.setConfig({...config,load:config.power});
    });
    assert.match(await text(),/separate entity/);
    await page.evaluate(() => card.setConfig({...config,minutes:"20"}));
    assert.match(await text(),/averaging window/);
    await page.evaluate(() => card.setConfig({...config,capacity_wh:-10}));
    assert.match(await text(),/Capacity/);
    await page.evaluate(() => learn(2));
    assert.match(await text(),/manual capacity · manual charge/);
    assert.match(await text(),/1 h 01 min/);
    await page.evaluate(() => learn(3,{gap:true}));
    assert.match(await text(),/0 discharge .* 0 charge/);
    await page.evaluate(() => {
      ha.callWS = async () => { throw Error("Recorder unavailable"); };
      card.setConfig({...config,auto_calibrate:true});
    });
    assert.match(await text(),/History unavailable/);
    // A week of Recorder changes is requested only on expansion. Display in
    // the HA time zone even when the browser runs in a different one.
    const outages = host.locator(".outages");
    const toggle = outages.locator("summary").first();
    const records = outages.locator(".records");
    await page.evaluate(() => {
      card.setConfig({...config,minutes:0});
      window.originalApi = ha.callApi;
      window.originalClock = Date.now;
      const end = Date.parse("2026-12-29T19:00:00Z");
      Date.now = () => end;
      ha.config = {time_zone:"America/New_York"};
      ha.connection = {};
      window.queries = [];
      window.fixture = (grid,charge=[]) => {
        const events = (id,pairs) => pairs.map(([minutes,state]) => ({
          entity_id:id,state:String(state),last_changed:new Date(end + minutes*60000).toISOString()
        }));
        // Deliberately return SOC before grid.
        window.data = [events(config.soc,charge),events(config.grid,grid)];
      };
      fixture([[-10080,"on"],[-3220,"off"],[-3040,"on"],[-1515,"off"],[-1470,"on"],
        [-150,"off"],[-150,"off"],[-60,"on"]],
        [[-11000,95],[-3041,80],[-1530,88],[-1470,85],[-190,82],[-70,74],[-10,76]]);
      ha.callApi = async (method,url) => {
        queries.push([method,url]);
        return data;
      };
      card.hass = ha;
    });
    assert.equal(await page.evaluate(() => queries.length),0);
    await toggle.click();
    await records.getByText("Longest observed").waitFor();
    assert.deepEqual(await page.evaluate(() => queries),[["GET",
      "history/period/2026-12-22T19:00:00.000Z?filter_entity_id=binary_sensor.inverter_grid%2Csensor.inverter_battery&no_attributes&end_time=2026-12-29T19:00:00.000Z"]]);
    assert.match(await records.innerText(),/Dec 29, 14:00 · America\/New_York/);
    assert.match(await records.innerText(),/Grid off · 3 periods\s+5 h 15 min\s+Longest observed\s+3 h 00 min/);
    assert.match(await records.innerText(),/Net charge change\s+-26 pp/);
    assert.match(await records.locator(".period").first().innerText(),/Dec 29, 11:30 – 13:00\s+1 h 30 min\s+Charge 82% → 74% \(-8 pp\)/);
    await page.evaluate(() => { card.hass = {...ha}; });
    assert(await records.isVisible());
    assert(await host.evaluate(el => el.shadowRoot.querySelector("ha-card").scrollWidth <= el.clientWidth));
    if (process.env.OUTAGES_PNG) await host.screenshot({path:process.env.OUTAGES_PNG});
    // A second instance with a different load window shares the weekly snapshot.
    await page.evaluate(() => {
      window.other = new card.constructor();
      other.setConfig({...config,minutes:5});
      other.hass = {...ha,callApi:(method,url) => {
        if (url.includes(config.load)) return [];
        return ha.callApi(method,url);
      }};
      document.body.append(other);
      other.shadowRoot.querySelector(".outages").open = true;
    });
    await host.last().getByText("Longest observed").waitFor();
    await page.evaluate(() => {
      other.remove();
      ha.states[config.grid].state = "unavailable";
      card.hass = ha;
    });
    assert.match(await text(),/Grid reading unavailable/);
    assert(await records.isVisible());
    await page.evaluate(() => {
      ha.states[config.grid].state = "on";
      card.setConfig({...config,minutes:"0"});
    });
    await toggle.click();
    await records.getByText("Longest observed").waitFor();
    assert.equal(await page.evaluate(() => queries.length),1);

    // Truncated history, signal loss, a gap in SOC and an ongoing outage.
    await toggle.click();
    await page.evaluate(() => {
      Date.now = () => Date.parse("2026-12-29T19:15:00Z");
      ha.states[config.grid].state = "off";
      fixture([[-12000,"off"],[-10035,"on"],[-500,"off"],[-440,"unknown"],
        [-410,"off"],[-380,"on"],[-45,"off"],[30,"on"]],
        [[-11000,78],[-10036,76],[-500,80],[-480,"unavailable"],[-450,75],
          [-395,77],[-45,84],[-2,76]]);
    });
    await toggle.click();
    await records.getByText(/Partial grid history/).waitFor();
    assert.equal(await page.evaluate(() => queries.length),2);
    assert.match(await records.innerText(),/Grid off · 4 periods\s+3 h 00 min/);
    assert.match(await records.innerText(),/Net charge change \(3\/4\)\s+-8 pp/);
    const periods = await records.locator(".period").allInnerTexts();
    assert.match(periods[0],/ongoing\s+1 h 00 min/);
    assert.match(periods[1],/Start unknown\s+Charge 75% → 77% \(\+2 pp\)/);
    assert.match(periods[2],/End unknown\s+Charge change unknown/);
    assert.match(periods[3],/0 h 30 min\s+Start unknown/);

    const newSession = async (grid,charge,live="on") => {
      await page.evaluate(([g,s,state]) => {
        ha.states[config.grid].state = state;
        ha.connection = {};
        fixture(g,s);
        card.hass = ha;
      },[grid,charge,live]);
      await toggle.click();
      await records.locator(":scope > *").first().waitFor();
      return records.innerText();
    };
    assert.match(await newSession([[-11000,"on"]]),/No timed outages in recorded grid history/);
    assert.match(await newSession([[-11000,"on"],[-10,"off"]]),/Partial grid history[\s\S]*No timed outages/);
    assert.match(await newSession([[-10,"off"]],[],"off"),/Partial grid history[\s\S]*Start unknown\s+Charge change unknown/);
    assert.match(await newSession([[-11000,"on"],[-3,"off"],[-2.5,"on"]],[[-1,80]]),
      /<1 min\s+Charge change unknown/);
    const six = Array.from({length:6},(_,i) => [[-100+i*10,"off"],[-95+i*10,"on"]]).flat();
    await newSession([[-11000,"on"],...six]);
    assert.equal(await records.locator(".period:visible").count(),5);
    await records.getByText("1 older period").click();
    assert.equal(await records.locator(".period:visible").count(),6);
    assert.match(await newSession([[-11000,"unavailable"]]),/Grid history unavailable/);
    assert.match(await newSession([],[[0,50]]),/Grid history unavailable/);
    await page.evaluate(() => {
      ha.callApi = () => new Promise(resolve => { window.oldRequest = resolve; });
      ha.connection = {};
      card.hass = ha;
    });
    await toggle.click();
    await records.getByText(/Loading grid/).waitFor();
    await page.evaluate(() => { ha.callApi = originalApi; });
    assert.match(await newSession([]),/Grid history unavailable/);
    await page.evaluate(() => {
      fixture([[-11000,"on"]]);
      oldRequest(data);
    });
    assert.match(await records.innerText(),/Grid history unavailable/);
    assert.match(await text(),/live load/);
    await page.evaluate(() => { Date.now = originalClock; });

    await page.evaluate(() => {
      ha.callWS = () => new Promise(resolve => { window.complete = resolve; });
      card.setConfig({...config,auto_calibrate:true});
    });
    await page.evaluate(() => {
      card.setConfig(config);
      complete({});
      document.body.append(editor);
    });
    assert.doesNotMatch(await text(),/discharge|manual capacity/);
    const apply = page.getByRole("button",{name:"Apply settings"});
    assert(await apply.isEnabled());
    await page.getByRole("checkbox",{name:/Learn capacity/}).check();
    await page.getByRole("checkbox",{name:/Keep completed/}).uncheck();
    await apply.click();
    assert.equal(await page.evaluate(() => result.remember_errors),false);
    assert.equal(await page.evaluate(() => result.auto_calibrate),true);
    assert.equal(await page.evaluate(() => result.type),"custom:" + type);
    await page.locator("select").first().selectOption("");
    assert(await apply.isDisabled());
    await page.getByRole("button",{name:"Detect sensors"}).click();
    assert(await apply.isEnabled());
    await page.locator(type + "-editor summary").click();
    await page.getByLabel("Taper begins (%)").fill("100");
    assert(await apply.isDisabled());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    const scripts = await page.coverage.stopJSCoverage();
    const source = require("node:fs").readFileSync(path.resolve(__dirname, "..", manifest.filename), "utf8");
    const entry = scripts.find(s => s.source?.startsWith(source));
    assert(entry, "Missing coverage for the shipped module");
    const functions = entry.functions.filter(f => f.ranges[0].startOffset !== 0);
    const covered = functions.filter(f => f.ranges[0].count > 0).length;
    const summary = "Chromium function coverage for " + type + " " + covered + "/" +
      functions.length + " (" + (100*covered/functions.length).toFixed(1) + "%)";
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY)
      require("node:fs").appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
    assert(functions.length > 20 && covered > 0, "Coverage did not capture the card functions");
    assert.deepEqual(errors,[]);
    console.log("PASS dashboard card, grid history, discovery, editor validation and unavailable readings");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
