const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const type = "ha-grid-outages";

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({offline:true,viewport:{width:360,height:900}});
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on("pageerror",err => errors.push(err.message));
    await page.route("https://test.invalid/",route => route.fulfill({contentType:"text/html",body:"<!doctype html>"}));
    await page.goto("https://test.invalid/");
    await page.setContent('<body style="margin:12px;background:#eff4f7"></body>');
    await page.addScriptTag({path:path.resolve(__dirname,"..","ha-battery-forecast.js")});
    await page.evaluate(type => {
      const start = Date.parse("2026-12-29T19:00:00Z");
      window.clock = start;
      Date.now = () => clock;
      // Keep long timers aside so that the test decides when they fire.
      const realTimeout = window.setTimeout;
      window.timers = new Map();
      let next = 1e6;
      window.setTimeout = (fn,ms,...args) => {
        if (!(ms >= 1000)) return realTimeout(fn,ms,...args);
        timers.set(++next,{fn,ms});
        return next;
      };
      const realClear = window.clearTimeout;
      window.clearTimeout = id => { if (!timers.delete(id)) realClear(id); };
      window.iso = minutes => new Date(start + minutes * 60000).toISOString();
      window.events = (id,pairs) => pairs.map(([minutes,state]) => ({entity_id:id,state:String(state),last_changed:iso(minutes)}));
      window.gridRows = [[-10080,"on"],[-3220,"off"],[-3040,"on"],[-1515,"off"],[-1470,"on"],
        [-300,"off"],[-296,"on"],[-150,"off"],[-60,"on"]];
      window.chargeRows = [[-11000,95],[-3041,80],[-1530,88],[-1470,85],[-190,82],[-70,74]];
      window.queries = [];
      window.ha = {
        states:{
          "binary_sensor.inverter_grid":{state:"on",last_changed:iso(-60),attributes:{}},
          "sensor.inverter_battery":{state:"76",attributes:{unit_of_measurement:"%"}}
        },
        config:{time_zone:"America/New_York"}, connection:{},
        callApi:async (_,url) => {
          queries.push(url);
          const rows = [];
          if (url.includes("inverter_battery")) rows.push(events("sensor.inverter_battery",chargeRows));
          rows.push(events("binary_sensor.inverter_grid",gridRows));
          return rows;
        }
      };
      window.Card = customElements.get(type);
      window.config = {type:"custom:" + type,...Card.getStubConfig(ha)};
      window.add = (options = {}) => {
        const el = document.createElement(type);
        el.setConfig({...config,...options});
        el.hass = ha;
        document.body.append(el);
        return el;
      };
      window.fire = ms => {
        const due = [...timers].filter(([,t]) => t.ms === ms);
        for (const [id,{fn}] of due) { timers.delete(id); fn(); }
        return due.length;
      };
    },type);
    const queries = () => page.evaluate(() => queries.length);
    const listed = async place => {
      const list = place.locator("details");
      if (!await list.evaluate(el => el.open)) await list.locator("summary").click();
      return place.innerText();
    };

    // Available in the card picker, with sensors suggested.
    assert.deepEqual(await page.evaluate(() => window.customCards.map(c => c.type)),["ha-battery-forecast",type]);
    assert.deepEqual(await page.evaluate(() => config),
      {type:"custom:" + type,grid:"binary_sensor.inverter_grid",soc:"sensor.inverter_battery"});
    assert.deepEqual(await page.evaluate(() => Card.getStubConfig({states:{"binary_sensor.mains":{state:"on",attributes:{}}}})),
      {grid:"binary_sensor.mains"});

    // Expanded at once. It has no battery forecast and hides short periods.
    await page.evaluate(() => { window.card = add(); });
    const host = page.locator(type).first(), face = host.locator("ha-card"), records = host.locator(".records");
    await records.getByText("Longest in 7 days").waitFor();
    const full = await face.innerText();
    assert.match(full,/^Grid Outages\s+Grid on\s+Last 7 days\s+As of Dec 29, 14:00/);
    assert.match(full,/Grid off · 3 periods\s+5 h 15 min\s[\s\S]*\sLongest in 7 days · Dec 27\s+3 h 00 min/);
    assert.match(full,/1 period shorter than 10 min not counted\s+Show/);
    assert.doesNotMatch(full,/Reserve|backup|Time to full/i);
    assert.equal(await queries(),1);
    for (const width of [320,360]) {
      await page.setViewportSize({width,height:900});
      assert(await host.evaluate(el => {
        const box = el.shadowRoot.querySelector("ha-card");
        return box.scrollWidth <= box.clientWidth;
      }));
    }

    // Short periods can be shown for a while. Live updates keep the choice.
    await records.getByRole("button",{name:"Show"}).click();
    assert.equal(await records.locator(".period").count(),4);
    await page.evaluate(() => { card.hass = {...ha}; });
    assert.equal(await records.locator(".period").count(),4);
    await records.getByRole("button",{name:"Hide"}).click();
    assert.equal(await records.locator(".period").count(),3);

    // The other card and a second copy reuse the snapshot.
    await page.evaluate(() => { window.second = add({min_outage_minutes:0}); });
    await page.locator(type).nth(1).getByText("Grid off · 4 periods").waitFor();
    assert.equal(await queries(),1);

    // The grid fails. Show it live, wait for Recorder, then load the list once for both.
    await page.evaluate(() => {
      clock += 5 * 60000;
      Object.assign(ha.states["binary_sensor.inverter_grid"],{state:"off",last_changed:iso(5)});
      gridRows.push([5,"off"]);
      card.hass = second.hass = ha;
      card.hass = second.hass = ha;
    });
    // The current outage counts from the live state before the list is reloaded.
    assert.match(await face.innerText(),/^Grid Outages\s+Grid off\s+Current outage\s+<1 min\s+Since Dec 29, 14:05\s+Last 7 days/);
    assert.equal(await face.locator("header .chip").getAttribute("class"),"chip off");
    assert.equal(await queries(),1);
    await page.evaluate(() => { clock += 10000; });
    assert.equal(await page.evaluate(() => fire(10000)),2);
    await records.getByText(/ongoing/).waitFor({state:"attached"});
    await page.locator(type).nth(1).getByText(/ongoing/).waitFor({state:"attached"});
    await listed(records);
    assert.equal(await queries(),2);
    assert.match(await records.locator(".period").first().innerText(),/Dec 29, 14:05 – ongoing\s+<1 min/);
    // Another change soon after waits until a minute has passed since the last request.
    await page.evaluate(() => {
      clock += 10000;
      Object.assign(ha.states["binary_sensor.inverter_grid"],{state:"on",last_changed:new Date(clock).toISOString()});
      gridRows.push([(clock - Date.parse(iso(0))) / 60000,"on"]);
      card.hass = second.hass = ha;
    });
    assert.equal(await page.evaluate(() => fire(10000)),0);
    await page.evaluate(() => { clock += 50000; });
    assert.equal(await page.evaluate(() => fire(50000)),2);
    await page.waitForFunction(() => ![card,second].some(el => /ongoing/.test(el.shadowRoot.textContent)));
    assert.equal(await queries(),3);
    // A lost signal keeps the list and asks for nothing.
    await page.evaluate(() => {
      Object.assign(ha.states["binary_sensor.inverter_grid"],{state:"unavailable",last_changed:new Date(clock).toISOString()});
      card.hass = ha;
    });
    assert.match(await face.innerText(),/Grid unknown[\s\S]*Longest in 7 days/);
    assert.equal(await face.locator("header .chip").getAttribute("class"),"chip");
    assert.equal(await page.evaluate(() => fire(10000) + fire(60000)),0);
    assert.equal(await queries(),3);

    // The current outage follows the clock, not the snapshot. A short signal loss
    // does not restart it, a longer one or a return of the grid does.
    const current = host.locator(".current");
    assert.equal(await current.innerText(),"");
    const ongoing = async (rows,changed) => {
      await page.evaluate(([rows,changed]) => {
        window.now = clock;
        const base = (clock - Date.parse(iso(0))) / 60000;
        gridRows = rows.map(([minutes,state]) => [base + minutes,state]);
        Object.assign(ha.states["binary_sensor.inverter_grid"],{state:"off",last_changed:iso(base + changed)});
        ha.connection = {};
        card.hass = ha;
      },[rows,changed]);
      await records.locator(".period").first().waitFor({state:"attached"});
      return current.innerText();
    };
    const split = [[-11000,"on"],[-800,"off"],[-620,"unavailable"],[-618,"off"]];
    assert.match(await ongoing(split,-618),/Current outage\s+13 h 20 min\s+Since Dec 29, 00:46\s+Includes 0 h 02 min without a grid reading/);
    // The list has the same single period. Its charge survives the same short loss.
    const joined = await listed(records);
    assert.match(joined,/Grid off · 1 period\s+13 h 20 min\s[\s\S]*\sLongest in 7 days · Dec 29\s+13 h 20 min/);
    assert.match(joined,/Dec 29, 00:46 – ongoing\s+13 h 20 min\s+Includes 0 h 02 min without a grid reading/);
    assert.doesNotMatch(joined,/unknown|Partial/);
    const loaded = await queries();
    await page.evaluate(() => { clock += 7 * 60000; card.hass = ha; });
    assert.match(await current.innerText(),/13 h 27 min\s+Since Dec 29, 00:46/);
    assert.equal(await queries(),loaded);
    assert.match(await ongoing([[-11000,"on"],[-800,"off"],[-700,"unavailable"],[-618,"off"]],-618),
      /At least 10 h 18 min\s+Since [^\n]+ or earlier$/);
    assert.match(await ongoing([[-11000,"on"],[-800,"off"],[-620,"unavailable"],[-619,"on"],[-618,"off"]],-618),
      /Current outage\s+10 h 18 min\s+Since [^\n]+\d$/);
    assert.equal(await records.locator(".period").count(),2);
    // Exactly ten minutes joins, more does not. Charge gaps follow the same limit.
    for (const [minutes,periods] of [[10,1],[11,2]]) {
      await page.evaluate(minutes => {
        const base = (clock - Date.parse(iso(0))) / 60000;
        chargeRows = [[-11000,90],[base-620,"unavailable"],[base-620+minutes,70],[base-5,60]];
      },minutes);
      await ongoing([[-11000,"on"],[-800,"off"],[-620,"unavailable"],[-620+minutes,"off"]],-620+minutes);
      assert.equal(await records.locator(".period").count(),periods);
      const text = await listed(records);
      if (periods === 1) assert.match(text,/Charge 90% → 60% \(-30 pp\)/);
      else assert.match(text,/Real end unknown, grid reading lost\s+Charge 90% → 90% \(0 pp\)/);
    }
    // A short loss while the grid fails or returns. Count from the nearest reading.
    await page.evaluate(() => {
      const base = (clock - Date.parse(iso(0))) / 60000;
      chargeRows = [[-11000,95],[base-900,"unavailable"],[base-895,94],[base-700,"unavailable"],[base-692,80]];
    });
    await ongoing([[-11000,"on"],[-900,"unavailable"],[-895,"off"],[-700,"unavailable"],[-698,"unknown"],[-692,"on"],
      [-600,"unavailable"],[-595,"on"],[-60,"off"]],-60);
    const edges = await listed(records);
    assert.match(edges,/3 h 20 min\s+Includes 0 h 05 min without a grid reading\s+Charge 95% → 94% \(-1 pp\)/);
    assert.doesNotMatch(edges,/unknown|Partial/);
    // The same start, but eleven minutes without a reading.
    await ongoing([[-11000,"on"],[-900,"unavailable"],[-889,"off"],[-700,"on"],[-60,"off"]],-60);
    assert.match(await listed(records),/Partial[\s\S]*3 h 09 min\s+Real start unknown, no grid reading before/);
    // The same split outage, now over.
    await page.evaluate(() => {
      Object.assign(ha.states["binary_sensor.inverter_grid"],{state:"on",last_changed:new Date(clock).toISOString()});
      card.hass = ha;
    });
    assert.equal(await current.innerText(),"");

    // The list stays open when it reloads.
    await page.evaluate(() => {
      second.remove();
      Object.assign(ha.states["binary_sensor.inverter_grid"],{state:"on",last_changed:iso(-60)});
      gridRows = [[-10080,"on"],...Array.from({length:6},(_,i) => [[-900+i*100,"off"],[-850+i*100,"on"]]).flat()];
      ha.connection = {};
      card.hass = ha;
    });
    await records.getByText("List of outages").click();
    assert.equal(await records.locator(".period:visible").count(),6);
    await page.evaluate(() => { clock += 15 * 60000; window.old = card.shadowRoot.querySelector(".summary"); fire(15 * 60000); });
    await page.waitForFunction(() => !old.isConnected);
    assert.equal(await records.locator(".period:visible").count(),6);

    // Hourly statistics reach further back than state changes.
    await page.evaluate(() => {
      const hour = 3600000, first = Date.parse(iso(0)) - 60 * 24 * hour;
      ha.states["sensor.inverter_grid_frequency"] = {state:"50",attributes:{unit_of_measurement:"Hz"}};
      window.frequency = {};
      // Share of each hour with grid power. The rest of the 60 days is normal.
      window.powered = {};
      const lose = (from,shares) => shares.forEach((share,i) => { powered[from+i] = share; });
      lose(100,[0.5,...Array(20).fill(0),0.25]);  // 21 h 15 min
      lose(1000,[0.5,0,0,0,0,0.5]);               // 5 h
      lose(1100,[0.1,0.1,0.1,0.1,0.1,0.1,0.1]);   // Seven short outages, not one long
      lose(1200,[0,0,0]);                         // 3 h, then no data, then 3 h
      lose(1205,[0,0,0]);
      window.rows = Array.from({length:60*24},(_,i) => {
        const share = powered[i] ?? 1;
        return {start:first+i*hour,end:first+(i+1)*hour,mean:50*share,min:share === 1 ? 49.9 : 0,max:share ? 50.1 : 0};
      }).filter((_,i) => i !== 1203 && i !== 1204);
      window.calls = [];
      ha.callWS = async message => { calls.push(message); return {"sensor.inverter_grid_frequency":rows}; };
      gridRows = [[-10080,"on"],[-5000,"off"],[-4900,"on"],[-1000,"off"],[-996,"on"],[-600,"off"],[-420,"on"]];
      chargeRows = [[-11000,96],[-4950,91],[-3000,97],[-500,88],[-430,81]];
      window.config = {type:config.type,...Card.getStubConfig(ha)};
      ha.connection = {};
      card.setConfig(config);
    });
    assert.equal(await page.evaluate(() => config.grid_frequency),"sensor.inverter_grid_frequency");
    await records.getByText(/Longest on record/).waitFor();
    assert.match(await records.innerText(),
      /Longest in 7 days · Dec 29\s+3 h 00 min\s+Longest in 30 days · Dec 11\s+about 5 h 00 min\s+Longest on record · Nov 3\s+about 21 h 15 min\s+Records since Oct 30/);
    assert.deepEqual(await page.evaluate(() => calls.map(c => [c.type,c.period,c.statistic_ids])),
      [["recorder/statistics_during_period","hour",["sensor.inverter_grid_frequency"]]]);
    for (const width of [320,360]) {
      await page.setViewportSize({width,height:900});
      if (process.env.OUTAGE_CARD_PNG && width === 360) await host.screenshot({path:process.env.OUTAGE_CARD_PNG});
      // Values must end inside the card padding, not only inside the card.
      assert(await host.evaluate(el => {
        const edge = el.shadowRoot.querySelector(".outages").getBoundingClientRect().right;
        return [...el.shadowRoot.querySelectorAll(".line > b")].every(b => {
          const range = document.createRange();
          range.selectNodeContents(b);
          return range.getBoundingClientRect().right <= edge + 0.5;
        });
      }));
    }
    // A wide card puts the chart and the longest outages side by side.
    const sides = () => host.evaluate(el => [...el.shadowRoot.querySelectorAll(".wide > div")].map(side => {
      const {left,top,right,bottom} = side.getBoundingClientRect();
      return {left,top,right,bottom};
    }));
    const [above,below] = await sides();
    assert(below.top >= above.bottom && below.left === above.left);
    await page.setViewportSize({width:1000,height:900});
    const [left,right] = await sides();
    assert(right.left > left.right && right.top === left.top);
    if (process.env.OUTAGE_WIDE_PNG) await host.screenshot({path:process.env.OUTAGE_WIDE_PNG});
    await page.setViewportSize({width:360,height:900});
    // A live update keeps keyboard focus.
    const outagesList = host.locator("summary").filter({hasText:"List of outages"});
    await outagesList.focus();
    await page.evaluate(() => { card.hass = {...ha}; });
    assert.equal(await host.evaluate(el => el.shadowRoot.activeElement?.textContent),"List of outages");
    // A finger needs about 40 px, whatever the visible size.
    const small = await host.evaluate(el => [...el.shadowRoot.querySelectorAll("button,summary")].filter(item => item.checkVisibility() && !item.closest(".day"))
      .map(item => [item.textContent,item.getBoundingClientRect().height - 2 * parseFloat(getComputedStyle(item,"::after").top)]).filter(([,height]) => height < 40));
    assert.deepEqual(small,[]);
    // An exact length replaces the estimate of the same outage. Statistics are reused.
    await page.evaluate(() => {
      gridRows = [[-10080,"on"],[-600,"off"],[-180,"on"]];
      card.setConfig(config);
      clock += 15 * 60000;
      card.setConfig(config);
    });
    await records.getByText(/Longest on record/).waitFor();
    assert.match(await records.innerText(),/Longest in 7 and 30 days · Dec 29\s+7 h 00 min/);
    assert.equal(await page.evaluate(() => calls.length),1);
    // Less than 30 days of statistics, then none.
    await page.evaluate(() => {
      rows = rows.slice(-24*20);
      ha.connection = {};
      card.hass = ha;
    });
    await records.getByText("Records since Dec 9").waitFor();
    assert.doesNotMatch(await records.innerText(),/30 days/);
    await page.evaluate(() => {
      rows = [];
      ha.connection = {};
      card.hass = ha;
    });
    await records.getByText(/No long-term statistics/).waitFor();
    // A failed request is repeated on the next refresh. Dates from another year show it.
    await page.evaluate(() => {
      const hour = 3600000, first = Date.parse("2025-11-01T12:00:00Z");
      rows = Array.from({length:48},(_,i) => ({start:first+i*hour,end:first+(i+1)*hour,
        mean:i > 9 && i < 20 ? 0 : 50,min:i > 9 && i < 20 ? 0 : 49.9,max:i > 9 && i < 20 ? 0 : 50.1}));
      clock += 15 * 60000;
      fire(15 * 60000);
    });
    await records.getByText("Records since Nov 1, 2025").waitFor();
    assert.match(await records.innerText(),/Longest in 7 and 30 days · Dec 29\s+7 h 00 min\s+Longest on record · Nov 1, 2025\s+about 10 h 00 min/);
    assert.match(await records.innerText(),/Longest in 7 and 30 days · Dec 29\s+7 h 00 min/);
    // Statistics and the exact history can each hold a different part of an hour.
    const longest = async (now,outages,grid) => {
      await page.evaluate(([now,outages,grid]) => {
        window.saved ??= {clock,callApi:ha.callApi,callWS:ha.callWS,config:ha.config};
        const hour = 3600000, first = Date.parse("2025-12-01T00:00:00Z");
        clock = Date.parse(now);
        const start = clock - 7 * 24 * hour, off = outages.map(pair => pair.map(Date.parse));
        const stats = Array.from({length:Math.floor((clock-first) / hour)},(_,i) => {
          const from = first + i*hour, until = from + hour;
          const lost = off.reduce((ms,[a,b]) => ms + Math.max(0,Math.min(b,until) - Math.max(a,from)),0) / hour;
          return {start:from,end:until,mean:50*(1-lost),min:lost ? 0 : 49.9,max:lost < 1 ? 50.1 : 0};
        });
        ha.callWS = async () => ({[config.grid_frequency]:stats});
        // Like Recorder, begin with the state at the start of the seven days.
        const events = (grid ?? off.flatMap(([a,b]) => [[a,"off"],[b,"on"]])).map(([at,state]) => [Date.parse(at) || at,state]);
        const before = events.filter(([at]) => at <= start).at(-1)?.[1] ?? "on";
        ha.callApi = async () => [[[start,before],...events.filter(([at]) => at > start)]
          .map(([at,state]) => ({entity_id:config.grid,state,last_changed:new Date(at).toISOString()}))];
        ha.config = {...ha.config,time_zone:"UTC"};
        ha.connection = {};
        card.setConfig(config);
      },[now,outages,grid]);
      await records.getByText("Records since Dec 1, 2025").waitFor();
      return page.evaluate(() => [...card.shadowRoot.querySelectorAll(".records .line")]
        .filter(el => el.textContent.startsWith("Longest")).map(el => el.firstChild.textContent + " | " + el.lastChild.textContent));
    };
    const week = length => "Longest in 7 days · Jan 1 | " + length;
    const older = (length,day = "Jan 1") => ["Longest in 30 days · " + day + " | " + length,"Longest on record · " + day + " | " + length];
    const boundary = [["2026-01-01T03:00Z","2026-01-01T09:05Z"],["2026-01-01T09:25Z","2026-01-01T09:45Z"]];
    // A short outage just inside the seven days must not hide a long one just before them.
    assert.deepEqual(await longest("2026-01-08T09:15Z",boundary),[week("0 h 20 min"),...older("about 6 h 05 min")]);
    assert.deepEqual(await longest("2026-01-08T10:15Z",boundary),older("about 6 h 25 min"));
    // The long one reaches into the seven days.
    assert.deepEqual(await longest("2026-01-08T09:15Z",[["2026-01-01T03:00Z","2026-01-01T10:05Z"],["2026-01-01T10:25Z","2026-01-01T10:45Z"]]),
      [week("0 h 50 min"),...older("about 7 h 05 min")]);
    // With the whole history the exact length wins.
    assert.deepEqual(await longest("2026-01-07T09:15Z",boundary),["Longest in 7 and 30 days · Jan 1 | 6 h 05 min",
      "Longest on record · Jan 1 | 6 h 05 min"]);
    // The grid sensor was offline during most of the long outage.
    assert.deepEqual(await longest("2026-01-07T09:15Z",boundary,[["2026-01-01T03:00Z","off"],["2026-01-01T04:00Z","unavailable"],
      ["2026-01-01T09:05Z","on"],["2026-01-01T09:25Z","off"],["2026-01-01T09:45Z","on"]]),[week("1 h 00 min"),...older("about 6 h 05 min")]);
    // An exact outage begins and ends with the grid on, so it separates what came before and after.
    assert.deepEqual(await longest("2026-01-07T09:15Z",[["2026-01-01T00:00Z","2026-01-01T05:10Z"],["2026-01-01T05:20Z","2026-01-01T05:40Z"],
      ["2026-01-01T05:50Z","2026-01-01T10:00Z"]],[["2025-12-31T23:50Z","unavailable"],["2026-01-01T05:15Z","on"],["2026-01-01T05:20Z","off"],
      ["2026-01-01T05:40Z","on"],["2026-01-01T05:45Z","unavailable"],["2026-01-01T10:10Z","on"]]),[week("0 h 20 min"),...older("about 5 h 20 min")]);
    await page.evaluate(() => {
      ({clock} = saved);
      Object.assign(ha,{callApi:saved.callApi,callWS:saved.callWS,config:saved.config});
      delete config.grid_frequency;
    });

    // The battery sensor is optional.
    await page.evaluate(() => {
      queries.length = 0;
      const {soc,...rest} = config;
      card.setConfig(rest);
    });
    await records.getByText("Longest in 7 days").waitFor();
    assert.doesNotMatch(await face.innerText(),/charge|battery/i);
    assert.match(await page.evaluate(() => queries[0]),/filter_entity_id=binary_sensor\.inverter_grid&/);

    // The day chart. An outage over midnight is split between two rows, but is one choice.
    const draw = async (zone,now,rows) => {
      await page.evaluate(([zone,now,rows]) => {
        clock = Date.parse(now);
        ha.config = {...ha.config,time_zone:zone};
        ha.callApi = async () => [rows.map(([time,state]) => ({entity_id:config.grid,state,last_changed:time})),[]];
        Object.assign(ha.states[config.grid],{state:rows.at(-1)[1],last_changed:rows.at(-1)[0]});
        ha.connection = {};
        card.setConfig({type:config.type,grid:config.grid});
        card.hass = ha;
      },[zone,now,rows]);
      await records.locator(".days").waitFor();
      const cells = await records.locator(".days > span").allTextContents();
      return Array.from({length:cells.length / 2 - 1},(_,i) => cells.slice(2*i,2*i+2).join(" "));
    };
    assert.deepEqual(await draw("Europe/Kyiv","2026-12-29T12:00:00Z",[["2026-12-20T00:00:00Z","on"],
      ["2026-12-24T20:00:00Z","off"],["2026-12-25T04:00:00Z","on"],["2026-12-26T22:00:00Z","unavailable"],
      ["2026-12-27T22:00:00Z","on"],["2026-12-28T10:00:00Z","unavailable"],["2026-12-28T16:00:00Z","off"],
      ["2026-12-28T18:00:00Z","on"]]),
      ["Tue 29 0 h","Mon 28 2.0 h","Sun 27 No data","Sat 26 0 h","Fri 25 6.0 h","Thu 24 2.0 h","Wed 23 0 h","Tue 22 0 h"]);
    assert.match(await records.innerText(),/Hatched: no grid reading/);
    const boxes = await page.evaluate(() => [...card.shadowRoot.querySelectorAll(".day")].map(day => {
      const all = day.getBoundingClientRect();
      return [...day.children].map(el => {
        const box = el.getBoundingClientRect(), at = x => Math.round(24 * (x - all.left) / all.width * 2) / 2;
        return [el.className || "off",at(box.left),at(box.right)];
      });
    }));
    assert.deepEqual(boxes[0],[["seen",0,14]]);
    assert.deepEqual(boxes[1],[["seen",0,24],["gap",12,18],["off",18,20]]);
    assert.deepEqual(boxes[4],[["seen",0,24],["off",0,6]]);
    assert.deepEqual(boxes[5],[["seen",0,24],["off",22,24]]);
    assert.deepEqual(boxes[7],[["seen",14,24]]);
    const marks = records.locator(".day button");
    assert.equal(await marks.first().getAttribute("aria-label"),"Dec 28, 18:00 – 20:00, 2 h 00 min");
    await marks.nth(1).focus();
    await page.keyboard.press("Enter");
    const chosen = () => page.evaluate(() => [...card.shadowRoot.querySelectorAll(".day button")].map(b => b.ariaPressed));
    assert.deepEqual(await chosen(),["false","true","true"]);
    assert.match(await records.innerText(),/Dec 24, 22:00 – Dec 25, 06:00\s+8 h 00 min/);
    assert.equal(await page.evaluate(() => card.shadowRoot.activeElement.ariaPressed),"true");
    await page.keyboard.press("Enter");
    assert.deepEqual(await chosen(),["false","false","false"]);
    assert.match(await records.innerText(),/Choose an outage for details/);
    // Days with 25 and 23 hours fill the row, and the totals stay in real hours.
    for (const [now,rows,row] of [
      ["2026-10-27T12:00:00Z",[["2026-10-01T00:00:00Z","on"],["2026-10-24T21:00:00Z","off"],["2026-10-25T22:00:00Z","on"]],"Sun 25 25.0 h"],
      ["2026-03-31T12:00:00Z",[["2026-03-01T00:00:00Z","on"],["2026-03-28T22:00:00Z","off"],["2026-03-29T21:00:00Z","on"]],"Sun 29 23.0 h"]
    ]) {
      const days = await draw("Europe/Kyiv",now,rows);
      assert.equal(days.length,8);
      assert(days.includes(row),days.join());
      assert.equal(await marks.count(),1);
      assert.equal(await marks.evaluate(el => el.style.width),"100%");
    }

    // Wrong settings explain themselves. Failed history does too.
    const shown = async options => {
      await page.evaluate(options => card.setConfig({...config,...options}),options);
      return face.innerText();
    };
    assert.match(await shown({grid:""}),/Select Grid availability/);
    assert.match(await shown({soc:"sensor.missing"}),/Select a battery charge sensor/);
    assert.match(await shown({grid_frequency:"sensor.inverter_battery"}),/Select a grid frequency sensor/);
    assert.match(await shown({min_outage_minutes:-1}),/Shortest outage to show/);
    await page.evaluate(() => {
      ha.connection = {};
      ha.callApi = async () => { throw Error("Recorder unavailable"); };
      card.setConfig(config);
    });
    await records.getByText(/Grid history unavailable/).waitFor();

    // Visual editor.
    await page.evaluate(() => {
      window.editor = Card.getConfigElement();
      editor.setConfig(config);
      editor.hass = ha;
      editor.addEventListener("config-changed",e => { window.result = e.detail.config; });
      document.body.append(editor);
    });
    const apply = page.getByRole("button",{name:"Apply settings"});
    assert(await apply.isEnabled());
    await page.getByLabel(/Battery charge/).selectOption("");
    await page.getByLabel(/Grid frequency/).selectOption("sensor.inverter_grid_frequency");
    await page.getByLabel(/Hide outages shorter than/).fill("5");
    await page.getByRole("checkbox",{name:/restoration estimate/}).check();
    await apply.click();
    assert.deepEqual(await page.evaluate(() => result),{type:"custom:" + type,grid:"binary_sensor.inverter_grid",
      soc:"",grid_frequency:"sensor.inverter_grid_frequency",min_outage_minutes:5,estimate_restoration:true});
    await page.getByLabel("Grid availability").selectOption("");
    assert(await apply.isDisabled());
    await page.getByRole("button",{name:"Detect sensors"}).click();
    assert(await apply.isEnabled());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);

    assert.deepEqual(errors,[]);
    console.log("PASS separate outage card, shared history, grid changes, optional battery and editor");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
