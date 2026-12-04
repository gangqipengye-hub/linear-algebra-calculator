// Run after npm run build with Playwright and a local Chromium installation:
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROMIUM_PATH=/path/to/chromium node --test tests/mobile-workbench.browser.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = "https://appassets.androidplatform.net";
const activity = await readFile(new URL("../android/app/src/main/java/io/github/gangqipengyehub/kotomino/MainActivity.java", import.meta.url), "utf8");
const nativeBack = activity.match(/evaluateJavascript\("""([\s\S]*?)"""/)[1];
let browser;

before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }); });
after(async () => { await browser?.close(); });

async function openApp(t, viewport = { width: 393, height: 852 }) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
  t.after(() => context.close());
  const external = [], errors = [];
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || !url.pathname.startsWith("/assets/")) {
      external.push(url.href);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL("../dist/" + url.pathname.slice(8), import.meta.url)) });
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(origin + "/assets/index.html");
  await page.getByRole("button", { name: "载入示例", exact: true }).waitFor();
  t.after(() => {
    assert.deepEqual(external, [], "the workbench must use bundled local resources");
    assert.deepEqual(errors, [], "no unhandled page errors");
  });
  return page;
}

async function example(page, name) {
  await page.getByRole("button", { name: "载入示例", exact: true }).tap();
  await page.getByRole("button", { name: new RegExp(name) }).tap();
}

async function assertCellVisible(page) {
  const bounds = await page.evaluate(() => {
    const cell = document.querySelector("[data-keypad-active]").getBoundingClientRect();
    const stage = document.querySelector(".matrix-stage").getBoundingClientRect();
    return {
      top: cell.top, bottom: cell.bottom, left: cell.left, right: cell.right,
      highest: document.querySelector(".topbar").getBoundingClientRect().bottom,
      lowest: document.querySelector(".matrix-keypad").getBoundingClientRect().top,
      stageLeft: stage.left + 33, stageRight: stage.right,
      overflow: document.documentElement.scrollWidth > innerWidth
    };
  });
  assert.ok(bounds.top >= bounds.highest, JSON.stringify(bounds));
  assert.ok(bounds.bottom <= bounds.lowest, JSON.stringify(bounds));
  assert.ok(bounds.left >= bounds.stageLeft - 1 && bounds.right <= bounds.stageRight + 1, JSON.stringify(bounds));
  assert.equal(bounds.overflow, false);
}

test("invalid input opens the correct matrix and cell, then clears when corrected", async t => {
  const page = await openApp(t);
  await example(page, "两个矩阵相乘");
  await page.getByRole("button", { name: "矩阵 B", exact: true }).tap();
  const invalid = page.getByRole("textbox", { name: "矩阵 B 第 2 行第 1 列", exact: true });
  await invalid.fill("1/0");
  await page.getByRole("button", { name: "矩阵 A", exact: true }).tap();
  await page.getByRole("button", { name: "开始计算", exact: true }).tap();
  await page.locator('[aria-invalid="true"]').waitFor();
  assert.equal(await page.getByRole("button", { name: "矩阵 B", exact: true }).getAttribute("aria-pressed"), "true");
  assert.equal(await invalid.getAttribute("aria-invalid"), "true");
  assert.match(await page.locator("#matrixInputError").textContent(), /矩阵 B 第 2 行第 1 列.*分母必须为非零/);
  await page.waitForFunction(() => document.activeElement?.dataset.row === "1" && document.activeElement?.dataset.column === "0");
  await assertCellVisible(page);
  await page.locator(".keypad-keys").getByRole("button", { name: "1", exact: true }).tap();
  assert.equal(await invalid.inputValue(), "1");
  assert.equal(await page.locator('[aria-invalid="true"]').count(), 0);
  await page.locator(".keypad-move").getByRole("button", { name: "计算", exact: true }).tap();
  await page.locator(".result-box .matrix-display").waitFor();
  assert.deepEqual(await page.locator(".result-box .matrix-display span").allTextContents(), ["16", "3", "7", "-5"]);
});

test("empty input and invalid vector b are located without losing the matrix", async t => {
  const page = await openApp(t, { width: 320, height: 640 });
  await example(page, "解二元方程组");
  await page.getByRole("button", { name: "向量 b", exact: true }).tap();
  const invalid = page.getByRole("textbox", { name: "向量 b 第 2 行第 1 列", exact: true });
  await invalid.fill("");
  await page.getByRole("button", { name: "矩阵 A", exact: true }).tap();
  await page.getByRole("button", { name: "开始计算", exact: true }).tap();
  await page.locator('[aria-invalid="true"]').waitFor();
  assert.equal(await invalid.getAttribute("aria-invalid"), "true");
  assert.match(await page.locator("#matrixInputError").textContent(), /向量 b 第 2 行第 1 列/);
  await assertCellVisible(page);
  await page.locator(".keypad-keys").getByRole("button", { name: "1", exact: true }).tap();
  await page.locator(".keypad-move").getByRole("button", { name: "计算", exact: true }).tap();
  await page.getByText("x₁ = 2", { exact: true }).waitFor();
  assert.equal(await page.getByText("x₂ = 1", { exact: true }).count(), 1);
});

test("switching operations also locates an invalid value in matrix B", async t => {
  const page = await openApp(t);
  await example(page, "两个矩阵相乘");
  await page.getByRole("button", { name: "矩阵 B", exact: true }).tap();
  const invalid = page.getByRole("textbox", { name: "矩阵 B 第 2 行第 2 列", exact: true });
  await invalid.fill("bad");
  await page.getByRole("button", { name: "切换运算", exact: true }).tap();
  await page.locator(".operation-picker").getByRole("button", { name: /矩阵加法/ }).tap();
  await page.locator('[aria-invalid="true"]').waitFor();
  assert.equal(await invalid.getAttribute("aria-invalid"), "true");
  assert.equal(await page.getByRole("button", { name: "矩阵 B", exact: true }).getAttribute("aria-pressed"), "true");
  await page.locator("[data-keypad-active]").waitFor();
  await assertCellVisible(page);
});

test("exact matrix results can be reused, saved and calculated again", async t => {
  const page = await openApp(t);
  await example(page, "求二阶矩阵的逆");
  const expected = ["3/10", "-1/10", "-1/5", "2/5"];
  assert.deepEqual(await page.locator(".result-box .matrix-display span").allTextContents(), expected);
  await page.getByRole("button", { name: "结果填入矩阵 A", exact: true }).tap();
  assert.deepEqual(await page.locator(".matrix-editor input").evaluateAll(inputs => inputs.map(input => input.value)), expected);
  assert.equal(await page.locator(".result-box").count(), 0, "old results must not describe newly replaced input");
  await page.reload();
  await page.getByRole("button", { name: "开始计算", exact: true }).waitFor();
  assert.deepEqual(await page.locator(".matrix-editor input").evaluateAll(inputs => inputs.map(input => input.value)), expected);
  await page.getByRole("button", { name: "开始计算", exact: true }).tap();
  await page.locator(".result-box .matrix-display").waitFor();
  assert.deepEqual(await page.locator(".result-box .matrix-display span").allTextContents(), ["4", "1", "2", "3"]);
});

test("Android back closes overlays before returning from history, preserving the draft", async t => {
  const page = await openApp(t);
  await page.getByRole("button", { name: "开始计算", exact: true }).tap();
  const inputs = await page.locator(".matrix-editor input").evaluateAll(items => items.map(item => item.value));
  await page.getByRole("button", { name: "历史", exact: true }).tap();
  await page.getByRole("heading", { name: "计算历史", exact: true }).waitFor();
  await page.getByRole("button", { name: "清空历史", exact: true }).tap();
  assert.equal(await page.evaluate(nativeBack), true);
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  assert.equal(await page.getByRole("heading", { name: "计算历史", exact: true }).count(), 1);
  assert.equal(await page.locator(".history-list .list-row").count(), 1);
  assert.equal(await page.evaluate(nativeBack), true);
  await page.getByRole("heading", { name: "矩阵输入", exact: true }).waitFor();
  assert.deepEqual(await page.locator(".matrix-editor input").evaluateAll(items => items.map(item => item.value)), inputs);
  await page.locator(".matrix-editor input").first().tap();
  assert.equal(await page.evaluate(nativeBack), true);
  await page.locator(".matrix-keypad").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(nativeBack), false, "only an unobstructed workbench can request Activity finish");
});

test("history starts at its latest entry after leaving a scrolled workbench", async t => {
  const page = await openApp(t);
  await page.evaluate(() => {
    const A = [["2", "1", "0"], ["1", "3", "1"], ["0", "1", "2"]];
    localStorage.setItem("matrixstudio.history.v1", JSON.stringify(Array.from({ length: 30 }, (_, index) => ({
      op: "det", A, sig: "fixture-" + index, at: Date.now() - index * 60000, summary: "8"
    }))));
  });
  await page.reload();
  await page.locator(".steps-panel").waitFor();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  assert.ok(await page.evaluate(() => scrollY > 200));
  await page.getByRole("button", { name: "历史", exact: true }).tap();
  await page.getByRole("heading", { name: "计算历史", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.equal(await page.locator(".history-list .list-row").count(), 30);
  assert.ok((await page.locator(".history-list .list-row").first().boundingBox()).y > 60);
});

for (const viewport of [{ width: 320, height: 640 }, { width: 640, height: 320 }, { width: 740, height: 280 }, { width: 852, height: 393 }]) {
  test(`keypad fits ${viewport.width}×${viewport.height} and keeps a wide matrix cell visible`, async t => {
    const page = await openApp(t, viewport);
    await page.getByRole("combobox", { name: "矩阵 A行数", exact: true }).selectOption("8");
    await page.getByRole("combobox", { name: "矩阵 A列数", exact: true }).selectOption("8");
    const last = page.getByRole("textbox", { name: "矩阵 A 第 8 行第 8 列", exact: true });
    await last.tap();
    await page.locator(".matrix-keypad").waitFor();
    await assertCellVisible(page);
    const clipped = await page.locator(".matrix-keypad").evaluate(tray => {
      const rect = tray.getBoundingClientRect();
      return [...tray.querySelectorAll("button")].filter(button => {
        const box = button.getBoundingClientRect();
        return box.top < rect.top || box.bottom > Math.min(rect.bottom, innerHeight) + 1;
      }).map(button => button.textContent);
    });
    assert.deepEqual(clipped, [], "all keypad controls must be visible without internal scrolling");
    for (const name of ["负号", "1", "分数线", "3"]) {
      await page.locator(".keypad-keys").getByRole("button", { name, exact: true }).tap();
    }
    assert.equal(await last.inputValue(), "-1/3");
    await page.locator(".keypad-move").getByRole("button", { name: "上一格", exact: true }).tap();
    for (const name of ["1", "科学计数法 e", "负号", "3"]) {
      await page.locator(".keypad-keys").getByRole("button", { name, exact: true }).tap();
    }
    assert.equal(await page.getByRole("textbox", { name: "矩阵 A 第 8 行第 7 列", exact: true }).inputValue(), "1e-3");
    await assertCellVisible(page);
  });
}
