// End-to-end check of the built app. Usage: node e2e/run.mjs [screenshot-dir]
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), shots = process.argv[2], port = 8010, base = `http://127.0.0.1:${port}`;
if (shots) mkdirSync(shots, { recursive: true });
const server = spawn(join(root, "backend/.venv/bin/python"), [join(root, "e2e/server.py"), String(port)], { stdio: ["ignore", "inherit", "inherit"] });
for (let i = 0; ; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ } if (i > 80) throw new Error("server did not start"); await new Promise((r) => setTimeout(r, 200)); }

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const problems = [], passed = [];
const ok = (name, cond, info = "") => { (cond ? passed : problems).push(`${name} ${info}`); console.log(cond ? "  ok  " : " FAIL ", name, cond ? "" : info); };
// A minimal stand-in for the YouTube IFrame API: lets the test end the track on demand.
const YT = `window.YT={Player:function(el,o){window.__yt=(window.__yt||[]);window.__yt.push(o.videoId);window.__end=()=>o.events.onStateChange({data:0});const d=document.createElement('div');d.textContent='YT '+o.videoId;el.replaceWith(d);const p={setVolume(){},playVideo(){},pauseVideo(){window.__paused=true},getCurrentTime:()=>1,destroy(){d.remove()}};setTimeout(()=>o.events.onReady(),20);return p}}`;
async function context(o = {}) {
  const c = await browser.newContext({ locale: "ru-RU", timezoneId: "Asia/Almaty", baseURL: base, ...o });
  await c.route("https://www.youtube.com/iframe_api", (r) => r.fulfill({ contentType: "text/javascript", body: YT }));
  await c.route(/i\.ytimg\.com/, (r) => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#2a5d6e"/><stop offset="1" stop-color="#d9824a"/></linearGradient></defs><rect width="480" height="360" fill="url(#a)"/></svg>` }));
  return c;
}
async function page(c, name) {
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => problems.push(`${name}: page error ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error" && !/status of (4\d\d)|127\.0\.0\.1:1\//.test(m.text())) problems.push(`${name}: console ${m.text().slice(0, 220)}`); });
  return p;
}
const snap = async (p, n, full = false) => { if (shots) await p.screenshot({ path: join(shots, `${n}.png`), fullPage: full }); };

try {
  const admin = await context({ viewport: { width: 1440, height: 900 } }), a = await page(admin, "admin");
  await a.goto("/");
  await a.getByLabel("Название канала").fill("Айгерим LIVE");
  await a.getByLabel("Адрес страницы").fill("aigerim");
  await a.getByLabel("Email").fill("owner@example.com");
  await a.getByLabel("Пароль").fill("very long password");
  await a.waitForTimeout(1800);
  await snap(a, "01-register");
  await a.getByRole("button", { name: "Создать канал" }).click();
  await a.getByText("Донатов ещё не было").waitFor();
  ok("register opens empty dashboard", true);
  await snap(a, "02-overview-empty", true);

  await a.goto("/app/donations");
  await a.getByLabel("Мне исполнилось 18 лет").check();
  await a.getByRole("button", { name: "Включить приём донатов" }).click();
  await a.getByText("Донатов пока нет").waitFor();
  await a.getByLabel("Мне исполнилось 18 лет").waitFor({ state: "detached" });
  ok("money features need a declared adult operator", true);
  await a.getByRole("button", { name: "Начать эфир" }).click();
  await a.getByLabel("Название").fill("Вечерний эфир");
  await a.getByRole("button", { name: "Начать", exact: true }).click();
  await a.getByRole("button", { name: "Завершить" }).waitFor();
  await a.goto("/app/goals");
  await a.getByRole("button", { name: "Новая цель" }).click();
  await a.getByLabel("На что собираем").fill("Новый микрофон");
  await a.getByLabel("Сумма, ₸").fill("50 000");
  await a.getByRole("button", { name: "Сохранить" }).click();
  await a.getByRole("heading", { name: "Новый микрофон" }).waitFor();
  ok("goal created", true);

  const { scenes } = await (await admin.request.get("/api/overlays")).json();
  const url = (n) => `/overlay/${scenes.find((s) => s.name === n).token}`;
  const air = await context({ viewport: { width: 1080, height: 900 } });
  // Lets the test cut the overlay's connection for real.
  await air.addInitScript(() => { const W = window.WebSocket; window.__socks = []; window.WebSocket = class extends W { constructor(u) { super(window.__block ? "ws://127.0.0.1:1/" : u); window.__socks.push(this); } }; });
  const [alerts, top, player, goal] = await Promise.all(["Donation Alerts", "TOP Donaters", "Music Player", "Stream Goal"].map(async (n) => {
    const p = await page(air, n), s = scenes.find((x) => x.name === n);
    await p.setViewportSize({ width: s.width, height: s.height });
    await p.goto(url(n));
    await p.waitForTimeout(300);
    return p;
  }));
  ok("overlay background is transparent", await alerts.evaluate(() => getComputedStyle(document.body).backgroundColor === "rgba(0, 0, 0, 0)" && getComputedStyle(document.documentElement).backgroundColor === "rgba(0, 0, 0, 0)"));

  // Viewer: donation request on a phone.
  const phone = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), v = await page(phone, "viewer");
  await v.goto("/c/aigerim");
  await v.getByLabel("Сумма, ₸").fill("7500");
  await v.getByLabel("Ваше имя в эфире").fill("Нұрлан");
  await v.getByLabel("Сообщение стримеру").fill("Удачного эфира! Жарайсың!");
  await snap(v, "03-viewer-donate", true);
  await v.getByRole("button", { name: "Получить код" }).click();
  await v.getByText("Ждём подтверждения").waitFor();
  await snap(v, "04-viewer-code", true);
  ok("no alert before confirmation", !(await alerts.getByText("Нұрлан").count()));

  await a.goto("/app/donations");
  await a.getByRole("button", { name: "Подтвердить" }).click();
  await snap(a, "05-confirm");
  await a.getByLabel("Номер квитанции").fill("99887766");
  await a.getByRole("button", { name: "Деньги пришли" }).click();
  await alerts.getByText("Нұрлан").first().waitFor();
  ok("confirmed donation plays an alert", true);
  await alerts.waitForTimeout(1900);
  await snap(alerts, "06-alert-live");
  await v.getByText("Донат получен").waitFor();
  ok("viewer sees confirmation without reload", true);
  await top.getByText("Нұрлан").waitFor();
  await goal.getByText("15%").waitFor();
  ok("leaderboard and goal overlays update live", true);

  const give = async (donor_name, tenge, message = "") => (await admin.request.post("/api/donations", { data: { donor_name, amount_minor: tenge * 100, message, allow_duplicate: true } })).ok();
  await a.goto("/app");
  await a.getByText("Собрано за этот эфир").waitFor();
  for (const [n, s, m] of [["Мадина", 1000, "Привет из Шымкента"], ["TimurKZ", 3500], ["Әлия", 12000, "За самый уютный эфир"], ["Мадина", 2000], ["dana_live", 500, "Включи что-нибудь спокойное"], ["Бекзат", 5200], ["Ержан", 800]]) await give(n, s, m);
  await a.getByRole("listitem").filter({ hasText: "Ержан" }).first().waitFor();
  ok("dashboard receives donations live", true);

  // Music.
  await v.goto("/c/aigerim?tab=music");
  for (const id of ["aaaaaaaaaaa", "bbbbbbbbbbb"]) {
    await v.getByLabel("Ссылка на песню").fill(`https://youtu.be/${id}`);
    await v.getByRole("button", { name: "Найти" }).click();
    await v.getByRole("button", { name: "Заказать", exact: true }).click();
    await v.getByRole("button", { name: "Заказать", exact: true }).waitFor({ state: "detached" });
  }
  await v.getByText("Вы заказали максимум").waitFor();
  ok("viewer music limit", true);
  await a.goto("/app/music");
  await a.getByRole("button", { name: /^Одобрить Ночной город/ }).click();
  await a.getByText("Сейчас играет").waitFor();
  await a.getByRole("button", { name: /^Одобрить Степной ветер/ }).click();
  await player.getByText("YT aaaaaaaaaaa").waitFor();
  ok("approved track starts in the player overlay", true);
  for (const id of ["ccccccccccc", "ddddddddddd"]) { await a.getByLabel("Ссылка на трек").fill(`https://youtu.be/${id}`); await a.getByRole("button", { name: "Добавить", exact: true }).click(); await a.waitForTimeout(350); }
  await a.getByRole("button", { name: /^Поднять Утро/ }).click();
  await a.waitForTimeout(400);
  await snap(a, "07-music", true);
  await snap(player, "08-player");
  await v.waitForTimeout(1500);
  await snap(v, "09-viewer-music", true);
  await a.getByRole("button", { name: "Пауза" }).click();
  await player.waitForFunction(() => window.__paused);
  await a.getByRole("button", { name: "Продолжить" }).click();
  ok("pause reaches the player", true);
  await player.evaluate(() => window.__end());
  await player.getByText("YT bbbbbbbbbbb").waitFor();
  ok("next track starts automatically", true);
  await v.getByText("Сыграл", { exact: true }).waitFor();

  await a.goto("/app");
  await a.waitForTimeout(1500);
  await snap(a, "10-overview", true);
  await Promise.all([["leaderboard", "11-leaderboard"], ["goals", "12-goals"], ["analytics", "13-analytics"], ["integrations", "14-integrations"], ["settings?tab=donations", "15-settings"], ["overlays", "16-overlays"], ["donations", "17-donations"]].map(async ([path, name]) => {
    const p = await page(admin, name);
    await p.goto(`/app/${path}`); await p.waitForTimeout(1500); await snap(p, name, true); await p.close();
  }));

  // Alert styles, each in its own tab.
  await Promise.all(["Neon Pulse", "Cyber Explosion", "Golden Royal", "Space Portal", "Minimal Premium"].map(async (s, i) => {
    const p = await page(admin, s);
    await p.goto("/app/overlays?tab=alerts");
    await p.getByRole("button", { name: s, exact: true }).click();
    await p.locator("canvas").waitFor();
    await p.waitForTimeout(2600); await snap(p, `${18 + i}-alert-${s.split(" ")[0].toLowerCase()}`); await p.close();
  }));
  await a.goto("/app/overlays?tab=alerts");
  // Clear the backlog of alerts from the donations above.
  for (let i = 0; i < 12 && await alerts.locator("canvas").count(); i++) { await admin.request.post("/api/alerts/skip"); await alerts.waitForTimeout(700); }
  await alerts.waitForFunction(() => !document.querySelector("canvas"), null, { timeout: 90_000 });
  await a.getByRole("button", { name: /^Тест в оверлее/ }).click();
  await alerts.getByText("Айгерим").first().waitFor();
  await a.getByRole("button", { name: "Убрать алерт" }).click();
  await alerts.getByText("Айгерим").first().waitFor({ state: "detached" });
  ok("test alert and skip reach the overlay", true);

  // Reconnect: donations confirmed while offline are shown afterwards, once.
  await alerts.evaluate(() => { window.__block = true; window.__socks.forEach((s) => s.close()); });
  ok("offline donation saved", await give("Оффлайн", 300));
  await alerts.waitForTimeout(400);
  ok("nothing shown while disconnected", !(await alerts.getByText("Оффлайн").count()));
  await alerts.evaluate(() => { window.__block = false; });

  // Studio: drag, resize, undo, save.
  await a.goto(`/app/overlays/${scenes.find((s) => s.name === "TOP Donaters").id}`);
  const box = a.locator("[role=button][aria-label='ТОП донатеров']"), xField = a.getByLabel("X", { exact: true });
  await box.waitFor();
  const b = await box.boundingBox(), x0 = await xField.inputValue();
  await a.mouse.move(b.x + 100, b.y + 100); await a.mouse.down(); await a.mouse.move(b.x + 190, b.y + 150, { steps: 8 }); await a.mouse.up();
  const x1 = await xField.inputValue();
  ok("drag moves the element", x1 !== x0, `${x0} ${x1}`);
  const w0 = await a.getByLabel("Ширина").inputValue(), b2 = await box.boundingBox();
  await a.mouse.move(b2.x, b2.y); await a.mouse.down(); await a.mouse.move(b2.x + 80, b2.y + 60, { steps: 6 }); await a.mouse.up();
  ok("handle resizes the element", Number(await a.getByLabel("Ширина").inputValue()) < Number(w0));
  await a.keyboard.press("Control+z"); await a.keyboard.press("Control+z");
  ok("undo restores one gesture at a time", (await xField.inputValue()) === x0, await xField.inputValue());
  await a.getByLabel("Шрифт").selectOption("unbounded");
  await a.getByLabel("Акцент").fill("#ff8a3d");
  await a.getByLabel("Заголовок").fill("Легенды эфира");
  ok("editor rows stay inside their element", await a.evaluate(() => {
    const el = document.querySelector("[role=button][aria-label='ТОП донатеров']").getBoundingClientRect();
    const row = [...document.querySelectorAll("[inert] span")].find((s) => s.textContent === "Айгерим").parentElement.getBoundingClientRect();
    return Math.abs((row.left - el.left) - (el.right - row.right)) < 2;
  }));
  await a.locator("[role=button][aria-label='ТОП донатеров']").scrollIntoViewIfNeeded();
  await snap(a, "23-studio");
  await a.getByRole("button", { name: "Сохранить", exact: true }).click();
  await top.getByText("Легенды эфира").waitFor();
  ok("saved scene updates on air", true);
  await top.waitForTimeout(700); await snap(top, "24-leaderboard-overlay"); await snap(goal, "25-goal-overlay");
  await a.getByRole("button", { name: "Сохранить как пресет" }).click();
  await a.getByRole("button", { name: "Сохранить пресет" }).click();
  await a.getByText("Пресет сохранён").waitFor();
  await a.getByLabel("Заголовок").fill("Черновик");
  await a.getByRole("link", { name: "Донаты" }).click();
  await a.getByText("Уйти без сохранения?").waitFor();
  await a.getByRole("button", { name: "Отмена" }).click();
  ok("unsaved changes are guarded", a.url().includes("/app/overlays/"));
  await a.getByRole("button", { name: "Отменить", exact: true }).click();
  await alerts.getByText("Оффлайн").first().waitFor({ timeout: 30_000 });
  ok("donation missed offline is shown after reconnect", true);

  // Settings persist; logout really ends the session.
  await a.goto("/app/settings?tab=donations");
  await a.getByLabel("Ссылка на оплату Kaspi").fill("https://evil.example/pay");
  await a.getByRole("button", { name: "Сохранить" }).click();
  await a.getByText("Нужна ссылка вида").first().waitFor();
  await a.getByLabel("Ссылка на оплату Kaspi").fill("https://pay.kaspi.kz/pay/abc");
  await a.getByRole("button", { name: "Сохранить" }).click();
  await a.getByText("Настройки сохранены").waitFor();
  await a.reload();
  ok("settings persist", (await a.getByLabel("Ссылка на оплату Kaspi").inputValue()) === "https://pay.kaspi.kz/pay/abc");

  // No horizontal overflow at any width.
  const wide = [];
  await Promise.all([360, 768, 1920].map(async (w) => {
    const p = await page(admin, `width ${w}`);
    await p.setViewportSize({ width: w, height: 900 });
    for (const path of ["/app", "/app/donations", "/app/leaderboard", "/app/music", "/app/overlays", "/app/overlays?tab=alerts", `/app/overlays/${scenes[0].id}`, "/app/goals", "/app/analytics", "/app/integrations", "/app/devices", "/app/settings", "/c/aigerim"]) {
      await p.goto(path); await p.locator("h1, input[aria-label='Название сцены']").first().waitFor(); await p.waitForTimeout(250);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 0) wide.push(`${path}@${w}:+${over} ` + await p.evaluate(() => [...document.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest(".overflow-x-auto")).slice(0, 4).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)}`).join(" | ")));
      if (w === 360 && ["/app", "/app/donations", "/app/music", `/app/overlays/${scenes[0].id}`].includes(path)) { await p.waitForTimeout(900); await snap(p, `30-mobile${path.replace(/\W+/g, "-").slice(0, 22)}`, true); }
    }
    await p.close();
  }));
  ok("no horizontal overflow at 360/768/1920", !wide.length, wide.join(" "));
  // --- phone and computer ---
  await a.goto("/app/devices");
  await a.getByRole("button", { name: "Показать QR-код" }).click();
  await a.getByRole("img", { name: "QR-код" }).waitFor();
  await snap(a, "40-qr", true);
  const remote = await context(), rq = remote.request;
  // The test reads the secret from the QR's own data: a new code replaces the one on screen.
  await a.getByRole("button", { name: "Скрыть", exact: true }).click();
  const [res] = await Promise.all([a.waitForResponse((r) => r.url().endsWith("/api/pair") && r.request().method() === "POST"), a.getByRole("button", { name: "Показать QR-код" }).click()]);
  const secret = (await res.json()).url.split("#")[1];
  const claim = await (await rq.post("/api/pair/phone/claim", { data: { secret, name: "Pixel 9", platform: "android" } })).json();
  await a.getByText(claim.match_code).waitFor();
  await snap(a, "41-match");
  await a.getByRole("button", { name: "Код совпадает" }).click();
  await a.getByText("Завершаем подключение").waitFor();
  const { token } = await (await rq.post("/api/pair/phone/poll", { data: { claim: claim.claim } })).json();
  await a.getByRole("button", { name: "Отключить Pixel 9" }).waitFor();
  ok("phone pairs by QR after approval on the computer", !!token);
  const auth = { Authorization: `Bearer ${token}` };
  const send = (kind, args = {}) => rq.post("/api/control/commands", { headers: auth, data: { id: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join(""), kind, args } });
  await send("pause");
  await a.getByText("PAUSED").waitFor();
  await a.getByText(/\d+ мс/).first().waitFor();
  ok("pause from the phone reaches the computer and is acknowledged", true);
  await a.waitForTimeout(500);
  await snap(a, "42-devices-paused", true);
  await admin.request.post("/api/donations", { data: { donor_name: "Во время паузы", amount_minor: 900000 } });
  await alerts.waitForTimeout(1200);
  ok("paused overlay stays silent", !(await alerts.getByText("Во время паузы").count()));
  await a.getByRole("button", { name: "Возобновить систему" }).click();
  await alerts.getByText("Во время паузы").first().waitFor();
  ok("resume shows what arrived during the pause", true);
  await alerts.waitForTimeout(1500);
  await snap(alerts, "43-alert-after-resume");
  const { key } = await (await rq.post("/api/monitor/key", { headers: auth })).json();
  await rq.post("/api/monitor/events", { headers: { Authorization: `Bearer ${key}` }, data: { fingerprint: "ab".repeat(32), amount_minor: 450000, sender_name: "Нурасыл Т.", posted_at: new Date().toISOString() } });
  await a.goto("/app/donations");
  await a.getByText("UNVERIFIED").waitFor();
  await a.getByRole("button", { name: "Проверить" }).click();
  ok("a Kaspi notification cannot be confirmed without checking the bank", await a.getByRole("button", { name: "Подтвердить донат" }).isDisabled());
  await a.getByLabel("Я вижу эти деньги").check();
  await a.waitForTimeout(400);
  await snap(a, "44-signal");
  await a.getByRole("button", { name: "Подтвердить донат" }).click();
  await a.getByText("UNVERIFIED").waitFor({ state: "detached" });
  ok("a checked notification becomes a donation", !!(await a.getByText("Нурасыл Т.").count()));
  await a.goto("/app/devices");
  await a.getByRole("button", { name: "Отключить Pixel 9" }).click();
  await a.getByRole("button", { name: "Отключить", exact: true }).click();
  await a.getByRole("button", { name: "Отключить Pixel 9" }).waitFor({ state: "detached" });
  ok("a disconnected phone loses access", (await rq.get("/api/control/state", { headers: auth })).status() === 401);
  await a.goto("/app");
  await a.getByRole("button", { name: "Выйти" }).click();
  await a.getByText("С возвращением").waitFor();
  await a.goto("/app/donations");
  await a.waitForURL("**/login");
  ok("logout ends the session", true);
} catch (e) { problems.push(`stopped: ${e.message}`); if (shots) for (const c of browser.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: join(shots, `fail-${browser.contexts().indexOf(c)}-${i}.png`) }).catch(() => {}); }
await browser.close();
server.kill();
console.log(`\n${passed.length} passed, ${problems.length} problems`);
problems.forEach((p) => console.log(" -", p));
process.exit(problems.length ? 1 : 0);
