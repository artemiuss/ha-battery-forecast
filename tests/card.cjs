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
    await page.setContent('<body style="margin:14px;background:#eff4f7"></body>');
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
    await page.waitForTimeout(100);
    assert.match(await text(),/12 h 20 min/);
    assert.match(await text(),/1 h 01 min/);
    assert.match(await text(),/15 min average/);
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
    await page.evaluate(() => document.body.append(editor));
    const apply = page.getByRole("button",{name:"Apply settings"});
    assert(await apply.isEnabled());
    await apply.click();
    assert.equal(await page.evaluate(() => result.type),"custom:" + type);
    await page.locator("select").first().selectOption("");
    assert(await apply.isDisabled());
    await page.getByRole("button",{name:"Detect sensors"}).click();
    assert(await apply.isEnabled());
    await page.locator("summary").click();
    await page.getByLabel("Taper begins (%)").fill("100");
    assert(await apply.isDisabled());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log("PASS dashboard card, discovery, editor validation and unavailable readings");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
