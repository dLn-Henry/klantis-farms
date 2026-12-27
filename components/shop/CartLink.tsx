"use client";

import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { useCart } from "@/components/shop/CartProvider";

export function CartLink() {
  const { items } = useCart();
  const n = items.length;
  return (
    <Link href="/cart" className="relative w-10 h-10 rounded-full flex items-center justify-center hover:bg-mist"
      aria-label={n === 0 ? "Cart" : `Cart, ${n} ${n === 1 ? "item" : "items"}`}>
      <ShoppingCart size={19} />
      {n > 0 && (
        <span aria-hidden="true" className="absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-gold text-forest text-[9.5px] font-extrabold flex items-center justify-center">{n}</span>
      )}
    </Link>
  );
}
