import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { EditorialIcon, Price, SurfaceCard } from "@/components/editorial-ui";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { haptic } from "@/lib/haptics";

export default function OrderSuccessScreen() {
  const colors = useColors();
  const { orderId, totalKopecks, fulfillment } = useLocalSearchParams<{ orderId?: string; totalKopecks?: string; fulfillment?: string }>();
  const total = Number(totalKopecks || 0);
  useEffect(() => { haptic("success"); }, []);
  return <ScreenContainer style={[styles.screen, { backgroundColor: colors.background }]}><ScrollView contentContainerStyle={styles.content}>
    <View style={[styles.hero, { backgroundColor: `${colors.success}14` }]}><View style={[styles.check, { backgroundColor: colors.success }]}><Ionicons name="checkmark" size={42} color="#FFF8F1" /></View><Text style={[styles.kicker, { color: colors.success }]}>ЗАКАЗ ПРИНЯТ</Text><Text style={[styles.title, { color: colors.foreground }]}>Спасибо, заказ оформлен</Text><Text style={[styles.body, { color: colors.muted }]}>Ресторан получил заказ и скоро подтвердит его. Статус можно посмотреть в истории заказов.</Text></View>
    <SurfaceCard style={styles.summary}><View style={styles.summaryHeader}><View><Text style={[styles.label, { color: colors.muted }]}>НОМЕР ЗАКАЗА</Text><Text style={[styles.orderNumber, { color: colors.foreground }]}>#{orderId || "—"}</Text></View><EditorialIcon name="receipt-outline" size={21} tone="success" /></View><View style={styles.divider}><View style={[styles.line, { backgroundColor: colors.border }]} /></View><View style={styles.row}><Text style={[styles.rowLabel, { color: colors.muted }]}>Получение</Text><Text style={[styles.rowValue, { color: colors.foreground }]}>{fulfillment === "pickup" ? "Самовывоз" : "Доставка"}</Text></View><View style={styles.row}><Text style={[styles.rowLabel, { color: colors.muted }]}>Оплата</Text><Text style={[styles.rowValue, { color: colors.foreground }]}>Наличными при получении</Text></View><View style={styles.totalRow}><Text style={[styles.totalLabel, { color: colors.foreground }]}>Итого</Text><Price kopecks={total} large /></View></SurfaceCard>
    <View style={[styles.note, { borderColor: colors.border, backgroundColor: colors.surface }]}><Ionicons name="information-circle-outline" size={20} color={colors.primary} /><Text style={[styles.noteText, { color: colors.muted }]}>Онлайн-оплата пока не подключена. Никаких списаний с карты не производилось.</Text></View>
    <Pressable onPress={() => router.push("/(tabs)/orders" as never)} style={[styles.primary, { backgroundColor: colors.primary }]}><Text style={styles.primaryText}>Открыть мои заказы</Text></Pressable>
    <Pressable onPress={() => router.replace("/" as never)} style={[styles.secondary, { borderColor: colors.border }]}><Text style={[styles.secondaryText, { color: colors.foreground }]}>Вернуться в каталог</Text></Pressable>
  </ScrollView></ScreenContainer>;
}

const styles = StyleSheet.create({ screen: { flex: 1 }, content: { padding: 20, paddingBottom: 42, gap: 13, justifyContent: "center", flexGrow: 1 }, hero: { borderRadius: 28, padding: 25, alignItems: "center", gap: 10 }, check: { width: 82, height: 82, borderRadius: 29, alignItems: "center", justifyContent: "center", marginBottom: 4 }, kicker: { fontSize: 10, fontWeight: "900", letterSpacing: 1.6 }, title: { fontSize: 29, lineHeight: 34, fontWeight: "900", textAlign: "center", letterSpacing: -0.7 }, body: { fontSize: 14, lineHeight: 21, textAlign: "center", maxWidth: 310 }, summary: { gap: 12, padding: 16 }, summaryHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, label: { fontSize: 10, fontWeight: "900", letterSpacing: 1.4 }, orderNumber: { fontSize: 22, fontWeight: "900", marginTop: 4 }, divider: { height: 1 }, line: { height: 1 }, row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }, rowLabel: { fontSize: 13 }, rowValue: { flex: 1, fontSize: 13, fontWeight: "800", textAlign: "right" }, totalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 }, totalLabel: { fontSize: 18, fontWeight: "900" }, note: { borderWidth: 1, borderRadius: 15, padding: 13, flexDirection: "row", gap: 9, alignItems: "flex-start" }, noteText: { flex: 1, fontSize: 12, lineHeight: 18 }, primary: { minHeight: 50, borderRadius: 15, alignItems: "center", justifyContent: "center" }, primaryText: { color: "#FFF8F1", fontSize: 14, fontWeight: "900" }, secondary: { minHeight: 49, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center" }, secondaryText: { fontSize: 14, fontWeight: "900" } });
