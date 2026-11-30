import { Ionicons } from "@expo/vector-icons";
import { getApiBaseUrl } from "@/constants/oauth";
import { Image, Platform, StyleSheet, View } from "react-native";
import { useState } from "react";

function resolveOrderLogoUri(value?: string | null) {
  const uri = value?.trim();
  if (!uri) return null;
  if (/^(?:https?:|data:|file:|blob:|content:)/i.test(uri) || uri.startsWith("//")) return uri;
  if (uri.startsWith("/")) {
    if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.origin) return `${window.location.origin}${uri}`;
    const apiBase = getApiBaseUrl().replace(/\/+$/, "");
    return apiBase ? `${apiBase}${uri}` : uri;
  }
  return uri;
}

export function OrderRestaurantLogo({ uri, size, backgroundColor, iconColor }: { uri?: string | null; size: number; backgroundColor: string; iconColor: string }) {
  const [failed, setFailed] = useState(false);
  const resolvedUri = resolveOrderLogoUri(uri);
  const showFallback = !resolvedUri || failed;
  return <View style={[styles.container, { width: size, height: size, borderRadius: Math.round(size * 0.3), backgroundColor }]}>
    {showFallback ? <Ionicons name="restaurant-outline" size={Math.round(size * 0.48)} color={iconColor} /> : <Image source={{ uri: resolvedUri }} resizeMode="cover" onError={() => setFailed(true)} accessibilityLabel="Логотип ресторана" style={styles.image} />}
  </View>;
}

const styles = StyleSheet.create({ container: { alignItems: "center", justifyContent: "center", overflow: "hidden" }, image: { width: "100%", height: "100%" } });
