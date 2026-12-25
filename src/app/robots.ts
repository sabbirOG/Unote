import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/utils";

export default function robots(): MetadataRoute.Robots {
  return {
    // Unote pages are not blocked here on purpose. They carry noindex, which a crawler must be able to read;
    // a blocked address can still be listed, and for private pages the address is the key.
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/dashboard", "/api", "/reset-password", "/reset-pin", "/verify-email"] },
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
