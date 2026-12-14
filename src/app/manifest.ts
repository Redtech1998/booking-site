import { MetadataRoute } from "next";
import { headers } from "next/headers";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const hdrs = await headers();
  const host = (hdrs.get("x-forwarded-host") || hdrs.get("host") || "").toLowerCase();

  if (host.startsWith("os.")) {
    return {
      name: "RSE | OS Studio Manager",
      short_name: "RSE OS",
      description: "RSE Post Production House - Studio OS & Live Booking Manager",
      start_url: "/",
      display: "standalone",
      background_color: "#F8F7F4",
      theme_color: "#6B2E4C",
      icons: [
        {
          src: "/rse-logo.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/rse-logo.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
    };
  }

  return {
    name: "RSE Post Production House",
    short_name: "RSE Edit",
    description: "Bespoke Wedding Film Editing & Cinematic 4K Color Grading",
    start_url: "/book",
    display: "standalone",
    background_color: "#faf8f5",
    theme_color: "#6b2e4c",
    icons: [
      {
        src: "/rse-logo.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/rse-logo.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
