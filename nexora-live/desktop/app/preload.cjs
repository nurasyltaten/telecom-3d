const { contextBridge, ipcRenderer } = require("electron");
const arg = (n) => decodeURIComponent((process.argv.find((a) => a.startsWith(`--nexora-${n}=`)) ?? "").split("=")[1] ?? "");
const platform = { win32: "windows", darwin: "macos", linux: "linux" }[process.platform] ?? "other";

if (location.protocol === "file:") contextBridge.exposeInMainWorld("setup", { connect: (address) => ipcRenderer.invoke("connect", address) });
else contextBridge.exposeInMainWorld("nexoraDesktop", {
  name: arg("name") || "Компьютер", version: arg("version"), platform,
  status: (s) => ipcRenderer.send("status", s),
  changeServer: () => ipcRenderer.send("change-server"),
  onCommand: (f) => { ipcRenderer.removeAllListeners("command"); ipcRenderer.on("command", (_, kind) => { if (kind === "pause" || kind === "resume") f(kind); }); },
});
