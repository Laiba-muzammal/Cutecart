import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { api, useAuth } from "@/context/AuthContext";
import { formatPkr } from "@/lib/api";
import { track } from "@/lib/analytics";
import { CheckCircle2, Package, ArrowRight } from "lucide-react";

export default function OrderConfirmation() {
  const { id } = useParams();
  const { user, isLoading: authLoading } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || !id) return;
    api(`/orders/${encodeURIComponent(id)}`)
      .then((res) => {
        setOrder(res.data);
        track("purchase", {
          orderId: res.data.id,
          orderNumber: res.data.orderNumber,
          totalPkr: res.data.totalPkr,
          storeId: res.data.storeId,
        });
      })
      .catch((err) => setError(err.message || "Could not load order"));
  }, [user, id]);

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 py-12 px-4">
        <div className="container mx-auto max-w-2xl">
          {error ? (
            <div className="p-8 rounded-2xl border text-center">
              <p className="text-destructive mb-4">{error}</p>
              <Button asChild variant="outline">
                <Link to="/orders">View My Orders</Link>
              </Button>
            </div>
          ) : !order ? (
            <p className="text-center text-muted-foreground">Loading order confirmation...</p>
          ) : (
            <div className="p-8 rounded-2xl border bg-card shadow-card space-y-6">
              <div className="text-center space-y-2">
                <CheckCircle2 className="h-14 w-14 text-green-600 mx-auto" />
                <h1 className="text-3xl font-bold">Order Confirmed!</h1>
                <p className="text-muted-foreground">
                  Thank you for shopping with CuteCart. Order{" "}
                  <span className="font-mono font-semibold text-foreground">{order.orderNumber}</span>
                </p>
                <span className="inline-block px-3 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary uppercase">
                  {order.status.replace("_", " ")}
                </span>
              </div>

              <div className="border-t pt-4 space-y-3 text-sm">
                {order.items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>
                      {item.productName} × {item.quantity}
                    </span>
                    <span className="font-medium">{formatPkr(item.lineTotalPkr)}</span>
                  </div>
                ))}
              </div>

              <div className="border-t pt-4 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatPkr(order.subtotalPkr)}</span>
                </div>
                {Number(order.discountPkr) > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Discount</span>
                    <span>-{formatPkr(order.discountPkr)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Shipping</span>
                  <span>{formatPkr(order.shippingPkr)}</span>
                </div>
                <div className="flex justify-between font-bold text-base pt-2 border-t">
                  <span>Total</span>
                  <span className="text-primary">{formatPkr(order.totalPkr)}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 justify-center pt-4">
                <Button variant="hero" asChild>
                  <Link to={`/orders/${encodeURIComponent(order.id)}/tracking`}>
                    <Package className="h-4 w-4 mr-2" /> Track Order
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/shop">
                    Continue Shopping <ArrowRight className="h-4 w-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
