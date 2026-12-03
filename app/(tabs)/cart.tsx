import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { EmptyState, Price, SectionHeading, SurfaceCard } from "@/components/editorial-ui";
import { useCustomerState } from "@/components/customer-state";
import { RemoteImage } from "@/components/remote-image";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { haptic } from "@/lib/haptics";
import { formatRussianPhone, isValidRussianPhone, normalizeRussianPhone } from "@/lib/phone";
import { trpc } from "@/lib/trpc";

const makeRequestId = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => { const random = Math.random() * 16 | 0; const value = char === "x" ? random : (random & 0x3 | 0x8); return value.toString(16); });
const formatPrice = (kopecks: number) => `${(kopecks / 100).toFixed(2).replace(".", ",")} ₽`;

export default function CartScreen() {
  const colors = useColors();
  const { cart, cartCount, cartTotalKopecks, hydrated, hasMixedRestaurants, setCartQuantity, setCartItemImage, removeFromCart, clearCart } = useCustomerState();
  const me = trpc.auth.me.useQuery();
  const [address, setAddress] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [comment, setComment] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [fulfillment, setFulfillment] = useState<"delivery" | "pickup">("delivery");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card_on_delivery">("cash");
  const idempotencyKey = useRef(makeRequestId()).current;
  const restaurantId = cart[0]?.restaurantId ?? 0;
  const needsImageBackfill = hydrated && restaurantId > 0 && cart.some((item) => !item.imageUrl?.trim());
  const savedCartMenu = trpc.restaurants.menu.useQuery({ restaurantId }, { enabled: needsImageBackfill, retry: false });
  const preview = trpc.customerOrders.preview.useQuery(
    {
      restaurantId,
      items: cart.map((item) => ({ menuItemId: item.menuItemId, quantity: item.quantity })),
      fulfillment,
      promoCode: promoCode.trim() || undefined,
    },
    { enabled: Boolean(me.data && cart.length > 0 && !hasMixedRestaurants), retry: false },
  );
  // React Query may keep the previous result while the new cart is recalculated.
  // Never render that previous total as if it belonged to the current cart.
  const calculation = !hasMixedRestaurants && !preview.isFetching ? preview.data : undefined;
  const order = trpc.customerOrders.create.useMutation({
    onSuccess: (result) => {
      haptic("success");
      clearCart();
      router.replace({ pathname: "/order/success", params: { orderId: String(result.orderId), totalKopecks: String(result.totalKopecks), fulfillment } } as never);
    },
    onError: (error) => {
      haptic(error.data?.code === "BAD_REQUEST" ? "warning" : "error");
      if (error.data?.code === "UNAUTHORIZED") router.push("/auth/login" as never);
    },
  });

  useEffect(() => {
    if (!contactPhone && me.data?.phone) setContactPhone(formatRussianPhone(me.data.phone));
  }, [me.data?.phone]);

  const normalizedPhone = normalizeRussianPhone(contactPhone);
  const phoneValid = isValidRussianPhone(contactPhone);
  const phoneError = phoneTouched && !phoneValid ? (contactPhone.trim() ? "Введите номер в формате +7 (XXX) XXX-XX-XX" : "Укажите номер телефона для связи") : undefined;

  useEffect(() => {
    const menuItems = savedCartMenu.data?.items;
    if (!menuItems?.length) return;
    cart.forEach((item) => {
      if (item.imageUrl?.trim()) return;
      const recoveredImageUrl = menuItems.find((menuItem) => menuItem.id === item.menuItemId)?.imageUrl;
      if (typeof recoveredImageUrl === "string" && recoveredImageUrl.trim()) {
        setCartItemImage(item.menuItemId, recoveredImageUrl);
      }
    });
  }, [cart, savedCartMenu.data?.items, setCartItemImage]);

  if (!hydrated) return <ScreenContainer style={[styles.screen, { backgroundColor: colors.background }]}><View style={styles.emptyWrap}><ActivityIndicator color={colors.primary} /><Text style={[styles.notice, { color: colors.muted }]}>Восстанавливаем сохранённую корзину…</Text></View></ScreenContainer>;
  if (cart.length === 0) return <ScreenContainer style={[styles.screen, { backgroundColor: colors.background }]}><View style={styles.emptyWrap}><EmptyState icon="bag-handle-outline" title="Корзина ждёт заказ" body="Добавьте блюдо из одобренного заведения — оно появится здесь." action={<Pressable onPress={() => router.push("/" as never)} style={[styles.primary, { backgroundColor: colors.primary }]}><Text style={styles.primaryText}>Перейти в каталог</Text></Pressable>} /></View></ScreenContainer>;

  return <ScreenContainer style={[styles.screen, { backgroundColor: colors.background }]}><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <View style={styles.header}><Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="arrow-back" size={20} color={colors.foreground} /><Text style={[styles.backText, { color: colors.foreground }]}>Продолжить выбор</Text></Pressable><Text style={[styles.kicker, { color: colors.primary }]}>ЗАКАЗ</Text></View>
    <View style={styles.titleRow}><View><Text style={[styles.title, { color: colors.foreground }]}>Корзина</Text><Text style={[styles.subtitle, { color: colors.muted }]}>{cart[0].restaurantName} · {cartCount} шт.</Text></View><Pressable onPress={() => { haptic("warning"); clearCart(); }}><Text style={[styles.clear, { color: colors.error }]}>Очистить</Text></Pressable></View>
    <View style={[styles.singleRestaurantNotice, { backgroundColor: colors.primary + "12", borderColor: colors.primary + "30" }]}><Ionicons name="information-circle-outline" size={19} color={colors.primary} /><Text style={[styles.singleRestaurantText, { color: colors.foreground }]}>Один заказ оформляется только из одного заведения. Чтобы выбрать другое, сначала очистите корзину.</Text></View>
    {hasMixedRestaurants ? <View style={[styles.mixedWarning, { backgroundColor: colors.error + "12", borderColor: colors.error }]}><Ionicons name="warning-outline" size={19} color={colors.error} /><View style={styles.mixedWarningBody}><Text style={[styles.singleRestaurantText, { color: colors.error }]}>В корзине обнаружены блюда из разных заведений. Смешанный заказ запрещён, расчёт и оформление заблокированы.</Text><Pressable onPress={() => { haptic("error"); clearCart(); }} style={[styles.clearMixedButton, { borderColor: colors.error }]}><Text style={[styles.clearMixedText, { color: colors.error }]}>Очистить корзину</Text></Pressable></View></View> : null}
    <View style={styles.items}>{cart.map((item) => <SurfaceCard key={item.menuItemId} style={styles.item}><RemoteImage uri={item.imageUrl} style={[styles.itemArt, { backgroundColor: `${colors.primary}16` }]} fit="cover" fallback={<Ionicons name="fast-food-outline" size={24} color={colors.primary} />} accessibilityLabel={`Фото блюда ${item.name}`} /><View style={styles.itemInfo}><Text style={[styles.itemName, { color: colors.foreground }]}>{item.name}</Text><Text style={[styles.itemMeta, { color: colors.muted }]}>{item.restaurantName} · {formatPrice(item.priceKopecks)} за шт.</Text><View style={styles.controls}><Pressable onPress={() => setCartQuantity(item.menuItemId, item.quantity - 1)} style={[styles.step, { borderColor: colors.border }]}><Text style={[styles.stepText, { color: colors.foreground }]}>−</Text></Pressable><Text style={[styles.quantity, { color: colors.foreground }]}>{item.quantity}</Text><Pressable onPress={() => setCartQuantity(item.menuItemId, item.quantity + 1)} style={[styles.step, { backgroundColor: colors.primary }]}><Text style={styles.stepLight}>+</Text></Pressable><Pressable onPress={() => removeFromCart(item.menuItemId)} style={styles.delete}><Ionicons name="trash-outline" size={17} color={colors.error} /></Pressable></View></View><Price kopecks={item.priceKopecks * item.quantity} /></SurfaceCard>)}</View>
    <SectionHeading title="Как получить" />
    <View style={styles.fulfillment}><Pressable onPress={() => setFulfillment("delivery")} style={[styles.fulfillmentButton, { backgroundColor: fulfillment === "delivery" ? colors.primary : colors.surface, borderColor: fulfillment === "delivery" ? colors.primary : colors.border }]}><Ionicons name="bicycle-outline" size={18} color={fulfillment === "delivery" ? "#FFF8F1" : colors.primary} /><Text style={[styles.fulfillmentText, { color: fulfillment === "delivery" ? "#FFF8F1" : colors.foreground }]}>Доставка</Text></Pressable><Pressable onPress={() => setFulfillment("pickup")} style={[styles.fulfillmentButton, { backgroundColor: fulfillment === "pickup" ? colors.primary : colors.surface, borderColor: fulfillment === "pickup" ? colors.primary : colors.border }]}><Ionicons name="storefront-outline" size={18} color={fulfillment === "pickup" ? "#FFF8F1" : colors.primary} /><Text style={[styles.fulfillmentText, { color: fulfillment === "pickup" ? "#FFF8F1" : colors.foreground }]}>Самовывоз</Text></Pressable></View>
    <SurfaceCard style={styles.checkout}>
      <SectionHeading title="Детали заказа" />
      <TextInput value={address} onChangeText={setAddress} placeholder={fulfillment === "delivery" ? "Адрес доставки" : "Адрес или комментарий для самовывоза"} placeholderTextColor={colors.muted} style={[styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]} />
      <TextInput value={contactPhone} onChangeText={(value) => { setPhoneTouched(true); setContactPhone(formatRussianPhone(value)); }} onBlur={() => setPhoneTouched(true)} placeholder="Телефон для связи · обязательно" keyboardType="phone-pad" placeholderTextColor={colors.muted} style={[styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: phoneError ? colors.error : colors.border }]} />
      {phoneError ? <Text style={[styles.fieldError, { color: colors.error }]}>{phoneError}</Text> : <Text style={[styles.fieldHint, { color: colors.muted }]}>Номер нужен ресторану и курьеру для связи по этому заказу.</Text>}
      <TextInput value={comment} onChangeText={setComment} placeholder="Комментарий ресторану · необязательно" placeholderTextColor={colors.muted} style={[styles.input, styles.comment, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]} multiline />
      <Text style={[styles.paymentLabel, { color: colors.foreground }]}>Промокод</Text>
      <View style={styles.promoRow}><TextInput value={promoCode} onChangeText={setPromoCode} autoCapitalize="characters" placeholder="Промокод" placeholderTextColor={colors.muted} style={[styles.input, styles.promoInput, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]} /><Pressable onPress={() => void preview.refetch()} style={[styles.promoButton, { backgroundColor: colors.primary }]}><Text style={styles.primaryText}>Применить</Text></Pressable></View>
      {preview.error ? <Text style={[styles.error, { color: colors.error }]}>{preview.error.message}</Text> : null}
      <Text style={[styles.paymentLabel, { color: colors.foreground }]}>Оплата при получении</Text>
      <View style={[styles.paymentBox, { borderColor: colors.border, backgroundColor: colors.background }]}>
        {([['cash', 'cash-outline', 'Наличными курьеру'], ['card_on_delivery', 'card-outline', 'Банковской картой курьеру']] as const).map(([method, icon, title]) => <Pressable key={method} onPress={() => setPaymentMethod(method)} style={[styles.paymentChoice, { borderColor: paymentMethod === method ? colors.primary : colors.border, backgroundColor: paymentMethod === method ? `${colors.primary}10` : colors.surface }]}><Ionicons name={icon} size={20} color={paymentMethod === method ? colors.primary : colors.muted} /><Text style={[styles.paymentTitle, { color: colors.foreground, flex: 1 }]}>{title}</Text><Ionicons name={paymentMethod === method ? "checkmark-circle" : "ellipse-outline"} size={21} color={paymentMethod === method ? colors.primary : colors.muted} /></Pressable>)}
        <Text style={[styles.paymentBody, { color: colors.muted }]}>Деньги передаются курьеру при получении заказа.</Text>
      </View>
      <View style={styles.totalInfo}>
        {preview.isFetching ? <Text style={[styles.totalInfoText, { color: colors.muted }]}>Пересчитываем заказ…</Text> : null}
        {calculation ? <Text style={[styles.totalInfoText, { color: colors.foreground }]}>Товары: {formatPrice(calculation.itemsSubtotalKopecks)}</Text> : null}
        {calculation?.itemDiscountKopecks ? <Text style={[styles.totalInfoText, { color: colors.success }]}>Скидка на блюда: −{formatPrice(calculation.itemDiscountKopecks)}</Text> : null}
        {calculation?.promoDiscountKopecks ? <Text style={[styles.totalInfoText, { color: colors.success }]}>Промокод: −{formatPrice(calculation.promoDiscountKopecks)}</Text> : null}
        {calculation ? <Text style={[styles.totalInfoText, { color: colors.foreground }]}>Подытог: {formatPrice(calculation.subtotalKopecks - calculation.promoDiscountKopecks)}</Text> : null}
        {fulfillment === "delivery" && calculation?.deliveryFeeKopecks !== undefined ? <Text style={[styles.totalInfoText, { color: calculation.deliveryFeeKopecks === 0 ? colors.success : colors.muted }]}>{calculation.deliveryFeeKopecks === 0 ? "Доставка бесплатно" : `Доставка: ${formatPrice(calculation.deliveryFeeKopecks)}`}</Text> : null}
        {fulfillment === "delivery" && calculation?.freeDeliveryThresholdKopecks ? <Text style={[styles.totalInfoText, { color: colors.muted }]}>{calculation.subtotalKopecks - calculation.promoDiscountKopecks >= calculation.freeDeliveryThresholdKopecks ? `Бесплатная доставка от ${formatPrice(calculation.freeDeliveryThresholdKopecks)}` : `Бесплатная доставка от ${formatPrice(calculation.freeDeliveryThresholdKopecks)} · осталось ${formatPrice(calculation.freeDeliveryThresholdKopecks - calculation.subtotalKopecks + calculation.promoDiscountKopecks)}`}</Text> : null}
      </View>
      <View style={styles.totalRow}><Text style={[styles.totalLabel, { color: colors.foreground }]}>Итого</Text><Text style={[styles.totalAmount, { color: colors.primary }]}>{calculation ? formatPrice(calculation.totalKopecks) : hasMixedRestaurants ? "—" : formatPrice(cartTotalKopecks)}</Text></View>
      {me.isLoading ? <Text style={[styles.notice, { color: colors.muted }]}>Проверяем аккаунт…</Text> : null}
      {me.isError ? <Pressable onPress={() => void me.refetch()}><Text style={[styles.notice, { color: colors.error }]}>Не удалось проверить авторизацию. Нажмите, чтобы повторить.</Text></Pressable> : null}
      {me.isSuccess && !me.data ? <View style={[styles.authGate, { backgroundColor: colors.surface, borderColor: colors.border }]}><Text style={[styles.authTitle, { color: colors.foreground }]}>Для оформления заказа нужен аккаунт</Text><Text style={[styles.notice, { color: colors.muted }]}>Зарегистрируйтесь или войдите по номеру телефона. Содержимое корзины сохранится.</Text><Pressable accessibilityRole="button" onPress={() => router.push("/auth/register" as never)} style={[styles.authButton, { backgroundColor: colors.primary }]}><Text style={[styles.authButtonText, { color: "#FFF8F1" }]}>Зарегистрироваться</Text></Pressable><Pressable accessibilityRole="button" onPress={() => router.push("/auth/login" as never)} style={[styles.authButton, { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 }]}><Text style={[styles.authButtonText, { color: colors.foreground }]}>Уже есть аккаунт? Войти</Text></Pressable></View> : null}
      <Pressable disabled={!me.data || hasMixedRestaurants || address.trim().length < 5 || !phoneValid || order.isPending} onPress={() => { setPhoneTouched(true); if (hasMixedRestaurants || !phoneValid) { haptic("error"); return; } haptic("medium"); order.mutate({ restaurantId, items: cart.map((item) => ({ menuItemId: item.menuItemId, quantity: item.quantity })), fulfillment, paymentMethod, idempotencyKey, address, contactPhone: normalizedPhone, customerComment: comment.trim() || undefined, promoCode: promoCode.trim() || undefined }); }} style={[styles.primary, { backgroundColor: me.data && !hasMixedRestaurants && address.trim().length >= 5 && phoneValid ? colors.primary : colors.border }]}><Text style={[styles.primaryText, { color: me.data && !hasMixedRestaurants && address.trim().length >= 5 && phoneValid ? "#FFF8F1" : colors.muted }]}>{hasMixedRestaurants ? "Смешанный заказ запрещён" : order.isPending ? "Оформляем…" : "Подтвердить заказ"}</Text></Pressable>
      {order.error ? <Text style={[styles.error, { color: colors.error }]}>{order.error.message}</Text> : null}
    </SurfaceCard>
  </ScrollView></ScreenContainer>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingBottom: 40, gap: 13 },
  emptyWrap: { flex: 1, justifyContent: "center", padding: 20 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { flexDirection: "row", alignItems: "center", gap: 7 },
  backText: { fontSize: 13, fontWeight: "800" },
  kicker: { fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  titleRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  title: { fontSize: 34, fontWeight: "900", letterSpacing: -1 },
  subtitle: { fontSize: 13, marginTop: 4 },
  clear: { fontSize: 12, fontWeight: "800", paddingBottom: 4 },
  singleRestaurantNotice: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  mixedWarning: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "flex-start", gap: 8 },
  mixedWarningBody: { flex: 1, gap: 10 },
  clearMixedButton: { alignSelf: "flex-start", minHeight: 36, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  clearMixedText: { fontSize: 12, fontWeight: "900" },
  singleRestaurantText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: "700" },
  items: { gap: 9 },
  item: { flexDirection: "row", alignItems: "center", gap: 11 },
  itemArt: { width: 59, height: 59, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  itemInfo: { flex: 1, minWidth: 0 },
  itemName: { fontSize: 15, fontWeight: "900" },
  itemMeta: { fontSize: 12, marginTop: 3 },
  controls: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  step: { width: 29, height: 29, borderRadius: 9, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 18, lineHeight: 18 },
  stepLight: { color: "#FFF8F1", fontSize: 18, lineHeight: 18 },
  quantity: { minWidth: 18, textAlign: "center", fontWeight: "900" },
  delete: { marginLeft: 5, padding: 5 },
  fulfillment: { flexDirection: "row", gap: 9 },
  fulfillmentButton: { flex: 1, minHeight: 48, borderRadius: 15, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  fulfillmentText: { fontSize: 13, fontWeight: "900" },
  checkout: { gap: 11, padding: 16, minWidth: 0 },
  input: { minHeight: 47, borderRadius: 13, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 11, fontSize: 14 },
  comment: { minHeight: 76, textAlignVertical: "top" },
  paymentLabel: { fontSize: 16, fontWeight: "900", marginTop: 4 },
  paymentBox: { borderWidth: 1, borderRadius: 15, padding: 8, gap: 8 },
  paymentChoice: { minHeight: 52, borderWidth: 1, borderRadius: 12, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 9 },
  paymentIcon: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  paymentTitle: { fontSize: 13, fontWeight: "900" },
  paymentBody: { flex: 1, fontSize: 11, lineHeight: 16, marginTop: 2 },
  fieldHint: { fontSize: 11, lineHeight: 16, marginTop: -5 },
  fieldError: { fontSize: 12, lineHeight: 17, marginTop: -5 },
  promoRow: { flexDirection: "row", gap: 8, alignItems: "center", minWidth: 0 },
  promoInput: { flex: 1, minWidth: 0 },
  promoButton: { minHeight: 47, borderRadius: 13, paddingHorizontal: 13, alignItems: "center", justifyContent: "center" },
  totalInfo: { width: "100%", minWidth: 0, alignItems: "stretch", gap: 2 },
  totalInfoText: { fontSize: 12, lineHeight: 17, flexShrink: 1, textAlign: "left" },
  totalRow: { width: "100%", minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingTop: 6 },
  totalLabel: { fontSize: 18, fontWeight: "900", flexShrink: 0 },
  totalAmount: { fontSize: 22, fontWeight: "900", flexShrink: 1, minWidth: 0, textAlign: "right" },
  notice: { fontSize: 12, lineHeight: 18 },
  authGate: { borderWidth: 1, borderRadius: 15, padding: 13, gap: 9 },
  authTitle: { fontSize: 14, fontWeight: "900" },
  authButton: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  authButtonText: { fontSize: 13, fontWeight: "900", textAlign: "center" },
  primary: { minHeight: 49, borderRadius: 15, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  primaryText: { fontSize: 14, fontWeight: "900" },
  error: { fontSize: 12, lineHeight: 18 },
});
