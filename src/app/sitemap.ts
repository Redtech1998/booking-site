import { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://book.rsegnr.in",
      lastModified: new Date("2026-12-08"),
      changeFrequency: "weekly",
      priority: 1.0,
    },
  ];
}
