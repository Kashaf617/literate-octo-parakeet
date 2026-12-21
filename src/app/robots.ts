import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://www.devineora.online").replace(/\/+$/, "");
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/admin/", "/adminlogin", "/api/"] }
    ],
    sitemap: `${siteUrl}/sitemap.xml`
  };
}
