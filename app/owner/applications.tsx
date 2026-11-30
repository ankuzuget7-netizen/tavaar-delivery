import { router } from "expo-router";
import { useEffect } from "react";
import { Text } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";

export default function OwnerApplicationsScreen() {
  const colors = useColors();
  useEffect(() => { router.replace("/admin/applications" as never); }, []);
  return <ScreenContainer style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}><Text style={{ color: colors.muted }}>Открываем единый раздел модерации…</Text></ScreenContainer>;
}
