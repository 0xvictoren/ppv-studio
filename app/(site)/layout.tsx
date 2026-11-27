import Link from "next/link";
import { Header, SideRail } from "@/components/header";
import { isTestnet } from "@/lib/env";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:p-4 lg:p-5">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <div className="mx-auto min-h-[calc(100vh-40px)] max-w-[1480px] bg-background md:rounded-2xl">
      <Header />
      <div className="flex gap-5 md:px-6">
        <SideRail />
        <main id="main" className="min-w-0 flex-1 pb-6">
          {children}
        </main>
      </div>
      <footer className="mx-4 mt-12 rounded-xl bg-surface md:mx-6">
        <div className="grid gap-8 px-6 py-10 text-sm text-muted-foreground md:grid-cols-[2fr_1fr_1fr_1fr] md:px-8">
          <div>
            <p className="font-medium text-foreground">PayPerWatch</p>
            <p className="mt-2 max-w-xs">Pay by the second, in USDC, only while the video plays. Running on {isTestnet ? "Arc Testnet" : "Arc"}.</p>
          </div>
          <FooterCol title="Watch" links={[["Browse", "/videos"], ["Spendings", "/wallet"], ["How billing works", "/about"], ["Manual", "/manual"]]} />
          <FooterCol title="Create" links={[["Upload", "/upload"], ["Dashboard", "/dashboard"]]} />
          <FooterCol title="Build" links={[["Embed on your site", "/developers"], ["Contract", "/about#contract"], ["Terms", "/terms"], ["Privacy", "/privacy"]]} />
        </div>
      </footer>
      <div className="h-4 md:h-6" />
      </div>
    </div>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <nav aria-label={title}>
      <p className="font-medium text-foreground">{title}</p>
      <ul className="mt-2 space-y-1.5">
        {links.map(([label, href]) => (
          <li key={href}>
            <Link href={href} className="transition-colors duration-200 hover:text-foreground">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
