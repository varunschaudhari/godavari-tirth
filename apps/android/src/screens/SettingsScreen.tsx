import { useState } from "react";
import { Text, View } from "react-native";
import { Receipt, type Paper } from "../logic/escpos";
import type { Lang } from "../logic/i18n";
import { pairedPrinters, printBytes, scanPrinters, type ChosenPrinter, type FoundPrinter } from "../printer";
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

  const paper: Paper = store.config.printer?.paper ?? 80;

  async function listPaired() {
    setMsg(null);
    try {
      const list = await pairedPrinters();
      setFound((f) => [...list, ...f.filter((p) => p.transport === "ble")]);
    } catch (e) {
      setMsg({ tone: "danger", text: e instanceof Error ? e.message : String(e) });
    }
  }

  async function scan() {
    setFound((f) => f.filter((p) => p.transport === "classic"));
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

  async function testPrint(p: ChosenPrinter) {
    setMsg(null);
    try {
      const r = new Receipt(p.paper);
      const bytes = r
        .align("center").bold(true).line(store.cached?.bill.businessName ?? "Godavari Tirth").bold(false).line(`Printer test, ${p.paper} mm`)
        .line(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))
        .align("left")
        .rule()
        .row("2 x Kumbh Prasad 100 ml", "Rs.38")
        .rule()
        .feed(3)
        .cut()
        .build();
      await printBytes(p, bytes);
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
        <Text style={s.muted}>
          {store.config.printer ? `${store.config.printer.name} · ${store.config.printer.transport === "classic" ? "Bluetooth" : "Bluetooth LE"} · ${store.config.printer.paper} mm` : t("noPrinter")}
        </Text>
        <Text style={s.label}>{t("paperWidth")}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {([58, 80] as Paper[]).map((w) => (
            <View key={w} style={{ flex: 1 }}>
              <Btn
                kind={paper === w ? "primary" : "plain"}
                label={`${w} mm`}
                onPress={() => store.setConfig({ printer: store.config.printer ? { ...store.config.printer, paper: w } : null })}
                disabled={!store.config.printer}
              />
            </View>
          ))}
        </View>
        {store.config.printer ? <Btn kind="plain" label={t("testPrint")} onPress={() => testPrint(store.config.printer!)} /> : null}
        <Text style={s.muted}>{t("pairHelp")}</Text>
        <Btn kind="plain" label={t("pairedPrinters")} onPress={listPaired} />
        <Btn kind="plain" label={scanning ? t("searching") : t("findPrinters")} busy={scanning} onPress={scan} />
        {found.map((p) => (
          <View key={`${p.transport}:${p.id}`} style={s.row}>
            <Text style={s.rowText}>
              {p.name} ({p.transport === "classic" ? "Bluetooth" : "BLE"})
            </Text>
            <Btn
              kind="plain"
              label={t("choose")}
              onPress={() => {
                const chosen: ChosenPrinter = { ...p, paper };
                store.setConfig({ printer: chosen });
                void testPrint(chosen);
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
