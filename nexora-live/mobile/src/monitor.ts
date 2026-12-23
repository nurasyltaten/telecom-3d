import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export interface MonitorState { access: boolean; configured: boolean; listening: boolean; queued: number; ignored: number; lastSentAt: number; lastError: string | null; diagnostics: boolean; samples: string[] }
interface Native { status(): MonitorState; configure(server: string, key: string): void; disable(): void; setDiagnostics(on: boolean): void; openSettings(): void }

/** Exists only in the Android build. iOS gives no app access to notifications of other apps. */
export const monitor = Platform.OS === "android" ? requireOptionalNativeModule<Native>("KaspiMonitor") : null;
