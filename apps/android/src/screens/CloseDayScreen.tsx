import { useState } from "react";
import { Alert, Text, View } from "react-native";
import { packName } from "../logic/i18n";
import { parseRupees, rupees } from "../logic/money";
import { useStore } from "../store";
import { Banner, Btn, Card, colors, Counter, Field, Row, s, Screen, useT } from "../ui";

const diffText = (n: number, fmt: (x: number) => string) => (n === 0 ? "✓" : `${n > 0 ? "+" : ""}${fmt(n)}`);

export function CloseDayScreen() {
  const store = useStore();
  const t = useT();
  const packs = store.cached?.packs ?? [];
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [cash, setCash] = useState("");
  const [upi, setUpi] = useState("");
  const [done, setDone] = useState(false);
  const cashPaise = parseRupees(cash);
  const upiPaise = parseRupees(upi);
  const session = store.session;

  if (done || !session) return <Screen title={t("closeDay")}>{done ? <Banner tone="ok" text={t("dayClosed")} /> : null}</Screen>;

  // Sales made on other phones at this counter reach this phone at the next sync; the server's figures are the ones the owner sees.
  const expectedCash = session.openingCash + store.summary.cash;
  const allCounted = packs.every((p) => counts[p.id] !== undefined && counts[p.id] !== null);
  const ready = allCounted && cashPaise !== null && upiPaise !== null && cash.trim() !== "" && upi.trim() !== "";

  function confirm() {
    Alert.alert(t("closeConfirm"), `${t("cash")} ${rupees(cashPaise ?? 0)} · ${t("upi")} ${rupees(upiPaise ?? 0)}`, [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("closeConfirm"),
        onPress: () => {
          store.closeDay({ cashCounted: cashPaise ?? 0, upiTotal: upiPaise ?? 0, counts: Object.fromEntries(packs.map((p) => [p.id, counts[p.id] ?? 0])) });
          setDone(true);
        },
      },
    ]);
  }

  return (
    <Screen title={t("closeDay")} footer={<Btn big kind="danger" label={t("closeConfirm")} disabled={!ready} onPress={confirm} />}>
      <Text style={s.muted}>{t("closeDayHelp")}</Text>
      {packs.map((p) => {
        const expected = store.stock.get(p.id) ?? 0;
        const c = counts[p.id];
        return (
          <Card key={p.id}>
            <Text style={[s.body, s.strong]}>{packName(store.config.lang, p)}</Text>
            <View style={s.row}>
              <Text style={s.muted}>
                {t("expected")}: {expected}
                {c !== undefined && c !== null ? `  ${diffText(c - expected, String)}` : ""}
              </Text>
              <Counter value={c ?? null} onChange={(n) => setCounts((x) => ({ ...x, [p.id]: n }))} />
            </View>
          </Card>
        );
      })}
      <Card>
        <Field label={t("cashCounted")} value={cash} onChangeText={setCash} keyboardType="decimal-pad" />
        <Row left={t("expected")} right={rupees(expectedCash)} />
        {cashPaise !== null && cash.trim() ? (
          <Text style={{ color: cashPaise === expectedCash ? colors.ok : colors.warn, fontSize: 18 }}>{diffText(cashPaise - expectedCash, rupees)}</Text>
        ) : null}
      </Card>
      <Card>
        <Field label={t("upiTotal")} value={upi} onChangeText={setUpi} keyboardType="decimal-pad" />
        <Row left={t("expected")} right={rupees(store.summary.upi)} />
        {upiPaise !== null && upi.trim() ? (
          <Text style={{ color: upiPaise === store.summary.upi ? colors.ok : colors.warn, fontSize: 18 }}>{diffText(upiPaise - store.summary.upi, rupees)}</Text>
        ) : null}
      </Card>
    </Screen>
  );
}
