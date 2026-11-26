import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageBackdrop } from "@/components/backdrop/page-backdrop";
import { PageTransition } from "@/components/page-transition";

/**
 * The frame shared by the investment pages: the candle backdrop, the page
 * entrance, a "back" link and a heading that rises in, like the dashboard.
 */
export function PageFrame({
  title,
  description,
  back = { href: "/dashboard", label: "Dashboard" },
  actions,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  back?: { href: string; label: string } | null;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <PageBackdrop />
      <PageTransition>
        <main
          id="main"
          className="mx-auto w-full max-w-5xl space-y-8 px-4 pt-[calc(var(--header-h)+2rem)] pb-16 sm:space-y-10 sm:px-8 sm:pb-24"
        >
          <header className="space-y-4">
            {back && (
              <Link
                href={back.href}
                className="text-muted-foreground hover:text-foreground -ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-sm px-1 text-sm"
              >
                <ArrowLeft className="size-4" aria-hidden />
                {back.label}
              </Link>
            )}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h1 className="type-condensed min-w-0 text-5xl leading-[0.95] font-extrabold wrap-anywhere sm:text-6xl">
                <span className="rise-line">
                  <span>{title}</span>
                </span>
              </h1>
              {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
            </div>
            {description && (
              <div className="text-muted-foreground max-w-2xl text-base leading-relaxed">
                {description}
              </div>
            )}
          </header>
          {children}
        </main>
      </PageTransition>
    </>
  );
}

/** A panel matching the dashboard's section cards. */
export function Panel({
  title,
  description,
  children,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-line bg-card rounded-lg border">
      {title && (
        <header className="border-line border-b px-4 py-4 sm:px-6">
          <h2 className="type-condensed text-2xl leading-none font-bold sm:text-3xl">{title}</h2>
          {description && <p className="text-muted-foreground mt-1.5 text-sm">{description}</p>}
        </header>
      )}
      <div className="p-4 sm:p-6">{children}</div>
    </section>
  );
}
