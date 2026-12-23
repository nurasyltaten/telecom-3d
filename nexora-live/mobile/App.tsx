import { Onest_400Regular, Onest_500Medium, Onest_600SemiBold } from "@expo-google-fonts/onest";
import { Unbounded_600SemiBold } from "@expo-google-fonts/unbounded";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Animated, BackHandler, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Connect } from "./src/screens/Connect";
import { Donations } from "./src/screens/Donations";
import { Home } from "./src/screens/Home";
import { More } from "./src/screens/More";
import { Music } from "./src/screens/Music";
import { Top } from "./src/screens/Top";
import { SessionProvider, useSession, type Banner } from "./src/session";
import { TABS, type Tab } from "./src/tabs";
import { Btn, C, ConfirmProvider, Icon, s, T } from "./src/ui";

export default function App() {
  const [fonts, failed] = useFonts({ Onest_400Regular, Onest_500Medium, Onest_600SemiBold, Unbounded_600SemiBold });
  return (
    <SafeAreaProvider style={{ backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {fonts || failed ? <SessionProvider><ConfirmProvider><Root /></ConfirmProvider></SessionProvider> : null}
    </SafeAreaProvider>
  );
}

function Root() {
  const { ready, auth, state, online, banner, signOut, refresh } = useSession(), inset = useSafeAreaInsets(), [tab, setTab] = useState<Tab>("home"), scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const go = (t: Tab) => { setTab(t); scroll.current?.scrollTo({ y: 0, animated: false }); };
  useEffect(() => { if (!auth) setTab("home"); }, [auth]);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const b = BackHandler.addEventListener("hardwareBackPress", () => { if (!auth || tab === "home") return false; go("home"); return true; });
    return () => b.remove();
  }, [tab, auth]);
  const inside = ready && auth && state, badge = state ? { donations: state.signals.total + state.pending_donations.length, music: state.music.pending.length } as Partial<Record<Tab, number>> : {};
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {ready && auth && !state ? <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 }}>
        <ActivityIndicator size="large" color={C.lime} /><T color={C.muted} style={{ textAlign: "center" }}>Подключаемся к {auth.server}</T>
        {!online && <View style={[s.row, { gap: 10 }]}><Btn title="Повторить" onPress={() => void refresh()} /><Btn title="Отключиться" tone="ghost" onPress={() => void signOut()} /></View>}
      </View> : ready && <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, width: "100%", maxWidth: 600, alignSelf: "center", paddingHorizontal: 20, paddingTop: inset.top + 10, paddingBottom: inside ? 36 : inset.bottom + 10 }}>
        {!inside ? <Connect /> : tab === "home" ? <Home go={go} /> : tab === "donations" ? <Donations /> : tab === "music" ? <Music /> : tab === "top" ? <Top /> : <More />}
      </ScrollView>}
      {inside && <View role="tablist" style={[s.row, { borderTopWidth: 1, borderTopColor: C.line, backgroundColor: "#0f1216", paddingBottom: inset.bottom, justifyContent: "center" }]}>{TABS.map(([id, name, icon]) => (
        <Pressable key={id} role="tab" aria-selected={tab === id} aria-label={name} onPress={() => go(id)} style={{ flex: 1, maxWidth: 120, alignItems: "center", paddingTop: 11, paddingBottom: 9, gap: 3 }}>
          <View><Icon name={icon} size={21} color={tab === id ? C.lime : C.faint} />{!!badge[id] && <View style={{ position: "absolute", top: -5, right: -11, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.gold, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}><T size={11} w={600} color={C.bg} style={{ lineHeight: 15 }}>{badge[id]}</T></View>}</View>
          <T size={11.5} w={500} color={tab === id ? C.ink : C.faint} lines={1}>{name}</T>
        </Pressable>))}</View>}
      {banner && <Toast key={banner.id} b={banner} top={inset.top + 8} />}
    </View>
  );
}

function Toast({ b, top }: { b: Banner; top: number }) {
  const y = useRef(new Animated.Value(-90)).current, color = b.tone === "ok" ? C.lime : b.tone === "warn" ? C.gold : C.danger;
  useEffect(() => { Animated.spring(y, { toValue: 0, bounciness: 7, useNativeDriver: Platform.OS !== "web" }).start(); }, [y]);
  return (
    <Animated.View role="alert" pointerEvents="none" style={{ position: "absolute", top, left: 14, right: 14, alignSelf: "center", maxWidth: 560, transform: [{ translateY: y }], backgroundColor: C.raised, borderRadius: 18, borderWidth: 1, borderColor: `${color}66`, paddingHorizontal: 16, paddingVertical: 13 }}>
      <T w={600} color={color} lines={2}>{b.title}</T>{b.text && <T size={14} color={C.muted} lines={2}>{b.text}</T>}
    </Animated.View>
  );
}
