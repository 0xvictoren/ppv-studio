import "server-only";
import { decodeEventLog, type Log } from "viem";
import { ppwAbi, PPW_ADDRESS, type PpwEvent } from "../contract";
import { env, isMock } from "../env";
import * as mock from "../mock/contract";
import { publicClient } from "./chain";
import { col, mongoEnabled } from "./mongo";

// Contract events, normalized to JSON. In real mode we scan logs from the deploy block in
// chunks (the Arc RPC caps eth_getLogs at 10,000 blocks) and cache the result for a short time.
// With MongoDB the scan's progress is saved after every chunk, so serverless cold starts carry on
// from the last scanned block instead of rescanning from the deploy block (which ran into the
// RPC's rate limit once the chain was a few hundred chunks past the deploy).

const CHUNK = 10_000n;
const TTL_MS = 15_000;
const CONTRACT = PPW_ADDRESS.toLowerCase();

type Scanned = { at: number; toBlock: bigint; events: PpwEvent[] };
const g = globalThis as unknown as { __ppwEvents?: Scanned; __ppwScan?: Promise<PpwEvent[]> };

type EventDoc = PpwEvent & { _id: string; contract: string; block: number; log_index: number };
type CursorDoc = { _id: string; to_block: number };

async function scan(): Promise<PpwEvent[]> {
  const cached = g.__ppwEvents;
  if (cached && Date.now() - cached.at < TTL_MS) return cached.events;
  // One scan at a time per instance: concurrent requests wait for the same one.
  g.__ppwScan ??= catchUp().finally(() => {
    g.__ppwScan = undefined;
  });
  return g.__ppwScan;
}

async function catchUp(): Promise<PpwEvent[]> {
  const start = g.__ppwEvents ?? (await loadSaved()) ?? { at: 0, toBlock: env.deployBlock - 1n, events: [] };
  const latest = await publicClient.getBlockNumber();
  const events = start.events.slice();
  let from = start.toBlock + 1n;

  while (from <= latest) {
    const to = from + CHUNK - 1n > latest ? latest : from + CHUNK - 1n;
    const logs = await publicClient.getLogs({ address: PPW_ADDRESS, fromBlock: from, toBlock: to });
    const blockTimes = new Map<bigint, number>();
    const found: { ev: PpwEvent; logIndex: number }[] = [];
    for (const log of logs) {
      const ev = await normalize(log, blockTimes);
      if (ev) found.push({ ev, logIndex: log.logIndex ?? 0 });
    }
    await saveProgress(found, to);
    events.push(...found.map((f) => f.ev));
    // Keep what's done even if a later chunk fails (at: 0 = not fresh, so the next call resumes).
    g.__ppwEvents = { at: 0, toBlock: to, events };
    from = to + 1n;
  }
  g.__ppwEvents = { at: Date.now(), toBlock: latest > start.toBlock ? latest : start.toBlock, events };
  return events;
}

async function loadSaved(): Promise<Scanned | null> {
  if (!mongoEnabled()) return null;
  const cursor = await (await col<CursorDoc>("chain_cursor")).findOne({ _id: CONTRACT });
  if (!cursor) return null;
  const docs = await (await col<EventDoc>("chain_events")).find({ contract: CONTRACT }).sort({ block: 1, log_index: 1 }).toArray();
  const events = docs.map(({ name, args, txHash, blockNumber, timestamp }) => ({ name, args, txHash, blockNumber, timestamp }));
  return { at: 0, toBlock: BigInt(cursor.to_block), events };
}

async function saveProgress(found: { ev: PpwEvent; logIndex: number }[], to: bigint) {
  if (!mongoEnabled()) return;
  if (found.length) {
    // Upserts keyed by tx + log index, so a chunk saved twice (two instances racing) isn't duplicated.
    await (await col<EventDoc>("chain_events")).bulkWrite(
      found.map(({ ev, logIndex }) => {
        const doc: EventDoc = { _id: `${CONTRACT}:${ev.txHash}:${logIndex}`, contract: CONTRACT, block: Number(ev.blockNumber), log_index: logIndex, ...ev };
        return { replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } };
      }),
      { ordered: false },
    );
  }
  // Events first, then the cursor: a crash in between only means rescanning this chunk.
  await (await col<CursorDoc>("chain_cursor")).updateOne({ _id: CONTRACT }, { $max: { to_block: Number(to) } }, { upsert: true });
}

async function normalize(log: Log, blockTimes: Map<bigint, number>): Promise<PpwEvent | null> {
  try {
    const decoded = decodeEventLog({ abi: ppwAbi, data: log.data, topics: log.topics });
    const bn = log.blockNumber!;
    if (!blockTimes.has(bn)) {
      // Arc's RPC returns blockTimestamp on each log; only fetch the block if it's missing.
      const raw = (log as { blockTimestamp?: bigint | string | number | null }).blockTimestamp;
      blockTimes.set(bn, raw != null ? Number(BigInt(raw)) : Number((await publicClient.getBlock({ blockNumber: bn })).timestamp));
    }
    const args: Record<string, string | boolean> = {};
    for (const [k, v] of Object.entries(decoded.args ?? {})) args[k] = typeof v === "boolean" ? v : String(v);
    return { name: decoded.eventName, args, txHash: log.transactionHash!, blockNumber: bn.toString(), timestamp: blockTimes.get(bn)! };
  } catch {
    return null; // event not in our ABI
  }
}

export async function getEvents(filter: { name?: string[]; viewer?: string; creator?: string; videoId?: string } = {}) {
  const all = isMock ? mock.events() : await scan();
  const eq = (a?: string | boolean, b?: string) => typeof a === "string" && !!b && a.toLowerCase() === b.toLowerCase();
  return all.filter(
    (e) =>
      (!filter.name || filter.name.includes(e.name)) &&
      (!filter.viewer || eq(e.args.viewer, filter.viewer)) &&
      (!filter.creator || eq(e.args.creator, filter.creator)) &&
      (!filter.videoId || eq(e.args.videoId, filter.videoId)),
  );
}
