import { Link } from "react-router-dom";
import { Instagram, Twitter, Heart } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-border bg-secondary/30">
      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* Brand */}
          <div className="space-y-4">
            <Link to="/" className="flex items-center gap-2">
              <span className="text-2xl" aria-hidden="true">🎀</span>
              <span className="text-xl font-bold text-gradient">CuteCart</span>
            </Link>
            <p className="text-sm text-muted-foreground">
              Your one-stop shop for cute and aesthetic stationery. Make every day
              cuter with our adorable collection!
            </p>
            <div className="flex gap-4">
              <a
                href="#"
                aria-label="CuteCart on Instagram"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <Instagram className="h-5 w-5" aria-hidden="true" />
              </a>
              <a
                href="#"
                aria-label="CuteCart on X (Twitter)"
                className="text-muted-foreground hover:text-primary transition-colors"
              >
                <Twitter className="h-5 w-5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Shop */}
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Shop</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link to="/shop" className="hover:text-primary transition-colors">
                  All Products
                </Link>
              </li>
              <li>
                <Link to="/categories" className="hover:text-primary transition-colors">
                  Categories
                </Link>
              </li>
              <li>
                <Link to="/shop?filter=new" className="hover:text-primary transition-colors">
                  New Arrivals
                </Link>
              </li>
              <li>
                <Link to="/shop?filter=bestseller" className="hover:text-primary transition-colors">
                  Best Sellers
                </Link>
              </li>
            </ul>
          </div>

          {/* Features */}
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Features</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link to="/customize" className="hover:text-primary transition-colors">
                  Customize Notebook
                </Link>
              </li>
              <li>
                <Link to="/mood-board" className="hover:text-primary transition-colors">
                  Stationery Mood Board
                </Link>
              </li>
              <li>
                <Link to="/orders" className="hover:text-primary transition-colors">
                  Track Order
                </Link>
              </li>
            </ul>
          </div>

          {/* Support */}
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Support</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <Link to="/contact" className="hover:text-primary transition-colors">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link to="/faq" className="hover:text-primary transition-colors">
                  FAQ
                </Link>
              </li>
              <li>
                <Link to="/shipping" className="hover:text-primary transition-colors">
                  Shipping Info
                </Link>
              </li>
              <li>
                <Link to="/returns" className="hover:text-primary transition-colors">
                  Returns
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-border flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-muted-foreground">
          <p>© 2026 CuteCart. All rights reserved.</p>
          <p className="flex gap-3"><Link to="/terms" className="hover:text-primary">Terms</Link><Link to="/privacy" className="hover:text-primary">Privacy</Link></p>
          <p className="flex items-center gap-1">
            Made with <Heart className="h-4 w-4 text-primary fill-primary" aria-hidden="true" /><span className="sr-only">love</span> by Laiba & Zoha
          </p>
        </div>
      </div>
    </footer>
  );
}
