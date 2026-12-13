import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { usePageMeta } from "@/lib/usePageMeta";

const content = {
  terms: {
    title: "Terms of Service",
    intro:
      "By using CuteCart, you agree to use the platform lawfully and provide accurate account information.",
    sections: [
      "Accounts & Roles: Keep your credentials confidential. Store sellers and staff are responsible for accurate product descriptions, pricing in PKR, and inventory availability.",
      "Orders & Pricing: All product prices and order totals are verified server-side at checkout. Product availability and delivery estimates may update before order confirmation.",
      "Acceptable Use: Automated scraping, unauthorized access attempts, or cross-tenant tampering are strictly prohibited.",
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro:
      "We collect and process only the personal information needed to operate CuteCart securely.",
    sections: [
      "Data We Use: Name, email address, delivery addresses, order history, and active session metadata used for fraud prevention and authentication.",
      "Cookies: Essential HttpOnly cookies maintain your login session and CSRF protection.",
      "Your Rights: You can export a JSON copy of your personal data or permanently delete and anonymize your account at any time from your My Account page.",
    ],
  },
  returns: {
    title: "Refunds & Returns",
    intro:
      "If an item arrives damaged, defective, or incorrect, we are here to help make it right.",
    sections: [
      "Eligibility: Return requests must be submitted within 7 days of delivery with your order number and photos of any damage.",
      "Review & Approval: Store admins review return requests promptly. Approved refunds are processed back to your original payment method or issued as store credit.",
      "Non-returnable Items: Opened sticker sheets or personalized stationery cannot be returned unless damaged on arrival.",
    ],
  },
  shipping: {
    title: "Shipping Information",
    intro:
      "We deliver pastel stationery across Pakistan from our partner stores in Lahore, Karachi, Islamabad, and Rawalpindi.",
    sections: [
      "Processing Time: Orders are packed within 1–2 business days by the fulfilling store.",
      "Delivery Windows: Standard delivery typically arrives in 3–5 business days across major cities.",
      "Tracking: Tracking numbers are added to your order details once dispatched.",
    ],
  },
  faq: {
    title: "Frequently Asked Questions",
    intro: "Quick answers to common questions about CuteCart accounts, orders, and stores.",
    sections: [
      "How do I open a stationery store? Sign in as a customer and visit Open a Store from your Account page to onboard your store.",
      "How do I log out of all devices? Visit My Account → Your sessions and click 'Log out everywhere'.",
      "Are prices in PKR? Yes, all CuteCart stores price and settle orders in Pakistani Rupees (PKR).",
    ],
  },
  contact: {
    title: "Contact Us",
    intro: "Need help with an order, return, or store account? Our support team is happy to assist.",
    sections: [
      "Support Email: support@cutecart.pk",
      "Response Time: We aim to respond within two business days.",
      "Order Help: Please include your order number (e.g. CC-...) so we can assist you faster.",
    ],
  },
};

export default function Legal({ page }) {
  const doc = content[page] || content.terms;

  usePageMeta({
    title: `${doc.title} | CuteCart Stationery`,
    description: doc.intro,
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 gradient-hero px-4 py-16">
        <article className="mx-auto max-w-3xl rounded-3xl bg-card p-8 shadow-card space-y-6">
          <h1 className="text-3xl font-bold">{doc.title}</h1>
          <p className="leading-7 text-muted-foreground">{doc.intro}</p>
          <div className="space-y-4">
            {doc.sections.map((section) => (
              <p key={section} className="leading-7 text-muted-foreground">
                {section}
              </p>
            ))}
          </div>
          <p className="pt-4 border-t text-sm text-muted-foreground">
            Last updated: December 2026
          </p>
        </article>
      </main>
      <Footer />
    </div>
  );
}
