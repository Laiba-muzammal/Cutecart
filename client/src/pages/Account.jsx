import { useEffect, useState } from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { api, useAuth } from "@/context/AuthContext";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";

export default function Account() {
  const { user, isLoading, logout } = useAuth(); const [sessions, setSessions] = useState([]);
  useEffect(() => { if (user) api("/auth/sessions").then((body) => setSessions(body.data.sessions)).catch(() => toast.error("Could not load sessions")); }, [user]);
  if (isLoading) return null; if (!user) return <Navigate to="/login" replace />;
  const exportData = async () => { const data = await api("/auth/privacy/export"); const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "cutecart-my-data.json"; a.click(); URL.revokeObjectURL(url); };
  const deleteAccount = async () => { if (!window.confirm("Delete your CuteCart account? This cannot be undone.")) return; await api("/auth/privacy/account", { method: "DELETE" }); await logout(); };
  return <div className="min-h-screen flex flex-col"><Navbar /><main className="flex-1 px-4 py-12"><section className="mx-auto max-w-3xl"><h1 className="text-3xl font-bold">My Account</h1><p className="mt-2 text-muted-foreground">{user.fullName} · {user.email} · {user.role}</p><div className="mt-8 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Your sessions</h2><div className="mt-4 space-y-3">{sessions.map((session) => <div className="flex items-center justify-between text-sm" key={session.id}><span>{session.user_agent || "Unknown device"}<br /><small className="text-muted-foreground">Expires {new Date(session.expires_at).toLocaleString()}</small></span><Button variant="outline" onClick={() => api(`/auth/sessions/${session.id}`, { method: "DELETE" }).then(() => setSessions((list) => list.filter((item) => item.id !== session.id)))}>Sign out</Button></div>)}</div><Button variant="outline" className="mt-5" onClick={() => api("/auth/logout-all", { method: "POST" }).then(logout)}>Log out everywhere</Button></div><div className="mt-6 rounded-2xl border p-6"><h2 className="text-xl font-semibold">Privacy</h2><p className="mt-2 text-sm text-muted-foreground">Download a copy of your personal data or permanently delete your account.</p><div className="mt-4 flex gap-3"><Button variant="outline" onClick={exportData}>Export my data</Button><Button variant="destructive" onClick={deleteAccount}>Delete my account</Button></div></div></section></main><Footer /></div>;
}
