import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useCart } from "@/context/CartContext";
import { formatPkr } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Trash2, Plus, Minus, ShoppingBag, ArrowRight, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";

const Cart = () => {
  const { carts, cart, isLoading, removeFromCart, updateQuantity, cartTotal, clearCart } = useCart();

  if (isLoading && cart.length === 0) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4">
          <p className="text-muted-foreground">Loading your cart...</p>
        </main>
        <Footer />
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center"
          >
            <ShoppingBag className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
            <h2 className="text-2xl font-bold mb-2">Your cart is empty</h2>
            <p className="text-muted-foreground mb-6">
              Looks like you haven't added any cute items yet!
            </p>
            <Button variant="hero" asChild>
              <Link to="/shop">
                Start Shopping
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </motion.div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 py-8 px-4">
        <div className="container mx-auto max-w-5xl">
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-3xl font-bold mb-8"
          >
            Shopping <span className="text-gradient">Cart</span> 🛒
          </motion.h1>

          <div className="space-y-8">
            {carts.map((storeCart) => (
              <div key={storeCart.id} className="grid lg:grid-cols-3 gap-6 p-6 rounded-2xl border bg-card/50">
                <div className="lg:col-span-2 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-semibold">
                      <Store className="h-4 w-4 text-primary" />
                      <span>{storeCart.storeName}</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => clearCart(storeCart.storeId)}
                      className="text-muted-foreground"
                    >
                      Clear store cart
                    </Button>
                  </div>

                  <AnimatePresence>
                    {storeCart.items.map((item) => (
                      <motion.div
                        key={item.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        className="flex gap-4 p-4 rounded-2xl bg-card shadow-card"
                      >
                        <img
                          src={item.imageUrl || undefined}
                          alt={item.productName}
                          className="w-24 h-24 rounded-xl object-cover bg-secondary"
                        />
                        <div className="flex-1">
                          <h3 className="font-semibold">
                            {item.variantTitle ? `${item.productName} (${item.variantTitle})` : item.productName}
                          </h3>
                          <p className="text-xs text-muted-foreground">SKU: {item.sku}</p>
                          <p className="text-primary font-bold mt-1">{formatPkr(item.unitPricePkr)}</p>
                          {!item.isAvailable && (
                            <p className="text-xs text-destructive mt-1">
                              Only {item.availableStock} available in stock
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end justify-between">
                          <button
                            onClick={() => removeFromCart(item.id)}
                            aria-label="Remove item"
                            className="text-muted-foreground hover:text-destructive transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => updateQuantity(item.id, item.quantity - 1)}
                              className="p-1 rounded-lg bg-secondary hover:bg-secondary/80 transition-colors"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="w-8 text-center font-medium">{item.quantity}</span>
                            <button
                              onClick={() => updateQuantity(item.id, item.quantity + 1)}
                              className="p-1 rounded-lg bg-secondary hover:bg-secondary/80 transition-colors"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            Line: {formatPkr(item.lineTotalPkr)}
                          </span>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>

                <div className="lg:col-span-1">
                  <div className="p-6 rounded-2xl bg-card shadow-card sticky top-24">
                    <h3 className="font-semibold text-lg mb-4">Store Summary</h3>
                    <div className="space-y-2 text-sm mb-4">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Items</span>
                        <span>{storeCart.itemCount}</span>
                      </div>
                      <div className="flex justify-between font-bold text-base pt-2 border-t">
                        <span>Subtotal</span>
                        <span className="text-primary">{formatPkr(storeCart.subtotalPkr)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Shipping & coupons are calculated on the server at checkout.
                      </p>
                    </div>
                    <Button variant="hero" className="w-full" asChild>
                      <Link to={`/checkout?storeId=${encodeURIComponent(storeCart.storeId)}`}>
                        Proceed to Checkout
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            {carts.length > 1 && (
              <div className="flex items-center justify-between p-4 rounded-xl border bg-muted/40">
                <span className="font-medium">Combined Subtotal ({carts.length} stores)</span>
                <span className="font-bold text-primary">{formatPkr(cartTotal)}</span>
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Cart;
