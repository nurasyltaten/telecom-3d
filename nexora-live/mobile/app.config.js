module.exports = {
  name: "NEXORA LIVE", slug: "nexora-live", version: "2.0.0", scheme: "nexora", orientation: "portrait",
  icon: "./assets/icon.png", userInterfaceStyle: "dark", backgroundColor: "#0b0d10",
  ios: {
    bundleIdentifier: "live.nexora.mobile", supportsTablet: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSLocalNetworkUsageDescription: "Чтобы подключаться к NEXORA LIVE на вашем компьютере в домашней сети.",
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  android: {
    package: "live.nexora.mobile", versionCode: 20000, allowBackup: false, predictiveBackGestureEnabled: false,
    adaptiveIcon: { backgroundColor: "#C8FF4D", foregroundImage: "./assets/android-icon-foreground.png", monochromeImage: "./assets/android-icon-monochrome.png" },
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW"],
  },
  web: { favicon: "./assets/favicon.png", output: "single" },
  // The browser version is served by the NEXORA server itself, next to the panel.
  experiments: { baseUrl: "/remote" },
  plugins: [
    ["expo-camera", { cameraPermission: "Камера нужна, чтобы отсканировать QR-код с компьютера.", microphonePermission: false, recordAudioAndroid: false }],
    ["expo-secure-store", { faceIDPermission: false, configureAndroidBackup: false }],
    "expo-font",
    // Plain http is needed for a server in the home network; src/api.ts refuses it for any public address.
    ["expo-build-properties", { android: { usesCleartextTraffic: true } }],
  ],
};
