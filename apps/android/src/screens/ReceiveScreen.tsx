import { useState } from "react";
import { Text, View } from "react-native";
import type { IncomingTransfer } from "@gt/shared/contracts";
import { useStore } from "../store";
import { Banner, Btn, Card, Counter, Field, s, Screen, useT } from "../ui";

function TransferCard({ tr }: { tr: IncomingTransfer }) {
  const store = useStore();
  const t = useT();
  const [lines, setLines] = useState(tr.lines.map((l) => ({ receivedQty: l.qty, damagedQty: 0 })));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const shortfall = lines.some((l, i) => l.receivedQty + l.damagedQty !== tr.lines[i]!.qty || l.damagedQty > 0);

  async function submit() {
    setBusy(true);
    setMsg(null);
    try {
      await store.receive(tr.id, { lines, note: note.trim() || undefined });
      setMsg({ tone: "ok", text: t("received") });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setMsg({ tone: "danger", text: m === "SIGN_IN_AGAIN" ? t("signIn") : e instanceof Error && e.name === "NetworkError" ? t("needsNetwork") : m });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={[s.body, s.strong]}>
        {tr.number} · {tr.fromName}
      </Text>
      {tr.lines.map((l, i) => (
        <View key={i} style={{ gap: 6, paddingVertical: 6 }}>
          <Text style={s.body}>
            {l.qty} × {l.name}
            {l.batchCode ? ` (${l.batchCode})` : ""}
          </Text>
          <View style={s.row}>
            <Text style={s.muted}>{t("arrivedGood")}</Text>
            <Counter value={lines[i]!.receivedQty} onChange={(n) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, receivedQty: n } : x)))} />
          </View>
          <View style={s.row}>
            <Text style={s.muted}>{t("broken")}</Text>
            <Counter value={lines[i]!.damagedQty} onChange={(n) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, damagedQty: n } : x)))} />
          </View>
        </View>
      ))}
      <Field label={t("note")} value={note} onChangeText={setNote} placeholder={shortfall ? t("noteNeeded") : ""} />
      {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}
      <Btn label={t("markReceived")} onPress={submit} busy={busy} disabled={!store.online || (shortfall && !note.trim())} />
    </Card>
  );
}

export function ReceiveScreen() {
  const store = useStore();
  const t = useT();
  const incoming = store.cached?.incoming ?? [];
  return (
    <Screen title={t("receive")}>
      {!store.online ? <Banner text={t("needsNetwork")} /> : null}
      {incoming.length === 0 ? <Text style={s.muted}>{t("noIncoming")}</Text> : incoming.map((tr) => <TransferCard key={tr.id} tr={tr} />)}
    </Screen>
  );
}
