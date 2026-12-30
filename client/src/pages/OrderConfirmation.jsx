import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { api, useAuth } from '@/context/AuthContext';
import { formatPkr } from '@/lib/api';
import { invoiceUrl, useSimulatePayment, useStartPayment } from '@/lib/m6Api';
import { track } from '@/lib/analytics';
import { toast } from 'sonner';
import { CheckCircle2, Clock, FileText, Package, ArrowRight, CreditCard } from 'lucide-react';

export default function OrderConfirmation() {
  const { id } = useParams();
  const { user, isLoading: authLoading } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const startPayment = useStartPayment();
  const simulatePayment = useSimulatePayment();

  const loadOrder = useCallback(
    (trackPurchase = false) => {
      if (!user || !id) return;
      api(`/orders/${encodeURIComponent(id)}`)
        .then((res) => {
          setOrder(res.data);
          if (trackPurchase && res.data.status !== 'pending_payment') {
            track('purchase', {
              orderId: res.data.id,
              orderNumber: res.data.orderNumber,
              totalPkr: res.data.totalPkr,
              storeId: res.data.storeId,
            });
          }
        })
        .catch((err) => setError(err.message || 'Could not load order'));
    },
    [user, id],
  );

  useEffect(() => {
    loadOrder(true);
  }, [loadOrder]);

  const handleHostedCheckout = async () => {
    if (!order) return;
    try {
      const started = await startPayment.mutateAsync({ orderId: order.id, method: 'gateway' });
      if (started?.payment?.provider !== 'fake' && started?.redirectUrl?.startsWith('http')) {
        window.location.assign(started.redirectUrl);
        return;
      }
      loadOrder(false);
    } catch (err) {
      toast.error(err.message || 'Could not open payment checkout');
    }
  };

  const handleSandboxOutcome = async (outcome) => {
    if (!order) return;
    try {
      let paymentId = order.payment?.id;
      if (!paymentId || order.payment?.status === 'failed') {
        const started = await startPayment.mutateAsync({ orderId: order.id, method: 'gateway' });
        paymentId = started.payment.id;
      }
      await simulatePayment.mutateAsync({ paymentId, outcome });
      toast.success(
        outcome === 'completed'
          ? 'Payment verified! Order is now confirmed.'
          : 'Payment failed. Order remains awaiting payment.',
      );
      loadOrder(outcome === 'completed');
    } catch (err) {
      toast.error(err.message || 'Could not process sandbox payment');
    }
  };

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;

  const isPendingPayment = order?.status === 'pending_payment';
  const busy = startPayment.isPending || simulatePayment.isPending;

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
                {isPendingPayment ? (
                  <Clock className="h-14 w-14 text-amber-500 mx-auto" />
                ) : (
                  <CheckCircle2 className="h-14 w-14 text-green-600 mx-auto" />
                )}
                <h1 className="text-3xl font-bold">
                  {isPendingPayment ? 'Payment Pending' : 'Order Confirmed!'}
                </h1>
                <p className="text-muted-foreground">
                  {isPendingPayment
                    ? 'Complete your payment to confirm order '
                    : 'Thank you for shopping with CuteCart. Order '}
                  <span className="font-mono font-semibold text-foreground">
                    {order.orderNumber}
                  </span>
                </p>
                <span className="inline-block px-3 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary uppercase">
                  {order.status.replace('_', ' ')}
                </span>
                {order.payment && (
                  <p className="text-xs text-muted-foreground">
                    Payment ({order.payment.method.toUpperCase()}):{' '}
                    <span className="font-semibold capitalize">{order.payment.status}</span>
                    {order.payment.failureReason ? ` — ${order.payment.failureReason}` : ''}
                  </p>
                )}
              </div>

              {isPendingPayment && (
                <div className="p-4 rounded-xl border bg-secondary/40 space-y-3 text-center">
                  {order.payment?.provider && order.payment.provider !== 'fake' ? (
                    <>
                      <p className="text-sm font-medium flex items-center justify-center gap-2">
                        <CreditCard className="h-4 w-4 text-primary" /> External Payment Checkout (
                        {order.payment.provider})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        If you already completed checkout on Stripe, click Refresh Status once the
                        webhook arrives.
                      </p>
                      <div className="flex flex-wrap gap-2 justify-center">
                        <Button
                          size="sm"
                          variant="hero"
                          disabled={busy}
                          onClick={handleHostedCheckout}
                        >
                          {busy ? 'Redirecting...' : 'Continue to Payment'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => loadOrder(true)}
                        >
                          Refresh Status
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium flex items-center justify-center gap-2">
                        <CreditCard className="h-4 w-4 text-primary" /> Sandbox Payment Gateway
                      </p>
                      <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-lg p-3">
                        Demo Payment — No Real Money Is Charged.
                      </p>
                      <div className="flex flex-wrap gap-2 justify-center">
                        <Button
                          size="sm"
                          variant="hero"
                          disabled={busy}
                          onClick={() => handleSandboxOutcome('completed')}
                        >
                          {busy ? 'Processing...' : 'Pay Now (Sandbox Success)'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => handleSandboxOutcome('failed')}
                        >
                          Simulate Failed Payment
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}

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
                {order.status !== 'cancelled' && (
                  <Button variant="outline" asChild>
                    <a href={invoiceUrl(order.id)} target="_blank" rel="noreferrer">
                      <FileText className="h-4 w-4 mr-2" /> Invoice (PDF)
                    </a>
                  </Button>
                )}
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
