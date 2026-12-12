import { useMemo, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { addOne, cartLines, cartTotal, cartUnits, removeOne, type Cart } from "../logic/cart";
import { billNumber, printBill, whatsappBill, whatsappLink } from "../logic/bill";
import { packName } from "../logic/i18n";
import { rupees } from "../logic/money";
import { upiLink } from "../logic/upi";
import type { StoredSale } from "../db";
import { printBytes } from "../printer";
import { useStore } from "../store";
import { Banner, Btn, Card, colors, s, Screen, useT } from "../ui";

type Step = { kind: "cart" } | { kind: "pay"; method: "cash" | "upi" } | { kind: "done"; sale: StoredSale; buyerPhone: string | null };

export function SellScreen() {
  const store = useStore();
  const t = useT();
  const packs = store.cached?.packs ?? [];
  const [cart, setCart] = useState<Cart>({});
  const [step, setStep] = useState<Step>({ kind: "cart" });
  const [buyerPhone, setBuyerPhone] = useState("");
  const [printing, setPrinting] = useState(false);
  const [printMsg, setPrintMsg] = useState<string | null>(null);
  const total = cartTotal(cart, packs);
  const short = useMemo(() => packs.some((p) => (cart[p.id] ?? 0) > (store.stock.get(p.id) ?? 0)), [cart, packs, store.stock]);
  const bill = store.cached?.bill;
  const place = store.cached?.location.name ?? "";

  function confirm(method: "cash" | "upi") {
    const digits = buyerPhone.replace(/\D/g, "");
    const phone = digits.length >= 10 ? digits : null;
    const sale = store.sell({ lines: cartLines(cart, packs), paymentType: method, buyerPhone: phone });
    setCart({});
    setBuyerPhone("");
    setPrintMsg(null);
    setStep({ kind: "done", sale, buyerPhone: phone });
    if (store.config.printer) void doPrint(sale);
  }

  async function doPrint(sale: StoredSale) {
    if (!bill) return;
    if (!store.config.printer) {
      setPrintMsg(t("noPrinter"));
      return;
    }
    setPrinting(true);
    try {
      await printBytes(store.config.printer, printBill(sale, packs, bill, place, store.config.printer.paper));
      setPrintMsg(t("printed"));
    } catch (e) {
      setPrintMsg(`${t("printFailed")}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPrinting(false);
    }
  }

  if (step.kind === "done") {
    const { sale } = step;
    return (
      <Screen title={t("saleSaved")} footer={<Btn big label={t("newSale")} onPress={() => setStep({ kind: "cart" })} />}>
        <Card>
          <Text style={[s.body, s.strong]}>
            {rupees(sale.total)} · {sale.paymentType === "upi" ? t("upi") : t("cash")}
          </Text>
          <Text style={s.muted}>Bill {billNumber(sale.clientUuid)}</Text>
        </Card>
        {printMsg ? <Banner tone={printMsg === t("printed") ? "ok" : "warn"} text={printMsg} /> : null}
        <Btn kind="plain" label={printMsg ? t("printAgain") : t("print")} busy={printing} onPress={() => doPrint(sale)} />
        {step.buyerPhone && bill ? (
          <Btn
            kind="plain"
            label={t("whatsapp")}
            onPress={() => Linking.openURL(whatsappLink(step.buyerPhone!, whatsappBill(sale, packs, bill, store.cached?.location.nameMr ?? place))).catch(() => Alert.alert(t("error"), "WhatsApp"))}
          />
        ) : null}
      </Screen>
    );
  }

  if (step.kind === "pay") {
    const upiReady = Boolean(bill?.upiId);
    return (
      <Screen
        title={`${t("total")} ${rupees(total)}`}
        footer={
          <View style={{ gap: 8 }}>
            {step.method === "cash" ? <Btn big kind="ok" label={t("payCash")} onPress={() => confirm("cash")} /> : null}
            {step.method === "upi" && upiReady ? <Btn big kind="ok" label={t("upiReceived")} onPress={() => confirm("upi")} /> : null}
            <Btn kind="plain" label={t("cancel")} onPress={() => setStep({ kind: "cart" })} />
          </View>
        }
      >
        {step.method === "upi" ? (
          upiReady && bill ? (
            <Card>
              <Text style={s.body}>{t("upiScan")}</Text>
              <View style={{ alignItems: "center", padding: 12, backgroundColor: "#fff" }}>
                <QRCode value={upiLink({ upiId: bill.upiId, payeeName: bill.upiPayeeName || bill.businessName, amountPaise: total, note: bill.businessName })} size={240} />
              </View>
              <Text style={[s.body, s.strong, { textAlign: "center" }]}>{rupees(total)}</Text>
            </Card>
          ) : (
            <Banner text={t("upiNoId")} />
          )
        ) : null}
        <View style={s.field}>
          <Text style={s.label}>{t("buyerPhone")}</Text>
          <TextInput style={s.input} keyboardType="phone-pad" value={buyerPhone} onChangeText={setBuyerPhone} maxLength={14} />
        </View>
        {short ? <Banner text={t("stockShort")} /> : null}
      </Screen>
    );
  }

  return (
    <Screen
      title={t("sell")}
      footer={
        <View style={{ gap: 8 }}>
          <View style={s.row}>
            <Text style={[s.body, s.strong]}>
              {t("total")} {rupees(total)} ({cartUnits(cart)})
            </Text>
            <Btn kind="plain" label={t("clear")} onPress={() => setCart({})} disabled={total === 0} />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Btn big label={t("cash")} onPress={() => setStep({ kind: "pay", method: "cash" })} disabled={total === 0} />
            </View>
            <View style={{ flex: 1 }}>
              <Btn big label={t("upi")} onPress={() => setStep({ kind: "pay", method: "upi" })} disabled={total === 0} />
            </View>
          </View>
        </View>
      }
    >
      <View style={st.grid}>
        {packs.map((p) => {
          const n = cart[p.id] ?? 0;
          return (
            <Pressable key={p.id} style={[st.pack, n > 0 && st.packOn]} onPress={() => setCart((c) => addOne(c, p.id))} onLongPress={() => setCart((c) => removeOne(c, p.id))}>
              <Text style={st.packName} numberOfLines={3}>
                {packName(store.config.lang, p)}
              </Text>
              <Text style={st.packPrice}>{rupees(p.price)}</Text>
              <Text style={s.muted}>
                {t("expected")}: {store.stock.get(p.id) ?? 0}
              </Text>
              {n > 0 ? (
                <View style={st.badge}>
                  <Text style={st.badgeText}>{n}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {total > 0 ? (
        <Card>
          {cartLines(cart, packs).map((l) => {
            const p = packs.find((x) => x.id === l.packId)!;
            return (
              <View key={l.packId} style={s.row}>
                <Text style={s.rowText}>
                  {l.qty} × {packName(store.config.lang, p)}
                </Text>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <Text style={s.rowText}>{rupees(l.qty * l.unitPrice)}</Text>
                  <Pressable style={s.step} onPress={() => setCart((c) => removeOne(c, l.packId))}>
                    <Text style={s.stepText}>−</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  pack: { width: "48%", minHeight: 130, borderRadius: 12, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, padding: 12, gap: 4 },
  packOn: { borderColor: colors.primary },
  packName: { fontSize: 18, fontWeight: "600", color: colors.text },
  packPrice: { fontSize: 22, fontWeight: "700", color: colors.primary },
  badge: { position: "absolute", top: 8, right: 8, minWidth: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: colors.primaryText, fontSize: 18, fontWeight: "700" },
});
