import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Platform, Pressable, StatusBar as RNStatusBar, StyleSheet, Text, View } from "react-native";
import type { Key } from "./src/logic/i18n";
import { CloseDayScreen } from "./src/screens/CloseDayScreen";
import { CollectionScreen } from "./src/screens/CollectionScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { OpenDayScreen } from "./src/screens/OpenDayScreen";
import { ReceiveScreen } from "./src/screens/ReceiveScreen";
import { SellScreen } from "./src/screens/SellScreen";
import { SettingsScreen } from "./src/screens/SettingsScreen";
import { TodayScreen } from "./src/screens/TodayScreen";
import { StoreProvider, useStore } from "./src/store";
import { colors, useT } from "./src/ui";

type Tab = "sell" | "today" | "receive" | "closeDay" | "collection" | "settings";

function Shell() {
  const store = useStore();
  const t = useT();
  const [tab, setTab] = useState<Tab>("sell");
  if (!store.staff) return <LoginScreen />;

  const { canSell, canLogCollections } = store.staff.user;
  const tabs: Tab[] = [...(canSell ? (["sell", "today", "receive", "closeDay"] as Tab[]) : []), ...(canLogCollections ? (["collection"] as Tab[]) : []), "settings"];
  const current = tabs.includes(tab) ? tab : tabs[0]!;

  let body;
  if (current === "sell") body = store.session ? <SellScreen /> : <OpenDayScreen />;
  else if (current === "today") body = <TodayScreen />;
  else if (current === "receive") body = <ReceiveScreen />;
  else if (current === "closeDay") body = store.session ? <CloseDayScreen /> : <OpenDayScreen />;
  else if (current === "collection") body = <CollectionScreen />;
  else body = <SettingsScreen />;

  return (
    <View style={st.flex}>
      <View style={st.top}>
        <Text style={st.topText} numberOfLines={1}>
          {store.cached?.location.nameMr ?? store.cached?.location.name ?? ""} · {store.staff.user.name}
        </Text>
        <View style={[st.dot, { backgroundColor: store.online ? colors.ok : colors.warn }]} />
        {store.queued > 0 ? <Text style={st.topText}>{store.queued}</Text> : null}
      </View>
      <View style={st.flex}>{body}</View>
      <View style={st.tabs}>
        {tabs.map((id) => (
          <Pressable key={id} style={[st.tab, current === id && st.tabOn]} onPress={() => setTab(id)}>
            <Text style={[st.tabText, current === id && st.tabTextOn]} numberOfLines={1}>
              {t(id as Key)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <View style={[st.flex, { paddingTop: Platform.OS === "android" ? (RNStatusBar.currentHeight ?? 0) : 44 }]}>
        <StatusBar style="dark" />
        <Shell />
      </View>
    </StoreProvider>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border },
  topText: { flex: 1, fontSize: 15, color: colors.muted },
  dot: { width: 12, height: 12, borderRadius: 6 },
  tabs: { flexDirection: "row", borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  tab: { flex: 1, minHeight: 60, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  tabOn: { borderTopWidth: 3, borderColor: colors.primary },
  tabText: { fontSize: 14, color: colors.muted },
  tabTextOn: { color: colors.primary, fontWeight: "700" },
});
