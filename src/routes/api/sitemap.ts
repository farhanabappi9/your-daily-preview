import { createFileRoute } from "@tanstack/react-router";
import { absoluteUrl, DEFAULT_SITE_URL } from "@/lib/seo";
import { bundledStorefront, hasStorefrontCredentials, publicClient } from "@/lib/shop.server";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

type UrlEntry = {
  loc: string;
  changefreq: string;
  priority: string;
  lastmod?: string;
};

type SitemapRow = { slug: string; active?: boolean; created_at?: string | null };

async function loadCatalogForSitemap(): Promise<{
  categories: SitemapRow[];
  products: SitemapRow[];
}> {
  if (!hasStorefrontCredentials()) {
    const store = await bundledStorefront();
    return { categories: store.categories, products: store.products };
  }
  const db = publicClient();
  const [cats, prods] = await Promise.all([
    db.from("categories").select("slug,active").eq("active", true),
    db.from("products").select("slug,active,created_at").eq("active", true),
  ]);
  if (cats.error || prods.error) {
    const store = await bundledStorefront();
    return {
      categories: cats.error ? store.categories : ((cats.data ?? []) as SitemapRow[]),
      products: prods.error ? store.products : ((prods.data ?? []) as SitemapRow[]),
    };
  }
  return {
    categories: (cats.data ?? []) as SitemapRow[],
    products: (prods.data ?? []) as SitemapRow[],
  };
}

export async function generateSitemapXml(origin?: string): Promise<string> {
  const base = (origin || DEFAULT_SITE_URL).replace(/\/+$/, "");
  const today = new Date().toISOString().slice(0, 10);

  const entries: UrlEntry[] = [
    { loc: `${base}/`, changefreq: "daily", priority: "1.0", lastmod: today },
    { loc: `${base}/shop`, changefreq: "daily", priority: "0.9", lastmod: today },
    { loc: `${base}/about`, changefreq: "monthly", priority: "0.6", lastmod: today },
    { loc: `${base}/contact`, changefreq: "monthly", priority: "0.6", lastmod: today },
    { loc: `${base}/return-policy`, changefreq: "monthly", priority: "0.5", lastmod: today },
    { loc: `${base}/privacy`, changefreq: "yearly", priority: "0.3", lastmod: today },
    { loc: `${base}/terms`, changefreq: "yearly", priority: "0.3", lastmod: today },
  ];

  try {
    const store = await loadCatalogForSitemap();
    for (const c of store.categories) {
      if (c.active === false || !c.slug) continue;
      entries.push({
        loc: absoluteUrl(`/category/${encodeURIComponent(c.slug)}`, base),
        changefreq: "weekly",
        priority: "0.8",
        lastmod: today,
      });
    }
    for (const p of store.products) {
      if (p.active === false || !p.slug) continue;
      const mod = p.created_at ? p.created_at.slice(0, 10) : today;
      entries.push({
        loc: absoluteUrl(`/product/${encodeURIComponent(p.slug)}`, base),
        changefreq: "weekly",
        priority: "0.8",
        lastmod: mod,
      });
    }
  } catch (e) {
    console.error("[sitemap] failed to load storefront entries:", e);
  }

  const urls = entries
    .map(
      (e) =>
        `  <url>\n` +
        `    <loc>${escapeXml(e.loc)}</loc>\n` +
        (e.lastmod ? `    <lastmod>${escapeXml(e.lastmod)}</lastmod>\n` : "") +
        `    <changefreq>${e.changefreq}</changefreq>\n` +
        `    <priority>${e.priority}</priority>\n` +
        `  </url>`,
    )
    .join("\n");

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${urls}\n` +
    `</urlset>\n`
  );
}

export const Route = createFileRoute("/api/sitemap")({
  server: {
    handlers: {
      GET: async () => {
        const xml = await generateSitemapXml(DEFAULT_SITE_URL);
        return new Response(xml, {
          status: 200,
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
