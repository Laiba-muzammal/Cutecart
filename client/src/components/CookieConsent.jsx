import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function CookieConsent() {
  const [visible, setVisible] = useState(
    () => !localStorage.getItem("cutecart-cookie-consent")
  );
  if (!visible) return null;

  const choose = (choice) => {
    localStorage.setItem("cutecart-cookie-consent", choice);
    setVisible(false);
  };

  return (
    <aside
      aria-label="Cookie consent"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl rounded-2xl border border-border bg-background/95 backdrop-blur p-5 shadow-card md:flex md:items-center md:justify-between md:gap-5"
    >
      <p className="text-sm text-muted-foreground">
        CuteCart uses essential HttpOnly cookies for secure sign-in and CSRF protection.{" "}
        <Link to="/privacy" className="text-primary underline hover:opacity-80">
          Privacy Policy
        </Link>
      </p>
      <div className="mt-3 flex shrink-0 gap-2 md:mt-0">
        <Button variant="outline" size="sm" onClick={() => choose("essential")}>
          Essential only
        </Button>
        <Button variant="hero" size="sm" onClick={() => choose("accepted")}>
          Accept all
        </Button>
      </div>
    </aside>
  );
}
