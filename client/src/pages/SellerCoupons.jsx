import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, useAuth } from "@/context/AuthContext";
import { formatPkr } from "@/lib/api";
import { toast } from "sonner";
import { Tag } from "lucide-react";

export default function SellerCoupons() {
  const { user, isLoading } = useAuth();
  const [coupons, setCoupons] = useState([]);
  const [editingCoupon, setEditingCoupon] = useState(null);
  const [editForm, setEditForm] = useState({ maxUses: "", expiresAt: "" });
  const [form, setForm] = useState({
    code: "",
    discountType: "percent",
    discountValue: "10",
    minSpendPkr: "0",
    maxUses: "",
    expiresAt: "",
  });

  const loadCoupons = () => {
    api("/coupons")
      .then((res) => setCoupons(res.data || []))
      .catch((err) => toast.error(err.message || "Could not load coupons"));
  };

  useEffect(() => {
    if (user && ["seller", "staff", "platform_admin"].includes(user.role)) {
      loadCoupons();
    }
  }, [user]);

  if (isLoading) return null;
  if (!user || !["seller", "staff", "platform_admin"].includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api("/coupons", {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim().toUpperCase(),
          discountType: form.discountType,
          discountValue: Number(form.discountValue),
          minSpendPkr: Number(form.minSpendPkr || 0),
          maxUses: form.maxUses ? Number(form.maxUses) : null,
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        }),
      });
      toast.success("Coupon created");
      setForm({ code: "", discountType: "percent", discountValue: "10", minSpendPkr: "0", maxUses: "", expiresAt: "" });
      loadCoupons();
    } catch (err) {
      toast.error(err.message || "Failed to create coupon");
    }
  };

  const toggleActive = async (coupon) => {
    try {
      await api(`/coupons/${coupon.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !coupon.isActive }),
      });
      loadCoupons();
    } catch (err) {
      toast.error(err.message || "Failed to update coupon");
    }
  };

  const openEditDialog = (coupon) => {
    const expiresAt = coupon.expiresAt ? new Date(coupon.expiresAt) : null;
    setEditingCoupon(coupon);
    setEditForm({
      maxUses: coupon.maxUses ?? "",
      expiresAt: expiresAt
        ? new Date(expiresAt.getTime() - expiresAt.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 16)
        : "",
    });
  };

  const saveCouponEdit = async (e) => {
    e.preventDefault();
    try {
      await api(`/coupons/${encodeURIComponent(editingCoupon.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          maxUses: editForm.maxUses === "" ? null : Number(editForm.maxUses),
          expiresAt: editForm.expiresAt ? new Date(editForm.expiresAt).toISOString() : null,
        }),
      });
      toast.success("Coupon updated.");
      setEditingCoupon(null);
      loadCoupons();
    } catch (err) {
      toast.error(err.message || "Failed to update coupon");
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 py-10 px-4">
        <div className="container mx-auto max-w-4xl space-y-8">
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Tag className="h-7 w-7 text-primary" /> Store Coupons
          </h1>

          <form onSubmit={handleCreate} className="p-6 rounded-2xl border bg-card grid sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="c-code">Code</Label>
              <Input
                id="c-code"
                required
                placeholder="WELCOME10"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="c-type">Type</Label>
              <select
                id="c-type"
                className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                value={form.discountType}
                onChange={(e) => setForm({ ...form, discountType: e.target.value })}
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed (PKR)</option>
              </select>
            </div>
            <div>
              <Label htmlFor="c-val">Value</Label>
              <Input
                id="c-val"
                type="number"
                step="0.01"
                required
                value={form.discountValue}
                onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="c-min">Min Spend (PKR)</Label>
              <Input
                id="c-min"
                type="number"
                step="0.01"
                value={form.minSpendPkr}
                onChange={(e) => setForm({ ...form, minSpendPkr: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="c-max">Max Uses (optional)</Label>
              <Input
                id="c-max"
                type="number"
                value={form.maxUses}
                onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="c-exp">Expires At (optional)</Label>
              <Input
                id="c-exp"
                type="datetime-local"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" variant="hero">Create Coupon</Button>
            </div>
          </form>

          <div className="space-y-3">
            {coupons.map((c) => (
              <div key={c.id} className="p-4 rounded-xl border bg-card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono font-bold">
                    {c.code}{" "}
                    <span className="text-xs font-sans font-normal text-muted-foreground">
                      ({c.discountType === "percent" ? `${c.discountValue}% off` : `${formatPkr(c.discountValue)} off`})
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Min spend: {formatPkr(c.minSpendPkr)} · Used: {c.usedCount}/{c.maxUses ?? "∞"}
                    {c.expiresAt ? ` · Expires ${new Date(c.expiresAt).toLocaleDateString()}` : ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => openEditDialog(c)}>
                    Edit
                  </Button>
                  <Button variant={c.isActive ? "outline" : "default"} size="sm" onClick={() => toggleActive(c)}>
                    {c.isActive ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
      <Footer />
      {editingCoupon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-coupon-title"
            onSubmit={saveCouponEdit}
            className="w-full max-w-md space-y-4 rounded-2xl bg-background p-6 shadow-xl"
          >
            <div>
              <h2 id="edit-coupon-title" className="text-xl font-semibold">
                Edit {editingCoupon.code}
              </h2>
              <p className="text-sm text-muted-foreground">Update the usage limit and expiry date.</p>
            </div>
            <div>
              <Label htmlFor="edit-coupon-max-uses">Max Uses</Label>
              <Input
                id="edit-coupon-max-uses"
                type="number"
                min="1"
                value={editForm.maxUses}
                onChange={(e) => setEditForm({ ...editForm, maxUses: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">Leave blank for unlimited uses.</p>
            </div>
            <div>
              <Label htmlFor="edit-coupon-expires-at">Expires At</Label>
              <Input
                id="edit-coupon-expires-at"
                type="datetime-local"
                value={editForm.expiresAt}
                onChange={(e) => setEditForm({ ...editForm, expiresAt: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">Leave blank for no expiry.</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingCoupon(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="hero">Save Changes</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
