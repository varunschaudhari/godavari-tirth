import { Text } from "react-native";
import { packName } from "../logic/i18n";
import { rupees } from "../logic/money";
import { useStore } from "../store";
import { Banner, Btn, Card, Row, s, Screen, useT } from "../ui";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : null);

/** The day so far, and the sync status (spec screens 7 and 12). */
export function TodayScreen() {
  const store = useStore();
  const t = useT();
  const { summary } = store;
  const packs = store.cached?.packs ?? [];

  return (
    <Screen title={t("today")}>
      <Card>
        <Row left={t("bills")} right={String(summary.bills)} />
        <Row left={t("cash")} right={rupees(summary.cash)} />
        <Row left={t("upi")} right={rupees(summary.upi)} />
        <Row strong left={t("total")} right={rupees(summary.cash + summary.upi)} />
      </Card>
      <Card>
        <Text style={[s.body, s.strong]}>{t("packsSold")}</Text>
        {packs
          .filter((p) => (summary.byPack.get(p.id) ?? 0) > 0)
          .map((p) => (
            <Row key={p.id} left={packName(store.config.lang, p)} right={String(summary.byPack.get(p.id))} />
          ))}
        {summary.bills === 0 ? <Text style={s.muted}>0</Text> : null}
      </Card>
      <Card>
        <Row left={t("waitingToSync")} right={String(store.queued)} />
        <Row left={t("lastSync")} right={time(store.lastSync) ?? t("never")} />
        {store.queued === 0 && store.failed.length === 0 ? <Banner tone="ok" text={t("synced")} /> : null}
        {store.needsSignIn ? <Banner text={`${store.needsSignIn}: ${t("signIn")} (${t("switchStaff")})`} /> : null}
        {store.failed.map((f) => (
          <Banner key={f.clientUuid} tone="danger" text={`${f.kind}: ${f.error ?? ""}`} />
        ))}
        <Btn label={t("syncNow")} onPress={() => void store.syncNow()} busy={store.syncing} disabled={!store.online} />
        {store.failed.length > 0 ? <Btn kind="plain" label={t("syncNow") + " ↻"} onPress={store.retryFailed} /> : null}
        {!store.online ? <Text style={s.muted}>{t("needsNetwork")}</Text> : null}
      </Card>
    </Screen>
  );
}
