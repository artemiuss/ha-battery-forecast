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
    assert.match(await text(),/12 h 20 min\s+Would last until \w{3}, \w{3} \d+, \d\d:\d\d\s+720 W · 15 min average/);
    // A helper chooses the window. Buttons write to it and other settings stay.
    await page.evaluate(() => {
      window.base = {states:ha.states,callApi:ha.callApi};
      window.services = [];
      const select = state => ({state,attributes:{options:["5 min","15 min","60 min","Never"]}});
      ha.states = {...ha.states,"input_select.window":select("15 min"),
        "input_select.scene":{state:"Day",attributes:{options:["Day","5 nights"]}}};
      ha.config = {time_zone:"Europe/Kyiv"};
      window.loads = [];
      ha.callApi = async (_,url) => { loads.push(url); return [[{state:"720",last_changed:new Date(Date.now()-7200000).toISOString()}]]; };
      ha.callService = async (...call) => {
        services.push(call);
        ha.states = {...ha.states,"input_select.window":select(call[2].option)};
        card.hass = ha;
      };
      card.hass = ha;
      card.setConfig({...config,minutes:"30",window_entity:"input_select.window"});
    });
    const pressed = page.locator(type).locator('.windows [aria-pressed="true"]');
    assert.deepEqual(await page.locator(type).locator(".windows button").allInnerTexts(),["5","15","60"]);
    assert.equal(await pressed.innerText(),"15");
    await page.locator(type).getByRole("button",{name:"60 min"}).click();
    await page.locator(type).getByText("720 W · 60 min average").waitFor();
    assert.equal(await pressed.innerText(),"60");
    assert.deepEqual(await page.evaluate(() => services),
      [["input_select","select_option",{option:"60 min"},{entity_id:"input_select.window"}]]);
    assert.equal(await page.evaluate(() => loads.length),2);
    assert.equal(await page.evaluate(() => card.shadowRoot.activeElement?.dataset.window),"60");
    assert(await page.locator(type).evaluate(el => el.shadowRoot.querySelector("ha-card").scrollWidth <= el.clientWidth));
    // Without a usable choice the card keeps its own window.
    await page.evaluate(() => {
      ha.states = {...ha.states,"input_select.window":{...ha.states["input_select.window"],state:"unavailable"}};
      card.hass = ha;
    });
    await page.locator(type).getByText("720 W · 30 min average").waitFor();
    await page.evaluate(() => card.setConfig({...config,window_entity:"input_select.scene"}));
    assert.match(await text(),/Select an averaging window helper/);
    await page.evaluate(() => {
      Object.assign(ha,base);
      delete ha.config;
      delete ha.callService;
      card.hass = ha;
      card.setConfig(config);
    });
    await page.locator(type).getByText("15 min average").waitFor();
    assert.match(await text(),/1 h 01 min/);
    assert.match(await text(),/15 min average/);
    const scenarios = page.locator(".scenarios");
    // Secondary readings stay folded until asked for. Live updates keep them open.
    assert.doesNotMatch(await text(),/20% load|Projected charge/);
    assert(!(await scenarios.isVisible()));
    await page.locator(type).getByText("Details",{exact:true}).click();
    await page.evaluate(() => { card.hass = {...ha}; });
    assert(await scenarios.isVisible());
    assert.equal(await page.evaluate(() => card.shadowRoot.activeElement?.textContent),"Details");
    // During an outage only a charging battery has a time to full.
    for (const [grid,soc,power,visible] of [["on",100,0,true],["off",100,500,false],["off",76,500,false],["off",76,-1000,true]]) {
      await page.evaluate(([grid,soc,power]) => {
        const states = {...ha.states};
        for (const [key,value] of Object.entries({grid,soc,power}))
          states[config[key]] = {...states[config[key]],state:String(value)};
        card.hass = {...ha,states};
      },[grid,soc,power]);
      assert.equal((await text()).includes("Time to full"),visible,grid + soc + power);
    }
    // Only a measured 100% is full, even without a taper time.
    for (const [grid,soc,power,tail_min,label] of [["on",93,-500,0,"No taper time set"],["on",99,-500,0,"No taper time set"],
      ["off",93,-500,0,"No taper time set"],["on",100,-500,0,"Full"],["on",100,0,0,"Full"],["on",93,0,0,"Not charging"],
      ["on",92,-500,0,"0 h 22 min"],["on",93,-500,13,"0 h 13 min"]]) {
      await page.evaluate(([grid,soc,power,tail_min]) => {
        const states = {...ha.states};
        for (const [key,value] of Object.entries({grid,soc,power}))
          states[config[key]] = {...states[config[key]],state:String(value)};
        card.setConfig({...config,minutes:0,tail_min,knee:93});
        card.hass = {...ha,states};
      },[grid,soc,power,tail_min]);
      assert.equal((/Time to full\s+(.+)/.exec(await text()) ?? [])[1],label,[grid,soc,power,tail_min].join());
    }
    await page.evaluate(() => { card.setConfig(config); card.hass = ha; });
    await page.locator(type).getByText("15 min average").waitFor();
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
    // A finger needs about 40 px, whatever the visible size.
    const small = await host.evaluate(el => [...el.shadowRoot.querySelectorAll("button,summary")].filter(item => item.checkVisibility() && !item.closest(".day"))
      .map(item => [item.textContent,item.getBoundingClientRect().height - 2 * parseFloat(getComputedStyle(item,"::after").top)]).filter(([,height]) => height < 40));
    assert.deepEqual(small,[]);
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
    assert.match(await text(),/Usually off by\s+15 min\s+1.0% · 1 check/);
    await page.evaluate(() => {
      for (let i=1;i<=15;i++) advance(1,{soc:77-Math.floor(i/5)});
    });
    assert.match(await text(),/Usually off by\s+15 min\s+0.5% · 2 checks/);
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
    assert.match(await text(),/0.5% · 2 checks/);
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
    assert.match(await text(),/0.5% · 2 checks/);
    await host.getByRole("button",{name:"Clear history"}).click();
    assert.doesNotMatch(await text(),/Usually off/);
    await page.evaluate(() => {
      advance(0,{grid:"off"});
      for(let i=1;i<=360;i++) advance(1,{load:500,soc:80-Math.floor(i/12)});
    });
    const score = host.locator(".score");
    assert.match(await score.innerText(),/Last 6 h forecast 56.0% · actual 50%/);
    for (const [h,value] of [["15 min","24 checks"],["1 h","0.2% · 6 checks"],
      ["3 h","1.5% · 2 checks"],["6 h","6.0% · 1 check"]]) {
      assert.match(await score.locator(".line").filter({hasText:h}).innerText(),new RegExp(value));
    }
    if (process.env.SCORE_PNG) await host.screenshot({path:process.env.SCORE_PNG});
    await page.evaluate(() => {
      advance(0,{grid:"on"});
      card.remove();
      document.body.prepend(card);
    });
    assert.match(await score.innerText(),/6.0% · 1 check/);
    assert.doesNotMatch(await score.innerText(),/actual|expected/);
    await page.evaluate(() => card.setConfig({...longConfig,minutes:5}));
    assert.doesNotMatch(await text(),/Usually off/);
    await page.evaluate(() => card.setConfig({...longConfig,remember_errors:false}));
    assert.doesNotMatch(await text(),/Usually off/);
    await page.evaluate(() => {
      const key = card.score.key;
      localStorage.setItem(key,"malformed");
      card.setConfig(longConfig);
      advance(0,{grid:"off"});
      for (let i=1;i<=59;i++) advance(1);
      advance(1,{reserve:11});
      advance(1,{reserve:10});
    });
    assert.doesNotMatch(await text(),/1 h\s+[0-9.]+% ·/);
    await page.evaluate(() => {
      advance(1,{grid:"on"});
      localStorage.setItem(card.score.key,JSON.stringify({15:Array(99).fill(1),60:[-1,null,101,"2"],180:{}}));
      card.setConfig(longConfig);
    });
    assert.match(await text(),/1.0% · 96 checks/);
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
    assert.doesNotMatch(await text(),/Usually off by/);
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
      // Show every period here. The limit has its own cases below.
      config.min_outage_minutes = 0;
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
    await records.getByText("Longest in 7 days").waitFor();
    assert.deepEqual(await page.evaluate(() => queries),[["GET",
      "history/period/2026-12-22T19:00:00.000Z?filter_entity_id=binary_sensor.inverter_grid%2Csensor.inverter_battery&no_attributes&end_time=2026-12-29T19:00:00.000Z"]]);
    assert.match(await records.innerText(),/Dec 29, 14:00 · America\/New_York/);
    assert.match(await records.innerText(),/Grid off · 3 periods\s+5 h 15 min\s[\s\S]*\sLongest in 7 days · Dec 27\s+3 h 00 min/);
    const listed = async place => {
      const list = place.locator("details");
      if (!await list.evaluate(el => el.open)) await list.locator("summary").click();
      return place.innerText();
    };
    await listed(records);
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
    await host.last().getByText("Longest in 7 days").waitFor();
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
    await records.getByText("Longest in 7 days").waitFor();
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
    await listed(records);
    const periods = await records.locator(".period").allInnerTexts();
    assert.match(periods[0],/ongoing\s+1 h 00 min/);
    assert.match(periods[1],/Real start unknown, no grid reading before\s+Charge 75% → 77% \(\+2 pp\)/);
    assert.match(periods[2],/Real end unknown, grid reading lost\s+Charge change unknown/);
    assert.match(periods[3],/0 h 30 min\s+Real start unknown, no grid reading before/);

    const newSession = async (grid,charge,live="on") => {
      await page.evaluate(([g,s,state]) => {
        ha.states[config.grid].state = state;
        ha.connection = {};
        fixture(g,s);
        card.hass = ha;
      },[grid,charge,live]);
      await toggle.click();
      await records.locator(":scope > *").first().waitFor();
      return await records.locator("details").count() ? listed(records) : records.innerText();
    };
    assert.match(await newSession([[-11000,"on"]]),/No timed outages in recorded grid history/);
    assert.match(await newSession([[-11000,"on"],[-10,"off"]]),/Partial grid history[\s\S]*No timed outages/);
    assert.match(await newSession([[-10,"off"]],[],"off"),/Partial grid history[\s\S]*Real start unknown, no grid reading before\s+Charge change unknown/);
    assert.match(await newSession([[-11000,"on"],[-3,"off"],[-2.5,"on"]],[[-1,80]]),
      /<1 min\s+Charge change unknown/);
    const six = Array.from({length:6},(_,i) => [[-100+i*10,"off"],[-95+i*10,"on"]]).flat();
    await newSession([[-11000,"on"],...six]);
    assert.equal(await records.locator(".period:visible").count(),6);

    // Hide short periods from the list and the totals. Exactly 10 minutes stays.
    const limit = async value => {
      await page.evaluate(value => {
        const {min_outage_minutes,...rest} = config;
        card.setConfig({...rest,minutes:0,...(value === undefined ? {} : {min_outage_minutes:value})});
      },value);
    };
    const mixed = [[-11000,"on"],[-300,"off"],[-240,"on"],[-200,"off"],[-190,"on"],
      [-100,"off"],[-90.5,"on"],[-50,"off"],[-49,"on"]];
    const levels = [[-11000,90],[-250,80],[-195,79],[-95,70]];
    await limit();
    let shown = await newSession(mixed,levels);
    assert.match(shown,/Grid off · 2 periods\s+1 h 10 min\s[\s\S]*\sLongest in 7 days · Dec 29\s+1 h 00 min/);
    assert.match(shown,/2 periods shorter than 10 min not counted\s+Show/);
    assert.equal(await records.locator(".period").count(),2);
    await records.getByRole("button",{name:"Show"}).click();
    assert.match(await records.innerText(),/Grid off · 4 periods[\s\S]*Including 2 periods shorter than 10 min\s+Hide/);
    assert.equal(await records.locator(".period").count(),4);
    await records.getByRole("button",{name:"Hide"}).click();
    assert.equal(await records.innerText(),shown);
    // A shared snapshot must follow the limit of each card, without a new request.
    const before = await page.evaluate(() => queries.length);
    await limit(0);
    await toggle.click();
    await records.getByText("Longest in 7 days").waitFor();
    shown = await records.innerText();
    assert.match(shown,/Grid off · 4 periods/);
    assert.doesNotMatch(shown,/shorter/);
    assert.equal(await page.evaluate(() => queries.length),before);
    await limit(120);
    shown = await newSession(mixed,levels);
    assert.match(shown,/No outages of 120 min or longer\.\s+4 periods shorter than 120 min not counted/);
    assert.doesNotMatch(shown,/Infinity|NaN|Longest/);
    // An outage that has just begun is always listed. The clock is at minute 15.
    await limit();
    shown = await newSession([[-11000,"on"],[-50,"off"],[-49,"on"],[12,"off"]],[],"off");
    assert.match(shown,/Grid off · 1 period\s[\s\S]*1 period shorter than 10 min not counted[\s\S]*ongoing\s+0 h 03 min/);
    for (const value of [-1,1441,null,"ten"]) {
      await limit(value);
      assert.match(await text(),/Shortest outage to show must be between 0 and 1440 minutes/);
    }
    await page.evaluate(() => {
      delete config.min_outage_minutes;
      card.setConfig({...config,minutes:0});
    });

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

    // Experimental restoration estimate. Minutes are relative to the snapshot.
    const box = outages.locator(".restoration");
    const outage = async (grid,{live = "off",base = "2026-12-29T19:00:00Z",zone = "America/New_York",
      offset = 0,options = {estimate_restoration:true}} = {}) => {
      await page.evaluate(([grid,live,base,zone,offset,options]) => {
        window.clock = window.snapshotEnd = Date.parse(base);
        Date.now = () => clock;
        const iso = minutes => new Date(clock + (minutes + offset) * 60000).toISOString()
          .replace("Z","+" + String(offset / 60).padStart(2,"0") + ":00");
        const rows = grid.map(([minutes,state]) => ({entity_id:config.grid,state,last_changed:iso(minutes)}));
        const known = grid.filter(([minutes]) => minutes <= 0);
        const last = known[known.length-1];
        // Drain about five points per hour while the grid is off.
        const charge = known.map(([minutes,state],i) => [minutes,
          state === "on" && i ? 79 - Math.round((minutes - known[i-1][0]) / 12) : 79]);
        rows.push(...[...charge,[0,76]].map(([minutes,soc]) =>
          ({entity_id:config.soc,state:String(soc),last_changed:iso(minutes)})));
        Object.assign(ha.states[config.grid],{state:live,last_changed:iso(last[0])});
        ha.connected = true;
        ha.connection = {};
        ha.config = {time_zone:zone};
        window.queries = [];
        ha.callApi = async (method,url) => { queries.push(url); return [rows]; };
        card.setConfig({...config,minutes:0,...options});
        card.hass = ha;
      },[grid,live,base,zone,offset,options]);
      await toggle.click();
      await records.locator(":scope > *").first().waitFor();
      return box.innerText();
    };
    // Move the clock with a new live reading and without a new history request.
    const at = async (minutes,grid = {}) => {
      await page.evaluate(([minutes,grid]) => {
        clock = snapshotEnd + minutes * 60000;
        Object.assign(ha.states[config.grid],grid);
        card.hass = ha;
      },[minutes,grid]);
      return box.innerText();
    };
    const past = lengths => [[-11000,"on"],...lengths.flatMap((length,i) =>
      [[-9000 + i*800,"off"],[-9000 + i*800 + length,"on"]])];
    const usual = past([180,20,90,700,60,210,120,150]);
    const now = [-30,"off"];

    // Off by default and absent while the grid is on.
    assert.equal(await outage([...usual,now],{options:{}}),"");
    assert.equal(await outage(usual,{live:"on"}),"");
    assert.match(await records.innerText(),/8 periods/);

    // Seven of eight outages exceed 30 minutes. A row after the snapshot must
    // not reveal the outcome.
    const expected = await outage([...usual,now,[45,"on"]]);
    assert.match(expected,/^Experimental restoration estimate/);
    assert.match(expected,/lasted a further\s+about 1 h 00 min – 3 h 00 min\s+Half within another\s+about 2 h 00 min/);
    assert.match(expected,/Middle half of the 7 past outages that lasted longer than this one so far, out of 8 fully observed/);
    assert.match(expected,/not a schedule\. Power may return sooner or much later/);
    assert.doesNotMatch(expected,/\d:\d\d/);
    for (const width of [320,360]) {
      await page.setViewportSize({width,height:800});
      assert(await host.evaluate(el => {
        const fits = item => item.scrollWidth <= item.clientWidth;
        return fits(el.shadowRoot.querySelector("ha-card")) && fits(el.shadowRoot.querySelector(".restoration"));
      }));
    }
    await at(0,{state:"off"});
    await page.evaluate(() => {
      ha.states[config.power].state = "750";
      card.hass = ha;
    });
    assert.equal(await box.innerText(),expected);
    if (process.env.RESTORATION_PNG) await host.screenshot({path:process.env.RESTORATION_PNG});
    await page.evaluate(() => { ha.states[config.power].state = "-3800"; });

    // Elapsed time keeps moving between snapshots. Round the range outwards.
    assert.match(await at(5),/about 0 h 50 min – 3 h 00 min\s+Half within another\s+about 2 h 00 min/);
    assert.match(await at(30),/No estimate\s+.*: 6 of 8\. At least 7 are needed/);
    assert.match(await at(670),/No estimate\s+This outage has outlasted every fully observed past outage \(8\)/);
    assert.equal(await at(671,{state:"on"}),"");
    assert.equal(await at(672,{state:"unavailable"}),"");
    assert.equal(await page.evaluate(() => queries.length),1);

    // Interpolate between neighbors. One extreme outage cannot move the range.
    assert.match(await outage([...usual,[-10,"off"]]),/about 0 h 50 min – 3 h 20 min\s+Half within another\s+about 2 h 10 min/);
    assert.equal(await outage([...past([180,20,90,240,60,210,120,150]),now]),expected);
    // Identical durations still give a range, and short remainders have no lower bound.
    assert.match(await outage([...past(Array(7).fill(90)),now]),/about 1 h 00 min – 1 h 10 min/);
    assert.match(await outage([...past(Array(7).fill(32)),now]),/up to about 0 h 10 min/);

    // The result depends on elapsed time, not on the display zone, timestamp
    // offset or a daylight saving change during the outage.
    assert.equal(await outage([...usual,now],{zone:"Pacific/Auckland",offset:120}),expected);
    assert.equal(await outage([...usual,now],{base:"2026-11-01T06:15:00Z"}),expected);

    // Sparse history, gaps on either side and the ongoing outage never count.
    const sparse = past([60,90,120,150,180,210]);
    assert.match(await outage([...sparse,now]),/No estimate\s+.*: 6 of 6\./);
    assert.match(await outage([...sparse,[-2000,"off"],[-1900,"unknown"],[-1800,"off"],[-1700,"on"],now]),
      /No estimate\s+.*: 6 of 6\./);
    assert.match(await records.innerText(),/9 periods/);
    assert.match(await outage([[-11000,"on"],now]),/No estimate\s+No past outage was observed/);
    assert.match(await outage([...usual,[-41,"unknown"],now]),/No estimate\s+The start of this outage is unknown/);

    // The grid failed, or returned and failed again, after the snapshot.
    const later = {state:"off",last_changed:"2026-12-29T19:04:00Z"};
    await outage(usual,{live:"on"});
    assert.match(await at(5,later),/No estimate\s+This outage is not in the loaded history yet/);
    await outage([...usual,now]);
    assert.match(await at(5,later),/No estimate\s+This outage is not in the loaded history yet/);

    // Live data stops, the connection drops or the browser clock moves back.
    await page.evaluate(() => {
      window.originalTimeout = window.setTimeout;
      window.setTimeout = (fn,ms,...args) => {
        if (ms === 30000) window.tick = fn;
        return originalTimeout(fn,ms,...args);
      };
    });
    assert.equal(await outage([...usual,now]),expected);
    await page.evaluate(() => { clock += 91000; tick(); });
    assert.match(await box.innerText(),/No estimate\s+The live grid reading or browser clock is out of date/);
    assert.match(await at(2),/lasted a further/);
    await page.evaluate(() => { ha.connected = false; card.hass = ha; });
    assert.match(await box.innerText(),/out of date/);
    await page.evaluate(() => { ha.connected = true; });
    assert.match(await at(-1),/out of date/);
    await toggle.click();
    await page.evaluate(() => { tick(); window.setTimeout = originalTimeout; });
    assert.equal(await box.evaluate(el => el.childElementCount),0);
    assert.equal(await page.evaluate(() => queries.length),1);
    await page.evaluate(() => {
      ha.states[config.grid].state = "on";
      ha.callApi = originalApi;
      Date.now = originalClock;
    });

    // Optional outage schedule. Times are in UTC, Kyiv is two hours ahead.
    const plan = page.locator(".schedule");
    const schedule = async (at,sensors = {},{values = {},options = {},zone = "Europe/Kyiv",slotEnd = null} = {}) => {
      await page.evaluate(([at,sensors,values,options,zone,slotEnd]) => {
        const all = {electricity:"outage",next_planned_outage:"2026-12-31T06:00:00+00:00",
          next_connectivity:"2026-12-30T16:00:00+00:00",status_today:"schedule_applies",
          status_tomorrow:"schedule_applies",...sensors};
        ha.entities = {};
        const add = (id,state,key,device = "plan") => {
          ha.entities[id] = {platform:"yasno_outages",device_id:device,translation_key:key};
          ha.states[id] = {state,attributes:{}};
        };
        // Leftovers of a previous group and a second address must not be read.
        add("sensor.a_old_status","unavailable","status_today");
        add("sensor.a_other_status","emergency_shutdowns","status_today","other");
        add("sensor.a_other_electricity","normal","electricity","other");
        for (const [key,state] of Object.entries(all)) if (state !== null) add("sensor.plan_" + key,state,key);
        ha.states["sensor.plan_electricity"].attributes.event_end = slotEnd;
        Date.now = () => Date.parse(at);
        ha.config = {time_zone:zone};
        for (const [key,value] of Object.entries({grid:"off",soc:80,reserve:10,load:1000,power:1000,...values}))
          ha.states[config[key]].state = String(value);
        card.setConfig({...config,minutes:0,capacity_wh:10000,loss:1,outage_schedule:"sensor.plan_electricity",...options});
        card.hass = ha;
      },[at,sensors,values,options,zone,slotEnd]);
      return await plan.count() ? plan.innerText() : "";
    };
    const noon = "2026-12-30T12:00:00Z";
    // Absent without the option.
    assert.equal(await schedule(noon,{},{options:{outage_schedule:undefined}}),"");
    assert.equal(await schedule(noon,{},{options:{outage_schedule:""}}),"");
    assert.equal(await schedule(noon,{},{values:{grid:"on"},options:{outage_schedule:undefined}}),"");

    // 70 usable points at 10 points per hour against 4 hours.
    const enough = await schedule(noon);
    assert.match(enough,/Power planned back at\s+18:00\s+in 4 h 00 min\s+Battery should last until then, about 40% left$/);
    assert.doesNotMatch(enough,/margin/);
    assert.match(await schedule(noon,{},{zone:"America/New_York"}),/11:00\s+in 4 h 00 min/);
    assert.match(await schedule(noon,{},{values:{soc:50}}),/then, about 10% left/);
    assert.match(await schedule(noon,{},{values:{soc:54}}),/Little margin\. It would fall short at \+20% load/);
    if (process.env.SCHEDULE_PNG) await schedule(noon,{},{values:{soc:38}});
    for (const width of [320,360]) {
      await page.setViewportSize({width,height:800});
      assert(await host.evaluate(el => [el.shadowRoot.querySelector("ha-card"),el.shadowRoot.querySelector(".schedule")]
        .every(item => item.scrollWidth <= item.clientWidth)));
    }
    if (process.env.SCHEDULE_PNG) await host.screenshot({path:process.env.SCHEDULE_PNG});

    // The suggested load must itself reach the return time.
    assert.match(await schedule(noon,{},{values:{soc:35}}),
      /Battery falls about 1 h 30 min short\s+Keep the average load under 620 W, at least 380 W less/);
    assert.match(await schedule(noon,{},{values:{soc:35,load:620}}),/should last/);
    // The estimate never drains slower than 50 W, so less load cannot help.
    assert.match(await schedule(noon,{},{values:{soc:11}}),/Reducing the load alone is not enough/);
    assert.doesNotMatch(await schedule(noon,{},{values:{soc:11}}),/under \d+ W/);
    assert.match(await schedule(noon,{},{values:{soc:10}}),/falls about 4 h 00 min short\s+Reducing the load alone is not enough/);
    assert.doesNotMatch(await schedule(noon,{},{values:{load:0}}),/Battery|Keep/);

    // Never give a time when the schedule is not in force.
    for (const [status,message] of [["emergency_shutdowns",/Emergency shutdowns\. The schedule does not apply/],
      ["waiting_for_schedule",/not published yet/],["unknown",/status is unknown/],["no_outages",/No outage is scheduled now/],
      ["unavailable",/Schedule unavailable/],[null,/Schedule unavailable/]]) {
      const shown = await schedule(noon,{status_today:status});
      assert.match(shown,message);
      assert.doesNotMatch(shown,/\d:\d\d|Battery/);
    }
    assert.match(await schedule(noon,{electricity:"unavailable"}),/Schedule unavailable/);
    assert.match(await schedule(noon,{next_connectivity:"unknown"}),/no return time/);

    // Outside an outage the sensors describe the next one.
    const next = {electricity:"normal",next_planned_outage:"2026-12-30T14:00:00+00:00",next_connectivity:"2026-12-30T18:00:00+00:00"};
    assert.match(await schedule(noon,next),/No outage is scheduled now/);
    assert.match(await schedule("2026-12-30T14:05:00Z",next),/Power planned back at\s+20:00\s+in 3 h 55 min/);
    assert.match(await schedule("2026-12-30T16:00:00Z"),/scheduled return time has passed/);
    // Without a schedule entry for now, its times prove nothing. The grid state makes no difference.
    for (const electricity of ["unknown","emergency"])
      for (const grid of ["off","on"])
        assert.match(await schedule("2026-12-30T14:05:00Z",{...next,electricity},{values:{grid}}),
          /^Outage schedule\s+The schedule does not cover the current time\.$/);

    // Days are published separately and end at midnight in Kyiv.
    const midnight = {next_connectivity:"2026-12-30T22:00:00+00:00"};
    for (const status of ["waiting_for_schedule","emergency_shutdowns",null]) {
      const shown = await schedule("2026-12-30T20:00:00Z",{...midnight,status_tomorrow:status});
      assert.match(shown,/Power planned off at least until\s+Dec 31, 00:00\s+in 2 h 00 min\s+Battery should last[\s\S]+No schedule applies after that yet/);
    }
    for (const status of ["schedule_applies","no_outages"])
      assert.match(await schedule("2026-12-30T20:00:00Z",{...midnight,status_tomorrow:status}),/Power planned back at\s+Dec 31, 00:00/);
    const across = {next_connectivity:"2026-12-31T00:00:00+00:00"};
    assert.match(await schedule("2026-12-30T20:00:00Z",across),/Power planned back at\s+Dec 31, 02:00\s+in 4 h 00 min/);
    assert.match(await schedule("2026-12-30T20:00:00Z",{...across,status_tomorrow:"emergency_shutdowns"}),/whose schedule does not apply/);
    // Just after midnight "today" may still be yesterday, so its status proves nothing.
    const slotEnd = "2026-12-31T00:00:00+02:00";
    for (const status of ["waiting_for_schedule","emergency_shutdowns","unknown"]) {
      const late = {...across,status_tomorrow:status};
      for (const [at,slot] of [["2026-12-30T22:05:00Z",null],["2026-12-30T22:29:00Z","2026-12-31T02:00:00+02:00"],["2026-12-30T23:10:00Z",slotEnd]]) {
        const shown = await schedule(at,late,{slotEnd:slot});
        assert.match(shown,/Waiting for the schedule to move to the new day/);
        assert.doesNotMatch(shown,/\d:\d\d|Battery/);
      }
      assert.match(await schedule("2026-12-30T22:30:00Z",late,{slotEnd:"2026-12-31T02:00:00+02:00"}),/Power planned back at\s+02:00\s+in 1 h 30 min/);
    }
    assert.match(await schedule("2026-12-30T22:05:00Z",across,{slotEnd}),/Power planned back at\s+02:00\s+in 1 h 55 min/);
    // Until the days move on, "tomorrow" may be the day that has just begun.
    const whole = {next_connectivity:"2026-12-31T22:00:00+00:00"};
    assert.match(await schedule("2026-12-30T22:05:00Z",whole),/Power planned off at least until\s+Jan 1, 00:00/);
    assert.match(await schedule("2026-12-30T23:10:00Z",whole,{slotEnd}),/Power planned off at least until\s+Jan 1, 00:00/);
    assert.match(await schedule("2026-12-30T22:30:00Z",whole,{slotEnd:"2027-01-01T00:00:00+02:00"}),/Power planned back at\s+Jan 1, 00:00/);
    // The day after tomorrow is never published.
    assert.match(await schedule("2026-12-30T20:00:00Z",whole,{slotEnd}),
      /Power planned off at least until\s+Jan 1, 00:00\s+in 26 h 00 min\s+Battery falls about 19 h 00 min short[\s\S]+No schedule applies after that yet/);

    // With the grid on, compare the charge now with the whole next outage.
    const ahead = async (at,sensors = {},{values = {},...rest} = {}) => {
      const shown = await schedule(at,{...next,...sensors},{values:{grid:"on",power:0,...values},...rest});
      // A message keeps the title. Times have their own label instead.
      return shown.split(/\s*\n\s*/).join(" | ").replace(/^Outage schedule \| /,"");
    };
    const evening = "Next planned outage | 16:00 – 20:00 | 4 h 00 min";
    assert.equal(await ahead(noon),evening + " | The charge now should last, about 40% left");
    assert.equal(await ahead(noon,{status_tomorrow:null}),
      evening + " | The charge now should last, about 40% left");
    assert.match(await ahead(noon,{},{zone:"America/New_York"}),/^Next planned outage \| 09:00 – 13:00 \| 4 h 00 min/);
    assert.equal(await ahead(noon,{},{values:{soc:54}}),evening + " | The charge now should last, about 14% left" +
      " | Little margin. It would fall short at +20% load.");
    assert.equal(await ahead(noon,{},{values:{soc:35}}),evening + " | The charge now falls about 1 h 30 min short" +
      " | Keep the average load under 620 W, at least 380 W less.");
    assert.match(await ahead(noon,{},{values:{soc:35,load:620}}),/should last, about 10% left/);
    assert.equal(await ahead(noon,{},{values:{soc:11}}),evening + " | The charge now falls about 3 h 54 min short" +
      " | Reducing the load alone is not enough.");
    assert.equal(await ahead(noon,{},{values:{load:0}}),evening);

    // The outage should have begun. Both a delayed and a current sensor count.
    const begun = "Outage planned now, but the grid is on | Until 20:00 | 3 h 55 min left" +
      " | The charge now should last, about 40% left";
    assert.equal(await ahead("2026-12-30T14:05:00Z",{status_tomorrow:"waiting_for_schedule"},{slotEnd:"2026-12-30T16:00:00+02:00"}),begun);
    assert.equal(await ahead("2026-12-30T14:05:00Z",{electricity:"outage",next_planned_outage:"2026-12-31T06:00:00+00:00"}),begun);
    assert.equal(await ahead("2026-12-30T14:05:00Z",{electricity:"outage",next_planned_outage:"unknown"}),begun);

    // Delayed sensors can pair the end of one outage with the start of another.
    const waiting = "Waiting for the schedule sensors to refresh.";
    assert.equal(await ahead("2026-12-30T18:00:00Z"),waiting);
    assert.equal(await ahead("2026-12-30T18:05:00Z",{electricity:"outage",next_planned_outage:"2026-12-31T06:00:00+00:00"}),waiting);
    assert.equal(await ahead(noon,{next_connectivity:"2026-12-30T13:00:00+00:00"}),waiting);
    assert.equal(await ahead(noon,{next_connectivity:"unknown"}),waiting);
    assert.equal(await ahead(noon,{status_today:"no_outages"}),waiting);
    // Just after midnight in Kyiv the statuses can still describe yesterday and today.
    const night = {next_planned_outage:"2026-12-31T02:00:00+00:00",next_connectivity:"2026-12-31T06:00:00+00:00"};
    const morning = /^Next planned outage \| 04:00 – 08:00 \| 4 h 00 min \| The charge/;
    const turning = "Waiting for the schedule to move to the new day.", fresh = "2026-12-31T04:00:00+02:00";
    for (const status of ["waiting_for_schedule","emergency_shutdowns","no_outages","unknown",null]) {
      const unsure = {...night,status_tomorrow:status};
      for (const sensors of [unsure,{...unsure,next_planned_outage:"unknown",next_connectivity:"unknown"},
        {...unsure,electricity:"unknown"},{...unsure,electricity:"outage"}])
        for (const [at,slot] of [["2026-12-30T22:05:00Z",fresh],["2026-12-30T22:05:00Z",slotEnd],
          ["2026-12-30T22:29:00Z",fresh],["2026-12-30T22:30:00Z",slotEnd]])
          assert.equal(await ahead(at,sensors,{slotEnd:slot}),turning);
      assert.match(await ahead("2026-12-30T22:30:00Z",unsure,{slotEnd:fresh}),morning);
    }
    for (const slot of [fresh,slotEnd]) {
      assert.match(await ahead("2026-12-30T22:05:00Z",night,{slotEnd:slot}),morning);
      assert.equal(await ahead("2026-12-30T22:05:00Z",{...night,status_today:"no_outages"},{slotEnd:slot}),turning);
    }
    // "Tomorrow" may be the day that has just begun, so nothing is known after it.
    const wholeDay = {...night,next_connectivity:"2026-12-31T22:00:00+00:00"};
    assert.match(await ahead("2026-12-30T22:05:00Z",wholeDay,{slotEnd:fresh}),/ – at least Jan 1, 00:00 \| at least 20 h 00 min/);
    assert.match(await ahead("2026-12-30T22:30:00Z",wholeDay,{slotEnd:fresh}),/ – Jan 1, 00:00 \| 20 h 00 min/);

    // No outage in sight. The integration looks only 24 hours ahead.
    const none = {next_planned_outage:"unknown",next_connectivity:"unknown"};
    const unsure = {waiting_for_schedule:"Tomorrow's schedule is not published yet.",
      emergency_shutdowns:"Tomorrow's schedule does not apply because of emergency shutdowns.",
      unknown:"Tomorrow's schedule status is unknown."};
    for (const status of ["schedule_applies","no_outages"])
      assert.equal(await ahead(noon,{...none,status_tomorrow:status}),"No outage is planned in the next 24 hours.");
    for (const [status,message] of [...Object.entries(unsure),["unavailable",unsure.unknown],[null,unsure.unknown]])
      for (const times of [none,night])
        assert.equal(await ahead(noon,{...times,status_tomorrow:status}),"No more outages are planned today. " + message);
    assert.equal(await ahead(noon,{...night,status_tomorrow:"no_outages"}),waiting);
    assert.equal(await ahead(noon,{...night,status_today:"no_outages"}),
      "Next planned outage | Dec 31, 04:00 – 08:00 | 4 h 00 min" +
      " | The charge now should last, about 40% left");

    // Never show a time when the schedule or its sensors cannot be used.
    const missing = "Schedule unavailable. Check the Yasno Outages sensors.";
    for (const [sensors,message] of [
      [{status_today:"emergency_shutdowns"},"Emergency shutdowns. The schedule does not apply."],
      [{status_today:"waiting_for_schedule"},"Today's schedule is not published yet."],
      [{status_today:"unknown"},"Today's schedule status is unknown."],
      [{electricity:"unknown"},"The schedule does not cover the current time."],
      ...["electricity","status_today","next_planned_outage","next_connectivity"].map(key => [{[key]:"unavailable"},missing]),
      [{next_planned_outage:null},missing],[{next_connectivity:null},missing]])
      assert.equal(await ahead(noon,sensors),message);

    // An outage that reaches midnight can go on into an unpublished day.
    const late = {next_connectivity:"2026-12-30T22:00:00+00:00"};
    for (const status of ["waiting_for_schedule","emergency_shutdowns",null])
      assert.equal(await ahead(noon,{...late,status_tomorrow:status}),
        "Next planned outage | 16:00 – at least Dec 31, 00:00 | at least 8 h 00 min" +
        " | The charge now falls about 1 h 00 min short | Keep the average load under 870 W, at least 130 W less. | No schedule applies after that yet.");
    if (process.env.NEXT_PNG) await host.screenshot({path:process.env.NEXT_PNG});
    for (const status of ["schedule_applies","no_outages"])
      assert.match(await ahead(noon,{...late,status_tomorrow:status}),/ – Dec 31, 00:00 \| 8 h 00 min/);
    assert.match(await ahead("2026-12-30T20:00:00Z",{...late,status_tomorrow:null}),
      /grid is on \| Until at least Dec 31, 00:00 \| at least 2 h 00 min left/);
    assert.match(await ahead(noon,across),/ – Dec 31, 02:00 \| 10 h 00 min/);
    assert.equal(await ahead(noon,{...across,status_tomorrow:"emergency_shutdowns"}),
      "The outage continues into a day whose schedule does not apply.");
    // The day after tomorrow is never published.
    assert.match(await ahead("2026-12-30T21:00:00Z",{next_planned_outage:"2026-12-31T20:00:00+00:00",
      next_connectivity:"2026-12-31T22:00:00+00:00"}),
      /^Next planned outage \| Dec 31, 22:00 – at least Jan 1, 00:00 \| at least 2 h 00 min/);

    // Clock changes in Kyiv: 00:00 to 06:00 lasts 5 hours in March and 7 in October.
    for (const [at,start,end,times] of [
      ["2026-03-28T20:00:00Z","2026-03-28T22:00:00Z","2026-03-29T03:00:00Z",/Mar 29, 00:00 – 06:00 \| 5 h 00 min .+ 30% left/],
      ["2026-10-24T18:00:00Z","2026-10-24T21:00:00Z","2026-10-25T04:00:00Z",/Oct 25, 00:00 – 06:00 \| 7 h 00 min .+ 10% left/],
      // The same 25-hour day still has only one status.
      ["2026-10-24T21:30:00Z","2026-10-25T21:00:00Z","2026-10-25T22:00:00Z",/outage \| 23:00 – Oct 26, 00:00 \| 1 h 00 min/]])
      assert.match(await ahead(at,{next_planned_outage:start,next_connectivity:end}),times);

    // Check the longest texts at narrow widths.
    for (const width of [320,360]) {
      await page.setViewportSize({width,height:800});
      for (const sensors of [{...night,next_connectivity:"2026-12-31T22:00:00+00:00"},{...none,status_tomorrow:"emergency_shutdowns"}]) {
        await ahead(noon,sensors,{values:{soc:54}});
        assert(await host.evaluate(el => [el.shadowRoot.querySelector("ha-card"),el.shadowRoot.querySelector(".schedule")]
          .every(item => item.scrollWidth <= item.clientWidth)));
        if (process.env.NEXT_PNG && width === 320)
          await host.screenshot({path:process.env.NEXT_PNG.replace(".png",sensors.status_tomorrow ? "-none.png" : "-320.png")});
      }
    }
    await page.evaluate(() => {
      Date.now = originalClock;
      for (const [key,value] of Object.entries({grid:"on",soc:76,load:750,power:-3800})) ha.states[config[key]].state = String(value);
      editor.setConfig(config);
      editor.hass = ha;
    });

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
    const outagesShown = page.getByRole("checkbox",{name:/Show grid outages/});
    assert(await outagesShown.isChecked());
    await outagesShown.uncheck();
    await apply.click();
    assert.equal(await page.evaluate(() => result.show_outages),false);
    await page.evaluate(() => card.setConfig(result));
    assert.equal(await outages.count(),0);
    await outagesShown.check();
    await page.evaluate(() => card.setConfig(config));
    assert.equal(await outages.count(),1);
    const optIn = page.getByRole("checkbox",{name:/experimental grid restoration estimate/});
    assert(!await optIn.isChecked());
    await apply.click();
    assert.notEqual(await page.evaluate(() => result.estimate_restoration),true);
    await optIn.check();
    await apply.click();
    assert.equal(await page.evaluate(() => result.estimate_restoration),true);
    assert.equal(await page.evaluate(() => result.outage_schedule),undefined);
    const least = page.getByLabel(/Hide outages shorter than/);
    assert.equal(await least.inputValue(),"10");
    await least.fill("");
    assert(await apply.isDisabled());
    await least.fill("25");
    await apply.click();
    assert.equal(await page.evaluate(() => result.min_outage_minutes),25);
    assert.equal(await page.getByLabel(/Averaging window helper/).count(),0);
    const picker = page.getByLabel(/Outage schedule/);
    assert.deepEqual(await picker.locator("option").allInnerTexts(),
      ["Choose…","sensor.a_other_electricity","sensor.plan_electricity"]);
    await picker.selectOption("sensor.plan_electricity");
    await apply.click();
    assert.equal(await page.evaluate(() => result.outage_schedule),"sensor.plan_electricity");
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
