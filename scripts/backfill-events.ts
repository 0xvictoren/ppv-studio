// Scan the contract's events once and save them to MongoDB (chain_events, chain_cursor), so the
// site's first History load after a deploy doesn't have to read every block since the deploy.
// Safe to rerun: it resumes from the saved block, and events are upserted.
//
//   MONGODB_URI=... MONGODB_DB=payperwatch npx tsx --conditions=react-server scripts/backfill-events.ts
//
// Chain settings come from NEXT_PUBLIC_* env vars, defaulting to Arc mainnet.
import { env } from "../lib/env";
import { getEvents } from "../lib/server/events";
import { col, mongoEnabled } from "../lib/server/mongo";

(async () => {
  if (!mongoEnabled()) throw new Error("Set MONGODB_URI (and MONGODB_DB) first.");
  const contract = env.ppwAddress.toLowerCase();
  console.log(`chain ${env.chainId}, contract ${contract}, from block ${env.deployBlock}`);
  const t = Date.now();
  const all = await getEvents();
  console.log(`scanned ${all.length} events in ${Math.round((Date.now() - t) / 1000)} s`);
  const cursor = await (await col<{ _id: string; to_block: number }>("chain_cursor")).findOne({ _id: contract });
  const saved = await (await col("chain_events")).countDocuments({ contract });
  console.log(`saved up to block ${cursor?.to_block}, ${saved} events stored`);
  process.exit(0);
})().catch((e) => {
  console.error("FAILED:", e.shortMessage ?? e.message);
  process.exit(1);
});
