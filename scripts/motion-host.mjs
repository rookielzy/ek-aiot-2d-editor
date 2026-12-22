import { chromium } from "playwright-core";
import assert from "node:assert/strict";
assert.ok(process.argv.length >= 4, "Pass Vue and React playground URLs");
const browser = await chromium.launch({ channel: process.env.CHANNEL || "msedge" });
try {
  for (const url of process.argv.slice(2)) {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(60000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.method() !== "GET") errors.push(r.url());
    });
    await page.goto(url + "?demo=motion-host");
    const panel = page.locator(".station-controls");
    const click = (name) => panel.getByRole("button", { name, exact: true }).click();
    const check = async (text) => {
      try {
        await panel.getByText(text, { exact: false }).first().waitFor();
      } catch (e) {
        console.log(await panel.innerText(), errors);
        throw e;
      }
    };
    await check("running / running");
    await check("old-pump");
    await check("redacted");
    for (const mode of ["display", "preview"]) {
      await panel.locator("select").first().selectOption(mode);
      await click("修复引用");
      await check("read-only");
      await check("old-pump");
      await click("暂停");
      await check("paused");
      await click("继续");
    }
    await click("模拟停机");
    await check("stopped / stopped");
    await click("恢复推送");
    await check("running / running");
    await click("模拟停机");
    await check("stopped / stopped");
    await panel.locator("select").last().selectOption("offline");
    await check("stopped / stopped");
    await panel.locator("select").first().selectOption("display");
    await check("live · empty / empty");
    await panel.locator("select").last().selectOption("running");
    await check("running / running");
    await panel.locator("select").first().selectOption("edit");
    await click("修复引用");
    await check("changed");
    await check("pump → valve");
    await panel.locator("select").first().selectOption("display");
    await click("注册试播");
    await check("frame 50%");
    await click("移除效果");
    await check("disposed");
    await click("静态");
    await check("static · manual");
    await click("动态");
    await click("定位阀门");
    await check("host × 1");
    await check("locate · complete");
    await click("重建");
    await check("host × 0");
    await check("running / running");
    await click("定位阀门");
    await check("host × 1");
    await panel.locator("select").last().selectOption("offline");
    await check("empty / empty");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url + "?demo=motion-host&lang=en");
    await check("running / running");
    await panel.getByRole("button", { name: "Pause", exact: true }).press("Enter");
    await check("paused");
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.deepEqual(errors, []);
    console.log(url, await panel.innerText());
    await page.close();
  }
} finally {
  await browser.close();
}
