import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useCustomerState } from "@/components/customer-state";
import { HapticTab } from "@/components/haptic-tab";
import { useColors } from "@/hooks/use-colors";

export default function TabLayout() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { cartCount } = useCustomerState();
  const bottomPadding = Platform.OS === "web" ? 12 : Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        headerShown: false,
        tabBarButton: HapticTab,
        tabBarStyle: { paddingTop: 9, paddingBottom: bottomPadding, height: 60 + bottomPadding, backgroundColor: colors.surface, borderTopColor: colors.border, borderTopWidth: 1, elevation: 12, shadowColor: colors.primary, shadowOpacity: 0.08, shadowRadius: 14 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: "900" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Главная", tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} /> }} />
      <Tabs.Screen name="cart" options={{ title: "Корзина", tabBarIcon: ({ color, size }) => <View style={styles.cartIcon}><Ionicons name="bag-handle" size={size} color={color} />{cartCount > 0 ? <View style={[styles.cartBadge, { backgroundColor: colors.primary }]}><Text style={styles.cartBadgeText}>{cartCount > 99 ? "99+" : cartCount}</Text></View> : null}</View> }} />
      <Tabs.Screen name="orders" options={{ title: "Заказы", tabBarIcon: ({ color, size }) => <Ionicons name="receipt" size={size} color={color} /> }} />
      <Tabs.Screen name="support" options={{ title: "Помощь", tabBarIcon: ({ color, size }) => <Ionicons name="chatbubble-ellipses" size={size} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Профиль", tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  cartIcon: { width: 34, height: 30, alignItems: "center", justifyContent: "center" },
  cartBadge: { position: "absolute", top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFF8F1" },
  cartBadgeText: { color: "#FFF8F1", fontSize: 9, fontWeight: "900", lineHeight: 12 },
});
