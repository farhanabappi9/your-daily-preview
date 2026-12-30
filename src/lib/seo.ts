import coverAsset from "@/assets/af-cover.jpeg.asset.json";
import logoAsset from "@/assets/af-logo.jpeg.asset.json";
import { CONTACT } from "@/lib/contact";
import type { Product } from "@/lib/products";

export const SITE_NAME = "Ahsan Fashion";
export const DEFAULT_SITE_URL = "https://ahsanfashion.shop";
export const DEFAULT_OG_IMAGE = coverAsset.url;
export const SITE_LOGO = logoAsset.url;
export const SUPPORT_EMAIL = "support@ahsanfashion.shop";

/**
 * Resolve the site origin dynamically:
 * - SSR: prefers process.env.APP_URL if set
 * - Browser: uses window.location.origin
 * - Fallback: canonical production domain https://ahsanfashion.shop
 */
export function getSiteUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  const envUrl =
    typeof process !== "undefined" ? process.env?.APP_URL?.trim() : undefined;
  if (envUrl) return envUrl.replace(/\/+$/, "");
  return DEFAULT_SITE_URL;
}

export function absoluteUrl(path?: string | null, base = DEFAULT_SITE_URL): string {
  if (!path) return base;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  if (path.startsWith("data:")) return path;
  const cleanBase = base.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

/** Clamp plain meta text neatly on a word boundary for Google snippets (120-160 chars). */
export function clampDescription(text: string, max = 158): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export type SeoOptions = {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  imageAlt?: string;
  type?: "website" | "article" | "product";
  twitterCard?: "summary" | "summary_large_image";
  robots?: string;
  keywords?: string;
  extraMeta?: Array<Record<string, string>>;
};

/**
 * Build a complete, consistent head() object for TanStack Router routes:
 * title, description, robots, canonical, OpenGraph (bn_BD + en_US), and Twitter cards.
 */
export function buildSeoHead({
  title,
  description,
  path,
  image = DEFAULT_OG_IMAGE,
  imageAlt = `${SITE_NAME} — Premium Bangladeshi Fashion`,
  type = "website",
  twitterCard = "summary_large_image",
  robots = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
  keywords,
  extraMeta = [],
}: SeoOptions) {
  const canonicalUrl = absoluteUrl(path);
  const desc = clampDescription(description);
  const validImage = image && !image.startsWith("data:") ? absoluteUrl(image) : absoluteUrl(DEFAULT_OG_IMAGE);

  return {
    meta: [
      { title },
      { name: "description", content: desc },
      ...(keywords ? [{ name: "keywords", content: keywords }] : []),
      { name: "robots", content: robots },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "bn_BD" },
      { property: "og:locale:alternate", content: "en_US" },
      { property: "og:type", content: type },
      { property: "og:title", content: title },
      { property: "og:description", content: desc },
      { property: "og:url", content: canonicalUrl },
      { property: "og:image", content: validImage },
      { property: "og:image:alt", content: imageAlt },
      { name: "twitter:card", content: twitterCard },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: desc },
      { name: "twitter:image", content: validImage },
      ...extraMeta,
    ],
    links: [{ rel: "canonical", href: canonicalUrl }],
  };
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "ClothingStore",
    "@id": `${DEFAULT_SITE_URL}/#organization`,
    name: SITE_NAME,
    url: DEFAULT_SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl(SITE_LOGO),
    },
    image: absoluteUrl(DEFAULT_OG_IMAGE),
    description:
      "প্রিমিয়াম পাঞ্জাবি, শাড়ি, কাপল সেট, শার্ট গিফট কম্বো ও লেডিস কালেকশন — সারাদেশে ক্যাশ অন ডেলিভারি।",
    telephone: "+8801709687389",
    email: SUPPORT_EMAIL,
    priceRange: "৳500 - ৳3500",
    currenciesAccepted: "BDT",
    paymentAccepted: "Cash on Delivery, bKash, Nagad",
    address: {
      "@type": "PostalAddress",
      addressCountry: "BD",
      addressLocality: "Dhaka",
    },
    areaServed: {
      "@type": "Country",
      name: "Bangladesh",
    },
    sameAs: [CONTACT.facebook, CONTACT.whatsapp],
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: "+8801709687389",
        contactType: "customer service",
        areaServed: "BD",
        availableLanguage: ["Bengali", "English"],
      },
    ],
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${DEFAULT_SITE_URL}/#website`,
    url: DEFAULT_SITE_URL,
    name: SITE_NAME,
    inLanguage: ["bn-BD", "en-US"],
    publisher: {
      "@id": `${DEFAULT_SITE_URL}/#organization`,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${DEFAULT_SITE_URL}/shop?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export type BreadcrumbItem = {
  name: string;
  path: string;
};

export function breadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function collectionPageJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  numberOfItems?: number;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: clampDescription(opts.description, 220),
    url: absoluteUrl(opts.path),
    isPartOf: { "@id": `${DEFAULT_SITE_URL}/#website` },
    ...(typeof opts.numberOfItems === "number"
      ? {
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: opts.numberOfItems,
          },
        }
      : {}),
  };
}

export function productJsonLd(product: Product) {
  const url = absoluteUrl(`/product/${product.slug}`);
  const images = (product.images?.length ? product.images : [product.image])
    .filter(Boolean)
    .map((img) => absoluteUrl(img));

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: clampDescription(product.description, 500),
    image: images.length ? images : [absoluteUrl(DEFAULT_OG_IMAGE)],
    sku: product.slug,
    mpn: product.id,
    category: product.category || product.categorySlug,
    url,
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "BDT",
      price: String(product.price),
      availability:
        product.stock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: {
        "@type": "Organization",
        name: SITE_NAME,
      },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "BD",
        },
        shippingRate: {
          "@type": "MonetaryAmount",
          value: "70",
          currency: "BDT",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: {
            "@type": "QuantitativeValue",
            minValue: 0,
            maxValue: 1,
            unitCode: "DAY",
          },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: 1,
            maxValue: 5,
            unitCode: "DAY",
          },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "BD",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 7,
        returnMethod: "https://schema.org/ReturnByMail",
      },
    },
  };
}

export function faqJsonLd(items: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}
