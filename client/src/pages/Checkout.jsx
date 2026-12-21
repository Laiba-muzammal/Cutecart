import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth, api } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { formatPkr } from "@/lib/api";
import { track } from "@/lib/analytics";
import { toast } from "sonner";
import { ShieldCheck, Tag, Truck, CreditCard } from "lucide-react";

const SHIPPING_OPTIONS = [
  { id: "standard", label: "Standard Delivery", desc: "3-5 business days (Free over Rs. 3,000, else Rs. 250)" },
  { id: "express", label: "Express Delivery", desc: "1-2 business days (Rs. 500)" },
  { id: "pickup", label: "Store Pickup", desc: "Ready in 24 hours (Free)" },
];

export default function Checkout() {
  const { user, isLoading: authLoading } = useAuth();
  const { carts, refreshCart } = useCart();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const requestedStoreId = searchParams.get("storeId");
  const activeCart = useMemo(() => {
    if (!carts.length) return null;
    if (requestedStoreId) return carts.find((c) => c.storeId === requestedStoreId) || carts[0];
    return carts[0];
  }, [carts, requestedStoreId]);

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [form, setForm] = useState({
    recipientName: "",
    phone: "",
    line1: "",
    line2: "",
    city: "",
    province: "Punjab",
    postalCode: "",
    country: "PK",
  });

  const [shippingMethod, setShippingMethod] = useState("standard");
  const [paymentMethod, setPaymentMethod] = useState("cod");
  const [notes, setNotes] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponResult, setCouponResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `chk-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  useEffect(() => {
    if (!user) return;
    api("/account/addresses")
      .then((res) => {
        const list = res.data || [];
        setAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) setSelectedAddressId(def.id);
        else setUseNewAddress(true);
      })
      .catch(() => setUseNewAddress(true));
  }, [user]);

  useEffect(() => {
    if (activeCart) {
      track("begin_checkout", {
        storeId: activeCart.storeId,
        subtotalPkr: activeCart.subtotalPkr,
        itemCount: activeCart.itemCount,
      });
    }
  }, [activeCart?.storeId]);

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;

  const subtotalNum = Number(activeCart?.subtotalPkr || 0);
  const discountNum = couponResult?.valid ? Number(couponResult.discountPkr || 0) : 0;
  const estimatedShipping =
    shippingMethod === "pickup" ? 0 : shippingMethod === "express" ? 500 : subtotalNum >= 3000 ? 0 : 250;
  const estimatedTotal = Math.max(0, subtotalNum - discountNum + estimatedShipping);

  const validateCouponCode = async (rawCode) => {
    const trimmed = rawCode.trim();
    if (!activeCart || !trimmed) return null;
    const res = await api("/coupons/validate", {
      method: "POST",
      body: JSON.stringify({
        storeId: activeCart.storeId,
        code: trimmed,
        subtotalPkr: activeCart.subtotalPkr,
      }),
    });
    setCouponResult(res.data);
    return res.data;
  };

  const applyCoupon = async () => {
    if (!activeCart || !couponCode.trim()) return;
    try {
      const data = await validateCouponCode(couponCode);
      if (data?.valid) {
        toast.success(`Coupon applied! Saved ${formatPkr(data.discountPkr)}`);
      } else {
        toast.error(data?.reason || "Coupon is not valid");
      }
    } catch (err) {
      toast.error(err.message || "Could not validate coupon");
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!activeCart || submitting) return;

    let appliedCouponCode = couponResult?.valid ? couponCode.trim() : undefined;
    if (!couponResult && couponCode.trim()) {
      try {
        const validation = await validateCouponCode(couponCode);
        if (!validation?.valid) {
          toast.error(validation?.reason || "Coupon is not valid");
          return;
        }
        appliedCouponCode = couponCode.trim();
      } catch (err) {
        toast.error(err.message || "Could not validate coupon");
        return;
      }
    }

    const payload = {
      storeId: activeCart.storeId,
      shippingMethod,
      paymentMethod,
      notes: notes.trim() || undefined,
      couponCode: appliedCouponCode,
      ...(useNewAddress || !selectedAddressId
        ? { shippingAddress: form }
        : { addressId: selectedAddressId }),
    };

    setSubmitting(true);
    try {
      const res = await api("/checkout", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKeyRef.current },
        body: JSON.stringify(payload),
      });
      const order = res.data;
      await refreshCart();
      toast.success(
        res.meta?.idempotentReplay
          ? `Order ${order.orderNumber} already placed!`
          : `Order ${order.orderNumber} placed successfully!`,
      );
      navigate(`/orders/${encodeURIComponent(order.id)}/confirmation`);
    } catch (err) {
      toast.error(err.message || "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (!activeCart) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center px-4 text-center">
          <h1 className="text-2xl font-bold mb-2">Nothing to check out</h1>
          <p className="text-muted-foreground mb-6">Your cart is currently empty.</p>
          <Button variant="hero" asChild>
            <Link to="/shop">Browse Stationery</Link>
          </Button>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 py-10 px-4">
        <div className="container mx-auto max-w-5xl">
          <h1 className="text-3xl font-bold mb-2">Checkout</h1>
          <p className="text-muted-foreground mb-8">Store: {activeCart.storeName}</p>

          <form onSubmit={handlePlaceOrder} className="grid lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              {/* Shipping Address */}
              <section className="p-6 rounded-2xl border bg-card space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Truck className="h-5 w-5 text-primary" /> Shipping Address
                  </h2>
                  {addresses.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setUseNewAddress((v) => !v)}
                    >
                      {useNewAddress ? "Use saved address" : "Add new address"}
                    </Button>
                  )}
                </div>

                {!useNewAddress && addresses.length > 0 ? (
                  <div className="space-y-3">
                    {addresses.map((addr) => (
                      <label
                        key={addr.id}
                        className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                          selectedAddressId === addr.id ? "border-primary bg-primary/5" : "hover:bg-muted/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name="addressId"
                          checked={selectedAddressId === addr.id}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-1"
                        />
                        <div className="text-sm">
                          <div className="font-semibold">
                            {addr.label} — {addr.recipientName} ({addr.phone})
                          </div>
                          <div className="text-muted-foreground">
                            {addr.line1}
                            {addr.line2 ? `, ${addr.line2}` : ""}, {addr.city}, {addr.province}
                            {addr.postalCode ? ` ${addr.postalCode}` : ""}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="recipientName">Full Name</Label>
                      <Input
                        id="recipientName"
                        required
                        value={form.recipientName}
                        onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="phone">Phone</Label>
                      <Input
                        id="phone"
                        required
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label htmlFor="line1">Address Line 1</Label>
                      <Input
                        id="line1"
                        required
                        value={form.line1}
                        onChange={(e) => setForm({ ...form, line1: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label htmlFor="line2">Address Line 2 (optional)</Label>
                      <Input
                        id="line2"
                        value={form.line2}
                        onChange={(e) => setForm({ ...form, line2: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="city">City</Label>
                      <Input
                        id="city"
                        required
                        value={form.city}
                        onChange={(e) => setForm({ ...form, city: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="province">Province</Label>
                      <Input
                        id="province"
                        required
                        value={form.province}
                        onChange={(e) => setForm({ ...form, province: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="postalCode">Postal Code</Label>
                      <Input
                        id="postalCode"
                        value={form.postalCode}
                        onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </section>

              {/* Shipping Method */}
              <section className="p-6 rounded-2xl border bg-card space-y-3">
                <h2 className="text-lg font-semibold">Shipping Method</h2>
                {SHIPPING_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${
                      shippingMethod === opt.id ? "border-primary bg-primary/5" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name="shippingMethod"
                      checked={shippingMethod === opt.id}
                      onChange={() => setShippingMethod(opt.id)}
                      className="mt-1"
                    />
                    <div className="text-sm">
                      <div className="font-semibold">{opt.label}</div>
                      <div className="text-muted-foreground">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </section>

              {/* Payment Method */}
              <section className="p-6 rounded-2xl border bg-card space-y-3">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-primary" /> Payment Method
                </h2>
                <label className="flex items-start gap-3 p-3 rounded-xl border cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === "cod"}
                    onChange={() => setPaymentMethod("cod")}
                    className="mt-1"
                  />
                  <div className="text-sm">
                    <div className="font-semibold">Cash on Delivery (COD)</div>
                    <div className="text-muted-foreground">Pay when your stationery arrives.</div>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-3 rounded-xl border cursor-pointer">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethod === "gateway"}
                    onChange={() => setPaymentMethod("gateway")}
                    className="mt-1"
                  />
                  <div className="text-sm">
                    <div className="font-semibold">Online Payment (Sandbox / Pending Verification)</div>
                    <div className="text-muted-foreground">Order stays pending until gateway confirmation.</div>
                  </div>
                </label>
              </section>

              <section className="p-6 rounded-2xl border bg-card space-y-2">
                <Label htmlFor="notes">Order Notes (optional)</Label>
                <Input
                  id="notes"
                  placeholder="Gift wrap note, delivery instructions..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </section>
            </div>

            {/* Summary */}
            <div className="lg:col-span-1">
              <div className="p-6 rounded-2xl border bg-card shadow-card sticky top-24 space-y-5">
                <h2 className="text-lg font-semibold">Order Summary</h2>
                <div className="space-y-3 text-sm max-h-60 overflow-y-auto pr-1">
                  {activeCart.items.map((item) => (
                    <div key={item.id} className="flex justify-between gap-2">
                      <span>
                        {item.productName} × {item.quantity}
                      </span>
                      <span className="font-medium shrink-0">{formatPkr(item.lineTotalPkr)}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t space-y-2">
                  <Label htmlFor="couponCode" className="flex items-center gap-1 text-xs">
                    <Tag className="h-3.5 w-3.5" /> Coupon Code
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="couponCode"
                      placeholder="SAVE10"
                      value={couponCode}
                      onChange={(e) => {
                        setCouponCode(e.target.value);
                        if (couponResult) setCouponResult(null);
                      }}
                    />
                    <Button type="button" variant="outline" onClick={applyCoupon}>
                      Apply
                    </Button>
                  </div>
                  {couponResult && !couponResult.valid && (
                    <p className="text-xs text-destructive">{couponResult.reason}</p>
                  )}
                </div>

                <div className="space-y-2 text-sm pt-3 border-t">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>{formatPkr(subtotalNum)}</span>
                  </div>
                  {discountNum > 0 && (
                    <div className="flex justify-between text-green-600">
                      <span>Discount</span>
                      <span>-{formatPkr(discountNum)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Shipping</span>
                    <span>{estimatedShipping === 0 ? "Free" : formatPkr(estimatedShipping)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-base pt-2 border-t">
                    <span>Total (Server Verified)</span>
                    <span className="text-primary">{formatPkr(estimatedTotal)}</span>
                  </div>
                </div>

                <Button type="submit" variant="hero" className="w-full" disabled={submitting}>
                  {submitting ? "Placing Order..." : "Place Order"}
                </Button>
                <p className="text-xs text-muted-foreground flex items-center gap-1.5 justify-center">
                  <ShieldCheck className="h-4 w-4 text-primary" /> Prices verified on server
                </p>
              </div>
            </div>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}
