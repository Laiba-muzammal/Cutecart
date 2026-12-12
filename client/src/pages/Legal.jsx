import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

const content = {
  terms: ["Terms of Service", "By using CuteCart, you agree to use the platform lawfully and provide accurate account information. Product availability, prices and delivery estimates may change before an order is confirmed."],
  privacy: ["Privacy Policy", "We use your name, contact details, orders and session information to operate CuteCart, fulfil orders, prevent fraud and provide support. You can export or delete your account data from your account page."],
  returns: ["Refunds & Returns", "If an item arrives damaged or incorrect, contact us with your order details. Eligible return and refund requests are reviewed according to the seller's policy and applicable law."],
  shipping: ["Shipping Information", "Shipping choices and delivery estimates appear during checkout. Tracking is provided when it is available from the delivery partner."],
  faq: ["Frequently Asked Questions", "Need help with an order, account or payment? Contact our support team. Keep your order number ready so we can help you quickly."],
  contact: ["Contact Us", "Email support@cutecart.pk for account, order, return and delivery help. We aim to respond within two business days."],
};

export default function Legal({ page }) {
  const [title, body] = content[page] || content.terms;
  return <div className="min-h-screen flex flex-col"><Navbar /><main className="flex-1 gradient-hero px-4 py-16"><article className="mx-auto max-w-3xl rounded-3xl bg-card p-8 shadow-card"><h1 className="text-3xl font-bold">{title}</h1><p className="mt-6 leading-8 text-muted-foreground">{body}</p><p className="mt-6 text-sm text-muted-foreground">Last updated: December 2026</p></article></main><Footer /></div>;
}
