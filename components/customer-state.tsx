import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/use-colors";

export type CartItem = {
  menuItemId: number;
  restaurantId: number;
  restaurantName: string;
  imageUrl?: string | null;
  name: string;
  description?: string | null;
  priceKopecks: number;
  prepMinutes: number;
  quantity: number;
};

type CustomerState = {
  cart: CartItem[];
  favorites: number[];
  selectedCity: string | null;
  cartRestaurantId: number | null;
  hasMixedRestaurants: boolean;
  cartTotalKopecks: number;
  cartCount: number;
  hydrated: boolean;
  addToCart: (item: CartItem) => void;
  setCartQuantity: (menuItemId: number, quantity: number) => void;
  setCartItemImage: (menuItemId: number, imageUrl: string) => void;
  removeFromCart: (menuItemId: number) => void;
  clearCart: () => void;
  toggleFavorite: (restaurantId: number) => void;
  replaceFavorites: (restaurantIds: number[]) => void;
  setSelectedCity: (city: string | null) => void;
  isFavorite: (restaurantId: number) => boolean;
};

const CustomerStateContext = createContext<CustomerState | null>(null);
const CART_KEY = "akdovurak.cart.v1";
const FAVORITES_KEY = "akdovurak.favorites.v1";
const CITY_KEY = "akdovurak.city.v1";

export function CustomerStateProvider({ children }: PropsWithChildren) {
  const colors = useColors();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [selectedCity, setSelectedCityState] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [pendingItem, setPendingItem] = useState<CartItem | null>(null);
  const cartRef = useRef<CartItem[]>([]);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(CART_KEY), AsyncStorage.getItem(FAVORITES_KEY), AsyncStorage.getItem(CITY_KEY)]).then(([savedCart, savedFavorites, savedCity]) => {
      try {
        if (savedCart) {
          const restored = JSON.parse(savedCart);
          if (Array.isArray(restored)) {
            const restaurantId = Number(restored[0]?.restaurantId);
            const normalized = Number.isInteger(restaurantId) && restaurantId > 0
              ? restored.filter((item) => item && Number(item.restaurantId) === restaurantId)
              : [];
            cartRef.current = normalized;
            setCart(normalized);
          }
        }
      } catch { setCart([]); }
      try { if (savedFavorites) setFavorites(JSON.parse(savedFavorites)); } catch { setFavorites([]); }
      if (savedCity) setSelectedCityState(savedCity);
      setHydrated(true);
    }).catch(() => setHydrated(true));
  }, []);

  useEffect(() => { if (hydrated) void AsyncStorage.setItem(CART_KEY, JSON.stringify(cart)); }, [cart, hydrated]);
  useEffect(() => { if (hydrated) void AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); }, [favorites, hydrated]);
  useEffect(() => { if (hydrated) { if (selectedCity) void AsyncStorage.setItem(CITY_KEY, selectedCity); else void AsyncStorage.removeItem(CITY_KEY); } }, [selectedCity, hydrated]);

  const addToCart = useCallback((item: CartItem) => {
    const current = cartRef.current;
    if (current.length > 0 && current[0].restaurantId !== item.restaurantId) {
      setPendingItem(item);
      return;
    }
    const existing = current.find((line) => line.menuItemId === item.menuItemId);
    const next = existing
      ? current.map((line) => line.menuItemId === item.menuItemId ? { ...line, imageUrl: item.imageUrl ?? line.imageUrl, quantity: Math.min(99, line.quantity + item.quantity) } : line)
      : [...current, item];
    cartRef.current = next;
    setCart(next);
  }, []);

  useEffect(() => { cartRef.current = cart; }, [cart]);

  const setCartItemImage = useCallback((menuItemId: number, imageUrl: string) => {
    const normalizedImageUrl = imageUrl.trim();
    if (!normalizedImageUrl) return;
    setCart((current) => current.map((item) => item.menuItemId === menuItemId && item.imageUrl !== normalizedImageUrl ? { ...item, imageUrl: normalizedImageUrl } : item));
  }, []);

  const replaceCart = () => {
    if (pendingItem) { cartRef.current = [pendingItem]; setCart([pendingItem]); }
    setPendingItem(null);
  };

  const value = useMemo<CustomerState>(() => ({
    cart,
    favorites,
    selectedCity,
    cartRestaurantId: cart[0]?.restaurantId ?? null,
    hasMixedRestaurants: cart.length > 1 && cart.some((item) => item.restaurantId !== cart[0].restaurantId),
    cartTotalKopecks: cart.reduce((sum, item) => sum + item.priceKopecks * item.quantity, 0),
    cartCount: cart.reduce((sum, item) => sum + item.quantity, 0),
    hydrated,
    addToCart,
    setCartItemImage,
    setCartQuantity: (menuItemId, quantity) => setCart((current) => quantity <= 0 ? current.filter((item) => item.menuItemId !== menuItemId) : current.map((item) => item.menuItemId === menuItemId ? { ...item, quantity: Math.min(99, quantity) } : item)),
    removeFromCart: (menuItemId) => setCart((current) => current.filter((item) => item.menuItemId !== menuItemId)),
    clearCart: () => setCart([]),
    toggleFavorite: (restaurantId) => setFavorites((current) => current.includes(restaurantId) ? current.filter((id) => id !== restaurantId) : [...current, restaurantId]),
    replaceFavorites: (restaurantIds) => setFavorites(Array.from(new Set(restaurantIds))),
    setSelectedCity: setSelectedCityState,
    isFavorite: (restaurantId) => favorites.includes(restaurantId),
  }), [addToCart, cart, favorites, hydrated, selectedCity, setCartItemImage]);

  return <CustomerStateContext.Provider value={value}>
    {children}
    <Modal visible={Boolean(pendingItem)} transparent animationType="fade" onRequestClose={() => setPendingItem(null)}>
      <View style={styles.backdrop}><View style={[styles.dialog, { backgroundColor: colors.surface }]}>
        <Text style={[styles.dialogTitle, { color: colors.foreground }]}>В одном заказе — одно заведение</Text>
        <Text style={[styles.dialogBody, { color: colors.muted }]}>В текущей корзине уже есть блюда из «{cart[0]?.restaurantName}». Нельзя добавить в этот же заказ блюдо из «{pendingItem?.restaurantName}».</Text>
        <Text style={[styles.dialogHint, { color: colors.foreground }]}>Оставьте текущую корзину или очистите её и начните новый заказ.</Text>
        <View style={styles.actions}><Pressable onPress={() => setPendingItem(null)} style={[styles.cancel, { borderColor: colors.border }]}><Text style={[styles.cancelText, { color: colors.foreground }]}>Оставить текущую корзину</Text></Pressable><Pressable onPress={replaceCart} style={[styles.confirm, { backgroundColor: colors.primary }]}><Text style={styles.confirmText}>Очистить и добавить новое</Text></Pressable></View>
      </View></View>
    </Modal>
  </CustomerStateContext.Provider>;
}

export function useCustomerState() {
  const value = useContext(CustomerStateContext);
  if (!value) throw new Error("useCustomerState must be used inside CustomerStateProvider");
  return value;
}

const styles = StyleSheet.create({ backdrop: { flex: 1, backgroundColor: "#160B0870", justifyContent: "center", padding: 22 }, dialog: { borderRadius: 24, padding: 20, gap: 13 }, dialogTitle: { fontSize: 22, fontWeight: "800" }, dialogBody: { fontSize: 14, lineHeight: 21 }, dialogHint: { fontSize: 13, lineHeight: 19, fontWeight: "700" }, actions: { flexDirection: "row", gap: 9, alignItems: "stretch", marginTop: 4 }, cancel: { flex: 1, minHeight: 58, borderRadius: 13, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 }, cancelText: { fontSize: 12, fontWeight: "800", textAlign: "center" }, confirm: { flex: 1, minHeight: 58, borderRadius: 13, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 }, confirmText: { color: "#FFF8F1", fontSize: 12, fontWeight: "800", textAlign: "center" } });
