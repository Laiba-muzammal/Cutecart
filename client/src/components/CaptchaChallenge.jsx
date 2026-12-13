import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/context/AuthContext";

export function CaptchaChallenge({ value, onChange, onTokenChange, refreshKey = 0 }) {
  const [svg, setSvg] = useState("");
  const [loading, setLoading] = useState(false);

  const loadChallenge = useCallback(async () => {
    setLoading(true);
    try {
      const body = await api("/auth/captcha");
      setSvg(body.data.svg);
      onTokenChange(body.data.captchaToken);
      onChange("");
    } catch {
      setSvg("");
    } finally {
      setLoading(false);
    }
  }, [onChange, onTokenChange]);

  useEffect(() => {
    loadChallenge();
  }, [loadChallenge, refreshKey]);

  const svgDataUri = svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : "";

  return (
    <div className="space-y-2 rounded-2xl border border-border bg-secondary/20 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="captcha-answer" className="text-sm font-medium">
          Security verification
        </Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={loadChallenge}
          disabled={loading}
          aria-label="Refresh captcha"
          className="h-7 px-2 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
          New challenge
        </Button>
      </div>
      <div className="flex items-center gap-3">
        {svgDataUri ? (
          <img
            src={svgDataUri}
            alt="Math security challenge"
            width={180}
            height={52}
            className="h-12 w-auto rounded-xl border border-border bg-background"
          />
        ) : (
          <div className="h-12 w-44 rounded-xl bg-secondary animate-pulse" />
        )}
        <Input
          id="captcha-answer"
          inputMode="numeric"
          placeholder="Answer"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="rounded-xl max-w-[120px]"
          required
        />
      </div>
    </div>
  );
}
