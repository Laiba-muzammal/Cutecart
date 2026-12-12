import React from 'react';
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const Layout = ({ children, hideNavbar = false, hideFooter = false }) => {
  return (
    <div className="min-h-screen flex flex-col w-full bg-background">
      {/* Keyboard users can jump straight past the navbar (WCAG 2.4.1) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-background focus:px-4 focus:py-2 focus:shadow-soft focus:outline focus:outline-2 focus:outline-ring"
      >
        Skip to main content
      </a>
      {!hideNavbar && <Navbar />}
      <main id="main-content" tabIndex={-1} className="flex-1 w-full focus:outline-none">
        {children}
      </main>
      {!hideFooter && <Footer />}
    </div>
  );
};

export default Layout;
