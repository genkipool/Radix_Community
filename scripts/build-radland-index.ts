/**
 * scripts/build-radland-index.ts
 *
 * Scans RadLand (Kaupa) proposals KVS on Radix Mainnet and writes a compact
 * self-contained index mapping each RadLand membership card local ID to its
 * active (`valid === true`) U128 proposal IDs.
 *
 * Usage: npx tsx scripts/build-radland-index.ts
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const GATEWAY = 'https://mainnet.radixdlt.com';
const RADLAND_COMPONENT = 'component_rdx1crrr97xggxxgraf85xkmxdjlnh476z0a00jwv5cjdfrad5ty9xsdk9';
const RADLAND_PROPOSALS_KVS = 'internal_keyvaluestore_rdx1kq9gj3060ya267wlrfvp6hvkup7efaur496usuql5su6x0rzhcae64';
const BATCH_SIZE = 100;
const CONCURRENCY = 6;
const MAX_RETRIES = 5;

interface GatewayField {
  field_name?: string;
  value?: unknown;
  fields?: GatewayField[];
}

interface KvsDataEntry {
  key?: { programmatic_json?: { value?: string } };
  value?: { programmatic_json?: { fields?: GatewayField[] } };
}

async function postGateway<T>(path: string, body: Record<string, unknown>, attempt = 0): Promise<T> {
  const res = await fetch(`${GATEWAY}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
      const retryAfter = Number(res.headers.get('retry-after') ?? 0);
      const delayMs = retryAfter > 0 ? retryAfter * 1000 : 400 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, delayMs));
      return postGateway<T>(path, body, attempt + 1);
    }
    const text = await res.text().catch(() => '');
    throw new Error(`Gateway ${path} failed (${res.status}): ${text}`);
  }

  return res.json() as Promise<T>;
}

async function main() {
  const entity = await postGateway<{
    ledger_state?: { state_version?: number };
    items?: Array<{ details?: { state?: { fields?: GatewayField[] } } }>;
  }>('/state/entity/details', { addresses: [RADLAND_COMPONENT] });

  const stateVersion = entity.ledger_state?.state_version ?? 0;
  const fields = entity.items?.[0]?.details?.state?.fields ?? [];
  const nextPropRaw = fields.find((f) => f.field_name === 'next_proposal_ndx')?.value;
  const nextProposalNdx = Number(nextPropRaw ?? 0);

  if (!Number.isFinite(nextProposalNdx) || nextProposalNdx <= 0) {
    throw new Error(`Invalid next_proposal_ndx: ${String(nextPropRaw)}`);
  }

  console.log(`RadLand state_version=${stateVersion}, next_proposal_ndx=${nextProposalNdx}`);

  const batches: number[][] = [];
  for (let start = 0; start < nextProposalNdx; start += BATCH_SIZE) {
    const end = Math.min(start + BATCH_SIZE, nextProposalNdx);
    const ids: number[] = [];
    for (let id = start; id < end; id++) ids.push(id);
    batches.push(ids);
  }

  const cardsMap = new Map<string, number[]>();
  let completed = 0;

  async function worker(queue: number[][]) {
    while (queue.length > 0) {
      const batch = queue.shift();
      if (!batch) break;

      const res = await postGateway<{ entries?: KvsDataEntry[] }>('/state/key-value-store/data', {
        key_value_store_address: RADLAND_PROPOSALS_KVS,
        keys: batch.map((id) => ({ key_json: { kind: 'U128', value: String(id) } })),
        ...(stateVersion > 0 ? { at_ledger_state: { state_version: stateVersion } } : {}),
      });

      for (const entry of res.entries ?? []) {
        const entryFields = entry.value?.programmatic_json?.fields ?? [];
        const valid = entryFields.find((f) => f.field_name === 'valid')?.value === true;
        if (!valid) continue;

        const ownerCard = entryFields.find((f) => f.field_name === 'owner')?.fields?.[1]?.value;
        const uuidRaw = entryFields.find((f) => f.field_name === 'uuid')?.value ?? entry.key?.programmatic_json?.value;
        const uuid = Number(uuidRaw);
        if (typeof ownerCard !== 'string' || !ownerCard || !Number.isFinite(uuid)) continue;

        let arr = cardsMap.get(ownerCard);
        if (!arr) {
          arr = [];
          cardsMap.set(ownerCard, arr);
        }
        arr.push(uuid);
      }

      completed++;
      if (completed % 50 === 0 || completed === batches.length) {
        console.log(`Processed ${completed}/${batches.length} batches`);
      }
    }
  }

  const queue = [...batches];
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(queue)));

  const sortedCards: Record<string, number[]> = {};
  for (const card of [...cardsMap.keys()].sort()) {
    sortedCards[card] = [...cardsMap.get(card)!].sort((a, b) => a - b);
  }

  const output = {
    stateVersion,
    nextProposalNdx,
    cards: sortedCards,
  };

  const outPath = join(process.cwd(), 'features', 'console', 'data', 'radland-index.json');
  writeFileSync(outPath, JSON.stringify(output), 'utf8');

  const totalProposals = Object.values(sortedCards).reduce((sum, arr) => sum + arr.length, 0);
  console.log(`Wrote ${outPath}: ${Object.keys(sortedCards).length} cards, ${totalProposals} active proposals.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
