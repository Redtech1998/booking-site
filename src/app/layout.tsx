import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";

export const viewport: Viewport = {
  themeColor: "#6b2e4c",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  metadataBase: new URL("https://book.rsegnr.in"),
  title: {
    default: "Book Wedding Video Editing | RSE Post Production House",
    template: "%s | RSE Post Production House",
  },
  description:
    "Reserve wedding film editing & 4K color grading slots at RSE Post Production House, Gandhinagar. Premiere Pro, FCP X, NDA protection & guaranteed delivery.",
  authors: [{ name: "RSE | Post Production House", url: "https://rsegnr.in" }],
  creator: "RSE | Post Production House",
  publisher: "Red Smile Entertainments",
  alternates: {
    canonical: "https://book.rsegnr.in",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "RSE Booking Portal",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    title: "Book Wedding Video Editing | RSE Post Production House",
    description:
      "Reserve wedding film editing, highlight teasers & 4K color grading slots. Direct courier & cloud ingest with guaranteed delivery dates.",
    url: "https://book.rsegnr.in",
    siteName: "RSE | Post Production House",
    images: [
      {
        url: "/rse-logo.png",
        width: 800,
        height: 800,
        alt: "RSE Post Production House Official Logo",
      },
    ],
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Book Wedding Video Editing | RSE Post Production House",
    description:
      "Wedding highlight editing, teaser cuts & 4K color grading. Book online with instant slot lock.",
    images: ["/rse-logo.png"],
  },
  icons: {
    icon: [
      { url: "/rse-logo.png" },
      { url: "/rse-logo.png", sizes: "192x192", type: "image/png" },
      { url: "/rse-logo.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/rse-logo.png",
    apple: "/rse-logo.png",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "ProfessionalService",
  "@id": "https://book.rsegnr.in/#organization",
  name: "RSE Post Production House",
  alternateName: "Red Smile Entertainments",
  url: "https://book.rsegnr.in",
  logo: "https://book.rsegnr.in/rse-logo.png",
  image: "https://book.rsegnr.in/rse-logo.png",
  description:
    "Specialist wedding video editing (Adobe Premiere Pro & Apple FCP X) and cinematic 4K color grading post-production studio based in Gandhinagar, Gujarat.",
  telephone: "+919313553726",
  email: "Hello@rse-edit.com",
  address: {
    "@type": "PostalAddress",
    streetAddress: "7th Floor, Radhe Infinity, 726, Raksha Shakti Cir, nr. Swaminarayan Dham, Urjanagar, Randesan",
    addressLocality: "Gandhinagar",
    addressRegion: "Gujarat",
    postalCode: "382421",
    addressCountry: "IN",
  },
  geo: {
    "@type": "GeoCoordinates",
    latitude: 23.1895,
    longitude: 72.6394,
  },
  hasMap: "https://maps.google.com/?cid=17962468400633901627",
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      opens: "09:00",
      closes: "21:00",
    },
  ],
  priceRange: "₹₹",
  areaServed: [
    "Gandhinagar",
    "Ahmedabad",
    "Gujarat",
    "India",
    "United States",
    "United Kingdom",
    "Canada",
    "Australia",
    "United Arab Emirates",
  ],
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Post-Production Services",
    itemListElement: [
      {
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: "Wedding Highlight & Teaser Editing",
          serviceType: "Video Editing",
        },
      },
      {
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: "Cinema 4K Color Grading & Audio Mastering",
          serviceType: "Color Grading",
        },
      },
    ],
  },
  sameAs: [
    "https://rsegnr.in",
    "https://maps.google.com/?cid=17962468400633901627",
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="gu">
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
