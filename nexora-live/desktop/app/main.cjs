const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, session, shell } = require("electron");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { serverOrigin, sameOrigin } = require("./server-url.cjs");

const SETUP = path.join(__dirname, "setup.html"), ICON = path.join(__dirname, "icon.png"), file = () => path.join(app.getPath("userData"), "config.json");
let win = null, tray = null, quitting = false, retry = null;
let config = {}, state = { paused: false, connected: false, live: false };

const load = () => { try { config = JSON.parse(fs.readFileSync(file(), "utf8")); } catch { config = {}; } config.server = serverOrigin(config.server); };
const save = () => fs.writeFileSync(file(), JSON.stringify(config));

function open(problem) {
  clearTimeout(retry);
  if (config.server && !problem) return win.loadURL(`${config.server}/app`).catch(() => undefined);
  state = { paused: false, connected: false, live: false };
  drawTray();
  void win.loadFile(SETUP, { query: { server: config.server ?? "", problem: problem ?? "" } });
  // The server may simply be restarting: keep trying until it answers.
  if (config.server) retry = setTimeout(async () => { if (await alive(config.server)) open(); else open("offline"); }, 6000);
}
async function alive(origin) {
  try { return (await (await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(8000) })).json()).status === "ok"; } catch { return false; }
}

function show() { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 420, minHeight: 600, backgroundColor: "#0b0d10", icon: ICON, title: "NEXORA LIVE", autoHideMenuBar: true,
    // The remote control must answer while the window is hidden, hence no throttling.
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, additionalArguments: [`--nexora-name=${encodeURIComponent(os.hostname().slice(0, 40))}`, `--nexora-version=${app.getVersion()}`] },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) void shell.openExternal(url); return { action: "deny" }; });
  wc.on("will-navigate", (e, url) => { if (!sameOrigin(url, config.server)) { e.preventDefault(); if (/^https?:\/\//.test(url)) void shell.openExternal(url); } });
  wc.on("did-fail-load", (_, code, __, url, main) => { if (main && code !== -3 && sameOrigin(url, config.server)) open("offline"); });
  wc.on("render-process-gone", () => open());
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!config.trayHint && process.platform === "win32") { tray.displayBalloon({ title: "NEXORA LIVE работает", content: "Команды с телефона продолжают приходить. Выйти можно из меню значка." }); config.trayHint = true; save(); }
  });
}

function drawTray() {
  if (!tray) return;
  const status = !state.connected ? "Нет связи с сервером" : state.paused ? "Система на паузе" : "Система работает";
  tray.setToolTip(`NEXORA LIVE. ${status}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: status, enabled: false }, { type: "separator" },
    { label: "Открыть", click: show },
    { label: state.paused ? "Возобновить" : "Пауза", enabled: state.connected, click: () => win.webContents.send("command", state.paused ? "resume" : "pause") },
    { label: "Запускать вместе с Windows", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { label: "Сменить сервер", click: () => { show(); changeServer(); } }, { type: "separator" },
    { label: "Выйти", click: () => { quitting = true; app.quit(); } },
  ]));
}
function changeServer() { clearTimeout(retry); config.server = null; save(); open(); }

const fromSetup = (e) => e.senderFrame === win.webContents.mainFrame && e.senderFrame.url.startsWith("file:");
const fromServer = (e) => e.senderFrame === win.webContents.mainFrame && sameOrigin(e.senderFrame.url, config.server);
ipcMain.handle("connect", async (e, input) => {
  if (!fromSetup(e)) return "Запрос отклонён";
  const origin = serverOrigin(input);
  if (!origin) return "Нужен адрес вида https://live.example.com. Без https можно только в домашней сети.";
  if (!(await alive(origin))) return "Сервер NEXORA LIVE не отвечает по этому адресу";
  config.server = origin;
  save();
  open();
  return null;
});
ipcMain.on("status", (e, s) => { if (fromServer(e) && s) { state = { paused: !!s.paused, connected: !!s.connected, live: !!s.live }; drawTray(); } });
ipcMain.on("change-server", (e) => { if (fromServer(e)) changeServer(); });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId("live.nexora.desktop");
  app.on("second-instance", show);
  app.on("before-quit", () => { quitting = true; });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    load();
    const allowed = new Set(["notifications", "clipboard-sanitized-write"]);
    session.defaultSession.setPermissionRequestHandler((wc, p, done, d) => done(allowed.has(p) && sameOrigin(d.requestingUrl, config.server)));
    session.defaultSession.setPermissionCheckHandler((wc, p, origin) => allowed.has(p) && sameOrigin(origin, config.server));
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.on("click", show);
    createWindow();
    drawTray();
    open();
  });
}
