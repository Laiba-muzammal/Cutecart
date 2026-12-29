import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import { getDefaultRouteForRole, useAuth } from "@/context/AuthContext";

const Login = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [showMfa, setShowMfa] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaRefresh, setCaptchaRefresh] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage("");
    setIsLoading(true);
    const result = await login(email, password, {
      mfaCode: mfaCode.trim() || undefined,
      captchaToken,
      captchaAnswer,
    });
    setIsLoading(false);

    if (result.ok) {
      const target = location.state?.from || getDefaultRouteForRole(result.user.role);
      navigate(target, { replace: true });
      return;
    }

    if (result.code === "MFA_REQUIRED") {
      setShowMfa(true);
    }
    setErrorMessage(result.error || "Sign in failed");
    setCaptchaRefresh((n) => n + 1);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12 gradient-hero">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md"
        >
          <div className="bg-card rounded-3xl shadow-card p-8">
            <div className="text-center mb-8">
              <span className="text-4xl">🎀</span>
              <h1 className="text-2xl font-bold mt-4">Welcome Back!</h1>
              <p className="text-muted-foreground">Sign in to continue shopping</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="hello@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 rounded-xl"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10 pr-10 rounded-xl"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              {showMfa ? (
                <div className="space-y-2">
                  <Label htmlFor="mfaCode" className="flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Authenticator code (required for admin MFA)
                  </Label>
                  <Input
                    id="mfaCode"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                    className="rounded-xl"
                    required
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowMfa(true)}
                  className="text-xs text-muted-foreground hover:text-primary underline"
                >
                  Admin with 2FA enabled? Enter authenticator code
                </button>
              )}

              <CaptchaChallenge
                value={captchaAnswer}
                onChange={setCaptchaAnswer}
                onTokenChange={setCaptchaToken}
                refreshKey={captchaRefresh}
              />

              {errorMessage && (
                <p role="alert" className="text-sm text-destructive font-medium">
                  {errorMessage}
                </p>
              )}

              <Button
                type="submit"
                variant="hero"
                className="w-full"
                disabled={isLoading || !captchaToken}
              >
                {isLoading ? "Signing in..." : "Sign In"}
              </Button>
            </form>

            <p className="text-center text-sm text-muted-foreground mt-6">
              <Link to="/forgot-password" className="text-primary hover:underline">
                Forgot password?
              </Link>
            </p>
            <p className="text-center text-sm text-muted-foreground mt-3">
              Don't have an account?{" "}
              <Link to="/signup" className="text-primary hover:underline">
                Sign up
              </Link>
            </p>
          </div>
        </motion.div>
      </main>

      <Footer />
    </div>
  );
};

export default Login;
