import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";

test("本人の2端末で教材を同期し、解除後は端末データを保持する", async ({
  browser,
  page,
  baseURL,
}) => {
  test.setTimeout(55000);
  const endpoint = "https://duo-private.6hm8jp7tv6.workers.dev";
  let remote,
    revision = 0;
  const second = await browser.newPage({ baseURL, serviceWorkers: "block" });
  try {
    for (const device of [page, second]) {
      const code = randomBytes(32).toString("base64url");
      const token = randomBytes(32).toString("base64url");
      let challenge;
      await device.route(endpoint + "/auth/login?*", (route) => {
        challenge = new URL(route.request().url()).searchParams.get("sync");

        return route.fulfill({
          contentType: "text/html",
          body:
            '<script>location.replace("' +
            baseURL +
            (device === second ? "/#hub/sync" : "/#duo-sync=" + code) +
            '")</script>',
        });
      });
      await device.route(endpoint + "/auth/sync", async (route) => {
        const req = route.request();
        const headers = {
          "Access-Control-Allow-Origin": baseURL,
          "Access-Control-Expose-Headers": "ETag",
          "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
          "Access-Control-Allow-Headers":
            "Authorization, Content-Type, If-Match, If-None-Match",
        };
        if (req.method() === "OPTIONS")
          return route.fulfill({ headers, status: 204 });
        if (req.method() === "POST") {
          const input = req.postDataJSON();
          expect(input.code).toBe(code);
          expect(
            createHash("sha256").update(input.verifier).digest("base64url"),
          ).toBe(challenge);
          return route.fulfill({
            headers,
            json: {
              token,
              login: "sample-user",
              expires: Date.now() + 3600000,
            },
          });
        }
        expect(req.headers().authorization).toBe("Bearer " + token);
        if (req.method() === "PUT") {
          expect(req.headers()["if-match"]).toBe('"' + revision + '"');
          remote = req.postDataBuffer();
          const content = gunzipSync(remote).toString();
          expect(content).not.toContain(token);
          revision++;
        }
        if (
          req.method() === "GET" &&
          req.headers()["if-none-match"] === '"' + revision + '"'
        )
          return route.fulfill({
            headers: { ...headers, ETag: '"' + revision + '"' },
            status: 304,
          });
        const body = req.method() === "GET" && remote ? remote : null;
        return route.fulfill({
          headers: { ...headers, ETag: '"' + revision + '"' },
          status: body ? 200 : 204,
          ...(body ? { body } : {}),
        });
      });
      if (device === page) {
        await page.goto("/#hub/transfer");
        await page.locator("[name=text]").fill(
          JSON.stringify([
            {
              kind: "word",
              number: 10,
              en: "sample",
              ja: "架空の例",
              favorite: true,
            },
          ]),
        );
        await page.getByRole("button", { name: "取り込み前に確認" }).click();
        await page.getByRole("button", { name: "この内容を登録" }).click();
        await expect(page.locator("#lib-count")).toContainText("1問");
        await page.goto("/#hub/ten");
        await page.locator("[data-ten-choice]").first().click();
        await expect(page.locator("#ten-next")).toBeVisible();
      }
      await device.goto("/#hub/settings");
      await device.getByRole("link", { name: /アカウント同期/ }).click();
      await expect(device.locator("#sync-login")).toBeVisible();
      expect(
        await device.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await device.locator("#sync-login").click();
      if (device === second) {
        await second.locator("#sync-finish input").fill(code);
        await second.locator("#sync-finish button").click();
      }
      await expect(device.locator(".sync-panel [role=status]")).toHaveText(
        "同期が完了しました。",
        { timeout: 10000 },
      );
      await expect(device.locator(".sync-panel")).toContainText("@sample-user");
      expect(device.url()).toBe(baseURL + "/#hub/sync");
      expect(revision).toBe(1);
    }
    await second.goto("/#hub/tenlog");
    await expect(second.locator(".ten-day")).toContainText("/ 1 問正解");
    await second.goto("/#hub/manage");
    await expect(second.locator("#lib-list")).toContainText("sample");
    await second.locator("#lib-list a").click();
    await expect(second.locator("[name=answer]")).toHaveValue("架空の例");
    await second.locator("[name=question]").fill("changed sample");
    await second.locator("#edit-item button.primary").click();
    await expect.poll(() => revision, { timeout: 10000 }).toBe(2);
    await page.goto("/#hub/home");
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              new Promise((resolve) => {
                const req = indexedDB.open("duo-personal");
                req.onsuccess = () => {
                  const query = req.result
                    .transaction("state")
                    .objectStore("state")
                    .get("current");
                  query.onsuccess = () => {
                    resolve(query.result.items[0].en);
                    req.result.close();
                  };
                };
              }),
          ),
        { timeout: 8500 },
      )
      .toBe("changed sample");
    await second.goto("/#hub/sync");
    await second.locator("#sync-now").click();
    await expect(second.locator(".sync-panel [role=status]")).toHaveText(
      "同期が完了しました。",
    );
    expect(revision).toBe(2);
    await second.locator("#sync-stop").click();
    await expect(second.locator("#sync-login")).toBeVisible();
    await second.goto("/#hub/manage");
    await expect(second.locator("#lib-list")).toContainText("sample");
  } finally {
    await second.close();
  }
});

test("別ブラウザでの認証は連携コードだけを表示する", async ({ page }) => {
  const code = randomBytes(32).toString("base64url");
  let attempted = false;
  await page.route("**/auth/sync", (route) => {
    attempted = true;
    return route.abort();
  });
  await page.goto("/#duo-sync=" + code);
  await expect(page.locator("#sync-code")).toHaveValue(code);
  expect(page.url()).not.toContain(code);
  expect(attempted).toBe(false);
});
