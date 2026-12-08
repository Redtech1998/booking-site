import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/"],
        disallow: ["/api", "/api/*", "/os", "/os/*"],
      },
    ],
    sitemap: "https://book.rsegnr.in/sitemap.xml",
  };
}
