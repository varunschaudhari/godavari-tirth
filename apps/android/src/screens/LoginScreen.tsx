import { useState } from "react";
import { Text, View } from "react-native";
import { useStore } from "../store";
import { Banner, Btn, Field, Screen, s, useT } from "../ui";

export function LoginScreen() {
  const store = useStore();
  const t = useT();
  const [server, setServer] = useState(store.config.baseUrl);
  const [editServer, setEditServer] = useState(!store.config.baseUrl);
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function submit() {
    setError(null);
    setNote(null);
    if (editServer) store.setConfig({ baseUrl: server.trim() });
    setBusy(true);
    try {
      const r = await store.login(phone, pin);
      if (r.offline) setNote(t("offlineSignIn"));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg === "FIRST_SIGN_IN_NEEDS_NETWORK" ? t("firstSignInNeedsNetwork") : msg);
    } finally {
      setBusy(false);
      setPin("");
    }
  }

  return (
    <Screen title={t("appName")}>
      {store.needsSignIn ? <Banner text={`${store.needsSignIn}: ${t("signIn")}`} /> : null}
      {editServer ? (
        <Field label={t("server")} value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://admin.example.in" />
      ) : (
        <View style={s.row}>
          <Text style={s.muted}>{store.config.baseUrl}</Text>
          <Btn kind="plain" label="✎" onPress={() => setEditServer(true)} />
        </View>
      )}
      <Field label={t("phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={14} />
      <Field label={t("pin")} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} />
      {error ? <Banner tone="danger" text={error} /> : null}
      {note ? <Banner text={note} /> : null}
      <Btn big label={t("signIn")} onPress={submit} busy={busy} disabled={phone.replace(/\D/g, "").length < 10 || pin.length !== 4 || (editServer && !server.trim())} />
    </Screen>
  );
}
