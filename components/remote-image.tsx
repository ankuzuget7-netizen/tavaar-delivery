import { Image as ExpoImage, type ImageStyle } from "expo-image";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import { useColors } from "@/hooks/use-colors";

type ImageFit = "cover" | "contain" | "fill" | "none" | "scale-down";
type ImageStatus = "empty" | "loading" | "loaded" | "error";

type RemoteImageProps = {
  uri?: string | null;
  style: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  fit?: ImageFit;
  fallback: ReactNode;
  placeholderColor?: string;
  accessibilityLabel?: string;
};

function resolveImageUri(value?: string | null): string | null {
  const uri = value?.trim();
  if (!uri) return null;
  if (/^(?:https?:|data:|file:|blob:|content:)/i.test(uri) || uri.startsWith("//")) return uri;
  if (uri.startsWith("/")) {
    if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.origin) {
      return `${window.location.origin}${uri}`;
    }
    const apiBase = getApiBaseUrl().replace(/\/+$/, "");
    if (apiBase) return `${apiBase}${uri}`;
    // Native builds must set API_BASE_URL just as the API client does.
  }
  return uri;
}

export function RemoteImage(props: RemoteImageProps) {
  const resolvedUri = resolveImageUri(props.uri);
  return <RemoteImageView key={resolvedUri ?? "__empty"} {...props} uri={resolvedUri} />;
}

function RemoteImageView({
  uri,
  style,
  imageStyle,
  fit = "cover",
  fallback,
  placeholderColor,
  accessibilityLabel,
}: RemoteImageProps) {
  const colors = useColors();
  const [status, setStatus] = useState<ImageStatus>(uri ? "loading" : "empty");
  const showPlaceholder = status !== "loaded";

  return (
    <View
      accessible={Boolean(accessibilityLabel)}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={[styles.container, style]}
    >
      {showPlaceholder ? (
        <View
          pointerEvents="none"
          style={[styles.placeholder, { backgroundColor: placeholderColor ?? `${colors.primary}16` }]}
        >
          {fallback}
        </View>
      ) : null}
      {uri && status !== "error" ? (
        <ExpoImage
          source={{ uri }}
          contentFit={fit}
          cachePolicy="disk"
          transition={140}
          allowDownscaling
          onLoadStart={() => setStatus("loading")}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          style={[styles.image, imageStyle]}
        />
      ) : null}
      {uri && status === "loading" ? (
        <ActivityIndicator pointerEvents="none" color={colors.primary} style={styles.activity} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: "hidden" },
  image: { ...StyleSheet.absoluteFill },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  activity: {
    ...StyleSheet.absoluteFill,
  },
});
