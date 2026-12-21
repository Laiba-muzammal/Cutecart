import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getCsrfToken, useAuth } from "./AuthContext";
import { NEUTRAL_IMAGE_PLACEHOLDER } from "@/lib/api";
import { track } from "@/lib/analytics";

const CartContext = createContext(undefined);
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");

async function cartApi(path, { method = "GET", body } = {}) {
  const upperMethod = method.toUpperCase();
  const csrf = upperMethod !== "GET" && upperMethod !== "HEAD" && upperMethod !== "OPTIONS" ? getCsrfToken() : "";
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: upperMethod,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(csrf ? { "x-csrf-token": csrf } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Cart request failed (${res.status})`);
    err.status = res.status;
    err.code = json?.error?.code || "CART_ERROR";
    throw err;
  }
  return json.data;
}

function flattenCarts(carts = []) {
  const items = [];
  for (const storeCart of carts) {
    for (const item of storeCart.items || []) {
      items.push({
        id: item.id,
        cartItemId: item.id,
        productId: item.productId,
        variantId: item.variantId,
        storeId: storeCart.storeId,
        storeName: storeCart.storeName,
        name: item.variantTitle ? `${item.productName} (${item.variantTitle})` : item.productName,
        productName: item.productName,
        variantTitle: item.variantTitle,
        sku: item.sku,
        image: item.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER,
        category: storeCart.storeName || "Stationery",
        price: Number(item.unitPricePkr || 0),
        unitPricePkr: item.unitPricePkr,
        lineTotalPkr: item.lineTotalPkr,
        quantity: item.quantity,
        availableStock: item.availableStock,
        isAvailable: item.isAvailable,
      });
    }
  }
  return items;
}

export function CartProvider({ children }) {
  const { user, isLoading: authLoading } = useAuth();
  const [carts, setCarts] = useState([]);
  const [summary, setSummary] = useState({
    storeCount: 0,
    totalItems: 0,
    grandSubtotalPkr: "0.00",
    currency: "PKR",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [wishlist, setWishlist] = useState([]);
  const prevUserIdRef = useRef(null);

  const applyCartData = useCallback((data) => {
    setCarts(data?.carts || []);
    setSummary(
      data?.summary || {
        storeCount: 0,
        totalItems: 0,
        grandSubtotalPkr: "0.00",
        currency: "PKR",
      },
    );
  }, []);

  const refreshCart = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await cartApi("/cart");
      applyCartData(data);
    } catch {
      // Keep current state on transient failure
    } finally {
      setIsLoading(false);
    }
  }, [applyCartData]);

  useEffect(() => {
    if (authLoading) return;
    const currentUserId = user?.id || null;
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = currentUserId;

    if (currentUserId && !prevUserId) {
      // Merge any guest cart after login (T5.1)
      cartApi("/cart/merge", { method: "POST", body: {} })
        .then((data) => applyCartData(data))
        .catch(() => refreshCart());
    } else {
      refreshCart();
    }
  }, [user, authLoading, applyCartData, refreshCart]);

  const addToCart = async (product, quantity = 1) => {
    const variantId = product.variantId || product.defaultVariantId || null;
    if (!variantId) {
      toast.error("Please select a product variant before adding to cart.");
      return;
    }

    try {
      const data = await cartApi("/cart/items", {
        method: "POST",
        body: { variantId, quantity },
      });
      applyCartData(data);
      track("add_to_cart", {
        productId: product.productId || product.id,
        variantId,
        quantity,
      });
      toast.success(`Added ${product.name || "item"} to cart!`, { icon: "💖" });
    } catch (err) {
      toast.error(err.message || "Could not add item to cart");
    }
  };

  const removeFromCart = async (itemId) => {
    try {
      const data = await cartApi(`/cart/items/${encodeURIComponent(itemId)}`, {
        method: "DELETE",
      });
      applyCartData(data);
      toast.info("Item removed from cart");
    } catch (err) {
      toast.error(err.message || "Could not remove item");
    }
  };

  const updateQuantity = async (itemId, quantity) => {
    if (quantity <= 0) {
      return removeFromCart(itemId);
    }
    try {
      const data = await cartApi(`/cart/items/${encodeURIComponent(itemId)}`, {
        method: "PATCH",
        body: { quantity },
      });
      applyCartData(data);
    } catch (err) {
      toast.error(err.message || "Could not update quantity");
    }
  };

  const clearCart = async (storeId = null) => {
    try {
      const qs = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
      const data = await cartApi(`/cart${qs}`, { method: "DELETE" });
      applyCartData(data);
      toast.info("Cart cleared");
    } catch (err) {
      toast.error(err.message || "Could not clear cart");
    }
  };

  const addToWishlist = (product) => {
    if (!wishlist.find((item) => item.id === product.id)) {
      setWishlist((prev) => [...prev, product]);
      toast.success(`Added ${product.name} to wishlist!`, { icon: "💕" });
    }
  };

  const removeFromWishlist = (productId) => {
    setWishlist((prev) => prev.filter((item) => item.id !== productId));
    toast.info("Removed from wishlist");
  };

  const isInWishlist = (productId) => wishlist.some((item) => item.id === productId);

  const cart = useMemo(() => flattenCarts(carts), [carts]);
  const isInCart = (productIdOrVariantId) =>
    cart.some(
      (item) =>
        item.id === productIdOrVariantId ||
        item.variantId === productIdOrVariantId ||
        item.productId === productIdOrVariantId,
    );

  const cartTotal = Number(summary.grandSubtotalPkr || 0);
  const cartCount = summary.totalItems || 0;

  return (
    <CartContext.Provider
      value={{
        cart,
        carts,
        summary,
        isLoading,
        wishlist,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        refreshCart,
        addToWishlist,
        removeFromWishlist,
        isInWishlist,
        isInCart,
        cartTotal,
        cartCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
