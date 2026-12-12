import { useState } from "react";
import { Text, View } from "react-native";
import { parseRupees } from "../logic/money";
import { packName } from "../logic/i18n";
import { useStore } from "../store";
import { Btn, Card, Counter, Field, Screen, s, useT } from "../ui";

export function OpenDayScreen() {
  const store = useStore();
  const t = useT();
  const packs = store.cached?.packs ?? [];
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [cash, setCash] = useState("");
  const cashPaise = parseRupees(cash);
  const allCounted = packs.every((p) => counts[p.id] !== undefined && counts[p.id] !== null);

  return (
    <Screen
      title={t("openDay")}
      footer={
        <Btn
          big
          label={t("openDay")}
          disabled={cashPaise === null || cash.trim() === "" || !allCounted}
          onPress={() => store.openDay(cashPaise ?? 0, Object.fromEntries(packs.map((p) => [p.id, counts[p.id] ?? 0])))}
        />
      }
    >
      <Text style={s.muted}>{t("openDayHelp")}</Text>
      {packs.map((p) => (
        <Card key={p.id}>
          <Text style={[s.body, s.strong]}>{packName(store.config.lang, p)}</Text>
          <View style={s.row}>
            <Text style={s.muted}>
              {t("expected")}: {store.stock.get(p.id) ?? 0}
            </Text>
            <Counter value={counts[p.id] ?? null} onChange={(n) => setCounts((c) => ({ ...c, [p.id]: n }))} />
          </View>
        </Card>
      ))}
      <Field label={t("openingCash")} value={cash} onChangeText={setCash} keyboardType="decimal-pad" />
    </Screen>
  );
}
