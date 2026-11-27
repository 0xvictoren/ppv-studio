"use client";

import {
  BarChartIcon,
  CodeIcon,
  Cross2Icon,
  DashboardIcon,
  DownloadIcon,
  HamburgerMenuIcon,
  InfoCircledIcon,
  MoonIcon,
  QuestionMarkCircledIcon,
  SunIcon,
  UploadIcon,
  VideoIcon,
} from "@radix-ui/react-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { ConnectButton } from "@/components/connect-button";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: DashboardIcon },
  { href: "/wallet", label: "Spendings", icon: BarChartIcon },
  { href: "/videos", label: "Browse", icon: VideoIcon },
  { href: "/library", label: "Downloads", icon: DownloadIcon },
  { href: "/developers", label: "Developers", icon: CodeIcon },
  { href: "/manual", label: "Manual", icon: QuestionMarkCircledIcon },
];

const pill = "rounded-full bg-surface";

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);

  return (
    <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl backdrop-saturate-150 md:rounded-t-2xl">
      <div className="flex h-[76px] items-center gap-3 px-4 md:px-6">
        <Link href="/" aria-label="PayPerWatch home" className={cn(pill, "shrink-0 p-1.5 sm:pr-4")}>
          <Logo textClassName="hidden sm:inline" />
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild variant={path.startsWith("/upload") ? "default" : "outline"} className="h-11 gap-1.5 border-0">
            <Link href="/upload" aria-label="Upload a video">
              <UploadIcon />
              <span className="hidden sm:inline">Upload</span>
            </Link>
          </Button>
          <div className="lg:hidden">
            <ThemeToggle />
          </div>
          <ConnectButton />
          <Button variant="outline" size="icon" className="h-11 w-11 border-0 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
            {open ? <Cross2Icon /> : <HamburgerMenuIcon />}
          </Button>
        </div>
      </div>
      <div className={cn("grid overflow-hidden transition-[grid-template-rows] duration-300 ease-apple lg:hidden", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <nav className="min-h-0 px-4 md:px-6" aria-label="Mobile">
          <ul className="mb-3 flex flex-col rounded-xl bg-surface p-2">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  className={cn("flex items-center gap-3 rounded-full px-4 py-3 text-[16px]", path.startsWith(n.href) ? "bg-primary text-primary-foreground" : "text-foreground")}
                  tabIndex={open ? 0 : -1}
                >
                  <n.icon aria-hidden />
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}

/** The vertical icon rail on wide screens: appearance on top, sections in the middle, help at the bottom. */
export function SideRail() {
  const path = usePathname();
  return (
    <aside className="sticky top-[92px] hidden h-[calc(100vh-116px)] w-14 shrink-0 flex-col justify-between lg:flex" aria-label="Shortcuts">
      <div className="flex flex-col gap-4">
        <AppearancePill />
        <nav className={cn(pill, "flex flex-col items-center gap-1.5 p-1.5")} aria-label="Sections">
          {[{ href: "/upload", label: "Upload", icon: UploadIcon }, ...NAV.slice(0, 5)].map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                title={n.label}
                aria-label={n.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "grid size-11 place-items-center rounded-full transition-colors duration-200",
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <n.icon aria-hidden />
              </Link>
            );
          })}
        </nav>
      </div>
      <nav className={cn(pill, "flex flex-col items-center gap-1.5 p-1.5")} aria-label="Help">
        {[
          { href: "/manual", label: "Manual", icon: QuestionMarkCircledIcon },
          { href: "/about", label: "How billing works", icon: InfoCircledIcon },
        ].map((n) => (
          <Link
            key={n.href}
            href={n.href}
            title={n.label}
            aria-label={n.label}
            className={cn(
              "grid size-11 place-items-center rounded-full transition-colors duration-200",
              path.startsWith(n.href) ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <n.icon aria-hidden />
          </Link>
        ))}
      </nav>
    </aside>
  );
}

function useDark() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return { dark: mounted && resolvedTheme === "dark", setTheme };
}

/** Light and dark as two separate buttons, the current one filled. */
function AppearancePill() {
  const { dark, setTheme } = useDark();
  const item = (on: boolean) =>
    cn("grid size-11 place-items-center rounded-full transition-colors duration-200", on ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground");
  return (
    <div className={cn(pill, "flex flex-col items-center gap-1.5 p-1.5")} role="group" aria-label="Appearance">
      <button type="button" className={item(!dark)} onClick={() => setTheme("light")} aria-pressed={!dark} aria-label="Light appearance" title="Light">
        <SunIcon />
      </button>
      <button type="button" className={item(dark)} onClick={() => setTheme("dark")} aria-pressed={dark} aria-label="Dark appearance" title="Dark">
        <MoonIcon />
      </button>
    </div>
  );
}

function ThemeToggle() {
  const { dark, setTheme } = useDark();
  return (
    <Button
      variant="outline"
      size="icon"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light appearance" : "Switch to dark appearance"}
      className="h-11 w-11 border-0 text-muted-foreground hover:text-foreground"
    >
      {/* Both icons stay mounted and cross-fade, so nothing jumps. */}
      <span className="relative size-4">
        <SunIcon className={cn("absolute inset-0 transition-opacity duration-300", dark ? "opacity-100" : "opacity-0")} />
        <MoonIcon className={cn("absolute inset-0 transition-opacity duration-300", dark ? "opacity-0" : "opacity-100")} />
      </span>
    </Button>
  );
}
