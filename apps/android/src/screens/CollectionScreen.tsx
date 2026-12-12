import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BATH_DAYS } from "@gt/shared/constants";
import { useStore } from "../store";
import { Banner, Btn, colors, Field, s, Screen, useT } from "../ui";

/** The crew lead's water log (spec screen 11). The short video comes in a later version. */
export function CollectionScreen() {
  const store = useStore();
  const t = useT();
  const [place, setPlace] = useState("Kushavarta");
  const [cans, setCans] = useState("");
  const [litres, setLitres] = useState("");
  const [note, setNote] = useState("");
  const [bathDay, setBathDay] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const cansN = Number(cans);
  const litresN = Number(litres.replace(",", "."));
  const ok = place.trim().length >= 2 && Number.isInteger(cansN) && cansN > 0 && litresN > 0;

  return (
    <Screen
      title={t("collection")}
      footer={
        <Btn
          big
          label={t("save")}
          disabled={!ok}
          onPress={() => {
            store.logCollection({ place: place.trim(), cans: cansN, litres: litresN, waterNote: note.trim(), bathDay });
            setCans("");
            setLitres("");
            setNote("");
            setSaved(true);
          }}
        />
      }
    >
      {saved ? <Banner tone="ok" text={t("saved")} /> : null}
      <Field label={t("place")} value={place} onChangeText={setPlace} />
      <Field label={t("cans")} value={cans} onChangeText={(v) => setCans(v.replace(/\D/g, ""))} keyboardType="number-pad" />
      <Field label={t("litres")} value={litres} onChangeText={setLitres} keyboardType="decimal-pad" />
      <Field label={t("waterNote")} value={note} onChangeText={setNote} multiline />
      <Text style={s.label}>{t("bathDay")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {[null, ...BATH_DAYS].map((d) => (
          <Pressable key={d ?? "none"} onPress={() => setBathDay(d)} style={[s.step, { width: undefined, paddingHorizontal: 12, borderColor: bathDay === d ? colors.primary : colors.border, borderWidth: bathDay === d ? 2 : 1 }]}>
            <Text style={s.body}>{d ? new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : t("none")}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
