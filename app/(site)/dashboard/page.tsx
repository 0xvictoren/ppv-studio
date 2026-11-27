"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BarChartIcon,
  CheckIcon,
  CodeIcon,
  EyeOpenIcon,
  InfoCircledIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TimerIcon,
  TrashIcon,
  UploadIcon,
  VideoIcon,
} from "@radix-ui/react-icons";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Address } from "viem";
import { EventsTable } from "@/components/events-table";
import { SettleNowButton } from "@/components/settle-now";
import { SignInGate } from "@/components/sign-in-gate";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle, EmptyState, Input, PageTitle, Skeleton } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/switch";
import { useAppAccount } from "@/lib/client/account";
import { api } from "@/lib/client/api";
import { friendlyError } from "@/lib/client/errors";
import { useEvents, useSettlementStatus, useVideos, type VideoDTO } from "@/lib/client/hooks";
import { readPpw } from "@/lib/client/ppw";
import { useTx } from "@/lib/client/tx";
import type { PpwEvent } from "@/lib/contract";
import { ZERO_ADDRESS } from "@/lib/contract";
import { env } from "@/lib/env";
import { feeOf, PLATFORM_FEE_LABEL, formatMinutes, formatUsdc, MAX_PRICE_PER_HOUR, parseUsdc, toDecimal } from "@/lib/money";
import { cn } from "@/lib/utils";

type Session = { video_id: string; seconds: number; amount: string };

/** What a Settled event paid the creator: delta minus platform fee minus any referral reward. */
const creatorNet = (e: PpwEvent) => BigInt(String(e.args.delta)) - BigInt(String(e.args.fee)) - BigInt(String(e.args.referralAmount ?? "0"));

export default function DashboardPage() {
  const greeting = useGreeting();
  return (
    <div className="container space-y-5">
      <PageTitle title={greeting} subtitle="Your videos, watch time and earnings, updated every 30 seconds." />
      <SignInGate purpose="Sign in to manage your videos and prices.">
        <Dashboard />
      </SignInGate>
    </div>
  );
}

/** Time-of-day greeting, set after mount so the server and browser render the same first frame. */
function useGreeting() {
  const [g, setG] = useState("Welcome back");
  useEffect(() => {
    const h = new Date().getHours();
    setG(h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
  }, []);
  return g;
}

const DAY = 86_400;

function Dashboard() {
  const { address } = useAppAccount() as { address: Address };
  const videos = useVideos({ creator: address });
  const settled = useEvents({ creator: address, name: "Settled" });
  const pending = useQuery({
    queryKey: ["creator-pending", address],
    refetchInterval: 30_000,
    queryFn: () => api<{ pendingTotal: string }>(`/api/receipts?creator=${address}`).then((r) => BigInt(r.pendingTotal)),
  });
  const sessions = useQuery({
    queryKey: ["watch-sessions", "creator", address],
    queryFn: () => api<{ sessions: Session[] }>(`/api/watch-sessions?creator=${address}`).then((r) => r.sessions),
  });
  const [search, setSearch] = useState("");

  const earned = useMemo(() => (settled.data ?? []).reduce((a, e) => a + creatorNet(e), 0n), [settled.data]);
  // Last 30 days against the 30 before, for the change badges.
  const windows = useMemo(() => {
    const now = Date.now() / 1000;
    let cur = 0n;
    let prev = 0n;
    for (const e of settled.data ?? []) {
      const age = now - e.timestamp;
      if (age < 30 * DAY) cur += creatorNet(e);
      else if (age < 60 * DAY) prev += creatorNet(e);
    }
    return { cur, prev };
  }, [settled.data]);
  const daily = useMemo(() => {
    const m = new Map<string, { net: bigint; fee: bigint }>();
    for (const e of settled.data ?? []) {
      const day = new Date(e.timestamp * 1000).toISOString().slice(0, 10);
      const r = m.get(day) ?? { net: 0n, fee: 0n };
      r.net += creatorNet(e);
      r.fee += BigInt(String(e.args.fee));
      m.set(day, r);
    }
    return [...m.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([day, v]) => ({ day: day.slice(5), net: Number(v.net) / 1e6, fee: Number(v.fee) / 1e6 })); // display only
  }, [settled.data]);
  const perVideo = useMemo(() => {
    const m = new Map<string, { seconds: number; amount: bigint }>();
    for (const s of sessions.data ?? []) {
      const r = m.get(s.video_id) ?? { seconds: 0, amount: 0n };
      r.seconds += s.seconds;
      r.amount += BigInt(s.amount);
      m.set(s.video_id, r);
    }
    return m;
  }, [sessions.data]);
  const pendingNet = pending.data !== undefined ? pending.data - feeOf(pending.data) : undefined;
  const watchSeconds = sessions.data?.reduce((a, s) => a + s.seconds, 0);
  const views = videos.data?.reduce((a, v) => a + v.views, 0);
  const topVideos = useMemo(
    () => [...(videos.data ?? [])].sort((a, b) => Number((perVideo.get(b.id)?.amount ?? 0n) - (perVideo.get(a.id)?.amount ?? 0n))).slice(0, 3),
    [videos.data, perVideo],
  );
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = settled.data ?? [];
    return q ? all.filter((e) => e.txHash.toLowerCase().includes(q) || String(e.args.viewer).toLowerCase().includes(q)) : all;
  }, [settled.data, search]);

  const historyError = settled.isError ? "Couldn't load your payment history. Retrying every 30 seconds." : null;
  const money = (v: bigint | undefined, q: { isError: boolean }) => (v !== undefined ? formatUsdc(v, { suffix: false }) : q.isError ? "—" : null);

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {/* Left column: balance and next settlement */}
      <div className="flex flex-col gap-5">
        <Card className="p-5 md:p-6">
          <p className="text-[15px] text-muted-foreground">Total earned <span className="text-[13px]">(USDC)</span></p>
          <div className="mt-1 flex h-11 items-center font-display text-[36px] font-medium tracking-[-0.04em] tabular">
            {money(settled.data ? earned : undefined, settled) ?? <Skeleton className="h-9 w-40" />}
          </div>
          <div className="mt-2 flex min-h-6 items-center gap-2 text-[13px] text-muted-foreground">
            {historyError ? <span className="text-destructive">{historyError}</span> : settled.data && <Change cur={windows.cur} prev={windows.prev} />}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button asChild className="h-12">
              <Link href="/upload">
                <UploadIcon /> Upload
              </Link>
            </Button>
            <Button asChild variant="secondary" className="h-12">
              <Link href="/developers">
                <CodeIcon /> Embed
              </Link>
            </Button>
          </div>
          <div className="mt-5 rounded-lg bg-muted p-3">
            <p className="px-1 pb-3 text-[13px] text-muted-foreground">
              <span className="font-medium text-foreground">Top videos</span>
              <span className="mx-2 text-border" aria-hidden>|</span>
              {videos.data ? `${videos.data.length} in total` : "…"}
            </p>
            {videos.isLoading ? (
              <Skeleton className="h-24 w-full bg-surface" />
            ) : topVideos.length === 0 ? (
              <p className="rounded-md bg-surface px-3 py-6 text-center text-[13px] text-muted-foreground">Upload a video to see it here.</p>
            ) : (
              <ul className="grid grid-cols-3 gap-2">
                {topVideos.map((v) => (
                  <li key={v.id}>
                    <Link href={`/watch/${v.id}`} className="block h-full rounded-md bg-surface p-3 transition-opacity duration-150 hover:opacity-80">
                      <p className="truncate text-[13px] font-medium">{v.title}</p>
                      <p className="mt-2 text-[15px] font-medium tabular">{formatUsdc(perVideo.get(v.id)?.amount ?? 0n, { suffix: false })}</p>
                      <p className="text-[11px] text-muted-foreground">{v.views} views</p>
                      <p className={cn("mt-1 text-[11px]", v.active ? "text-success" : "text-destructive")}>{v.active ? "Live" : "Unpublished"}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <NextSettlement pending={pendingNet} />
      </div>

      {/* Right two columns */}
      <div className="flex flex-col gap-5 lg:col-span-2">
        <div className="grid gap-5 md:grid-cols-2">
          <Card className="grid grid-cols-2 gap-3 p-3">
            <Tile
              featured
              label="Last 30 days"
              icon={<BarChartIcon />}
              value={money(settled.data ? windows.cur : undefined, settled)}
              foot={settled.data && <Change cur={windows.cur} prev={windows.prev} featured />}
            />
            <Tile label="Pending" icon={<TimerIcon />} value={money(pendingNet, pending)} foot="Paid next settlement" />
            <Tile label="Watch time" icon={<EyeOpenIcon />} value={watchSeconds !== undefined ? formatMinutes(watchSeconds) : sessions.isError ? "—" : null} foot="All videos" />
            <Tile label="Views" icon={<VideoIcon />} value={views !== undefined ? String(views) : videos.isError ? "—" : null} foot={videos.data ? `${videos.data.length} videos` : null} />
          </Card>

          <Card className="flex flex-col p-5 md:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-medium tracking-[-0.02em]">Daily earnings</h2>
                <p className="mt-0.5 text-[13px] text-muted-foreground">What each day paid you, and the platform fee</p>
              </div>
            </div>
            <div className="mt-4 flex-1 rounded-lg bg-muted p-3">
              <div className="flex justify-end gap-4 px-1 text-[12px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-primary" aria-hidden /> You
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-accent" aria-hidden /> Fee
                </span>
              </div>
              {settled.isLoading ? (
                <Skeleton className="mt-2 h-48 w-full bg-surface" />
              ) : historyError ? (
                <p className="py-16 text-center text-sm text-destructive">{historyError}</p>
              ) : daily.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted-foreground">Earnings show up here after your first settlement.</p>
              ) : (
                <div className="mt-2 h-48" role="img" aria-label={`Daily earnings for the last ${daily.length} days`}>
                  <ResponsiveContainer>
                    <BarChart data={daily} barCategoryGap="28%">
                      <defs>
                        <pattern id="fee-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <rect width="6" height="6" fill="hsl(var(--accent))" />
                          <line x1="0" y1="0" x2="0" y2="6" stroke="hsl(var(--surface))" strokeOpacity="0.45" strokeWidth="2" />
                        </pattern>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickFormatter={(v) => `$${v}`} width={40} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: "hsl(var(--border) / 0.5)" }}
                        contentStyle={{ background: "hsl(var(--surface))", border: "1px solid hsl(var(--border))", borderRadius: 14, fontSize: 13 }}
                        formatter={(v, name) => [`$${Number(v).toFixed(4)}`, name === "net" ? "You" : "Fee"]}
                      />
                      <Bar dataKey="net" stackId="a" fill="hsl(var(--primary))" radius={[0, 0, 6, 6]} />
                      <Bar dataKey="fee" stackId="a" fill="url(#fee-hatch)" radius={[6, 6, 0, 0]} minPointSize={3} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <div className="mt-3 empty:hidden">
              <SettleNowButton />
            </div>
          </Card>
        </div>

        <Card className="p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[20px] font-medium tracking-[-0.02em]">Recent settlements</h2>
            <div className="relative w-full sm:w-64">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search viewer or tx" aria-label="Search settlements" className="h-10 pl-10 text-sm" />
            </div>
          </div>
          {settled.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : historyError ? (
            <p className="rounded-lg bg-danger-bg px-4 py-6 text-center text-sm text-destructive">{historyError}</p>
          ) : rows.length ? (
            <EventsTable events={rows.slice(0, 50)} perspective="creator" />
          ) : (
            <p className="rounded-lg bg-muted px-4 py-10 text-center text-sm text-muted-foreground">
              {search ? "No settlements match that search." : "No settlements yet. Viewers' payments settle every hour."}
            </p>
          )}
        </Card>
      </div>

      <Card className="lg:col-span-3">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>My videos</CardTitle>
          <Button asChild size="sm" variant="secondary">
            <Link href="/upload">
              <PlusIcon /> Add new
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {videos.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !videos.data?.length ? (
            <EmptyState title="No videos yet" body="Upload your first video and set a price per hour.">
              <Button asChild>
                <Link href="/upload">Upload a video</Link>
              </Button>
            </EmptyState>
          ) : (
            <>
              <MoveAllBanner videos={videos.data} />
              <ul className="divide-y">
                {videos.data.map((v) => (
                  <VideoRow key={v.id} video={v} stats={perVideo.get(v.id)} />
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** The change badge: up or down against the previous 30 days. */
function Change({ cur, prev, featured }: { cur: bigint; prev: bigint; featured?: boolean }) {
  if (prev === 0n) return <span>{cur > 0n ? "First earnings in 60 days" : "No earnings in the last 60 days"}</span>;
  const pct = Number(((cur - prev) * 1000n) / prev) / 10;
  const up = pct >= 0;
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[12px] font-medium tabular",
          featured ? "bg-white/20 text-white" : up ? "bg-success-bg text-success" : "bg-danger-bg text-destructive",
        )}
      >
        {up ? <ArrowUpIcon className="size-3" aria-label="up" /> : <ArrowDownIcon className="size-3" aria-label="down" />}
        {Math.abs(pct)}%
      </span>
      <span>vs previous 30 days</span>
    </span>
  );
}

function Tile({ label, value, foot, icon, featured }: { label: string; value: string | null; foot?: React.ReactNode; icon: React.ReactNode; featured?: boolean }) {
  return (
    <div className={cn("flex min-h-40 flex-col rounded-lg p-4", featured ? "bg-gradient-to-br from-accent to-[hsl(18_92%_62%)] text-accent-foreground" : "bg-muted")}>
      <div className="flex items-start justify-between gap-2">
        <p className={cn("text-[14px]", featured ? "text-white/90" : "text-muted-foreground")}>{label}</p>
        <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full", featured ? "bg-white/20" : "bg-surface text-muted-foreground")}>
          {icon}
        </span>
      </div>
      <div className="mt-auto pt-4 font-display text-[26px] font-medium leading-none tracking-[-0.04em] tabular">
        {value ?? <Skeleton className={cn("h-7 w-20", featured ? "bg-white/25" : "bg-surface")} />}
      </div>
      <div className={cn("mt-2 min-h-5 text-[12px]", featured ? "text-white/85" : "text-muted-foreground")}>{foot}</div>
    </div>
  );
}

/** Progress through the current hour towards the next settlement, and what it will pay. */
function NextSettlement({ pending }: { pending: bigint | undefined }) {
  const status = useSettlementStatus();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const next = status.data ? new Date(status.data.nextRunAt).getTime() : null;
  const left = next && now ? Math.max(0, next - now) : null;
  const pct = left !== null ? Math.min(100, Math.max(4, 100 - (left / 3_600_000) * 100)) : 0;
  return (
    <Card className="p-5 md:p-6">
      <h2 className="text-[18px] font-medium tracking-[-0.02em]">Next settlement</h2>
      <div
        className="hatch mt-4 h-3 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Time until next settlement"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-apple" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-3 text-[13px]">
        <span>
          <span className="font-medium tabular">{pending !== undefined ? formatUsdc(pending) : "…"}</span>
          <span className="text-muted-foreground"> to be paid</span>
        </span>
        <span className="text-muted-foreground tabular">{left !== null ? (left < 60_000 ? "any moment" : `in ${Math.ceil(left / 60_000)} min`) : "…"}</span>
      </div>
      <p className="mt-4 flex gap-2 border-t pt-4 text-[13px] text-muted-foreground">
        <InfoCircledIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>No claim button needed. Earnings go straight to your wallet every hour, minus a {PLATFORM_FEE_LABEL} platform fee.</span>
      </p>
    </Card>
  );
}

function VideoRow({ video, stats }: { video: VideoDTO; stats?: { seconds: number; amount: bigint } }) {
  const { address } = useAppAccount();
  const qc = useQueryClient();
  const priceTx = useTx();
  const activeTx = useTx();
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(video.referrals_enabled);
  const toggleSharing = async (on: boolean) => {
    setSharing(on);
    try {
      await api(`/api/videos/${video.id}`, { method: "PATCH", json: { referralsEnabled: on } });
      await qc.invalidateQueries({ queryKey: ["videos"] });
    } catch {
      setSharing(!on);
    }
  };
  const copyEmbed = async () => {
    await navigator.clipboard.writeText(`<div data-ppw="video" data-video="${video.id}"></div>
<script src="${env.appUrl}/embed.js" async></script>`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const live = useQuery({
    queryKey: ["onchain-video", video.id],
    queryFn: async () => {
      const [creator, price, active] = await readPpw<readonly [string, bigint, boolean]>("videos", [video.id]);
      return { price, active, registered: creator !== "0x0000000000000000000000000000000000000000" };
    },
  });
  const notOnChain = live.data?.registered === false;
  const republishTx = useTx();
  const price = live.data && live.data.price > 0n ? live.data.price : BigInt(video.price_per_hour);
  const active = live.data?.active ?? video.active;
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState(toDecimal(price, 2));
  const next = parseUsdc(draft, 2);
  const invalid = next === null || next <= 0n || next > MAX_PRICE_PER_HOUR;

  const sync = async () => {
    await api(`/api/videos/${video.id}`, { method: "PATCH" }).catch(() => {});
    await Promise.all([live.refetch(), qc.invalidateQueries({ queryKey: ["videos"] })]);
  };

  return (
    <li className="flex flex-col gap-3 py-4 md:flex-row md:flex-wrap md:items-center">
      <Link href={`/watch/${video.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {video.thumbnail_url && <img src={video.thumbnail_url} alt="" className="aspect-video w-28 shrink-0 rounded-md object-cover" />}
        <div className="min-w-0">
          <p className="truncate font-medium">{video.title}</p>
          <p className="text-xs text-muted-foreground">
            {video.views} views · {formatMinutes(stats?.seconds ?? 0)} watched · {formatUsdc(stats?.amount ?? 0n)} watched value
            {!active && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-muted-foreground">Unpublished</span>}
          </p>
        </div>
      </Link>
      {notOnChain && (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-tint px-4 py-3 text-[13px] text-muted-foreground md:basis-full md:order-last">
          <span>PayPerWatch moved to a new contract. Move this video there so people can keep watching. No re-upload: the file, price, stats and transcript stay the same.</span>
          <Button
            size="sm"
            disabled={republishTx.busy}
            onClick={async () => {
              const ok = await republishTx.run(address, [{ label: "Move", fn: "registerVideo", args: [video.id, BigInt(video.price_per_hour)] }], "Moved to the new contract.");
              if (ok) await sync();
            }}
          >
            {republishTx.label("Move to new contract")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <label className="sr-only" htmlFor={`price-${video.id}`}>New price per hour (USDC)</label>
            <Input id={`price-${video.id}`} className="w-24" inputMode="decimal" value={draft} onChange={(e) => setDraft(e.target.value)} aria-invalid={invalid} />
            <span className="text-sm text-muted-foreground">/hr</span>
            <Button
              size="sm"
              disabled={invalid || priceTx.busy}
              onClick={async () => {
                const ok = await priceTx.run(address, [{ label: "Update price", fn: "updatePrice", args: [video.id, next] }], `Price updated to ${formatUsdc(next!)}/hr.`);
                if (ok) {
                  setEditing(false);
                  await sync();
                }
              }}
            >
              {priceTx.label("Save")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={priceTx.busy}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <span className="text-sm font-medium tabular">{formatUsdc(price)}/hr</span>
            <Button size="sm" variant="outline" onClick={() => { setDraft(toDecimal(price, 2)); setEditing(true); }}>
              Edit price
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant={active ? "ghost" : "secondary"}
          disabled={activeTx.busy}
          onClick={async () => {
            const ok = await activeTx.run(address, [{ label: active ? "Unpublish" : "Republish", fn: "setVideoActive", args: [video.id, !active] }], active ? "Video unpublished." : "Video is live again.");
            if (ok) await sync();
          }}
        >
          {activeTx.label(active ? "Unpublish" : "Republish")}
        </Button>
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground" title="Let viewers earn 5% for sharing this video">
          Share and earn
          <Switch checked={sharing} onChange={toggleSharing} label={`Share and earn for ${video.title}`} />
        </label>
        <Button size="sm" variant="ghost" onClick={copyEmbed} aria-label={`Copy embed code for ${video.title}`}>
          {copied ? <CheckIcon /> : <CodeIcon />} {copied ? "Copied" : "Embed"}
        </Button>
        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleting(true)} aria-label={`Delete ${video.title}`}>
          <TrashIcon /> Delete
        </Button>
      </div>
      <DeleteDialog open={deleting} onOpenChange={setDeleting} video={video} activeOnchain={!notOnChain && active} />
    </li>
  );
}

/** After a contract change: one button that moves every video still on the old contract. */
function MoveAllBanner({ videos }: { videos: VideoDTO[] }) {
  const { address } = useAppAccount();
  const qc = useQueryClient();
  const tx = useTx();
  const missing = useQuery({
    queryKey: ["onchain-missing", videos.map((v) => v.id).join()],
    queryFn: async () => {
      const rows = await Promise.all(videos.map(async (v) => ({ v, creator: (await readPpw<readonly [string, bigint, boolean]>("videos", [v.id]))[0] })));
      return rows.filter((r) => r.creator === ZERO_ADDRESS).map((r) => r.v);
    },
  });
  const list = missing.data ?? [];
  if (list.length < 2) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-tint px-4 py-3 text-[13px]">
      <span>
        {list.length} videos are still on the old contract. Move them all with one confirmation per video. Nothing is uploaded again.
      </span>
      <Button
        size="sm"
        disabled={tx.busy}
        onClick={async () => {
          const ok = await tx.run(
            address,
            list.map((v) => ({ label: `Move "${v.title}"`, fn: "registerVideo" as const, args: [v.id, BigInt(v.price_per_hour)] })),
            `Moved ${list.length} videos to the new contract.`,
          );
          await Promise.all(list.map((v) => api(`/api/videos/${v.id}`, { method: "PATCH" }).catch(() => {})));
          await qc.invalidateQueries();
          if (ok) await missing.refetch();
        }}
      >
        {tx.label(`Move all ${list.length}`)}
      </Button>
    </div>
  );
}

/** Delete for good: unpublish onchain first if needed (one confirmation), then remove everything. */
function DeleteDialog({ open, onOpenChange, video, activeOnchain }: { open: boolean; onOpenChange: (o: boolean) => void; video: VideoDTO; activeOnchain: boolean }) {
  const { address } = useAppAccount();
  const qc = useQueryClient();
  const tx = useTx();
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const working = busy || tx.busy;

  async function remove() {
    setBusy(true);
    try {
      if (activeOnchain) {
        const ok = await tx.run(address, [{ label: "Unpublish", fn: "setVideoActive", args: [video.id, false] }], "Unpublished. Deleting…");
        if (!ok) return;
      }
      await api(`/api/videos/${video.id}`, { method: "DELETE" });
      toast.success(`Deleted "${video.title}".`);
      onOpenChange(false);
      await qc.invalidateQueries({ queryKey: ["videos"] });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !working && onOpenChange(o)}
      title="Delete this video?"
      description="This removes it from PayPerWatch for good: the listing, the uploaded file, its stream and its transcript. It can't be undone."
    >
      <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-muted-foreground">
        <li>Money you&apos;ve already earned stays yours, and payments for watching up to now still settle.</li>
        <li>People who downloaded it can keep watching their copy until their 30-day pass ends.</li>
        {activeOnchain && <li>Your wallet will ask you to confirm one transaction to unpublish it first.</li>}
      </ul>
      <label className="mt-5 block text-[13px]" htmlFor={`confirm-${video.id}`}>
        Type <strong>delete</strong> to confirm
      </label>
      <Input id={`confirm-${video.id}`} className="mt-1.5" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} disabled={working} autoComplete="off" />
      <Button variant="destructive" className="mt-4 w-full" disabled={confirmText.trim().toLowerCase() !== "delete" || working} onClick={remove}>
        {tx.busy ? tx.label("") : busy ? "Deleting…" : `Delete "${video.title}"`}
      </Button>
    </Dialog>
  );
}
