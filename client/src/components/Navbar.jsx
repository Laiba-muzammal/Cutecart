import { Link, NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Heart, ShoppingCart, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/context/AuthContext';
import { PUBLIC_LINKS, accountLinksFor } from '@/components/shell/navConfig';

const linkClass = ({ isActive }) =>
  `px-4 py-2 rounded-lg transition-all hover:text-foreground hover:bg-secondary/50 ${
    isActive ? 'text-foreground font-semibold bg-secondary/50' : 'text-foreground/80'
  }`;

export function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const { user, logout } = useAuth();
  const accountLinks = accountLinksFor(user); // changes with the user's role (T7.5)
  const close = () => setIsOpen(false);

  return (
    <nav
      aria-label="Main"
      className="sticky top-0 z-40 bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60 border-b border-border shadow-soft"
    >
      <div className="container mx-auto px-4 py-4 flex items-center justify-between">
        {/* Logo */}
        <Link
          to="/"
          className="flex items-center gap-2 font-bold text-xl hover:opacity-80 transition-opacity"
        >
          <span className="text-2xl" aria-hidden="true">
            🎀
          </span>
          <span className="text-gradient">CuteCart</span>
          <span className="sr-only">home</span>
        </Link>

        {/* Desktop Navigation */}
        <div className="hidden md:flex items-center gap-1">
          {PUBLIC_LINKS.map((item) => (
            <NavLink key={item.path} to={item.path} end={item.path === '/'} className={linkClass}>
              {item.label}
            </NavLink>
          ))}
        </div>

        {/* Right Section */}
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="hover:bg-secondary/50">
            <Link to="/wishlist" aria-label="Wishlist">
              <Heart className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="hover:bg-secondary/50">
            <Link to="/cart" aria-label="Cart">
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Button>
          {user ? (
            <>
              {accountLinks.slice(0, 2).map((item) => (
                <Button
                  key={item.path}
                  asChild
                  variant="ghost"
                  size="sm"
                  className="hidden lg:inline-flex"
                >
                  <NavLink to={item.path}>{item.label}</NavLink>
                </Button>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="border-2 hidden sm:inline-flex"
                onClick={logout}
              >
                Logout
              </Button>
            </>
          ) : (
            <Button asChild variant="outline" size="sm" className="border-2 hidden sm:inline-flex">
              <Link to="/login">Login</Link>
            </Button>
          )}

          {/* Mobile Menu Button (also opens the full account menu on medium screens) */}
          <Button
            variant="ghost"
            size="sm"
            className="lg:hidden"
            onClick={() => setIsOpen(!isOpen)}
            aria-expanded={isOpen}
            aria-controls="mobile-menu"
            aria-label={isOpen ? 'Close menu' : 'Open menu'}
          >
            {isOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {/* Mobile Navigation */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="lg:hidden border-t border-border bg-background"
          >
            <div className="container mx-auto px-4 py-4 flex flex-col gap-2">
              {[...PUBLIC_LINKS, ...accountLinks].map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  className={linkClass}
                  onClick={close}
                >
                  {item.label}
                </NavLink>
              ))}
              {user ? (
                <Button
                  variant="outline"
                  className="w-full border-2"
                  onClick={() => {
                    close();
                    logout();
                  }}
                >
                  Logout
                </Button>
              ) : (
                <Button asChild variant="outline" className="w-full border-2 mt-2">
                  <Link to="/login" onClick={close}>
                    Login
                  </Link>
                </Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
