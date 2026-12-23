// The phone app's web build against the real server, side by side with the web panel.
// Usage: node e2e/mobile.mjs <expo-web-export-dir> [screenshot-dir]
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), [, , web, shots] = process.argv, port = 8014, base = `http://127.0.0.1:${port}`;
if (shots) mkdirSync(shots, { recursive: true });
let failed = 0;
const ok = (n, c, info = "") => { if (!c) failed++; console.log(c ? "  ok  " : " FAIL ", n, c ? "" : info); };
const serve = () => spawn(join(root, "backend/.venv/bin/python"), [join(root, "e2e/server.py"), String(port)], { stdio: ["ignore", "inherit", "inherit"] });
const server = serve();
for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ } if (i > 80) throw new Error("no server"); await new Promise((r) => setTimeout(r, 200)); }
const browser = await chromium.launch();
const MIME = { ".html": "text/html", ".js": "text/javascript", ".ttf": "font/ttf", ".png": "image/png", ".ico": "image/x-icon" };
const watch = (p, who) => { p.setDefaultTimeout(8000); p.on("pageerror", (e) => ok(`${who} page error`, false, e.message)); p.on("console", (m) => { if (m.type() === "error" && !/status of 4|ERR_INTERNET|ERR_FAILED|WebSocket/.test(m.text())) ok(`${who} console`, false, m.text().slice(0, 300)); }); return p; };
try {
  const pc = await browser.newContext({ locale: "ru-RU", viewport: { width: 1440, height: 900 }, baseURL: base }), a = watch(await pc.newPage(), "panel"), post = (u, data) => pc.request.post(u, { data });
  await post("/api/auth/register", { email: "o@example.com", password: "very long password", channel_name: "Айгерим LIVE", slug: "aigerim" }).then(async (r) => { if (!r.ok()) throw new Error(await r.text()); });
  await post("/api/channel/operator");
  await a.goto("/app/devices");
  const [res] = await Promise.all([a.waitForResponse((r) => r.url().endsWith("/api/pair") && r.request().method() === "POST"), a.getByRole("button", { name: "Показать QR-код" }).click()]);
  const secret = (await res.json()).url.split("#")[1];

  const ph = await browser.newContext({ ...devices["Pixel 7"], locale: "ru-RU", timezoneId: "Asia/Almaty", permissions: ["local-network-access"] }); // fulfilled pages count as public to Chromium
  // On this context every page is the phone app; only /api and /ws reach the server.
  await ph.route((u) => u.origin === base && !u.pathname.startsWith("/api"), (r) => {
    const f = join(web, normalize(decodeURIComponent(new URL(r.request().url()).pathname)));
    const file = existsSync(f) && statSync(f).isFile() ? f : join(web, "index.html");
    return r.fulfill({ contentType: MIME[extname(file)] ?? "application/octet-stream", body: readFileSync(file) });
  });
  await ph.route(/i\.ytimg\.com/, (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#2a5d6e"/><stop offset="1" stop-color="#d9824a"/></linearGradient></defs><rect width="120" height="120" fill="url(#a)"/></svg>' }));
  const m = watch(await ph.newPage(), "phone"), snap = async (n, full) => { if (shots) { await m.waitForTimeout(350); await m.screenshot({ path: join(shots, `${n}.png`) }); } };
  await m.goto(`${base}/`);
  await m.getByText("Эфир под рукой").waitFor();
  await snap("60-connect");
  await m.goto("about:blank");
  await m.goto(`${base}/pair#${secret}`);
  await m.getByRole("button", { name: "Подключить", exact: true }).click();
  const code = (await a.locator(".text-lime.font-mono").innerText()).trim();
  await m.getByText(code).waitFor();
  ok("both screens show the same code", /^\d{4}$/.test(code), code);
  await snap("61-code");
  await a.getByRole("button", { name: "Код совпадает" }).click();
  await m.getByRole("button", { name: /^PAUSE/ }).waitFor();
  await m.getByText(/ПК на связи/).waitFor();
  ok("the phone is connected and sees the computer", true);

  for (const [n, sum, msg] of [["Әлия", 1_200_000, "За самый уютный эфир"], ["Нұрлан", 750_000, ""], ["Бекзат", 520_000, ""], ["dana_live", 50_000, "Привет"]]) await post("/api/donations", { donor_name: n, amount_minor: sum, message: msg });
  await m.getByText("dana_live").first().waitFor();
  ok("a donation appears without reloading", true);
  await m.getByRole("button", { name: "Начать эфир" }).click();
  await m.getByLabel("Название").fill("Вечерний эфир");
  await m.getByRole("button", { name: "Начать эфир" }).last().click();
  await m.getByRole("button", { name: "Завершить эфир" }).waitFor();
  await a.getByText("Вечерний эфир").first().waitFor();
  ok("the stream started from the phone", true);
  await post("/api/donations", { donor_name: "TimurKZ", amount_minor: 350_000 });
  await m.waitForTimeout(4800);
  await snap("62-home");
  await m.getByRole("button", { name: /^PAUSE/ }).click();
  await m.getByText(/Компьютер ответил за \d+ мс/).waitFor();
  await a.getByText("PAUSED").waitFor();
  ok("PAUSE is confirmed by the computer", true);
  await post("/api/donations", { donor_name: "Во время паузы", amount_minor: 100_000 });
  await m.getByText("Во время паузы").first().waitFor();
  await m.waitForTimeout(4800);
  await snap("63-paused");
  await a.getByRole("button", { name: "Возобновить систему" }).click();
  await m.getByRole("button", { name: /^PAUSE/ }).waitFor();
  ok("RESUME on the computer reaches the phone", true);

  // A lost answer must not run the command twice.
  let lost = 0;
  await ph.route("**/api/control/commands", async (r) => { if (r.request().method() === "POST" && !lost++) { await r.fetch(); return r.abort(); } return r.continue(); });
  await m.getByRole("tab", { name: "Ещё" }).click();
  await m.getByRole("button", { name: "Новая" }).click();
  await m.getByLabel("На что собираем").fill("Новый микрофон");
  await m.getByLabel("Сумма, ₸").fill("50 000");
  await m.getByRole("button", { name: "Сохранить" }).click();
  await m.getByText("Новый микрофон").first().waitFor();
  await m.waitForTimeout(1500);
  const st = async () => (await pc.request.get("/api/control/state")).json();
  ok("a retried command runs once", lost >= 2 && (await st()).goals.length === 1, `${lost} ${(await st()).goals.length}`);
  await ph.unroute("**/api/control/commands");
  await m.getByRole("button", { name: "Громкость алертов: тише" }).click();
  await m.getByRole("switch", { name: "Показывать алерты" }).click();
  await m.waitForTimeout(1300);
  const s = await st();
  ok("volume and alerts switch are saved", !s.alerts.enabled && s.alerts.volume === 60, JSON.stringify(s.alerts));
  await m.getByRole("switch", { name: "Показывать алерты" }).click();
  await m.waitForTimeout(500);
  await snap("64-more");
  await m.getByRole("button", { name: "История команд" }).click();
  await m.getByText("Выключить алерты").waitFor();

  const v = await browser.newContext({ baseURL: base }), v2 = await browser.newContext({ baseURL: base });
  for (const [id, who] of [["aaaaaaaaaaa", v], ["bbbbbbbbbbb", v], ["ccccccccccc", v2]]) { const r = await who.request.post("/api/public/aigerim/music", { data: { url: `https://youtu.be/${id}`, requested_by: "Нұрлан" } }); if (!r.ok()) ok("viewer request", false, await r.text()); }
  await m.getByRole("tab", { name: "Музыка" }).click();
  await m.getByRole("button", { name: "Одобрить Ночной город" }).click();
  await m.getByRole("button", { name: "Одобрить Степной ветер" }).click();
  await m.getByRole("button", { name: "Одобрить Степной ветер" }).waitFor({ state: "detached" });
  await m.getByRole("button", { name: "Включить" }).click().catch(() => undefined);
  await m.waitForTimeout(700);
  await snap("65-music");
  await m.getByRole("button", { name: "Отклонить Последний рейс" }).click();
  await m.getByRole("button", { name: "Отклонить Последний рейс" }).waitFor({ state: "detached" });
  if (await m.getByRole("button", { name: "Следующий" }).count()) await m.getByRole("button", { name: "Следующий" }).click();
  ok("music is moderated from the phone", !(await st()).music.pending.length);

  await m.getByRole("tab", { name: "ТОП-10" }).click();
  await m.getByText("TimurKZ").waitFor();
  await post("/api/donations", { donor_name: "Во время паузы", amount_minor: 900_000 });
  await m.getByText("▲1").waitFor();
  await m.waitForTimeout(4800);
  await snap("66-top");
  ok("the ranking shows movement", true);

  const intent = await v.request.post("/api/public/aigerim/donations", { data: { donor_name: "Мадина", amount_minor: 200_000, message: "Удачи!" } });
  if (!intent.ok()) ok("viewer intent", false, await intent.text());
  await m.getByRole("tab", { name: "Донаты" }).click();
  await m.getByRole("button", { name: "Проверить" }).first().click();
  ok("confirming needs a bank check", await m.getByRole("button", { name: "Подтвердить донат" }).isDisabled());
  await m.getByRole("switch", { name: /Я вижу эти деньги/ }).click();
  await snap("67-confirm");
  await m.getByRole("button", { name: "Подтвердить донат" }).click();
  await m.getByRole("button", { name: "Подтвердить донат" }).waitFor({ state: "detached" });
  ok("a viewer's request is confirmed from the phone", (await st()).pending_donations.length === 0);
  await m.getByRole("tab", { name: "Пульт" }).click();
  await ph.setOffline(true);
  await m.waitForTimeout(300);
  await ph.setOffline(false);
  await a.goto("/app/devices");
  const drop = a.getByRole("button", { name: /^Отключить / });
  await drop.click();
  await a.getByRole("button", { name: "Отключить", exact: true }).click();
  await m.getByText("Телефон отключён от канала").waitFor();
  await m.getByText("Эфир под рукой").waitFor();
  ok("disconnecting on the computer signs the phone out at once", true);
  await m.goto("about:blank"); await m.goto(`${base}/`);
  await m.getByRole("button", { name: "Войти по паролю" }).click();
  await m.getByLabel("Email").fill("o@example.com");
  await m.getByLabel("Пароль").fill("very long password");
  await m.getByRole("button", { name: "Войти", exact: true }).click();
  await m.getByRole("button", { name: /^PAUSE/ }).waitFor();
  ok("password sign-in works", true);
  await m.reload();
  await m.getByRole("button", { name: /^PAUSE/ }).waitFor();
  ok("the phone reconnects by itself after a restart", true);
} catch (e) { ok("scenario", false, e.message); if (shots) for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: join(shots, `fail-${i}.png`) }).catch(() => undefined); }
finally { await browser.close(); server.kill(); }
console.log(failed ? `${failed} failed` : "mobile: all passed");
process.exit(failed ? 1 : 0);
