import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CookieConsent() {
  const [visible, setVisible] = useState(() => localStorage.getItem("cutecart-cookie-consent") !== "accepted");
  if (!visible) return null;
  const accept = () => { localStorage.setItem("cutecart-cookie-consent", "accepted"); setVisible(false); };
  return (
    <aside className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl rounded-2xl border border-border bg-background p-5 shadow-card md:flex md:items-center md:gap-5">
      <p className="text-sm text-muted-foreground">CuteCart uses essential cookies to keep your secure session active. By continuing, you accept our cookie use.</p>
      <Button variant="hero" className="mt-3 shrink-0 md:mt-0" onClick={accept}>Got it</Button>
    </aside>
  );
}
