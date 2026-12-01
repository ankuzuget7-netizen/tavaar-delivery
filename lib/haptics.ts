import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export const HAPTICS_ENABLED_KEY = "tavaar.haptics.enabled.v1";

export type HapticKind = "selection" | "light" | "medium" | "success" | "warning" | "error";

let enabled = true;

void AsyncStorage.getItem(HAPTICS_ENABLED_KEY).then((value) => {
  if (value !== null) enabled = value !== "0";
}).catch(() => undefined);

export function isHapticsEnabled() {
  return enabled;
}

export async function setHapticsEnabled(value: boolean) {
  enabled = value;
  await AsyncStorage.setItem(HAPTICS_ENABLED_KEY, value ? "1" : "0");
}

function webVibrate(kind: HapticKind) {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  const pattern: number | number[] = kind === "success" ? [10, 35, 10] : kind === "warning" ? [18, 30, 18] : kind === "error" ? [28, 45, 28] : kind === "medium" ? 18 : kind === "light" ? 8 : 5;
  try { navigator.vibrate(pattern); } catch { /* unsupported browser */ }
}

export function haptic(kind: HapticKind = "light") {
  // Default to enabled so the first user gesture is never lost while the
  // persisted preference is loading asynchronously.
  if (!enabled) return;
  if (Platform.OS === "web") { webVibrate(kind); return; }
  void (async () => {
    try {
      if (kind === "selection") await Haptics.selectionAsync();
      else if (kind === "success") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      else if (kind === "warning") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      else if (kind === "error") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      else await Haptics.impactAsync(kind === "medium" ? Haptics.ImpactFeedbackStyle.Medium : kind === "light" ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Rigid);
    } catch { /* haptics are optional and must never break an action */ }
  })();
}
