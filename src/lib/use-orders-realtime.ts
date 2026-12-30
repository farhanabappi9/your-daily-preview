import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isSupabaseConfigured, supabase } from "@/integrations/supabase/client";

/**
 * Subscribes to Supabase Realtime changes on `public.orders` so Dashboard,
 * Orders, Reports, and Customers refresh immediately whenever a new order is
 * placed or an existing order is updated/deleted.
 */
export function useOrdersRealtime() {
  const qc = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel("admin-orders-live")
        .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
          void qc.invalidateQueries({ queryKey: ["admin-dashboard"] });
          void qc.invalidateQueries({ queryKey: ["admin-orders"] });
        })
        .subscribe();
    } catch {
      // Realtime unavailable — polling fallback keeps queries fresh
    }
    return () => {
      if (channel) {
        try {
          void supabase.removeChannel(channel);
        } catch {
          // ignore cleanup failure
        }
      }
    };
  }, [qc]);
}
