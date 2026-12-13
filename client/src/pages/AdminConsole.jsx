import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

export default function AdminConsole() {
  const { user, isLoading } = useAuth();
  const [stores, setStores] = useState([]);
  const [storeFilter, setStoreFilter] = useState("");
  const [dashboard, setDashboard] = useState(null);
  const [audit, setAudit] = useState([]);
  const [auditFilter, setAuditFilter] = useState("");
  const [storeForm, setStoreForm] = useState({
    name: "",
    slug: "",
    contactEmail: "",
    city: "",
  });
  const [settingsForm, setSettingsForm] = useState({
    name: "",
    city: "",
    description: "",
  });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("staff");

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      try {
        if (["seller", "platform_admin"].includes(user.role)) {
          const auditData = await api("/admin/audit");
          setAudit(auditData.data.logs);
        }
        if (user.role === "platform_admin") {
          setStores((await api("/admin/stores")).data.stores);
        } else if (["seller", "staff"].includes(user.role)) {
          const dash = (await api("/admin/store/dashboard")).data;
          setDashboard(dash);
          if (dash?.store) {
            setSettingsForm({
              name: dash.store.name || "",
              city: dash.store.city || "",
              description: dash.store.description || "",
            });
          }
        }
      } catch (error) {
        toast.error(error.message);
      }
    };
    load();
  }, [user]);

  if (isLoading || !user) return null;

  const suspend = async (id) => {
    try {
      await api(`/admin/stores/${id}/suspend`, { method: "PATCH" });
      setStores((list) =>
        list.map((store) => (store.id === id ? { ...store, status: "suspended" } : store))
      );
      toast.success("Store suspended");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const activate = async (id) => {
    try {
      await api(`/admin/stores/${id}/activate`, { method: "PATCH" });
      setStores((list) =>
        list.map((store) => (store.id === id ? { ...store, status: "active" } : store))
      );
      toast.success("Store reactivated");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const createStore = async (event) => {
    event.preventDefault();
    try {
      const created = await api("/admin/stores", {
        method: "POST",
        body: JSON.stringify(storeForm),
      });
      setStores((list) => [created.data.store, ...list]);
      setStoreForm({ name: "", slug: "", contactEmail: "", city: "" });
      toast.success("Store created");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    try {
      const res = await api("/admin/store/settings", {
        method: "PATCH",
        body: JSON.stringify(settingsForm),
      });
      setDashboard((prev) => (prev ? { ...prev, store: res.data.store } : prev));
      toast.success("Store settings saved");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const invite = async (event) => {
    event.preventDefault();
    try {
      const res = await api("/admin/store/invitations", {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      setDashboard((prev) => {
        if (!prev) return prev;
        const m = res.data.member;
        const exists = prev.members.some((x) => x.id === m.user_id);
        const nextMembers = exists
          ? prev.members.map((x) =>
              x.id === m.user_id ? { ...x, role: m.role, is_active: true } : x
            )
          : [
              ...prev.members,
              {
                id: m.user_id,
                full_name: m.full_name,
                email: m.email,
                role: m.role,
                is_active: m.is_active,
              },
            ];
        return { ...prev, members: nextMembers };
      });
      setInviteEmail("");
      toast.success("Team member invited");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const updateMemberRole = async (memberId, role, isActive = true) => {
    try {
      await api(`/admin/store/members/${memberId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role, isActive }),
      });
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.map((m) =>
                m.id === memberId ? { ...m, role, is_active: isActive } : m
              ),
            }
          : prev
      );
      toast.success("Member role updated");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const removeMember = async (memberId) => {
    try {
      await api(`/admin/store/members/${memberId}`, { method: "DELETE" });
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.map((m) =>
                m.id === memberId ? { ...m, is_active: false } : m
              ),
            }
          : prev
      );
      toast.success("Member removed from store");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const filteredStores = stores.filter((s) => {
    if (!storeFilter.trim()) return true;
    const q = storeFilter.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.slug.toLowerCase().includes(q) ||
      (s.city || "").toLowerCase().includes(q)
    );
  });

  const filteredAudit = audit.filter((entry) =>
    auditFilter.trim()
      ? entry.action.toLowerCase().includes(auditFilter.toLowerCase())
      : true
  );

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 px-4 py-12">
        <section className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">
                {user.role === "platform_admin" ? "Platform Admin Console" : "Store Admin Dashboard"}
              </h1>
              <p className="text-sm text-muted-foreground">
                Signed in as {user.fullName} ({user.role.replace("_", " ")})
              </p>
            </div>
            {["seller", "staff"].includes(user.role) && (
              <Button variant="outline" asChild>
                <Link to="/seller">Manage Products</Link>
              </Button>
            )}
          </div>

          {dashboard?.store && (
            <>
              <div className="rounded-2xl border p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-semibold">{dashboard.store.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      /{dashboard.store.slug} · {dashboard.store.city || "Pakistan"} ·{" "}
                      <span className="uppercase font-medium">{dashboard.store.status}</span>
                    </p>
                  </div>
                </div>

                {user.role === "seller" && (
                  <form onSubmit={saveSettings} className="grid gap-3 pt-4 border-t md:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="s-name">Store Name</Label>
                      <Input
                        id="s-name"
                        value={settingsForm.name}
                        onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="s-city">City</Label>
                      <Input
                        id="s-city"
                        value={settingsForm.city}
                        onChange={(e) => setSettingsForm({ ...settingsForm, city: e.target.value })}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="s-desc">Description</Label>
                      <Input
                        id="s-desc"
                        value={settingsForm.description}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, description: e.target.value })
                        }
                      />
                    </div>
                    <div className="md:col-span-3">
                      <Button type="submit" size="sm">
                        Save Store Settings
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              <div className="rounded-2xl border p-6 space-y-4">
                <h2 className="text-xl font-semibold">Team & Roles ({dashboard.members.length})</h2>
                <div className="space-y-3">
                  {dashboard.members.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3 last:border-b-0"
                    >
                      <div>
                        <p className="font-medium">
                          {member.full_name}{" "}
                          {!member.is_active && (
                            <span className="text-xs text-destructive">(Inactive)</span>
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">{member.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {user.role === "seller" ? (
                          <>
                            <select
                              aria-label={`Role for ${member.email}`}
                              value={member.role}
                              onChange={(e) =>
                                updateMemberRole(member.id, e.target.value, member.is_active)
                              }
                              className="rounded-md border bg-background px-2.5 py-1.5 text-sm"
                            >
                              <option value="staff">Staff</option>
                              <option value="seller">Seller Admin</option>
                            </select>
                            {member.is_active && member.id !== user.id && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => removeMember(member.id)}
                              >
                                Remove
                              </Button>
                            )}
                          </>
                        ) : (
                          <span className="text-sm uppercase text-muted-foreground">{member.role}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {user.role === "seller" && (
                  <form className="pt-4 border-t space-y-3" onSubmit={invite}>
                    <h3 className="font-semibold text-sm">Invite team member</h3>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <Input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="staff@example.com"
                        className="flex-1"
                      />
                      <select
                        aria-label="Invite role"
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value)}
                        className="rounded-md border bg-background px-3 py-2 text-sm"
                      >
                        <option value="staff">Staff</option>
                        <option value="seller">Seller Admin</option>
                      </select>
                      <Button type="submit">Invite</Button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}

          {user.role === "platform_admin" && (
            <>
              <form
                className="grid gap-3 rounded-2xl border p-6 md:grid-cols-2"
                onSubmit={createStore}
              >
                <h2 className="text-xl font-semibold md:col-span-2">Create a store</h2>
                {[
                  ["name", "Store name"],
                  ["slug", "store-slug"],
                  ["contactEmail", "contact@example.com"],
                  ["city", "City"],
                ].map(([key, placeholder]) => (
                  <Input
                    key={key}
                    required
                    type={key === "contactEmail" ? "email" : "text"}
                    value={storeForm[key]}
                    onChange={(e) => setStoreForm({ ...storeForm, [key]: e.target.value })}
                    placeholder={placeholder}
                  />
                ))}
                <div className="md:col-span-2">
                  <Button type="submit">Create store</Button>
                </div>
              </form>

              <div className="rounded-2xl border p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold">Stores ({filteredStores.length})</h2>
                  <Input
                    value={storeFilter}
                    onChange={(e) => setStoreFilter(e.target.value)}
                    placeholder="Filter stores by name, slug, city..."
                    className="sm:max-w-xs"
                  />
                </div>
                <div className="space-y-3">
                  {filteredStores.map((store) => (
                    <div
                      key={store.id}
                      className="flex items-center justify-between border-b pb-2 last:border-b-0"
                    >
                      <span>
                        <strong>{store.name}</strong>{" "}
                        <small className="text-muted-foreground">
                          ({store.city || "PK"}) · {store.status}
                        </small>
                      </span>
                      {store.status === "active" ? (
                        <Button variant="outline" size="sm" onClick={() => suspend(store.id)}>
                          Suspend
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" onClick={() => activate(store.id)}>
                          Reactivate
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {["seller", "platform_admin"].includes(user.role) && (
            <div className="rounded-2xl border p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">Security audit log</h2>
                <Input
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  placeholder="Filter by action (e.g. auth., store., product.)"
                  className="sm:max-w-xs"
                />
              </div>
              <div className="space-y-2 text-sm">
                {filteredAudit.length === 0 ? (
                  <p className="text-muted-foreground">No matching audit entries.</p>
                ) : (
                  filteredAudit.slice(0, 30).map((entry) => (
                    <p key={entry.id}>
                      <span className="text-muted-foreground">
                        {new Date(entry.created_at).toLocaleString()}
                      </span>{" "}
                      — <strong>{entry.action}</strong> on {entry.resource_type}
                    </p>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
