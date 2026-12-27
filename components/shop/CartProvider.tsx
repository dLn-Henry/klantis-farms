"use client";

// The cart lives in this browser only. It holds product ids and quantities,
// never prices: the server prices it on every view and again at checkout.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { addToCart, parseCart, removeFromCart, setQuantity, type CartItem } from "@/lib/cart";

const KEY = "klantis.cart.v1";

type Cart = {
  items: CartItem[];
  /** False until storage has been read, so pages don't flash "your cart is empty". */
  ready: boolean;
  add: (productId: string, qty: number) => void;
  set: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
};

const Context = createContext<Cart | null>(null);

function read(): CartItem[] {
  try { return parseCart(window.localStorage.getItem(KEY)); } catch { return []; }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setItems(read());
    setReady(true);
    const sync = (e: StorageEvent) => { if (e.key === KEY) setItems(read()); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const change = useCallback((f: (c: CartItem[]) => CartItem[]) => {
    setItems((current) => {
      const next = f(current);
      try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: keep it in memory */ }
      return next;
    });
  }, []);

  const value = useMemo<Cart>(() => ({
    items, ready,
    add: (id, qty) => change((c) => addToCart(c, id, qty)),
    set: (id, qty) => change((c) => setQuantity(c, id, qty)),
    remove: (id) => change((c) => removeFromCart(c, id)),
    // Written straight away: this is called just before leaving for the payment page.
    clear: () => {
      try { window.localStorage.removeItem(KEY); } catch { /* nothing stored */ }
      setItems([]);
    },
  }), [items, ready, change]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useCart(): Cart {
  const c = useContext(Context);
  if (!c) throw new Error("useCart needs a CartProvider");
  return c;
}
