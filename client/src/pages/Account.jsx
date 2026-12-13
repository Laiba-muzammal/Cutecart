import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, useAuth } from "@/context/AuthContext";
import { fetchOrders, formatPkr } from "@/lib/api";
import { toast } from "sonner";
import { MapPin, Package, Pencil, Trash2, User } from "lucide-react";

const EMPTY_ADDRESS = {
  label: "Home",
  recipientName: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  province: "Punjab",
  postalCode: "",
  country: "PK",
  isDefault: false,
};

export default function Account() {
  const { user, isLoading, logout, refreshUser } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [profile, setProfile] = useState({ fullName: "", phone: "" });
  const [addresses, setAddresses] = useState([]);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [verifyToken, setVerifyToken] = useState("");
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState("");

  const loadAddresses = () => {
    api("/account/addresses")
      .then((body) => setAddresses(body.data || []))
      .catch(() => toast.error("Could not load addresses"));
  };

  useEffect(() => {
    if (!user) return;
    api("/auth/sessions")
      .then((body) => setSessions(body.data.sessions))
      .catch(() => toast.error("Could not load sessions"));
    api("/account/profile")
      .then((body) =>
        setProfile({
          fullName: body.data?.fullName || "",
          phone: body.data?.phone || "",
        }),
      )
      .catch(() =>
        setProfile({
          fullName: user.fullName || "",
          phone: user.phone || "",
        }),
      );
    loadAddresses();
    fetchOrders()
      .then((body) => setOrders(body.data.orders || []))
      .catch(() => {});
  }, [user]);

  if (isLoading || !user) return null;

  const requestVerification = async () => {
    try {
      const body = await api("/auth/email-verification", { method: "POST" });
      setVerifyToken(body?.data?.devVerificationToken || "");
      toast.success("Verification email queued.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const startMfa = async () => {
    try {
      const body = await api("/auth/mfa/setup", { method: "POST" });
      setMfaSetup(body.data);
      setMfaCode("");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const enableMfa = async (e) => {
    e.preventDefault();
    try {
      await api("/auth/mfa/enable", {
        method: "POST",
        body: JSON.stringify({ code: mfaCode }),
      });
      setMfaSetup(null);
      setMfaCode("");
      await refreshUser();
      toast.success("Two-factor authentication enabled.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const disableMfa = async (e) => {
    e.preventDefault();
    try {
      await api("/auth/mfa/disable", {
        method: "POST",
        body: JSON.stringify({ code: mfaCode }),
      });
      setMfaCode("");
      await refreshUser();
      toast.success("Two-factor authentication disabled.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const exportData = async () => {
    try {
      const data = await api("/auth/privacy/export");
      const blob = new Blob([JSON.stringify(data.data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cutecart-my-data.json";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Personal data exported.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm("Delete your CuteCart account? This cannot be undone.")) return;
    try {
      await api("/auth/privacy/account", { method: "DELETE" });
      await logout();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      const body = await api("/account/profile", {
        method: "PATCH",
        body: JSON.stringify({
          fullName: profile.fullName.trim(),
          phone: profile.phone.trim() || null,
        }),
      });
      setProfile({
        fullName: body.data?.fullName || "",
        phone: body.data?.phone || "",
      });
      await refreshUser();
      toast.success("Profile updated.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const editAddress = (address) => {
    setEditingAddressId(address.id);
    setAddressForm({
      label: address.label || "Home",
      recipientName: address.recipientName || "",
      phone: address.phone || "",
      line1: address.line1 || "",
      line2: address.line2 || "",
      city: address.city || "",
      province: address.province || "Punjab",
      postalCode: address.postalCode || "",
      country: address.country || "PK",
      isDefault: Boolean(address.isDefault),
    });
  };

  const cancelAddressEdit = () => {
    setEditingAddressId(null);
    setAddressForm(EMPTY_ADDRESS);
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...addressForm,
        label: addressForm.label.trim() || "Home",
        recipientName: addressForm.recipientName.trim(),
        phone: addressForm.phone.trim(),
        line1: addressForm.line1.trim(),
        line2: addressForm.line2.trim() || null,
        city: addressForm.city.trim(),
        province: addressForm.province.trim(),
        postalCode: addressForm.postalCode.trim() || null,
        country: addressForm.country.trim().toUpperCase() || "PK",
      };

      if (editingAddressId) {
        await api(`/account/addresses/${encodeURIComponent(editingAddressId)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast.success("Address updated.");
      } else {
        await api("/account/addresses", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("Address added.");
      }
      cancelAddressEdit();
      loadAddresses();
    } catch (error) {
      toast.error(error.message);
    }
  };

  const setDefaultAddress = async (id) => {
    try {
      await api(`/account/addresses/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true }),
      });
      loadAddresses();
      toast.success("Default address updated.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const removeAddress = async (id) => {
    if (!window.confirm("Remove this address?")) return;
    try {
      await api(`/account/addresses/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (editingAddressId === id) cancelAddressEdit();
      loadAddresses();
      toast.success("Address removed.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 px-4 py-12">
        <section className="mx-auto max-w-3xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">My Account</h1>
              <p className="mt-1 text-muted-foreground">
                {user.fullName} · {user.email} · <span className="capitalize">{user.role.replace("_", " ")}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <Link to="/orders">
                  <Package className="h-4 w-4 mr-2" />
                  My Orders
                </Link>
              </Button>
              {user.role === "customer" && !user.storeId && (
                <Button variant="outline" asChild>
                  <Link to="/onboard-store">Open a Store</Link>
                </Button>
              )}
              {["seller", "staff"].includes(user.role) && (
                <Button variant="outline" asChild>
                  <Link to="/seller">Seller Dashboard</Link>
                </Button>
              )}
              {["seller", "staff", "platform_admin"].includes(user.role) && (
                <Button variant="hero" asChild>
                  <Link to="/admin">Admin Console</Link>
                </Button>
              )}
            </div>
          </div>

          <form onSubmit={saveProfile} className="rounded-2xl border p-6 space-y-4">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <User className="h-5 w-5 text-primary" />
              Profile
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="profile-full-name">Full Name</Label>
                <Input
                  id="profile-full-name"
                  required
                  minLength={2}
                  maxLength={120}
                  value={profile.fullName}
                  onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="profile-phone">Phone</Label>
                <Input
                  id="profile-phone"
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                />
              </div>
            </div>
            <Button type="submit" variant="hero" size="sm">
              Save Profile
            </Button>
          </form>

          <div className="rounded-2xl border p-6 space-y-5">
            <h2 className="text-xl font-semibold flex items-center gap-2">
              <MapPin className="h-5 w-5 text-primary" />
              Address Book
            </h2>

            {addresses.length === 0 ? (
              <p className="text-sm text-muted-foreground">No saved addresses yet.</p>
            ) : (
              <div className="space-y-3">
                {addresses.map((address) => (
                  <div key={address.id} className="flex items-start justify-between gap-4 rounded-xl border p-4 text-sm">
                    <div>
                      <div className="font-semibold">
                        {address.label}
                        {address.isDefault && (
                          <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                            Default
                          </span>
                        )}
                      </div>
                      <div>{address.recipientName} · {address.phone}</div>
                      <div className="text-muted-foreground">
                        {address.line1}
                        {address.line2 ? `, ${address.line2}` : ""}
                        {`, ${address.city}, ${address.province}`}
                        {address.postalCode ? ` ${address.postalCode}` : ""}
                        {address.country ? `, ${address.country}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {!address.isDefault && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setDefaultAddress(address.id)}
                        >
                          Set Default
                        </Button>
                      )}
                      <Button type="button" variant="outline" size="sm" onClick={() => editAddress(address)}>
                        <Pencil className="mr-1 h-4 w-4" />
                        Edit
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => removeAddress(address.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                        <span className="sr-only">Delete</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={saveAddress} className="grid gap-3 border-t pt-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <h3 className="font-semibold">{editingAddressId ? "Edit Address" : "Add Address"}</h3>
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-label">Label</Label>
                <Input
                  id="address-label"
                  value={addressForm.label}
                  onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-recipient">Recipient Name</Label>
                <Input
                  id="address-recipient"
                  required
                  value={addressForm.recipientName}
                  onChange={(e) => setAddressForm({ ...addressForm, recipientName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-phone">Phone</Label>
                <Input
                  id="address-phone"
                  required
                  value={addressForm.phone}
                  onChange={(e) => setAddressForm({ ...addressForm, phone: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-city">City</Label>
                <Input
                  id="address-city"
                  required
                  value={addressForm.city}
                  onChange={(e) => setAddressForm({ ...addressForm, city: e.target.value })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="address-line1">Address Line 1</Label>
                <Input
                  id="address-line1"
                  required
                  value={addressForm.line1}
                  onChange={(e) => setAddressForm({ ...addressForm, line1: e.target.value })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="address-line2">Address Line 2</Label>
                <Input
                  id="address-line2"
                  value={addressForm.line2}
                  onChange={(e) => setAddressForm({ ...addressForm, line2: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-province">Province</Label>
                <Input
                  id="address-province"
                  required
                  value={addressForm.province}
                  onChange={(e) => setAddressForm({ ...addressForm, province: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-postal-code">Postal Code</Label>
                <Input
                  id="address-postal-code"
                  value={addressForm.postalCode}
                  onChange={(e) => setAddressForm({ ...addressForm, postalCode: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address-country">Country</Label>
                <Input
                  id="address-country"
                  required
                  maxLength={2}
                  value={addressForm.country}
                  onChange={(e) => setAddressForm({ ...addressForm, country: e.target.value })}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={addressForm.isDefault}
                  onChange={(e) => setAddressForm({ ...addressForm, isDefault: e.target.checked })}
                />
                Set as default shipping address
              </label>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" variant="outline" size="sm">
                  {editingAddressId ? "Update Address" : "Add Address"}
                </Button>
                {editingAddressId && (
                  <Button type="button" variant="ghost" size="sm" onClick={cancelAddressEdit}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </div>

          <div className="rounded-2xl border p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Email Verification</h2>
              <span
                className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                  user.emailVerified
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {user.emailVerified ? "Verified" : "Unverified"}
              </span>
            </div>
            {!user.emailVerified && (
              <div className="space-y-2">
                <Button variant="outline" size="sm" onClick={requestVerification}>
                  Send verification link
                </Button>
                {verifyToken && (
                  <p className="text-xs text-muted-foreground">
                    Dev verification link:{" "}
                    <Link
                      to={`/verify-email?token=${encodeURIComponent(verifyToken)}`}
                      className="text-primary underline"
                    >
                      Verify my email now
                    </Link>
                  </p>
                )}
              </div>
            )}
          </div>

          {user.role === "platform_admin" && (
            <div className="rounded-2xl border p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold">Admin Two-Factor Authentication (TOTP)</h2>
                  <p className="text-sm text-muted-foreground">
                    Protect platform admin access with an authenticator app.
                  </p>
                </div>
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                    user.mfaEnabled ? "bg-emerald-100 text-emerald-800" : "bg-secondary text-foreground"
                  }`}
                >
                  {user.mfaEnabled ? "MFA Enabled" : "MFA Off"}
                </span>
              </div>

              {!user.mfaEnabled && !mfaSetup && (
                <Button variant="outline" onClick={startMfa}>
                  Set up TOTP MFA
                </Button>
              )}

              {mfaSetup && (
                <form onSubmit={enableMfa} className="space-y-3 rounded-xl bg-secondary/20 p-4">
                  <p className="text-sm">
                    Add this secret key to your authenticator app:{" "}
                    <code className="font-mono font-semibold select-all">{mfaSetup.secret}</code>
                  </p>
                  <p className="text-xs text-muted-foreground break-all">{mfaSetup.otpauthUrl}</p>
                  <div className="flex gap-2 items-end">
                    <div className="space-y-1">
                      <Label htmlFor="mfa-enable-code">6-digit code</Label>
                      <Input
                        id="mfa-enable-code"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value)}
                        placeholder="123456"
                        required
                      />
                    </div>
                    <Button type="submit">Confirm & Enable</Button>
                  </div>
                </form>
              )}

              {user.mfaEnabled && (
                <form onSubmit={disableMfa} className="flex gap-2 items-end">
                  <div className="space-y-1">
                    <Label htmlFor="mfa-disable-code">Current 6-digit code</Label>
                    <Input
                      id="mfa-disable-code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="123456"
                      required
                    />
                  </div>
                  <Button type="submit" variant="outline">
                    Disable MFA
                  </Button>
                </form>
              )}
            </div>
          )}

          <div className="rounded-2xl border p-6">
            <h2 className="text-xl font-semibold">Recent Orders</h2>
            {orders.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No orders found for this account yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {orders.map((order) => (
                  <div key={order.id} className="flex items-center justify-between text-sm border-b pb-2 last:border-b-0">
                    <div>
                      <p className="font-medium">{order.order_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {order.store_name} · {new Date(order.placed_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{formatPkr(order.total_pkr)}</p>
                      <p className="text-xs uppercase text-muted-foreground">{order.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border p-6">
            <h2 className="text-xl font-semibold">Your sessions</h2>
            <div className="mt-4 space-y-3">
              {sessions.map((session) => (
                <div className="flex items-center justify-between text-sm" key={session.id}>
                  <span>
                    {session.user_agent || "Unknown device"}
                    <br />
                    <small className="text-muted-foreground">
                      Expires {new Date(session.expires_at).toLocaleString()}
                    </small>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      api(`/auth/sessions/${session.id}`, { method: "DELETE" }).then(() =>
                        setSessions((list) => list.filter((item) => item.id !== session.id))
                      )
                    }
                  >
                    Sign out
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              className="mt-5"
              onClick={() => api("/auth/logout-all", { method: "POST" }).then(logout)}
            >
              Log out everywhere
            </Button>
          </div>

          <div className="rounded-2xl border p-6">
            <h2 className="text-xl font-semibold">Privacy</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Download a copy of your personal data or permanently delete your account.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="outline" onClick={exportData}>
                Export my data
              </Button>
              <Button variant="destructive" onClick={deleteAccount}>
                Delete my account
              </Button>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
