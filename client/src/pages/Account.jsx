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

export default function Account() {
  const { user, isLoading, logout, refreshUser } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [verifyToken, setVerifyToken] = useState("");
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState("");

  useEffect(() => {
    if (!user) return;
    api("/auth/sessions")
      .then((body) => setSessions(body.data.sessions))
      .catch(() => toast.error("Could not load sessions"));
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
