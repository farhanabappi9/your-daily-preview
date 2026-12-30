import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getDashboard } from "@/lib/admin.functions";
import { formatBDT } from "@/lib/products";
import { formatDhakaDateTime } from "@/lib/bd-time";
import { useOrdersRealtime } from "@/lib/use-orders-realtime";
import {
  CalendarDays,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from "lucide-react";

export const Route = createFileRoute("/admin/")({ component: Dashboard });

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

function Dashboard() {
  useOrdersRealtime();

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: () => getDashboard(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">লোড হচ্ছে…</p>;

  if (isError) {
    return (
      <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
        <p className="font-semibold">ড্যাশবোর্ডের ডেটা লোড করা যায়নি</p>
        <p className="text-xs">{error instanceof Error ? error.message : String(error)}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-2 rounded-md border border-destructive/40 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCw className="h-3.5 w-3.5" /> আবার চেষ্টা করুন
        </button>
      </div>
    );
  }

  const orders = data?.orders ?? [];
  const summary = data?.summary;
  const byStatusMap = (data?.byStatus ?? {}) as Record<string, { count: number; value: number }>;
  const daily = (data?.daily ?? []).slice(0, 14);
  const topSold = (data?.topSold ?? []) as { name: string; qty: number; total: number }[];
  const peakDaily = Math.max(1, ...daily.map((d) => d.totalValue));

  const byStatus = Object.keys(STATUS_LABEL).map((s) => ({
    status: s,
    count: byStatusMap[s]?.count ?? 0,
    value: byStatusMap[s]?.value ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">Dashboard</h1>
          {data?.syncedAt && (
            <p className="text-xs text-muted-foreground">
              সর্বশেষ আপডেট: {formatDhakaDateTime(data.syncedAt)} (BD সময় · অটো-আপডেট চালু)
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          রিফ্রেশ
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          icon={Wallet}
          label="সর্বমোট অর্ডার ভ্যালু (সব অর্ডার)"
          value={formatBDT(summary?.totalOrderValue ?? 0)}
          sub={`মোট ${summary?.totalOrdersCount ?? 0} টি অর্ডার · গড় ${formatBDT(Math.round(summary?.avgOrderValue ?? 0))}`}
        />
        <Stat
          icon={TrendingUp}
          label="মোট বিক্রি (বাতিল/রিটার্ন বাদে)"
          value={formatBDT(summary?.activeRevenue ?? 0)}
          sub={`${summary?.activeOrdersCount ?? 0} টি সক্রিয় অর্ডার`}
        />
        <Stat
          icon={CalendarDays}
          label={`আজকের অর্ডার (${summary?.todayKey ?? ""})`}
          value={formatBDT(summary?.todayOrderValue ?? 0)}
          sub={`${summary?.todayOrdersCount ?? 0} টি অর্ডার · সক্রিয় ${formatBDT(summary?.todayActiveValue ?? 0)}`}
        />
        <Stat
          icon={Package}
          label="Pending অর্ডার"
          value={String(summary?.pendingCount ?? 0)}
          sub={`বাতিল/রিটার্ন: ${summary?.cancelledCount ?? 0} টি (${formatBDT(summary?.cancelledValue ?? 0)})`}
        />
      </div>

      <div className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-primary" />
            <h2 className="font-semibold">দিনভিত্তিক অর্ডার ভ্যালু (Day-by-Day)</h2>
          </div>
          <Link to="/admin/reports" className="text-sm text-primary hover:underline">
            সম্পূর্ণ রিপোর্ট
          </Link>
        </div>
        {daily.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">এখনো কোনো অর্ডার নেই।</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-3">তারিখ (BD)</th>
                  <th className="p-3 text-right">অর্ডার</th>
                  <th className="p-3 text-right">মোট অর্ডার ভ্যালু</th>
                  <th className="p-3 text-right">সক্রিয় বিক্রি</th>
                  <th className="hidden w-48 p-3 sm:table-cell">গ্রাফ</th>
                </tr>
              </thead>
              <tbody>
                {daily.map((d) => {
                  const isToday = d.date === summary?.todayKey;
                  return (
                    <tr key={d.date} className={`border-t ${isToday ? "bg-primary/5" : ""}`}>
                      <td className="whitespace-nowrap p-3 font-medium">
                        {d.date}
                        {isToday && (
                          <span className="ml-2 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            আজ
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right">{d.orders}</td>
                      <td className="whitespace-nowrap p-3 text-right font-semibold">
                        {formatBDT(d.totalValue)}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right text-muted-foreground">
                        {formatBDT(d.activeValue)}
                      </td>
                      <td className="hidden p-3 sm:table-cell">
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(3, (d.totalValue / peakDaily) * 100)}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 font-semibold">Order status</h2>
          <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            {byStatus.map((s) => (
              <div
                key={s.status}
                className="flex items-center justify-between gap-2 rounded border px-3 py-2"
              >
                <span>{STATUS_LABEL[s.status]}</span>
                <span className="text-right">
                  <span className="font-semibold">{s.count}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    · {formatBDT(s.value)}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 font-semibold">সবচেয়ে বেশি বিক্রি</h2>
          {topSold.length === 0 ? (
            <p className="text-sm text-muted-foreground">এখনো কোনো বিক্রি নেই।</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {topSold.map((p) => (
                <li
                  key={p.name}
                  className="flex items-center justify-between gap-3 border-b pb-2 last:border-0"
                >
                  <span className="line-clamp-1">{p.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {p.qty} pcs · {formatBDT(p.total)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b p-4">
          <h2 className="font-semibold">সাম্প্রতিক অর্ডার</h2>
          <Link to="/admin/orders" className="text-sm text-primary hover:underline">
            সব দেখুন ({summary?.totalOrdersCount ?? orders.length})
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3">Order</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Total</th>
                <th className="p-3">Status</th>
                <th className="p-3">Date (BD)</th>
              </tr>
            </thead>
            <tbody>
              {orders.slice(0, 10).map((o: any) => (
                <tr key={o.id} className="border-t">
                  <td className="p-3">
                    <Link
                      to="/admin/orders/$id"
                      params={{ id: o.id }}
                      className="text-primary hover:underline"
                    >
                      {o.order_no}
                    </Link>
                  </td>
                  <td className="p-3">
                    {o.customer_name}
                    <div className="text-xs text-muted-foreground">{o.phone}</div>
                  </td>
                  <td className="whitespace-nowrap p-3 font-medium">
                    {formatBDT(Number(o.total) || 0)}
                  </td>
                  <td className="p-3">{STATUS_LABEL[o.status] ?? o.status}</td>
                  <td className="whitespace-nowrap p-3 text-xs text-muted-foreground">
                    {formatDhakaDateTime(o.created_at)}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-muted-foreground">
                    এখনো কোনো অর্ডার নেই।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: any;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="h-4 w-4 shrink-0" /> <span>{label}</span>
      </div>
      <div className="text-2xl font-bold">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
