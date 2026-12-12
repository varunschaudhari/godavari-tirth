import { useState } from "react";
import { Text, View } from "react-native";
import { Receipt } from "../logic/escpos";
import type { Lang } from "../logic/i18n";
import { printBytes, scanPrinters, type FoundPrinter } from "../printer";
import { APP_VERSION, useStore } from "../store";
import { Banner, Btn, Card, Row, s, Screen, useT } from "../ui";

const LANGS: { id: Lang; label: string }[] = [
  { id: "mr", label: "मराठी" },
  { id: "hi", label: "हिंदी" },
  { id: "en", label: "English" },
];

export function SettingsScreen() {
  const store = useStore();
  const t = useT();
  const [found, setFound] = useState<FoundPrinter[]>([]);
  const [scanning, setScanning] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function scan() {
    setFound([]);
    setMsg(null);
    setScanning(true);
    try {
      await scanPrinters((p) => setFound((f) => [...f, p]));
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setScanning(false);
    }
  }

  async function testPrint(p: FoundPrinter) {
    setMsg(null);
    try {
      const bytes = new Receipt().align("center").bold(true).line(store.cached?.bill.businessName ?? "Godavari Tirth").bold(false).line("Printer test").line(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })).feed(3).build();
      await printBytes(p.id, bytes);
      setMsg({ tone: "ok", text: t("printed") });
    } catch (e) {
      setMsg({ tone: "danger", text: `${t("printFailed")}: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  return (
    <Screen title={t("settings")}>
      <Card>
        <Row left={t("signedInAs")} right={store.staff?.user.name ?? ""} />
        <Text style={s.muted}>{store.cached?.location.name ?? ""}</Text>
      </Card>
      <Card>
        <Text style={[s.body, s.strong]}>{t("language")}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {LANGS.map((l) => (
            <View key={l.id} style={{ flex: 1 }}>
              <Btn kind={store.config.lang === l.id ? "primary" : "plain"} label={l.label} onPress={() => store.setConfig({ lang: l.id })} />
            </View>
          ))}
        </View>
      </Card>
      <Card>
        <Text style={[s.body, s.strong]}>{t("printer")}</Text>
        <Text style={s.muted}>{store.config.printer?.name ?? t("noPrinter")}</Text>
        {store.config.printer ? <Btn kind="plain" label={t("print")} onPress={() => testPrint(store.config.printer!)} /> : null}
        <Btn kind="plain" label={scanning ? t("searching") : t("findPrinters")} busy={scanning} onPress={scan} />
        {found.map((p) => (
          <View key={p.id} style={s.row}>
            <Text style={s.rowText}>{p.name}</Text>
            <Btn
              kind="plain"
              label={t("choose")}
              onPress={() => {
                store.setConfig({ printer: p });
                void testPrint(p);
              }}
            />
          </View>
        ))}
        {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}
      </Card>
      <Btn kind="plain" label={t("switchStaff")} onPress={store.switchStaff} />
      <Btn kind="danger" label={t("signOut")} onPress={() => void store.signOut()} />
      <Text style={s.muted}>
        v{APP_VERSION} · {store.config.baseUrl} · {store.config.deviceId?.slice(0, 8) ?? ""}
      </Text>
    </Screen>
  );
}
