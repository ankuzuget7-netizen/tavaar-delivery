import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";

type FaqItem = {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  answer: string;
};

const faqItems: FaqItem[] = [
  {
    title: "Как оформить заказ?",
    icon: "cart-outline",
    answer:
      "Откройте каталог, выберите заведение и добавьте нужные блюда в корзину. Проверьте состав заказа и количество позиций, затем укажите точный адрес доставки и телефон для связи. Перед подтверждением проверьте способ получения и комментарий для заведения. После нажатия «Подтвердить заказ» заказ появится в разделе «Мои заказы».",
  },
  {
    title: "Где посмотреть статус заказа?",
    icon: "receipt-outline",
    answer:
      "Откройте вкладку «Заказы» в приложении или профиль → «Мои заказы». В карточке заказа отображаются его текущий статус, состав, сумма и адрес доставки. Статусы меняются по мере обработки: заказ принят, готовится, передан в доставку и завершён. Если заказ долго не меняется, откройте его номер и используйте инструкцию в блоке «Нужна помощь?» ниже.",
  },
  {
    title: "Как сообщить о проблеме?",
    icon: "alert-circle-outline",
    answer:
      "Сначала откройте конкретный заказ и проверьте его статус. Для обращения подготовьте номер заказа, телефон, адрес доставки, название заведения и коротко опишите проблему: чего не хватает, что повреждено или на каком этапе возникла ошибка. Если вопрос связан с блюдом или упаковкой, приложите фото, если канал связи это поддерживает. Не отправляйте данные банковской карты, пароли и коды подтверждения.",
  },
];

export default function SupportScreen() {
  const colors = useColors();
  const router = useRouter();
  const [expanded, setExpanded] = useState<number | null>(0);

  return (
    <ScreenContainer style={[styles.screen, { backgroundColor: colors.background }]}> 
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>МЫ НА СВЯЗИ</Text>
        <Text style={[styles.title, { color: colors.foreground }]}>Помощь</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>Ответы по заказам, доставке и работе с заведениями — в одном разделе.</Text>

        <View style={[styles.sectionHeader, { borderBottomColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Частые вопросы</Text>
          <Text style={[styles.sectionHint, { color: colors.muted }]}>Нажмите, чтобы открыть ответ</Text>
        </View>

        <View style={[styles.faqList, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {faqItems.map((item, index) => {
            const isOpen = expanded === index;
            return (
              <View key={item.title} style={[styles.faqItem, index < faqItems.length - 1 && { borderBottomColor: colors.border, borderBottomWidth: 1 }]}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setExpanded(isOpen ? null : index)} style={styles.question}>
                  <View style={[styles.iconWell, { backgroundColor: colors.primary + "14" }]}><Ionicons name={item.icon} size={19} color={colors.primary} /></View>
                  <Text style={[styles.questionText, { color: colors.foreground }]}>{item.title}</Text>
                  <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={19} color={colors.muted} />
                </Pressable>
                {isOpen ? <Text style={[styles.answer, { color: colors.muted }]}>{item.answer}</Text> : null}
              </View>
            );
          })}
        </View>

        <View style={[styles.helpCard, { backgroundColor: colors.primary + "12", borderColor: colors.primary + "30" }]}>
          <View style={styles.helpHeading}>
            <View style={[styles.helpIcon, { backgroundColor: colors.primary }]}><Ionicons name="chatbubble-ellipses-outline" size={20} color="#FFF8F1" /></View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.helpTitle, { color: colors.foreground }]}>Нужна помощь?</Text>
              <Text style={[styles.helpSubtitle, { color: colors.muted }]}>Выберите сценарий — так вопрос быстрее попадёт к нужному человеку.</Text>
            </View>
          </View>
          <View style={[styles.actionList, { borderTopColor: colors.primary + "28" }]}>
            <Pressable onPress={() => router.push("/(tabs)/orders" as never)} style={styles.actionRow}>
              <View style={{ flex: 1 }}><Text style={[styles.actionTitle, { color: colors.foreground }]}>Вопрос по моему заказу</Text><Text style={[styles.actionBody, { color: colors.muted }]}>Откройте заказ, чтобы увидеть номер, статус и детали доставки.</Text></View>
              <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.primary} />
            </Pressable>
            <Pressable onPress={() => router.push("/partner/apply" as never)} style={[styles.actionRow, { borderTopColor: colors.primary + "28", borderTopWidth: 1 }]}>
              <View style={{ flex: 1 }}><Text style={[styles.actionTitle, { color: colors.foreground }]}>Я представляю заведение</Text><Text style={[styles.actionBody, { color: colors.muted }]}>Оставьте заявку на подключение к «Таваар Доставка».</Text></View>
              <Ionicons name="arrow-forward-circle-outline" size={22} color={colors.primary} />
            </Pressable>
          </View>
        </View>

        <View style={[styles.contactCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.contactTitleRow}><Ionicons name="information-circle-outline" size={20} color={colors.primary} /><Text style={[styles.contactTitle, { color: colors.foreground }]}>Как оставить обращение</Text></View>
          <Text style={[styles.contactText, { color: colors.muted }]}>Если вопрос не решён, передайте оператору номер заказа и телефон из профиля, а также опишите ситуацию по шагам. Для проблем с доставкой добавьте адрес и удобное время связи; для недостающих или повреждённых блюд — список позиций и фото.</Text>
          <Text style={[styles.contactNote, { color: colors.foreground }]}>Коды подтверждения, пароли и данные банковской карты не нужны.</Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingBottom: 40, gap: 12 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1.5, marginTop: 8 },
  title: { fontSize: 30, fontWeight: "800" },
  subtitle: { fontSize: 15, lineHeight: 21, marginBottom: 8 },
  sectionHeader: { borderBottomWidth: 1, paddingBottom: 10, marginTop: 4 },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  sectionHint: { fontSize: 12, marginTop: 3 },
  faqList: { borderWidth: 1, borderRadius: 18, overflow: "hidden" },
  faqItem: { paddingHorizontal: 15 },
  question: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 11 },
  iconWell: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  questionText: { flex: 1, fontSize: 14, fontWeight: "800" },
  answer: { fontSize: 14, lineHeight: 21, paddingLeft: 47, paddingRight: 4, paddingBottom: 17 },
  helpCard: { borderWidth: 1, borderRadius: 18, overflow: "hidden", marginTop: 4 },
  helpHeading: { flexDirection: "row", gap: 12, padding: 17 },
  helpIcon: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  helpTitle: { fontSize: 16, fontWeight: "800" },
  helpSubtitle: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  actionList: { borderTopWidth: 1 },
  actionRow: { minHeight: 70, paddingHorizontal: 17, paddingVertical: 13, flexDirection: "row", alignItems: "center", gap: 12 },
  actionTitle: { fontSize: 14, fontWeight: "800" },
  actionBody: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  contactCard: { borderWidth: 1, borderRadius: 18, padding: 17, marginTop: 4 },
  contactTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  contactTitle: { fontSize: 15, fontWeight: "800" },
  contactText: { fontSize: 13, lineHeight: 19, marginTop: 10 },
  contactNote: { fontSize: 12, lineHeight: 17, fontWeight: "700", marginTop: 10 },
});
