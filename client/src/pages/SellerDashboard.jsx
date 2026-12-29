import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, getCsrfToken, useAuth } from '@/context/AuthContext';
import { toast } from 'sonner';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');
const NEXT_ORDER_STATUS = {
  confirmed: 'processing',
  processing: 'shipped',
  shipped: 'delivered',
};
const NEUTRAL_IMAGE_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Crect width='400' height='400' rx='24' fill='%23f3f4f6'/%3E%3Ctext x='200' y='205' text-anchor='middle' font-family='sans-serif' font-size='18' fill='%239ca3af'%3ENo Image%3C/text%3E%3C/svg%3E";

const SellerDashboard = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('40000000-0000-4000-8000-000000000001');
  const [pricePkr, setPricePkr] = useState('1250.00');
  const [sku, setSku] = useState('');
  const [stock, setStock] = useState('25');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('published');
  const [imageUrl, setImageUrl] = useState('');

  const sellerProductsQuery = useQuery({
    queryKey: ['seller-products', user?.storeId],
    enabled: Boolean(user?.storeId),
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/seller/products?pageSize=50`, {
        credentials: 'include',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || 'Failed to load products');
      return body;
    },
  });

  const sellerOrdersQuery = useQuery({
    queryKey: ['seller-orders', user?.storeId],
    enabled: Boolean(user?.storeId),
    queryFn: () => api('/orders?pageSize=50'),
  });

  const updateOrderStatusMutation = useMutation({
    mutationFn: ({ id, status }) =>
      api(`/orders/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      toast.success('Order status updated.');
      queryClient.invalidateQueries({ queryKey: ['seller-orders', user?.storeId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const createMutation = useMutation({
    mutationFn: async (payload) => {
      const csrf = await getCsrfToken();
      const res = await fetch(`${API_BASE_URL}/seller/products`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || 'Failed to create product');
      return body;
    },
    onSuccess: () => {
      toast.success('Product created!');
      setName('');
      setSku('');
      setDescription('');
      setImageUrl('');
      queryClient.invalidateQueries({ queryKey: ['seller-products', user?.storeId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, patch }) => {
      const csrf = await getCsrfToken();
      const res = await fetch(`${API_BASE_URL}/seller/products/${id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify(patch),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || 'Failed to update product');
      return body;
    },
    onSuccess: () => {
      toast.success('Product updated');
      queryClient.invalidateQueries({ queryKey: ['seller-products', user?.storeId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const csrf = await getCsrfToken();
      const res = await fetch(`${API_BASE_URL}/seller/products/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: csrf ? { 'x-csrf-token': csrf } : {},
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || 'Failed to delete product');
      return body;
    },
    onSuccess: () => {
      toast.success('Product deleted');
      queryClient.invalidateQueries({ queryKey: ['seller-products', user?.storeId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const csrf = await getCsrfToken();
      const res = await fetch(`${API_BASE_URL}/seller/products/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: file,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || 'Upload failed');
      setImageUrl(body.data.imageUrl);
      toast.success('Image uploaded!');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    createMutation.mutate({
      categoryId,
      name,
      description,
      status,
      imageUrl: imageUrl || null,
      variants: [
        {
          sku: sku || `SKU-${Date.now()}`,
          title: 'Standard',
          pricePkr,
          stock: Number(stock) || 0,
        },
      ],
    });
  };

  const handlePriceUpdate = (product) => {
    const nextPrice = window.prompt(
      `Enter new PKR price for "${product.name}" (format: 1250.00):`,
      String(product.price),
    );
    if (!nextPrice) return;
    updateMutation.mutate({ id: product.id, patch: { pricePkr: nextPrice.trim() } });
  };

  const products = sellerProductsQuery.data?.data || [];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 py-10 px-4">
        <div className="container mx-auto max-w-6xl space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">Seller Dashboard</h1>
              <p className="text-sm text-muted-foreground">
                Signed in as {user?.fullName} ({user?.role})
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" asChild>
                <Link to="/admin">Store Admin & Team</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/seller/coupons">Coupons</Link>
              </Button>
            </div>
          </div>

          {!user?.storeId ? (
            <div className="rounded-2xl border p-8 text-center space-y-3">
              <p className="text-muted-foreground">
                No store context is attached to this account yet.
              </p>
              <Button asChild variant="hero">
                <Link to="/onboard-store">Create a Store</Link>
              </Button>
            </div>
          ) : (
            <div className="grid lg:grid-cols-3 gap-8">
              <form
                onSubmit={handleCreate}
                className="p-6 rounded-2xl bg-card shadow-card space-y-4 h-fit"
              >
                <h2 className="text-lg font-semibold">Add New Product</h2>
                <div>
                  <Label htmlFor="p-name">Product Name</Label>
                  <Input
                    id="p-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="p-price">Price (PKR)</Label>
                    <Input
                      id="p-price"
                      required
                      value={pricePkr}
                      onChange={(e) => setPricePkr(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="p-stock">Initial Stock</Label>
                    <Input
                      id="p-stock"
                      type="number"
                      min="0"
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="p-sku">SKU</Label>
                    <Input
                      id="p-sku"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="Auto if empty"
                    />
                  </div>
                  <div>
                    <Label htmlFor="p-status">Status</Label>
                    <select
                      id="p-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border bg-background text-sm mt-1"
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="p-cat">Category ID</Label>
                  <Input
                    id="p-cat"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="p-desc">Description</Label>
                  <Input
                    id="p-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="p-img">Upload Image (JPEG/PNG/WebP, max 2MB)</Label>
                  <Input
                    id="p-img"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageUpload}
                  />
                  {imageUrl && (
                    <p className="text-xs text-emerald-600 mt-1">Uploaded: {imageUrl}</p>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Saving...' : 'Create Product'}
                </Button>
              </form>

              <div className="lg:col-span-2 space-y-4">
                <h2 className="text-lg font-semibold">Store Catalogue ({products.length})</h2>
                {sellerProductsQuery.isLoading ? (
                  <p className="text-muted-foreground">Loading store products...</p>
                ) : sellerProductsQuery.isError ? (
                  <p className="text-destructive">{sellerProductsQuery.error?.message}</p>
                ) : products.length === 0 ? (
                  <p className="text-muted-foreground">No products in this store yet.</p>
                ) : (
                  <div className="space-y-3">
                    {products.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-card shadow-card"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <img
                            src={p.imageUrl || NEUTRAL_IMAGE_PLACEHOLDER}
                            alt={p.name}
                            width={56}
                            height={56}
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.currentTarget.src = NEUTRAL_IMAGE_PLACEHOLDER;
                            }}
                            className="w-14 h-14 rounded-xl object-cover bg-secondary"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{p.name}</p>
                            <p className="text-xs text-muted-foreground">
                              Rs. {p.price} • Stock: {p.availableStock} •{' '}
                              <span className="uppercase font-medium">{p.status}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button variant="outline" size="sm" onClick={() => handlePriceUpdate(p)}>
                            Edit Price
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateMutation.mutate({
                                id: p.id,
                                patch: { status: p.status === 'published' ? 'draft' : 'published' },
                              })
                            }
                          >
                            {p.status === 'published' ? 'Unpublish' : 'Publish'}
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => deleteMutation.mutate(p.id)}
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <section className="lg:col-span-3 space-y-4">
                <h2 className="text-lg font-semibold">Store Orders</h2>
                {sellerOrdersQuery.isLoading ? (
                  <p className="text-muted-foreground">Loading orders...</p>
                ) : sellerOrdersQuery.isError ? (
                  <p className="text-destructive">{sellerOrdersQuery.error?.message}</p>
                ) : (sellerOrdersQuery.data?.data || []).length === 0 ? (
                  <p className="text-muted-foreground">No orders found for this store.</p>
                ) : (
                  <div className="space-y-3">
                    {sellerOrdersQuery.data.data.map((order) => {
                      const nextStatus = NEXT_ORDER_STATUS[order.status];
                      return (
                        <div
                          key={order.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-card p-4 shadow-card"
                        >
                          <div>
                            <p className="font-semibold">{order.orderNumber}</p>
                            <p className="text-sm text-muted-foreground">
                              {order.storeName || 'Store'} ·{' '}
                              {new Date(order.placedAt).toLocaleDateString()}
                            </p>
                            <p className="text-sm">
                              Rs. {order.totalPkr} ·{' '}
                              <span className="capitalize">{order.status.replace('_', ' ')}</span>
                            </p>
                          </div>
                          {nextStatus && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={updateOrderStatusMutation.isPending}
                              onClick={() =>
                                updateOrderStatusMutation.mutate({
                                  id: order.id,
                                  status: nextStatus,
                                })
                              }
                            >
                              Mark {nextStatus}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default SellerDashboard;
