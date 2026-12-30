import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { api, useAuth } from '@/context/AuthContext';
import { formatPkr } from '@/lib/api';
import { invoiceUrl, useSimulatePayment, useStartPayment } from '@/lib/m6Api';
import { toast } from 'sonner';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  RotateCcw,
  Truck,
} from 'lucide-react';

const CANCELLABLE_STATUSES = ['pending_payment', 'confirmed', 'processing'];

export default function OrderDetail({ trackingMode = false }) {
  const { id } = useParams();
  const { user, isLoading: authLoading } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const startPayment = useStartPayment();
  const simulatePayment = useSimulatePayment();

  const loadOrder = useCallback(() => {
    if (!user || !id) return;
    api(`/orders/${encodeURIComponent(id)}`)
      .then((res) => setOrder(res.data))
      .catch((err) => setError(err.message || 'Order not found'));
  }, [user, id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const handleSandboxOutcome = async (outcome) => {
    if (!order) return;
    try {
      let paymentId = order.payment?.id;
      if (!paymentId || order.payment?.status === 'failed') {
        const started = await startPayment.mutateAsync({
          orderId: order.id,
          method: 'gateway',
        });
        paymentId = started.payment.id;
      }
      await simulatePayment.mutateAsync({ paymentId, outcome });
      toast.success(
        outcome === 'completed'
          ? 'Payment verified! Order confirmed.'
          : 'Payment failed. Order remains pending payment.',
      );
      loadOrder();
    } catch (err) {
      toast.error(err.message || 'Could not process sandbox payment');
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Cancel this order and restore stock?')) return;
    setCancelling(true);
    try {
      const res = await api(`/orders/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer' }),
      });
      setOrder(res.data);
      toast.success('Order cancelled');
    } catch (err) {
      toast.error(err.message || 'Could not cancel order');
    } finally {
      setCancelling(false);
    }
  };

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 py-10 px-4">
        <div className="container mx-auto max-w-4xl space-y-6">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/orders">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Orders
            </Link>
          </Button>

          {error ? (
            <div className="p-8 rounded-2xl border text-center text-destructive">{error}</div>
          ) : !order ? (
            <p className="text-muted-foreground">Loading order...</p>
          ) : (
            <>
              <div className="p-6 rounded-2xl border bg-card flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold">
                    {trackingMode ? 'Track Order ' : 'Order '}
                    <span className="font-mono">{order.orderNumber}</span>
                  </h1>
                  <p className="text-sm text-muted-foreground mt-1">
                    {order.storeName} · Placed {new Date(order.placedAt).toLocaleString()}
                  </p>
                  <span className="inline-block mt-2 px-3 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary capitalize">
                    {order.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {order.status !== 'cancelled' && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={invoiceUrl(order.id)} target="_blank" rel="noreferrer">
                        <FileText className="h-4 w-4 mr-1" /> Invoice (PDF)
                      </a>
                    </Button>
                  )}

                  {order.status === 'delivered' && (
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/returns-centre?orderId=${encodeURIComponent(order.id)}`}>
                        <RotateCcw className="h-4 w-4 mr-1" /> Request Return
                      </Link>
                    </Button>
                  )}

                  {CANCELLABLE_STATUSES.includes(order.status) && (
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={cancelling}
                      onClick={handleCancel}
                    >
                      {cancelling ? 'Cancelling...' : 'Cancel Order'}
                    </Button>
                  )}
                </div>
              </div>

              {(order.payment || order.status === 'pending_payment' || order.shipment) && (
                <div className="grid md:grid-cols-2 gap-4">
                  {(order.payment || order.status === 'pending_payment') && (
                    <section className="p-5 rounded-2xl border bg-card space-y-2 text-sm">
                      <h2 className="font-semibold flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-primary" /> Payment
                      </h2>

                      <p className="text-muted-foreground">
                        Method:{' '}
                        <span className="font-medium text-foreground uppercase">
                          {order.payment?.method || 'gateway'}
                        </span>{' '}
                        · Status:{' '}
                        <span className="font-medium text-foreground capitalize">
                          {order.payment?.status || 'not started'}
                        </span>
                      </p>

                      {order.payment?.failureReason && (
                        <p className="text-xs text-destructive">{order.payment.failureReason}</p>
                      )}

                      {order.status === 'pending_payment' && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {order.payment?.provider && order.payment.provider !== 'fake' ? (
                            <>
                              <Button
                                size="sm"
                                variant="hero"
                                disabled={startPayment.isPending}
                                onClick={async () => {
                                  try {
                                    const started = await startPayment.mutateAsync({
                                      orderId: order.id,
                                      method: 'gateway',
                                    });
                                    if (started?.redirectUrl?.startsWith('http')) {
                                      window.location.assign(started.redirectUrl);
                                    }
                                  } catch (err) {
                                    toast.error(err.message || 'Could not open payment checkout');
                                  }
                                }}
                              >
                                Continue to {order.payment.provider} Checkout
                              </Button>

                              <Button size="sm" variant="outline" onClick={loadOrder}>
                                Refresh Status
                              </Button>
                            </>
                          ) : (
                            <>
                              <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-lg p-3 w-full">
                                Demo Payment — No Real Money Is Charged.
                              </p>

                              <Button
                                size="sm"
                                variant="hero"
                                disabled={startPayment.isPending || simulatePayment.isPending}
                                onClick={() => handleSandboxOutcome('completed')}
                              >
                                Pay Now (Sandbox)
                              </Button>

                              <Button
                                size="sm"
                                variant="outline"
                                disabled={startPayment.isPending || simulatePayment.isPending}
                                onClick={() => handleSandboxOutcome('failed')}
                              >
                                Simulate Failure
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </section>
                  )}

                  {order.shipment && (
                    <section className="p-5 rounded-2xl border bg-card space-y-2 text-sm">
                      <h2 className="font-semibold flex items-center gap-2">
                        <Truck className="h-4 w-4 text-primary" /> Shipment
                      </h2>
                      <p className="text-muted-foreground">
                        Tracking:{' '}
                        <span className="font-mono font-medium text-foreground">
                          {order.shipment.trackingNumber || 'Pending'}
                        </span>
                      </p>
                      <p className="text-muted-foreground capitalize">
                        Carrier: {order.shipment.carrier} · Status:{' '}
                        <span className="font-medium text-foreground">
                          {order.shipment.status.replace('_', ' ')}
                        </span>
                      </p>
                    </section>
                  )}
                </div>
              )}

              {/* Status Timeline */}
              <section className="p-6 rounded-2xl border bg-card">
                <h2 className="text-lg font-semibold mb-4">Tracking & Status History</h2>
                <ol className="space-y-4">
                  {(order.statusHistory || []).map((entry, idx) => (
                    <li key={entry.id} className="flex items-start gap-3">
                      {idx === order.statusHistory.length - 1 ? (
                        <CheckCircle2 className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                      ) : (
                        <Clock className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
                      )}

                      <div className="text-sm">
                        <div className="font-semibold capitalize">
                          {entry.toStatus.replace('_', ' ')}
                        </div>
                        <div className="text-muted-foreground">
                          {new Date(entry.createdAt).toLocaleString()}
                          {entry.reason ? ` — ${entry.reason}` : ''}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {/* Items & Totals */}
              <div className="grid md:grid-cols-3 gap-6">
                <section className="md:col-span-2 p-6 rounded-2xl border bg-card space-y-3">
                  <h2 className="text-lg font-semibold">Items</h2>
                  {order.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between text-sm py-2 border-b last:border-0"
                    >
                      <div>
                        <div className="font-medium">{item.productName}</div>
                        <div className="text-xs text-muted-foreground">
                          SKU: {item.variantSku} · Qty: {item.quantity} ×{' '}
                          {formatPkr(item.unitPricePkr)}
                        </div>
                      </div>
                      <span className="font-semibold">{formatPkr(item.lineTotalPkr)}</span>
                    </div>
                  ))}
                </section>

                <section className="p-6 rounded-2xl border bg-card space-y-4 text-sm">
                  <div>
                    <h3 className="font-semibold mb-1">Shipping Address</h3>
                    <p className="text-muted-foreground">
                      {order.shippingAddress?.recipientName} ({order.shippingAddress?.phone})
                      <br />
                      {order.shippingAddress?.line1}
                      {order.shippingAddress?.line2 ? `, ${order.shippingAddress.line2}` : ''}
                      <br />
                      {order.shippingAddress?.city}, {order.shippingAddress?.province}
                    </p>
                  </div>

                  <div className="border-t pt-3 space-y-1">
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
                </section>
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
