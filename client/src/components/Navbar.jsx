import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Heart, ShoppingCart, Menu, X } from "lucide-react";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/context/AuthContext";

export function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const { user, logout } = useAuth();

  const navItems = [
    { path: "/", label: "Home" },
    { path: "/shop", label: "Shop" },
    { path: "/categories", label: "Categories" },
    { path: "/mood-board", label: "Mood Board" },
  ];

  const isStoreStaff = user && ["seller", "staff"].includes(user.role);
  const isAdmin = user && ["seller", "staff", "platform_admin"].includes(user.role);

  return (
    <nav className="sticky top-0 z-40 bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60 border-b border-border shadow-soft">
      <div className="container mx-auto px-4 py-4 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-bold text-xl hover:opacity-80 transition-opacity">
          <span className="text-2xl">🎀</span>
          <span className="text-gradient">CuteCart</span>
        </Link>

        <div className="hidden md:flex items-center gap-1">
          {navItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className="px-4 py-2 text-foreground/70 hover:text-foreground hover:bg-secondary/50 rounded-lg transition-all"
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link to="/wishlist" aria-label="Wishlist">
            <Button variant="ghost" size="sm" className="hover:bg-secondary/50">
              <Heart className="h-5 w-5" />
            </Button>
          </Link>
          <Link to="/cart" aria-label="Cart">
            <Button variant="ghost" size="sm" className="hover:bg-secondary/50">
              <ShoppingCart className="h-5 w-5" />
            </Button>
          </Link>
          {user ? (
            <>
              <Link to="/orders" className="hidden sm:block">
                <Button variant="ghost" size="sm">Orders</Button>
              </Link>
              <Link to="/account" className="hidden sm:block">
                <Button variant="ghost" size="sm">Account</Button>
              </Link>
              {isStoreStaff && (
                <Link to="/seller/coupons" className="hidden sm:block">
                  <Button variant="ghost" size="sm">Coupons</Button>
                </Link>
              )}
              {isStoreStaff && (
                <Link to="/seller" className="hidden sm:block">
                  <Button variant="ghost" size="sm">Seller</Button>
                </Link>
              )}
              {isAdmin && (
                <Link to="/admin" className="hidden sm:block">
                  <Button variant="ghost" size="sm">Admin</Button>
                </Link>
              )}
              <Button variant="outline" size="sm" className="border-2" onClick={logout}>
                Logout
              </Button>
            </>
          ) : (
            <Link to="/login" className="hidden sm:block">
              <Button variant="outline" size="sm" className="border-2">Login</Button>
            </Link>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="md:hidden"
            onClick={() => setIsOpen(!isOpen)}
            aria-label="Toggle menu"
          >
            {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="md:hidden border-t border-border bg-background"
          >
            <div className="container mx-auto px-4 py-4 flex flex-col gap-2">
              {navItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className="px-4 py-2 text-foreground/70 hover:text-foreground hover:bg-secondary/50 rounded-lg transition-all"
                  onClick={() => setIsOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
              {user ? (
                <>
                  <Link to="/account" className="px-4 py-2 text-foreground/70 hover:text-foreground" onClick={() => setIsOpen(false)}>
                    Account
                  </Link>
                  {isStoreStaff && (
                    <Link to="/seller" className="px-4 py-2 text-foreground/70 hover:text-foreground" onClick={() => setIsOpen(false)}>
                      Seller Dashboard
                    </Link>
                  )}
                  {isAdmin && (
                    <Link to="/admin" className="px-4 py-2 text-foreground/70 hover:text-foreground" onClick={() => setIsOpen(false)}>
                      Admin Console
                    </Link>
                  )}
                  <Button variant="outline" className="w-full border-2 mt-2" onClick={logout}>
                    Logout
                  </Button>
                </>
              ) : (
                <Link to="/login" className="px-4 py-2 border-t border-border mt-2 pt-4" onClick={() => setIsOpen(false)}>
                  <Button variant="outline" className="w-full border-2">Login</Button>
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
