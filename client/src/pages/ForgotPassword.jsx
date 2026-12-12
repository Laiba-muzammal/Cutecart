import { useState } from "react";
import { Link } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/context/AuthContext";
import { toast } from "sonner";

export default function ForgotPassword() {
  const [email, setEmail] = useState(""); const [sent, setSent] = useState(false);
  const submit = async (event) => { event.preventDefault(); try { await api("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }); setSent(true); toast.success("If the account exists, reset instructions have been sent."); } catch (error) { toast.error(error.message); } };
  return <div className="min-h-screen flex flex-col"><Navbar /><main className="flex-1 flex items-center justify-center gradient-hero px-4 py-12"><form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-card p-8 shadow-card"><h1 className="text-2xl font-bold">Reset your password</h1><p className="mt-2 text-muted-foreground">Enter your email and we’ll send reset instructions.</p><div className="mt-6 space-y-2"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="hello@example.com" /></div><Button type="submit" variant="hero" className="mt-6 w-full">Send reset link</Button>{sent && <p className="mt-4 text-sm text-primary">Check your inbox. In local development, the token appears in the API response.</p>}<Link to="/login" className="mt-6 block text-center text-sm text-primary hover:underline">Back to sign in</Link></form></main><Footer /></div>;
}
