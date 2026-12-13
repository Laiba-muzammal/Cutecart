import React from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { CartProvider } from "@/context/CartContext";
import { AuthProvider } from "@/context/AuthContext";
import { GuestRoute, ProtectedRoute } from "@/components/RouteGuards";

import Index from "./pages/Index";
import Shop from "./pages/Shop";
import ProductDetail from "./pages/ProductDetail";
import Categories from "./pages/Categories";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Orders from "./pages/Orders";
import OrderDetail from "./pages/OrderDetail";
import OrderConfirmation from "./pages/OrderConfirmation";
import SellerCoupons from "./pages/SellerCoupons";
import Wishlist from "./pages/Wishlist";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import MoodBoard from "./pages/MoodBoard";
import SellerDashboard from "./pages/SellerDashboard";
import NotFound from "./pages/NotFound";
import Account from "./pages/Account";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import VerifyEmail from "./pages/VerifyEmail";
import StoreOnboarding from "./pages/StoreOnboarding";
import Legal from "./pages/Legal";
import AdminConsole from "./pages/AdminConsole";
import { CookieConsent } from "./components/CookieConsent";
// M6: UX shell (error boundary) and M6 pages
import { RouteErrorBoundary } from "./components/shell/RouteErrorBoundary";
import Notifications from "./pages/m6/Notifications";
import StoreFulfillment from "./pages/m6/StoreFulfillment";
import StoreReports from "./pages/m6/StoreReports";
import { CustomerReturns, StoreReturns } from "./pages/m6/Returns";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <CartProvider>
          <Toaster position="top-center" richColors />
          <BrowserRouter>
            <CookieConsent />
            <RouteErrorBoundary>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/shop" element={<Shop />} />
              <Route path="/product/:id" element={<ProductDetail />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/cart" element={<Cart />} />
              <Route
                path="/checkout"
                element={
                  <ProtectedRoute>
                    <Checkout />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders"
                element={
                  <ProtectedRoute>
                    <Orders />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/:id"
                element={
                  <ProtectedRoute>
                    <OrderDetail />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/:id/confirmation"
                element={
                  <ProtectedRoute>
                    <OrderConfirmation />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/:id/tracking"
                element={
                  <ProtectedRoute>
                    <OrderDetail trackingMode />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/seller/coupons"
                element={
                  <ProtectedRoute roles={["seller", "staff", "platform_admin"]}>
                    <SellerCoupons />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/wishlist"
                element={
                  <ProtectedRoute>
                    <Wishlist />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/login"
                element={
                  <GuestRoute>
                    <Login />
                  </GuestRoute>
                }
              />
              <Route
                path="/signup"
                element={
                  <GuestRoute>
                    <Signup />
                  </GuestRoute>
                }
              />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route
                path="/account"
                element={
                  <ProtectedRoute>
                    <Account />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/onboard-store"
                element={
                  <ProtectedRoute>
                    <StoreOnboarding />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute roles={["seller", "staff", "platform_admin"]}>
                    <AdminConsole />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/seller"
                element={
                  <ProtectedRoute roles={["seller", "staff", "platform_admin"]}>
                    <SellerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="/terms" element={<Legal page="terms" />} />
              <Route path="/privacy" element={<Legal page="privacy" />} />
              <Route path="/returns" element={<Legal page="returns" />} />
              <Route path="/shipping" element={<Legal page="shipping" />} />
              <Route path="/faq" element={<Legal page="faq" />} />
              <Route path="/contact" element={<Legal page="contact" />} />
              <Route path="/mood-board" element={<MoodBoard />} />
              <Route path="/moodboard" element={<MoodBoard />} />
              <Route
                path="/notifications"
                element={
                  <ProtectedRoute>
                    <Notifications />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/returns-centre"
                element={
                  <ProtectedRoute>
                    <CustomerReturns />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/fulfillment"
                element={
                  <ProtectedRoute roles={["seller", "staff", "platform_admin"]}>
                    <StoreFulfillment />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/returns"
                element={
                  <ProtectedRoute roles={["seller", "staff", "platform_admin"]}>
                    <StoreReturns />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/store/reports"
                element={
                  <ProtectedRoute roles={["seller", "staff", "platform_admin"]}>
                    <StoreReports />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </RouteErrorBoundary>
          </BrowserRouter>
        </CartProvider>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
