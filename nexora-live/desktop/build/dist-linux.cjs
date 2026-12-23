// Builds the Windows installer on Linux without Wine. Wine is needed only to run a stub that
// writes the uninstaller; electron-builder's own reader extracts it instead, as it does on macOS.
const { build, Platform, Arch } = require("electron-builder");
const { WineVmManager } = require("app-builder-lib/out/vm/WineVm");
const { UninstallerReader } = require("app-builder-lib/out/targets/nsis/nsisUtil");

WineVmManager.prototype.exec = async (installer) => { await UninstallerReader.exec(installer, installer.replace(/exe$/, "__uninstaller.exe")); return ""; };
build({ targets: Platform.WINDOWS.createTarget(["nsis"], Arch.x64) }).catch((e) => { console.error(e); process.exit(1); });
