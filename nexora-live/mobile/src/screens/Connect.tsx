import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { Image, Linking, Platform, View } from "react-native";
import { ApiError, parsePairing, request, serverOrigin } from "../api";
import { phoneName, phonePlatform, useSession } from "../session";
import { Btn, C, Field, Sheet, T } from "../ui";

const WEB = Platform.OS === "web";
type Pairing = { server: string; secret: string };
const text = (e: unknown) => (e instanceof ApiError ? e.message : "Не получилось. Попробуйте ещё раз.");

export function Connect() {
  const { link, clearLink, signIn } = useSession(), [mode, setMode] = useState<"start" | "scan" | "password">("start");
  const [pair, setPair] = useState<Pairing | null>(null), [code, setCode] = useState(""), [error, setError] = useState(""), run = useRef(0);

  async function claim(p: Pairing) {
    const me = ++run.current;
    setMode("start"); setError(""); setCode(""); setPair(p);
    try {
      const c = await request<{ claim: string; match_code: string }>(p.server, "/pair/phone/claim", { body: { secret: p.secret, name: phoneName(), platform: phonePlatform } });
      if (run.current !== me) return;
      setCode(c.match_code);
      while (run.current === me) {
        await new Promise((r) => setTimeout(r, 1600));
        if (run.current !== me) return;
        let r: { status: string; token?: string };
        try { r = await request(p.server, "/pair/phone/poll", { body: { claim: c.claim } }); }
        catch (e) { if (e instanceof ApiError && e.code === "network") continue; throw e; }
        if (r.token) { run.current++; await signIn({ server: p.server, token: r.token }); return; }
        if (r.status !== "claimed") throw new ApiError("Компьютер отклонил подключение", "denied", 403);
      }
    } catch (e) { if (run.current === me) { setPair(null); setError(text(e)); } }
  }
  const stop = () => { run.current++; setPair(null); setCode(""); };
  useEffect(() => () => { run.current++; }, []);
  // In the browser the page itself came from that server, so there is no foreign address to confirm.
  const own = WEB && link?.server === location.origin;
  useEffect(() => { if (own) { const p = link!; history.replaceState(null, "", location.pathname); clearLink(); void claim(p); } }, [own]);

  if (mode === "scan") return <Scanner onCode={claim} onClose={() => setMode("start")} />;
  return (
    <View style={{ flex: 1, justifyContent: "center", gap: 14, paddingVertical: 40 }}>
      <Image source={require("../../assets/splash-icon.png")} style={{ width: 60, height: 60, marginBottom: 14 }} />
      {pair ? <>
        <T w="display" size={25} role="heading">Подтвердите на компьютере</T>
        <T color={C.muted}>Проверьте, что на экране компьютера тот же код, и нажмите «Код совпадает».</T>
        <T w="display" size={54} color={C.lime} style={{ textAlign: "center", letterSpacing: 8, marginVertical: 26 }}>{code || "····"}</T>
        <T size={14} color={C.muted} style={{ textAlign: "center" }}>{pair.server}</T>
        <Btn title="Отмена" tone="ghost" onPress={stop} />
      </> : <>
        <T w="display" size={27} role="heading">Эфир под рукой</T>
        <T size={16} color={C.muted}>{WEB ? "Откройте на компьютере раздел «Устройства», покажите QR-код и наведите на него камеру телефона. Или войдите по паролю." : "Откройте на компьютере раздел «Устройства» и покажите QR-код."}</T>
        {!!error && <T color={C.danger} role="alert">{error}</T>}
        {!WEB && <Btn title="Сканировать QR-код" icon="maximize" tone="primary" onPress={() => setMode("scan")} style={{ marginTop: 18, minHeight: 56 }} />}
        <Btn title="Войти по паролю" tone={WEB ? "primary" : "ghost"} onPress={() => setMode("password")} />
      </>}
      <Sheet open={mode === "password"} onClose={() => setMode("start")} title="Вход по паролю"><Password /></Sheet>
      {/* A link can come from anyone, so the server address is confirmed by the person first. */}
      <Sheet open={!!link && !pair && !own} onClose={clearLink} title="Подключить телефон?">
        <T color={C.muted}>Телефон станет пультом канала на сервере:</T><T w={600} size={17}>{link?.server ?? ""}</T>
        <Btn title="Подключить" tone="primary" onPress={() => { const p = link!; clearLink(); void claim(p); }} /><Btn title="Отмена" tone="ghost" onPress={clearLink} />
      </Sheet>
    </View>
  );
}

function Scanner({ onCode, onClose }: { onCode: (p: Pairing) => void; onClose: () => void }) {
  const [perm, ask] = useCameraPermissions(), [wrong, setWrong] = useState(false), done = useRef(false);
  useEffect(() => { if (perm && !perm.granted && perm.canAskAgain) void ask(); }, [perm?.status]);
  return (
    <View style={{ flex: 1, gap: 18, paddingVertical: 24, justifyContent: "center" }}>
      <T w={600} size={21} role="heading">Наведите камеру на QR-код</T>
      <View style={{ aspectRatio: 1, maxHeight: 440, borderRadius: 28, overflow: "hidden", backgroundColor: C.panel, borderWidth: 2, borderColor: wrong ? C.pause : C.lime, alignItems: "center", justifyContent: "center" }}>
        {perm?.granted ? <CameraView style={{ width: "100%", height: "100%" }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => { if (done.current) return; const p = parsePairing(data); if (p) { done.current = true; onCode(p); } else setWrong(true); }} />
          : <View style={{ padding: 24, gap: 14 }}><T color={C.muted} style={{ textAlign: "center" }}>Для сканирования нужен доступ к камере.</T>
            {perm && (perm.canAskAgain ? <Btn title="Разрешить камеру" onPress={() => void ask()} /> : Platform.OS !== "web" && <Btn title="Открыть настройки" onPress={() => void Linking.openSettings()} />)}</View>}
      </View>
      {wrong && <T color={C.pause} role="alert">Это не код NEXORA LIVE. Нужен QR из раздела «Устройства».</T>}
      <Btn title="Назад" tone="ghost" onPress={onClose} />
    </View>
  );
}

function Password() {
  const { signIn } = useSession(), [server, setServer] = useState(Platform.OS === "web" ? location.origin : ""), [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), origin = serverOrigin(server);
  const go = async () => {
    setBusy(true); setError("");
    try {
      const r = await request<{ token: string }>(origin!, "/auth/login", { body: { email: email.trim(), password, device: { kind: "mobile", name: phoneName(), platform: phonePlatform } } });
      await signIn({ server: origin!, token: r.token });
    } catch (e) { setError(text(e)); setBusy(false); }
  };
  return <>
    <Field label="Адрес сервера" value={server} onChangeText={setServer} placeholder="https://live.example.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={server && !origin ? "Нужен https. Без него можно только в домашней сети." : undefined} />
    <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
    <Field label="Пароль" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" error={error || undefined} />
    <Btn title="Войти" tone="primary" busy={busy} disabled={!origin || !email || !password} onPress={() => void go()} />
  </>;
}
