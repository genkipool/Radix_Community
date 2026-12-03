import logger from '@/lib/logger';
import { getXrdAddress } from '@/features/dashboard/explorador/constants';
import { GOVERNANCE_SYSTEMS } from '@/features/governance/config/systems';
import { GATEWAY_BASES } from './bases';
import { assertNotRateLimited, createScanStore, RateLimited } from './rankingStore';
import type { Network } from './client';

/**
 * Accounts configured as Radix dApp definitions (`metadata.account_type === 'dapp definition'`).
 *
 * The Gateway offers no global index of accounts filtered by metadata, and many
 * dApp definitions hold 0 XRD, so a slow progressive scan (`advanceDappDefinitions`,
 * cached for 24h in Redis) collects candidate entity addresses from ecosystem registries,
 * inspects their `dapp_definition`/`dapp_definitions` metadata, and verifies `account_type`,
 * `name`, claimed count, and Global XRD balance in batches of 20.
 *
 * Each step interleaves discovery batches with verification batches so the very first
 * step immediately produces verified dApp definition accounts rather than returning [].
 */

const BATCHES_PER_STEP = 6;
const DISCOVER_BATCHES_PER_STEP = 3;
const DETAILS_BATCH = 20;
const REQUEST_GAP_MS = 250;
const STEP_INTERVAL_S = 15;
const FRESH_MS = 24 * 60 * 60 * 1000;
const MAX_OCISWAP_PAGES = 6;
const SEED_FETCH_TIMEOUT_MS = 8_000;

const SEED_DAPP_DEFINITIONS: Record<Network, readonly string[]> = {
  mainnet: ['account_rdx1283533slsjtx5r5efdj8c9864vsrg3p3vrw9cr25qyq8f0adlvvuc7'],
  stokenet: ['account_tdx_2_129grv2vv4q3w7aqzzwesc5k0xp4lg5dj4p78q80ca79rj5rct8mujk'],
};

const DEFIPLAZA_ADDRESS_FIELDS = [
  'baseToken',
  'quoteToken',
  'dexAddress',
  'address',
  'baseAddress',
  'quoteAddress',
  'componentAddress',
] as const;

export interface DappDefinitionAccount {
  address: string;
  name: string;
  claimed: number;
  xrd: number;
}

export interface DappDefinitionList {
  accounts: DappDefinitionAccount[];
  partial: boolean;
  wantsStep: boolean;
}

interface Scan {
  sources: string[];
  sourceIndex: number;
  candidates: string[];
  verifyIndex: number;
  found: DappDefinitionAccount[];
}

interface State {
  accounts: DappDefinitionAccount[];
  updatedAt?: number;
  scan?: Scan;
}

interface MetadataEntry {
  key: string;
  value?: {
    typed?: {
      type?: string;
      value?: unknown;
      values?: unknown[];
    };
  };
}

interface EntityDetailsItem {
  address: string;
  explicit_metadata?: {
    items?: MetadataEntry[];
  };
  fungible_resources?: {
    items?: Array<{
      resource_address: string;
      amount?: string;
    }>;
  };
}

interface EntityDetailsResponse {
  items?: EntityDetailsItem[];
}

interface OciswapTokensResponse {
  data?: Array<{ address?: unknown }>;
  next_cursor?: string | number | null;
}

class GatewayHttpError extends Error {
  constructor(readonly status: number) {
    super(`Gateway ${status}`);
  }
}

const store = createScanStore<State>('dapp_defs_v2');

const isNetworkAccount = (network: Network, value: unknown): value is string =>
  typeof value === 'string' &&
  value.startsWith(network === 'stokenet' ? 'account_tdx_2_1' : 'account_rdx1');

const sortDappDefinitions = (accounts: Iterable<DappDefinitionAccount>): DappDefinitionAccount[] =>
  [...accounts].toSorted(
    (a, b) =>
      Number(Boolean(b.name)) - Number(Boolean(a.name)) ||
      b.claimed - a.claimed ||
      b.xrd - a.xrd ||
      a.name.localeCompare(b.name) ||
      a.address.localeCompare(b.address),
  );

const needsWork = (state: State | null, now = Date.now()) =>
  !state || !!state.scan || !state.updatedAt || now - state.updatedAt > FRESH_MS;

const wait = () => new Promise((resolve) => setTimeout(resolve, REQUEST_GAP_MS));

async function post<T>(network: Network, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${GATEWAY_BASES[network]}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  assertNotRateLimited(res);
  if (!res.ok) throw new GatewayHttpError(res.status);
  return res.json() as Promise<T>;
}

/**
 * Fetches `/state/entity/details` for a batch of addresses, bisecting on HTTP 400 so
 * a single malformed address in third-party metadata never aborts the whole batch.
 */
async function fetchEntityDetailsBatch(
  network: Network,
  addresses: string[],
  bodyWithoutAddresses: Record<string, unknown>,
): Promise<EntityDetailsItem[]> {
  if (addresses.length === 0) return [];
  try {
    const res = await post<EntityDetailsResponse>(network, '/state/entity/details', {
      addresses,
      ...bodyWithoutAddresses,
    });
    return res.items ?? [];
  } catch (err) {
    if (err instanceof GatewayHttpError && err.status === 400) {
      if (addresses.length === 1) {
        logger.warn({ network, address: addresses[0] }, '[Rankings] Skipping invalid entity address');
        return [];
      }
      const mid = Math.ceil(addresses.length / 2);
      const left = await fetchEntityDetailsBatch(network, addresses.slice(0, mid), bodyWithoutAddresses);
      await wait();
      const right = await fetchEntityDetailsBatch(network, addresses.slice(mid), bodyWithoutAddresses);
      return [...left, ...right];
    }
    throw err;
  }
}

async function fetchMainnetEcosystemSources(): Promise<string[]> {
  const sources = new Set<string>();

  try {
    let cursor: string | number | undefined;
    for (let page = 0; page < MAX_OCISWAP_PAGES; page++) {
      const qs = cursor !== undefined
        ? `limit=100&order=rank&direction=asc&cursor=${encodeURIComponent(String(cursor))}`
        : 'limit=100&order=rank&direction=asc';
      const res = await fetch(`https://api.ociswap.com/tokens?${qs}`, {
        signal: AbortSignal.timeout(SEED_FETCH_TIMEOUT_MS),
        cache: 'no-store',
      });
      if (!res.ok) break;
      const payload = (await res.json()) as OciswapTokensResponse;
      for (const item of payload.data ?? []) {
        if (typeof item.address === 'string' && item.address.startsWith('resource_rdx1')) {
          sources.add(item.address);
        }
      }
      if (payload.next_cursor === null || payload.next_cursor === undefined || payload.next_cursor === '') {
        break;
      }
      cursor = payload.next_cursor;
    }
  } catch {
    // Best-effort seed source; governance & DefiPlaza seeds continue cleanly.
  }

  try {
    const res = await fetch('https://radix.defiplaza.net/api/pairs', {
      signal: AbortSignal.timeout(SEED_FETCH_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (res.ok) {
      const payload = (await res.json()) as
        | Array<Record<string, unknown>>
        | { data?: Array<Record<string, unknown>>; pairs?: Array<Record<string, unknown>> };
      const rows = Array.isArray(payload)
        ? payload
        : (payload.data ?? payload.pairs ?? []);
      for (const row of rows) {
        for (const field of DEFIPLAZA_ADDRESS_FIELDS) {
          const val = row[field];
          if (
            typeof val === 'string' &&
            (val.startsWith('resource_rdx1') || val.startsWith('component_rdx1'))
          ) {
            sources.add(val);
          }
        }
      }
    }
  } catch {
    // Best-effort seed source; continue with already collected seeds.
  }

  return [...sources];
}

async function collectSeeds(
  network: Network,
): Promise<{ sources: string[]; candidates: string[] }> {
  const sources = new Set<string>(
    GOVERNANCE_SYSTEMS.filter((s) => s.network === network).map((s) => s.component),
  );
  if (network === 'mainnet') {
    for (const addr of await fetchMainnetEcosystemSources()) {
      sources.add(addr);
    }
  }

  const candidates = new Set<string>(SEED_DAPP_DEFINITIONS[network]);
  return { sources: [...sources], candidates: [...candidates] };
}

function extractDappCandidates(
  network: Network,
  items: MetadataEntry[] | undefined,
  candidates: Set<string>,
): void {
  for (const entry of items ?? []) {
    const typed = entry.value?.typed;
    if (!typed) continue;
    if (
      entry.key === 'dapp_definition' &&
      typed.type === 'GlobalAddress' &&
      isNetworkAccount(network, typed.value)
    ) {
      candidates.add(typed.value);
    } else if (entry.key === 'dapp_definitions' && Array.isArray(typed.values)) {
      for (const val of typed.values) {
        if (isNetworkAccount(network, val)) {
          candidates.add(val);
        }
      }
    }
  }
}

function parseVerifiedDappDefinition(
  network: Network,
  item: EntityDetailsItem,
  xrdAddress: string,
): DappDefinitionAccount | null {
  if (!isNetworkAccount(network, item.address)) return null;

  const meta = new Map<string, MetadataEntry['value']>();
  for (const entry of item.explicit_metadata?.items ?? []) {
    meta.set(entry.key, entry.value);
  }

  const accountTypeTyped = meta.get('account_type')?.typed;
  if (
    accountTypeTyped?.type !== 'String' ||
    typeof accountTypeTyped.value !== 'string' ||
    accountTypeTyped.value.trim().toLowerCase() !== 'dapp definition'
  ) {
    return null;
  }

  const nameTyped = meta.get('name')?.typed;
  const name =
    nameTyped?.type === 'String' && typeof nameTyped.value === 'string'
      ? nameTyped.value.trim()
      : '';

  const claimedEntities = meta.get('claimed_entities')?.typed?.values;
  const claimedWebsites = meta.get('claimed_websites')?.typed?.values;
  const claimed =
    (Array.isArray(claimedEntities) ? claimedEntities.length : 0) +
    (Array.isArray(claimedWebsites) ? claimedWebsites.length : 0);

  const xrdItem = item.fungible_resources?.items?.find(
    (f) => f.resource_address === xrdAddress,
  );
  const parsedXrd = xrdItem?.amount ? Number(xrdItem.amount) : 0;

  return {
    address: item.address,
    name,
    claimed,
    xrd: Number.isFinite(parsedXrd) ? parsedXrd : 0,
  };
}

/** What to show now, and whether another background step should run. Never calls the Gateway. */
export async function readDappDefinitions(
  network: Network,
): Promise<DappDefinitionList> {
  const state = await store.readShown(network);
  const wantsStep = needsWork(state);
  if (state?.updatedAt) {
    return { accounts: state.accounts, partial: false, wantsStep };
  }
  return {
    accounts: sortDappDefinitions(state?.scan?.found ?? []),
    partial: true,
    wantsStep,
  };
}

/**
 * Advances the dApp definitions discovery & verification scan by a few interleaved
 * batches, or restarts it once stale (every 24h).
 */
export async function advanceDappDefinitions(
  network: Network,
): Promise<'fresh' | 'busy' | 'advanced' | 'finished' | 'rate-limited' | 'failed'> {
  if (!needsWork(await store.readShown(network))) return 'fresh';
  if (!store.shouldTry(network, STEP_INTERVAL_S)) return 'busy';
  const before = await store.read(network);
  if (!needsWork(before)) return 'fresh';
  if (!(await store.takeLock(network, STEP_INTERVAL_S))) return 'busy';

  try {
    let scan: Scan;
    if (before?.scan) {
      scan = {
        ...before.scan,
        sources: [...before.scan.sources],
        candidates: [...before.scan.candidates],
        found: [...before.scan.found],
      };
    } else {
      const { sources, candidates } = await collectSeeds(network);
      scan = {
        sources,
        sourceIndex: 0,
        candidates,
        verifyIndex: 0,
        found: [],
      };
    }

    const candidates = new Set<string>(scan.candidates);
    const foundMap = new Map<string, DappDefinitionAccount>(
      scan.found.map((acc) => [acc.address, acc]),
    );
    const xrdAddress = getXrdAddress(network);
    let batchesUsed = 0;
    let discoverUsed = 0;
    let madeProgress = false;
    let limited: RateLimited | null = null;

    try {
      while (
        scan.sourceIndex < scan.sources.length &&
        discoverUsed < DISCOVER_BATCHES_PER_STEP &&
        batchesUsed < BATCHES_PER_STEP
      ) {
        const chunk = scan.sources.slice(scan.sourceIndex, scan.sourceIndex + DETAILS_BATCH);
        if (chunk.length === 0) break;
        if (batchesUsed > 0) await wait();

        const items = await fetchEntityDetailsBatch(network, chunk, {
          opt_ins: { explicit_metadata: ['dapp_definitions', 'dapp_definition'] },
        });
        for (const item of items) {
          extractDappCandidates(network, item.explicit_metadata?.items, candidates);
        }

        scan.sourceIndex += chunk.length;
        scan.candidates = [...candidates];
        batchesUsed += 1;
        discoverUsed += 1;
        madeProgress = true;
      }

      if (scan.sourceIndex >= scan.sources.length) {
        scan.sources = [];
        scan.sourceIndex = 0;
      }

      while (scan.verifyIndex < scan.candidates.length && batchesUsed < BATCHES_PER_STEP) {
        const chunk = scan.candidates.slice(scan.verifyIndex, scan.verifyIndex + DETAILS_BATCH);
        if (chunk.length === 0) break;
        if (batchesUsed > 0) await wait();

        const items = await fetchEntityDetailsBatch(network, chunk, {
          aggregation_level: 'Global',
          opt_ins: {
            explicit_metadata: ['account_type', 'name', 'claimed_entities', 'claimed_websites'],
          },
        });
        for (const item of items) {
          const verified = parseVerifiedDappDefinition(network, item, xrdAddress);
          if (verified) foundMap.set(verified.address, verified);
        }

        scan.verifyIndex += chunk.length;
        scan.found = sortDappDefinitions(foundMap.values());
        batchesUsed += 1;
        madeProgress = true;
      }
    } catch (err) {
      if (!(err instanceof RateLimited)) throw err;
      limited = err;
    }

    const sorted = sortDappDefinitions(foundMap.values());
    const finished =
      scan.sources.length === 0 && scan.verifyIndex >= scan.candidates.length;

    if (finished && !limited) {
      await store.write(network, { accounts: sorted, updatedAt: Date.now() });
      logger.info(
        { network, accounts: sorted.length },
        '[Rankings] dApp definitions list complete',
      );
      return 'finished';
    }

    if (madeProgress || !before?.scan) {
      scan.candidates = [...candidates];
      scan.found = sorted;
      await store.write(network, {
        accounts: before?.accounts ?? [],
        updatedAt: before?.updatedAt,
        scan,
      });
    }

    if (limited) {
      await store.extendLock(network, limited.retryAfter + 5);
      logger.warn(
        { network, retryAfter: limited.retryAfter },
        '[Rankings] Gateway asked to slow down during dApp definitions scan',
      );
      return 'rate-limited';
    }

    return 'advanced';
  } catch (err) {
    if (err instanceof RateLimited) {
      await store.extendLock(network, err.retryAfter + 5);
      return 'rate-limited';
    }
    logger.error({ err, network }, '[Rankings] dApp definitions scan step failed');
    return 'failed';
  }
}
