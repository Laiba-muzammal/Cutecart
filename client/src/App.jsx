import React from 'react';
// Imports for global dependencies
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
// Imports for your custom contexts
import { CartProvider } from "@/context/CartContext";
import { AuthProvider } from "@/context/AuthContext";

// Imports for all your page components
import Index from "./pages/Index";
import Shop from "./pages/Shop";
import Categories from "./pages/Categories";
import Cart from "./pages/Cart";
import Wishlist from "./pages/Wishlist";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Customize from "./pages/Customize";
import MoodBoard from "./pages/MoodBoard";
import NotFound from "./pages/NotFound";
import Account from "./pages/Account";
import ForgotPassword from "./pages/ForgotPassword";
import Legal from "./pages/Legal";
import AdminConsole from "./pages/AdminConsole";
import { CookieConsent } from "./components/CookieConsent";
// M6: UX shell (error boundary) and M6 pages
import { RouteErrorBoundary } from "./components/shell/RouteErrorBoundary";
import Notifications from "./pages/m6/Notifications";
import StoreFulfillment from "./pages/m6/StoreFulfillment";
import StoreReports from "./pages/m6/StoreReports";
import { CustomerReturns, StoreReturns } from "./pages/m6/Returns";

// 1. Initialize global clients
const queryClient = new QueryClient();

// 2. Define the App Component (The Root of your UI)
const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      {/* Context Providers must wrap the entire router/routes */}
      <AuthProvider>
        <CartProvider>
          {/* Toaster goes here for global access */}
          <Toaster position="top-center" richColors />
          <CookieConsent />
          
          <BrowserRouter>
            <RouteErrorBoundary>
            <Routes>
              {/* Define all your routes */}
              <Route path="/" element={<Index />} />
              <Route path="/shop" element={<Shop />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/wishlist" element={<Wishlist />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/account" element={<Account />} />
              <Route path="/admin" element={<AdminConsole />} />
              <Route path="/terms" element={<Legal page="terms" />} />
              <Route path="/privacy" element={<Legal page="privacy" />} />
              <Route path="/returns" element={<Legal page="returns" />} />
              <Route path="/shipping" element={<Legal page="shipping" />} />
              <Route path="/faq" element={<Legal page="faq" />} />
              <Route path="/contact" element={<Legal page="contact" />} />
              <Route path="/customize" element={<Customize />} />
              <Route path="/mood-board" element={<MoodBoard />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/returns-centre" element={<CustomerReturns />} />
              <Route path="/store/fulfillment" element={<StoreFulfillment />} />
              <Route path="/store/returns" element={<StoreReturns />} />
              <Route path="/store/reports" element={<StoreReports />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </RouteErrorBoundary>
          </BrowserRouter>
        </CartProvider>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

// 3. Export the App component
export default App;
