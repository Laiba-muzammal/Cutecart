import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

function toSlug(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export default function StoreOnboarding() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [contactEmail, setContactEmail] = useState(user?.email || "");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const body = await api("/admin/store/onboard", {
        method: "POST",
        body: JSON.stringify({
          name,
          slug: slug || toSlug(name),
          contactEmail,
          city,
          description: description || undefined,
        }),
      });
      if (body?.data?.user) {
        setUser(body.data.user);
      }
      toast.success("Store created! You are now a store admin.");
      navigate("/admin", { replace: true });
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
          onSubmit={handleSubmit}
          className="w-full max-w-lg rounded-3xl bg-card p-8 shadow-card space-y-4"
        >
          <h1 className="text-2xl font-bold">Open Your CuteCart Store</h1>
          <p className="text-sm text-muted-foreground">
            Create your store tenant, manage products, and invite staff.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="store-name">Store Name</Label>
            <Input
              id="store-name"
              required
              minLength={2}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slug) setSlug(toSlug(e.target.value));
              }}
              placeholder="Blossom Paper Co"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="store-slug">Store URL Slug</Label>
            <Input
              id="store-slug"
              required
              pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
              value={slug}
              onChange={(e) => setSlug(toSlug(e.target.value))}
              placeholder="blossom-paper-co"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="store-email">Contact Email</Label>
              <Input
                id="store-email"
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="hello@blossom.pk"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="store-city">City</Label>
              <Input
                id="store-city"
                required
                minLength={2}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Lahore"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="store-desc">Description (optional)</Label>
            <Input
              id="store-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Pastel notebooks, stickers, and study supplies."
            />
          </div>

          <Button type="submit" variant="hero" className="w-full" disabled={submitting}>
            {submitting ? "Creating store..." : "Create Store"}
          </Button>
        </form>
      </main>
      <Footer />
    </div>
  );
}
