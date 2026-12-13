import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get("token") || "");
  const [verified, setVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { refreshUser } = useAuth();

  const verify = async (targetToken) => {
    if (!targetToken) return;
    setSubmitting(true);
    try {
      await api("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ token: targetToken }),
      });
      setVerified(true);
      await refreshUser();
      toast.success("Email address verified!");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const initial = searchParams.get("token");
    if (initial) verify(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center gradient-hero px-4 py-12">
        <div className="w-full max-w-md rounded-3xl bg-card p-8 shadow-card space-y-4">
          <h1 className="text-2xl font-bold">Verify your email</h1>
          {verified ? (
            <div className="space-y-4">
              <p className="text-sm text-emerald-700 font-medium">
                Your email is verified!
              </p>
              <Button asChild variant="hero" className="w-full">
                <Link to="/account">Go to My Account</Link>
              </Button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                verify(token);
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="verify-token">Verification Token</Label>
                <Input
                  id="verify-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                  placeholder="Paste verification token"
                />
              </div>
              <Button type="submit" variant="hero" className="w-full" disabled={submitting}>
                {submitting ? "Verifying..." : "Verify Email"}
              </Button>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
