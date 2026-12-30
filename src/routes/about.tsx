import { createFileRoute } from "@tanstack/react-router";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useI18n } from "@/lib/i18n";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbJsonLd, buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/about")({
  head: () =>
    buildSeoHead({
      title: "আমাদের সম্পর্কে — Ahsan Fashion",
      description:
        "Ahsan Fashion বাংলাদেশের একটি বিশ্বস্ত অনলাইন ফ্যাশন ব্র্যান্ড। প্রিমিয়াম পাঞ্জাবি, শাড়ি, কাপল সেট ও গিফট কম্বো সারাদেশে ক্যাশ অন ডেলিভারিতে।",
      path: "/about",
      keywords: "about Ahsan Fashion, Bangladesh online fashion store, আমাদের সম্পর্কে",
    }),
  component: About,
});

function About() {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-background">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "হোম", path: "/" },
          { name: "আমাদের সম্পর্কে", path: "/about" },
        ])}
      />
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-12 animate-fade-in-up">
        <h1 className="mb-6 font-display text-4xl font-bold">{t("about.title")}</h1>
        <div className="space-y-4 text-muted-foreground leading-relaxed">
          <p>{t("about.p1")}</p>
          <p>{t("about.p2")}</p>
          <p>{t("about.p3")}</p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {[
            { n: "10K+", l: t("about.happy") },
            { n: "500+", l: t("about.products") },
            { n: "64", l: t("about.districts") },
          ].map((s, i) => (
            <div
              key={i}
              className="rounded-2xl border bg-card p-6 text-center shadow-card transition hover:-translate-y-1 hover:shadow-elegant"
            >
              <div className="font-display text-4xl font-bold text-gradient">{s.n}</div>
              <div className="mt-1 text-sm text-muted-foreground">{s.l}</div>
            </div>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
