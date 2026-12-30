import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { workProjects } from "@/content/projects";

export const metadata: Metadata = {
  title: "Page not found",
  // Next adds its own noindex to 404s; this replaces the root "index, follow"
  robots: { index: false, follow: true },
  alternates: { canonical: null },
};

export default function NotFound() {
  return (
    <section className="container-page flex min-h-svh flex-col justify-center pb-20 pt-32">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent-text">404 · no route matched</p>
      <h1 className="mt-4 text-h1 font-semibold">This page doesn&apos;t exist.</h1>
      <p className="mt-5 max-w-xl text-lead text-muted-foreground">The link may be old or mistyped. These all work:</p>
      <ul className="mt-8 grid max-w-3xl gap-3 sm:grid-cols-2">
        {workProjects.map((p) => (
          <li key={p.slug}>
            <Link
              href={`/work/${p.slug}`}
              className="group flex min-h-14 items-center justify-between gap-4 rounded-2xl border border-line bg-surface-solid/60 px-5 py-3 font-medium transition-colors hover:border-brand/40"
            >
              {p.short}
              <ArrowRight className="size-4 shrink-0 text-accent-text transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/" className="mt-8 inline-flex h-11 w-fit items-center rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90">
        Back to the home page
      </Link>
    </section>
  );
}
