import type { Metadata } from "next";
import "./globals.css";
import { getSetting, DEFAULT_SETTINGS } from "@/lib/settings";
import PixelScripts from "@/components/storefront/PixelScripts";
import { Montserrat, Playfair_Display, Poppins } from "next/font/google";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-montserrat",
  display: "swap"
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-playfair",
  display: "swap"
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap"
});

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const [seo, general] = await Promise.all([
    getSetting("seo", DEFAULT_SETTINGS.seo),
    getSetting("general", DEFAULT_SETTINGS.general),
  ]);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://www.devineora.online").replace(/\/+$/, "");
  const defaultOg = `${siteUrl}/images/watches/patek-philippe-nautilus.jpg`;
  const ogImages = seo.ogImage ? [seo.ogImage] : [defaultOg];

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: seo.metaTitle || `${general.storeName} — Luxury Watches & Swiss Timepieces in Pakistan`,
      template: `%s | ${general.storeName}`
    },
    description: seo.metaDescription || DEFAULT_SETTINGS.seo.metaDescription,
    keywords: [
      "DEVINE ORA",
      "luxury watches Pakistan",
      "men watches Pakistan",
      "automatic watches Pakistan",
      "Patek Philippe Nautilus Pakistan",
      "Rado True Square Automatic",
      "Gucci 25H watch",
      "chronograph watches online Pakistan",
      "cash on delivery watches Pakistan",
      "buy watches Lahore Karachi Islamabad"
    ],
    alternates: { canonical: siteUrl },
    robots: seo.robotsIndex
      ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } }
      : { index: false, follow: false },
    openGraph: {
      title: seo.metaTitle || `${general.storeName} — Luxury Watches & Swiss Timepieces in Pakistan`,
      description: seo.metaDescription || DEFAULT_SETTINGS.seo.metaDescription,
      url: siteUrl,
      images: ogImages,
      siteName: general.storeName,
      locale: "en_PK",
      type: "website"
    },
    twitter: {
      card: "summary_large_image",
      title: seo.metaTitle || `${general.storeName} — Luxury Watches`,
      description: seo.metaDescription || DEFAULT_SETTINGS.seo.metaDescription,
      images: ogImages
    },
    icons: { icon: "/favicon.ico" }
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [pixels, general] = await Promise.all([
    getSetting("pixels", DEFAULT_SETTINGS.pixels),
    getSetting("general", DEFAULT_SETTINGS.general)
  ]);

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://www.devineora.online").replace(/\/+$/, "");
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: general.storeName || "DEVINE ORA",
        url: siteUrl,
        logo: `${siteUrl}/images/watches/patek-philippe-nautilus.jpg`,
        contactPoint: {
          "@type": "ContactPoint",
          telephone: general.supportPhone || "+92 370 7765435",
          contactType: "customer service",
          areaServed: "PK",
          availableLanguage: ["English", "Urdu"]
        }
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: general.storeName || "DEVINE ORA",
        publisher: { "@id": `${siteUrl}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: `${siteUrl}/search?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      }
    ]
  };

  return (
    <html lang="en" className={`overflow-x-hidden ${montserrat.variable} ${playfair.variable} ${poppins.variable}`}>
      <body className="font-sans text-ink bg-bg overflow-x-hidden w-full max-w-[100vw]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <PixelScripts pixels={pixels} />
        {children}
      </body>
    </html>
  );
}
