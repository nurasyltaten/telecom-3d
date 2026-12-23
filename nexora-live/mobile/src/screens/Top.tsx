import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import { Animated, LayoutAnimation, Platform, View } from "react-native";
import type { Leader } from "../../../frontend/src/lib/types";
import { money, plural } from "../format";
import { useRemote } from "../session";
import { C, Card, Empty, Icon, s, T } from "../ui";

export function Top() {
  const { top, totals, stream_totals, live } = useRemote(), order = top.items.map((l) => l.key ?? l.name).join("|"), old = useRef(order);
  if (old.current !== order) { old.current = order; if (Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); }
  const best = top.items[0]?.total_minor ?? 1;
  return <>
    <T w="display" size={25} role="heading" style={{ marginTop: 10 }}>ТОП-10</T>
    <T color={C.muted} style={{ marginBottom: 18 }}>{live && top.period === "stream" ? "За этот эфир" : "За всё время"}, всего {money((stream_totals ?? totals).total_minor)}</T>
    {!top.items.length ? <Card><Empty icon="award" title="Рейтинг пуст" text="Он появится после первого подтверждённого доната." /></Card> : top.items.map((l) => <Place key={l.key ?? l.name} l={l} share={l.total_minor / best} />)}
  </>;
}

function Place({ l, share }: { l: Leader; share: number }) {
  const glow = useRef(new Animated.Value(0)).current, sum = useRef(l.total_minor), first = l.rank === 1;
  useEffect(() => { if (sum.current !== l.total_minor) { sum.current = l.total_minor; glow.setValue(1); Animated.timing(glow, { toValue: 0, duration: 1400, useNativeDriver: Platform.OS !== "web" }).start(); } }, [l.total_minor, glow]);
  return (
    <View style={{ borderRadius: 18, overflow: "hidden", marginBottom: 8, backgroundColor: C.panel }}>
      <LinearGradient colors={first ? ["#ffc85740", "#ffc85708"] : ["#ffffff12", "#ffffff05"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(6, share * 100)}%` }} />
      <Animated.View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: `${C.lime}44`, opacity: glow }} />
      <View style={[s.row, { gap: 12, paddingHorizontal: 16, paddingVertical: first ? 18 : 12 }]}>
        <View style={{ width: 26 }}>{first ? <Icon name="award" size={24} color={C.gold} /> : <T w="display" size={15} color={l.rank <= 3 ? C.ink : C.faint}>{String(l.rank)}</T>}</View>
        <View style={{ flex: 1 }}><T w={first ? "display" : 500} size={first ? 18 : 15.5} lines={1}>{l.name}</T>{l.count ? <T size={13} color={C.muted}>{plural(l.count, "донат", "доната", "донатов")}</T> : null}</View>
        {!!l.change && <T size={13} w={600} color={l.change > 0 ? C.ok : C.danger}>{`${l.change > 0 ? "▲" : "▼"}${Math.abs(l.change)}`}</T>}
        <T w={600} size={first ? 18 : 15.5}>{money(l.total_minor)}</T>
      </View>
    </View>
  );
}
