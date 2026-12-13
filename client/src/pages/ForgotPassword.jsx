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
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [devToken, setDevToken] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const body = await api("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setSent(true);
      setDevToken(body?.data?.devResetToken || "");
      toast.success("If the account exists, reset instructions have been sent.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center gradient-hero px-4 py-12">
        <form
          onSubmit={submit}
          className="w-full max-w-md rounded-3xl bg-card p-8 shadow-card space-y-4"
        >
          <h1 className="text-2xl font-bold">Reset your password</h1>
          <p className="text-sm text-muted-foreground">
            Enter your email and we’ll send a reset token.
          </p>
          <div className="space-y-2">
            <Label htmlFor="reset-email">Email</Label>
            <Input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="hello@example.com"
            />
          </div>
          <Button type="submit" variant="hero" className="w-full" disabled={submitting}>
            {submitting ? "Sending..." : "Send reset link"}
          </Button>

          {sent && (
            <div className="rounded-2xl border border-border bg-secondary/20 p-4 text-sm space-y-2">
              <p className="text-primary font-medium">
                Check your inbox for your reset link.
              </p>
              {devToken && (
                <p className="text-xs text-muted-foreground break-all">
                  Dev mode reset link:{" "}
                  <Link
                    to={`/reset-password?token=${encodeURIComponent(devToken)}`}
                    className="text-primary underline font-medium"
                  >
                    Open Reset Password Page
                  </Link>
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-sm pt-2">
            <Link to="/reset-password" className="text-primary hover:underline">
              Have a reset token?
            </Link>
            <Link to="/login" className="text-primary hover:underline">
              Back to sign in
            </Link>
          </div>
        </form>
      </main>
      <Footer />
    </div>
  );
}
