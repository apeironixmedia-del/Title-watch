/**
 * Product name, contact details and plans live here.
 * Rename the product by editing `name` (and `shortName`).
 */
export const brand = {
  name: "Title Watch",
  shortName: "TitleWatch",
  tagline: "Satellite watch for your land in Nigeria",
  // Shown on reports and the website. Leave empty until you have them.
  whatsapp: process.env.NEXT_PUBLIC_BRAND_WHATSAPP ?? "",
  email: process.env.NEXT_PUBLIC_BRAND_EMAIL ?? "",
  url: process.env.NEXT_PUBLIC_SITE_URL
    || (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
};

/** Draft plans: prices are placeholders for the founders to set. Amounts in naira per plot per year. */
export const plans = [
  {
    id: "watch",
    name: "Watch",
    price: 60000,
    cadence: "Quarterly satellite checks",
    features: ["Boundary mapped from your survey plan", "Automatic satellite scan every 5 days", "Expert check every 3 months", "Report on WhatsApp and email", "Document vault"],
  },
  {
    id: "guard",
    name: "Guard",
    price: 150000,
    cadence: "Monthly satellite checks",
    features: ["Everything in Watch", "Check every month", "Same-day alert when activity is seen", "Building progress tracking", "Priority referral to lawyer or surveyor"],
    featured: true,
  },
  {
    id: "estate",
    name: "Estate",
    price: null,
    cadence: "Portfolios of 10+ plots",
    features: ["Custom check schedule", "Dedicated account manager", "Quarterly portfolio review", "Site visits arranged on request"],
  },
] as const;

export const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
