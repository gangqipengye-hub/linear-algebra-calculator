// Run after npm run build with a local Playwright/Chromium installation:
// PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs CHROMIUM_PATH=/path/to/chromium node --test tests/spectrum-offline.browser.mjs
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = "https://appassets.androidplatform.net";
const mathScript = "spectrum-math.js";
const mathStyles = "spectrum-math.css";
const isMathAsset = file => file === mathScript || file === mathStyles;
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => { await browser?.close(); });

async function openApp(t, { viewport, hasTouch = false, intercept = () => false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch });
  t.after(() => context.close());
  const mathRequests = [];
  const external = [];
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !url.pathname.startsWith("/assets/")) {
      external.push(url.href);
      return route.abort();
    }
    const path = url.pathname.slice("/assets/".length);
    const file = path.split("/").at(-1);
    if (isMathAsset(file)) {
      mathRequests.push({ file, retry: url.searchParams.get("retry") });
      if (await intercept(file, route)) return;
    }
    return route.fulfill({ path: fileURLToPath(new URL("../dist/" + path, import.meta.url)) });
  });
  const page = await context.newPage();
  await page.goto(origin + "/assets/index.html");
  await page.getByRole("button", { name: "载入示例" }).waitFor();
  assert.deepEqual(mathRequests, [], "KaTeX stays out of the startup requests");
  t.after(() => assert.deepEqual(external, [], "all resources must be local assets"));
  return { page, mathRequests };
}

async function openSpectrum(page) {
  await page.getByRole("button", { name: "载入示例" }).click();
  await page.getByRole("button", { name: /二阶矩阵的特征值与对角化/ }).click();
  return page.locator(".spectrum-panel");
}

async function reopenSpectrum(page, panel) {
  await page.getByRole("button", { name: "历史", exact: true }).click();
  await panel.waitFor({ state: "detached" });
  await page.getByRole("button", { name: "计算器", exact: true }).click();
  await panel.waitFor();
}

async function checkDiagram(page, keyboardKey, expectedProgress) {
  await page.getByRole("tab", { name: "图解" }).click();
  const slider = page.getByRole("slider", { name: /变换进度/ });
  const polygon = page.locator(".graph-image");
  const before = await polygon.getAttribute("points");
  await slider.press(keyboardKey);
  await page.waitForFunction(value => document.querySelector(".spectrum-scrub output")?.textContent === value, expectedProgress);
  assert.notEqual(await polygon.getAttribute("points"), before);
}

async function checkDiagramPresets(page, touch) {
  const slider = page.getByRole("slider", { name: "变换进度" });
  const initial = page.getByRole("button", { name: "初始", exact: true });
  const transformed = page.getByRole("button", { name: "变换后", exact: true });
  const activate = locator => touch ? locator.tap() : locator.click();
  await activate(transformed);
  assert.equal(await slider.inputValue(), "100");
  assert.equal(await transformed.getAttribute("aria-pressed"), "true");
  const transformedPoints = await page.locator(".graph-image").getAttribute("points");
  await activate(initial);
  assert.equal(await slider.inputValue(), "0");
  assert.equal(await initial.getAttribute("aria-pressed"), "true");
  const initialPoints = await page.locator(".graph-image").getAttribute("points");
  assert.equal(initialPoints, await page.locator(".graph-unit").getAttribute("points"));
  assert.notEqual(initialPoints, transformedPoints);
}

for (const failedAsset of [mathScript, mathStyles]) {
  test(`${failedAsset} failure, retry and repeated entry`, { timeout: 20000 }, async t => {
    let fail = true;
    const touch = failedAsset === mathStyles;
    const { page, mathRequests } = await openApp(t, {
      viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      hasTouch: touch,
      async intercept(file, route) {
        if (file !== failedAsset || !fail) return false;
        await route.fulfill({ status: 404 });
        return true;
      }
    });
    const panel = await openSpectrum(page);
    const retry = panel.getByRole("button", { name: "重试公式排版" });
    const stylesheet = page.locator('link[href*="spectrum-math.css"]');
    await retry.waitFor();
    assert.equal(await stylesheet.count(), 0);
    assert.equal(await panel.getByText("λ = 2", { exact: true }).count(), 1);
    assert.equal(await panel.getByText("P = [[1, 1], [0, -1]]", { exact: true }).count(), 1);
    assert.deepEqual(await panel.locator(".spectrum-stats dd").allTextContents(), ["3", "2"]);
    await page.getByRole("tab", { name: "推导" }).click();
    assert.equal(await panel.getByText("p(λ) = det(λI − A) = λ²-3λ+2", { exact: true }).count(), 1);
    assert.equal(await panel.getByText("λ = (tr(A) ± √Δ) / 2", { exact: true }).count(), 1);
    await reopenSpectrum(page, panel);
    await retry.waitFor();
    assert.equal(mathRequests.length, 2);
    await checkDiagram(page, "Home", "0%");
    assert.equal(await panel.getByText("det(A) = 2", { exact: true }).count(), 1);
    await checkDiagramPresets(page, touch);

    if (failedAsset === mathStyles) {
      await Promise.all([
        page.waitForRequest(request => new URL(request.url()).search === "?retry=1" && request.url().includes(mathStyles)),
        retry.click()
      ]);
      await retry.waitFor();
      assert.equal(await stylesheet.count(), 0);
    }
    fail = false;
    await retry.click();
    await panel.locator(".katex").waitFor();
    assert.equal(await panel.locator(".spectrum-scrub output").textContent(), "0%");
    assert.equal(await stylesheet.count(), 1);
    await checkDiagram(page, "End", "100%");

    const assets = [mathScript, mathStyles];
    for (const file of assets) {
      assert.deepEqual(mathRequests.filter(request => request.file === file).map(request => request.retry),
        failedAsset === mathStyles ? [null, "1", "2"] : [null, "1"]);
    }
    const requestCount = mathRequests.length;
    await reopenSpectrum(page, panel);
    await panel.locator(".katex").first().waitFor();
    assert.equal(mathRequests.length, requestCount);
    assert.equal(await stylesheet.count(), 1);
  });
}

test("a pending renderer leaves the graph interactive and times out to retry", { timeout: 20000 }, async t => {
  const { page } = await openApp(t, { intercept: file => file === mathScript });
  const panel = await openSpectrum(page);
  await panel.getByText("正在加载公式排版…").waitFor();
  await checkDiagram(page, "Home", "0%");
  await panel.getByRole("button", { name: "重试公式排版" }).waitFor({ timeout: 12000 });
  assert.equal(await panel.getByText("det(A) = 2", { exact: true }).count(), 1);
  assert.equal(await panel.locator(".spectrum-scrub output").textContent(), "0%");
});

test("the narrow-screen diagram shows exact area and orientation at each stage", { timeout: 15000 }, async t => {
  const { page } = await openApp(t, { viewport: { width: 320, height: 700 }, hasTouch: true });
  await openSpectrum(page);
  await page.getByRole("button", { name: "文本输入", exact: true }).tap();
  await page.getByRole("textbox", { name: "矩阵 A", exact: true }).fill("-1 0\n0 1");
  await page.getByRole("button", { name: "填入矩阵 A", exact: true }).tap();
  await page.getByRole("button", { name: "开始计算", exact: true }).tap();
  await page.getByRole("tab", { name: "图解" }).tap();

  const slider = page.getByRole("slider", { name: "变换进度" });
  const metrics = page.locator(".spectrum-graph-metrics dd");
  assert.deepEqual(await metrics.allTextContents(), ["1", "方向翻转"]);
  await page.getByRole("button", { name: "初始", exact: true }).tap();
  assert.deepEqual(await metrics.allTextContents(), ["1", "方向保持"]);
  for (let step = 0; step < 5; step++) await slider.press("PageUp");
  assert.equal(await slider.inputValue(), "50");
  assert.deepEqual(await metrics.allTextContents(), ["0", "图形退化"]);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});
