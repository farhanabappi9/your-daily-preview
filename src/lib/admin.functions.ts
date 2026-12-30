import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AdminIdentity = {
  userId: string;
  email: string | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  setupMissing: boolean;
};

/** Public (non-secret) Supabase config fallback when VITE_* build vars were not baked in. */
export const getPublicSupabaseConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  let buildUrl: string | undefined;
  let buildKey: string | undefined;
  try {
    buildUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    buildKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  } catch {
    // import.meta.env unavailable in this runtime
  }
  const url = buildUrl || process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const publishableKey =
    buildKey ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    "";
  return { url, publishableKey };
});

export const amIAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminIdentity> => {
    const sb = context.supabase as any;
    const email = (context.claims as any)?.email ?? null;

    // Self-healing: the permanent owner gets its role back on every login.
    const { error: ensureError } = await sb.rpc("ensure_primary_admin");
    const { isSetupMissing } = await import("@/lib/admin-authorization.server");
    const setupMissing = Boolean(ensureError && isSetupMissing(ensureError.message));
    if (ensureError && !setupMissing) {
      console.error("[admin-auth] ensure_primary_admin failed:", ensureError.message);
    }

    const { data: isAdmin, error } = await sb.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error) console.error("[admin-auth] has_role failed:", error.message);

    let isSuperAdmin = false;
    if (!setupMissing) {
      const { data: superFlag } = await sb.rpc("is_super_admin", { _user_id: context.userId });
      isSuperAdmin = Boolean(superFlag);
    }

    return {
      userId: context.userId,
      email,
      isAdmin: Boolean(isAdmin),
      isSuperAdmin,
      setupMissing,
    };
  });

/** Public: owner-account diagnostics for the login screen (owner email only). */
export const getAccountStatusFn = createServerFn({ method: "POST" })
  .validator((d: { email: string }) => z.object({ email: z.string().email() }).parse(d))
  .handler(async ({ data }) => {
    const { publicServerClient, isSetupMissing } = await import("@/lib/admin-authorization.server");
    const { PRIMARY_ADMIN_EMAIL } = await import("@/lib/super-admin-sql");
    const isPrimary = data.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
    const base = {
      email: data.email.trim().toLowerCase(),
      isPrimaryAdmin: isPrimary,
      exists: false,
      emailConfirmed: false,
      isAdmin: false,
      setupMissing: false,
    };
    if (!isPrimary) return base;

    const { data: status, error } = await (publicServerClient() as any).rpc("primary_admin_status");
    if (error) {
      console.error("[admin-auth] primary_admin_status failed:", error.message);
      return { ...base, setupMissing: isSetupMissing(error.message) };
    }
    return { ...base, ...(status as object) };
  });

/** Public recovery: confirms + re-grants admin for the hard-coded owner email. */
export const repairPrimaryAdmin = createServerFn({ method: "POST" }).handler(async () => {
  const { publicServerClient, isSetupMissing, SETUP_MISSING_HINT } =
    await import("@/lib/admin-authorization.server");
  const { data, error } = await (publicServerClient() as any).rpc("ensure_primary_admin");
  if (error) {
    console.error("[admin-auth] repair failed:", error.message);
    return {
      ok: false as const,
      error: isSetupMissing(error.message) ? SETUP_MISSING_HINT : error.message,
    };
  }
  console.log("[admin-auth] primary admin repaired", JSON.stringify(data));
  return { ok: true as const, result: data };
});

/** Logs a failed email-link verification server-side and returns a readable report. */
export const reportAuthLinkFailure = createServerFn({ method: "POST" })
  .validator(
    (d: {
      url: string;
      error?: string;
      errorCode?: string;
      errorDescription?: string;
      hadCode: boolean;
      hadTokenHash: boolean;
    }) =>
      z
        .object({
          url: z.string().max(2000),
          error: z.string().max(300).optional(),
          errorCode: z.string().max(300).optional(),
          errorDescription: z.string().max(1000).optional(),
          hadCode: z.boolean(),
          hadTokenHash: z.boolean(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { describeAuthFailure } = await import("@/lib/admin-authorization.server");
    const diagnosis = describeAuthFailure(data);
    console.error(
      "[auth-callback] email link verification failed",
      JSON.stringify({
        reason: diagnosis.reason,
        error: data.error ?? null,
        errorCode: data.errorCode ?? null,
        errorDescription: data.errorDescription ?? null,
        hadCode: data.hadCode,
        hadTokenHash: data.hadTokenHash,
        url: data.url,
        at: new Date().toISOString(),
      }),
    );
    return diagnosis;
  });

export type ManagedUser = {
  userId: string;
  email: string | null;
  emailConfirmed: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  roles: string[];
  isSuperAdmin: boolean;
  isPermanent: boolean;
};

export const listUsersAndRoles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    const { isSetupMissing, SETUP_MISSING_HINT } = await import("@/lib/admin-authorization.server");
    const { data: superFlag } = await sb.rpc("is_super_admin", { _user_id: context.userId });
    const { data, error } = await sb.rpc("admin_list_users");
    if (error) {
      if (isSetupMissing(error.message)) throw new Error(SETUP_MISSING_HINT);
      throw new Error(error.message);
    }
    const users: ManagedUser[] = (data ?? []).map((u: any) => ({
      userId: u.user_id,
      email: u.email ?? null,
      emailConfirmed: Boolean(u.email_confirmed),
      createdAt: u.created_at,
      lastSignInAt: u.last_sign_in_at ?? null,
      roles: u.roles ?? [],
      isSuperAdmin: Boolean(u.is_super),
      isPermanent: Boolean(u.is_permanent),
    }));
    return { me: { userId: context.userId, isSuperAdmin: Boolean(superFlag) }, users };
  });

export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { email: string; assignment: "super_admin" | "admin" | "staff" | "none" }) =>
    z
      .object({
        email: z.string().email(),
        assignment: z.enum(["super_admin", "admin", "staff", "none"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const { data: result, error } = await sb.rpc("admin_set_user_role", {
      _email: data.email,
      _assignment: data.assignment,
    });
    if (error) throw new Error(error.message);
    return result as { email: string; assignment: string };
  });

const EXCLUDED_REVENUE_STATUSES = new Set(["cancelled", "returned"]);

async function fetchAllRows<T = any>(
  db: any,
  table: string,
  select: string,
  orderBy: { column: string; ascending: boolean }[],
  maxRows = 50000,
): Promise<T[]> {
  const PAGE = 1000;
  const all: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE) {
    let q = db.from(table).select(select);
    for (const o of orderBy) q = q.order(o.column, { ascending: o.ascending });
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(`[${table}] ${error.message}`);
    const page = (data ?? []) as T[];
    all.push(...page);
    if (page.length < PAGE) break;
  }
  return all;
}

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    const { dhakaDateKey } = await import("@/lib/bd-time");

    // আগে এখানে `.limit(500)` ছিল — ৫০০ অর্ডারের পর নতুন অর্ডার এলে পুরনো অর্ডার বাদ পড়ে যেত
    // আর ড্যাশবোর্ডের মোট ভ্যালু বাড়ত না। এখন পাতায় পাতায় সব অর্ডার ও আইটেম আনা হয়।
    const [orders, products, items] = await Promise.all([
      fetchAllRows(
        db,
        "orders",
        "id, order_no, customer_name, phone, total, status, created_at",
        [
          { column: "created_at", ascending: false },
          { column: "id", ascending: false },
        ],
      ),
      fetchAllRows(db, "products", "id, name, stock, active, price", [
        { column: "id", ascending: true },
      ]),
      fetchAllRows(db, "order_items", "order_id, name, quantity, price", [
        { column: "id", ascending: true },
      ]),
    ]);

    const todayKey = dhakaDateKey(new Date());
    const validOrderIds = new Set<string>();
    let totalOrderValue = 0;
    let activeRevenue = 0;
    let activeOrdersCount = 0;
    let cancelledValue = 0;
    let cancelledCount = 0;
    let todayOrdersCount = 0;
    let todayOrderValue = 0;
    let todayActiveValue = 0;
    let pendingCount = 0;

    const statusMap = new Map<string, { count: number; value: number }>();
    const dailyMap = new Map<
      string,
      { date: string; orders: number; totalValue: number; activeValue: number }
    >();

    for (const o of orders) {
      const total = Number(o.total) || 0;
      const isExcluded = EXCLUDED_REVENUE_STATUSES.has(o.status);
      totalOrderValue += total;

      if (isExcluded) {
        cancelledCount += 1;
        cancelledValue += total;
      } else {
        validOrderIds.add(o.id);
        activeOrdersCount += 1;
        activeRevenue += total;
      }

      if (o.status === "pending") pendingCount += 1;

      const s = statusMap.get(o.status) ?? { count: 0, value: 0 };
      s.count += 1;
      s.value += total;
      statusMap.set(o.status, s);

      const dayKey = dhakaDateKey(o.created_at);
      if (dayKey) {
        const d = dailyMap.get(dayKey) ?? {
          date: dayKey,
          orders: 0,
          totalValue: 0,
          activeValue: 0,
        };
        d.orders += 1;
        d.totalValue += total;
        if (!isExcluded) d.activeValue += total;
        dailyMap.set(dayKey, d);

        if (dayKey === todayKey) {
          todayOrdersCount += 1;
          todayOrderValue += total;
          if (!isExcluded) todayActiveValue += total;
        }
      }
    }

    const daily = [...dailyMap.values()].sort((a, b) => b.date.localeCompare(a.date));

    const soldMap = new Map<string, { name: string; qty: number; total: number }>();
    for (const it of items) {
      if (it.order_id && !validOrderIds.has(it.order_id)) continue;
      const qty = Number(it.quantity) || 0;
      const price = Number(it.price) || 0;
      const cur = soldMap.get(it.name) ?? { name: it.name, qty: 0, total: 0 };
      cur.qty += qty;
      cur.total += qty * price;
      soldMap.set(it.name, cur);
    }
    const topSold = [...soldMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);

    return {
      orders: orders.slice(0, 12),
      products,
      items: [],
      summary: {
        totalOrdersCount: orders.length,
        totalOrderValue,
        activeOrdersCount,
        activeRevenue,
        cancelledCount,
        cancelledValue,
        todayKey,
        todayOrdersCount,
        todayOrderValue,
        todayActiveValue,
        pendingCount,
        avgOrderValue: orders.length ? totalOrderValue / orders.length : 0,
      },
      byStatus: Object.fromEntries(statusMap.entries()),
      daily,
      topSold,
      syncedAt: new Date().toISOString(),
    };
  });

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    // Supabase একবারে সর্বোচ্চ ১০০০ সারি দেয় — আগে তাই "সব · 1000" দেখাত আর
    // পুরনো অর্ডার, রিপোর্ট আর কাস্টমার হিসাব বাদ পড়ে যেত। এখন পাতায় পাতায় সব আনে।
    const PAGE = 1000;
    const MAX = 50000;
    const all: any[] = [];
    for (let from = 0; from < MAX; from += PAGE) {
      const { data, error } = await db
        .from("orders")
        .select("*, order_items(*)")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      const page = data ?? [];
      all.push(...page);
      if (page.length < PAGE) break;
    }
    return all;
  });

export const getOrder = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: order, error } = await db
      .from("orders")
      .select("*, order_items(*)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const { data: history } = await db
      .from("order_status_history")
      .select("*")
      .eq("order_id", data.id)
      .order("created_at", { ascending: true });
    return { order, history: history ?? [] };
  });

export const updateOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (d: {
      id: string;
      status?: string;
      payment_status?: string;
      tracking_note?: string;
      admin_note?: string;
    }) =>
      z
        .object({
          id: z.string().uuid(),
          status: z
            .enum([
              "pending",
              "confirmed",
              "processing",
              "shipped",
              "delivered",
              "cancelled",
              "returned",
            ])
            .optional(),
          payment_status: z.enum(["unpaid", "paid", "refunded"]).optional(),
          tracking_note: z.string().max(500).optional(),
          admin_note: z.string().max(1000).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { id, ...patch } = data;
    const { error } = await db.from("orders").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    if (patch.status) {
      await db.from("order_status_history").insert({ order_id: id, status: patch.status });
    }
    return { ok: true };
  });

export const deleteOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).from("orders").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listAdminProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await (context.supabase as any)
      .from("products")
      .select("*")
      .order("sort_order", { ascending: true })
      .limit(2000);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/**
 * For the admin product list's "ছবি নেই" badge/filter.
 * Given the raw `images[0]` path each product has stored, reports which of
 * those paths do NOT currently have a real file in R2 — i.e. the ones that
 * are still showing the placeholder on the storefront.
 *
 * Only checks R2 (fast, in-Worker, no external network call). It does not
 * retry Supabase/legacy origins the way the storefront's resolveImage()
 * does, so this is a conservative "definitely still broken" list, not a
 * guarantee that every other product's photo is good — but it's exactly
 * the list you need to work through.
 */
export const checkMissingImages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { paths: (string | null | undefined)[] }) =>
    z.object({ paths: z.array(z.string().nullable().optional()) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { getProductImagesBucket } = await import("@/lib/worker-runtime");
    const { objectKeyFromPath } = await import("@/lib/image-serving");

    const bucket = getProductImagesBucket();
    const missing: string[] = [];
    const uniquePaths = [...new Set(data.paths.filter((p): p is string => Boolean(p)))];

    for (const path of uniquePaths) {
      const key = objectKeyFromPath(path);
      if (!key) {
        missing.push(path); // not even a recognisable shape — can't be resolved
        continue;
      }
      if (!bucket) break; // no binding reachable — can't check, don't guess
      try {
        const found = bucket.head ? await bucket.head(key) : await bucket.get(key);
        if (!found) missing.push(path);
      } catch {
        missing.push(path);
      }
    }
    return { missing };
  });

const productInput = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(300),
  name_en: z.string().trim().max(300).optional().default(""),
  price: z.number().min(0),
  old_price: z.number().min(0),
  stock: z.number().int().min(0),
  category_slug: z.string().max(200).nullable(),
  images: z.array(z.string().max(1000)).max(10),
  description: z.string().max(20000),
  badge: z.string().max(50).nullable().optional(),
  active: z.boolean(),
  featured: z.boolean(),
  sort_order: z.number().int().default(0),
});

export const saveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.input<typeof productInput>) => productInput.parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const row = { ...data, name_en: data.name_en || null, badge: data.badge || null };
    if (data.id) {
      const { error } = await db.from("products").update(row).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    delete (row as any).id;
    const { data: created, error } = await db.from("products").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).from("products").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const categoryInput = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(200),
  name_en: z.string().trim().max(200).optional().default(""),
  image: z.string().max(1000).nullable(),
  description: z.string().max(4000).optional().default(""),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});

export const saveCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.input<typeof categoryInput>) => categoryInput.parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const row = { ...data, name_en: data.name_en || null };
    if (data.id) {
      const { error } = await db.from("categories").update(row).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    delete (row as any).id;
    const { data: created, error } = await db.from("categories").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).from("categories").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listCoupons = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await (context.supabase as any)
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: false });
    return data ?? [];
  });

const couponInput = z.object({
  id: z.string().uuid().optional(),
  code: z.string().trim().min(2).max(40),
  type: z.enum(["percent", "flat"]),
  value: z.number().min(0),
  min_order: z.number().min(0),
  expires_at: z.string().nullable(),
  active: z.boolean(),
});

export const saveCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.input<typeof couponInput>) => couponInput.parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const row = { ...data, code: data.code.toUpperCase(), expires_at: data.expires_at || null };
    if (data.id) {
      const { error } = await db.from("coupons").update(row).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    delete (row as any).id;
    const { data: created, error } = await db.from("coupons").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deleteCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).from("coupons").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listBanners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await (context.supabase as any)
      .from("banners")
      .select("*")
      .order("sort_order", { ascending: true });
    return data ?? [];
  });

const bannerInput = z.object({
  id: z.string().uuid().optional(),
  image: z.string().min(1).max(1000),
  title: z.string().max(200).nullable(),
  subtitle: z.string().max(300).nullable(),
  link: z.string().max(500).nullable(),
  sort_order: z.number().int().default(0),
  active: z.boolean().default(true),
});

export const saveBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: z.input<typeof bannerInput>) => bannerInput.parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const row = { ...data };
    if (data.id) {
      const { error } = await db.from("banners").update(row).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    delete (row as any).id;
    const { data: created, error } = await db.from("banners").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const deleteBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any).from("banners").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Pixel / tracking সেটিং — শুধু Facebook Pixel, TikTok Pixel আর Google Tag Manager
 * পেজ থেকে (scope: "tracking") বদলানো যায়।
 */
export const TRACKING_SETTING_KEYS = [
  "tiktokPixelId",
  "tiktokPixelEnabled",
  "metaPixelId",
  "metaPixelEnabled",
  "gtmId",
  "gtmEnabled",
  "gtmServerUrl",
  "ga4MeasurementId",
] as const;

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { value: Record<string, unknown>; scope?: "tracking" }) =>
    z
      .object({
        value: z.record(z.string(), z.any()),
        scope: z.enum(["tracking"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    // আগে পুরো blob সরাসরি overwrite হতো। Settings / Content পেজ অনেকক্ষণ খোলা
    // রেখে সেভ করলে তাদের পুরনো কপির TikTok Pixel ID দিয়ে নতুনটা মুছে যেত।
    // এখন DB-র বর্তমান মানের উপর merge হয়, আর pixel/tracking key শুধু
    // tracking পেজ থেকেই বদলায়।
    const { data: current, error: readError } = await db
      .from("settings")
      .select("value")
      .eq("key", "shop")
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    const tracking = new Set<string>(TRACKING_SETTING_KEYS);
    const incoming: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data.value)) {
      const isTrackingKey = tracking.has(k);
      if (data.scope === "tracking" ? isTrackingKey : !isTrackingKey) incoming[k] = v;
    }

    const merged: Record<string, unknown> = {
      ...((current?.value ?? {}) as Record<string, unknown>),
      ...incoming,
    };
    // গোপন key কখনো public `settings`-এ রাখা যাবে না (সবাই পড়তে পারে)
    for (const k of Object.keys(merged)) {
      if (/token|secret|api_?key|password/i.test(k)) delete merged[k];
    }

    const { error } = await db
      .from("settings")
      .upsert({ key: "shop", value: merged }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
