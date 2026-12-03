import logger from '@/lib/logger';
import { getXrdAddress } from '@/features/dashboard/explorador/constants';
import { RNS_DOMAIN_RESOURCES } from '@/features/dashboard/utils/rns';
import { GATEWAY_BASES } from './bases';
import { assertNotRateLimited, createScanStore, RateLimited } from './rankingStore';
import type { Network } from './client';

/**
 * Accounts holding at least one RNS `.xrd` domain, ordered by their native XRD balance.
 *
 * The Gateway lists resource holders in order of NFT count rather than XRD wealth, so a
 * progressive background scan (`advanceXrdDomains`) crawls `/extensions/resource-holders/page`,
 * reads `Global` XRD balances in batches of 20, and stores the sorted list in Redis via
 * `createScanStore`. Readers never call the Gateway directly.
 */

const HOLDERS_PAGE = 100;
const PAGES_PER_STEP = 4;
const DETAILS_BATCH = 20;
const REQUEST_GAP_MS = 250;
const STEP_INTERVAL_S = 15;
const FRESH_MS = 12 * 60 * 60 * 1000;

export interface XrdDomainAccount {
  address: string;
  xrd: number;
  domains: number;
}

interface Scan {
  cursor?: string;
  found: XrdDomainAccount[];
}

interface State {
  accounts: XrdDomainAccount[];
  updatedAt?: number;
  scan?: Scan;
}

export interface XrdDomainList {
  accounts: XrdDomainAccount[];
  partial: boolean;
}

interface HolderPageResponse {
  items?: Array<{
    holder_address: string;
    non_fungible_ids_count?: number;
    amount?: string;
  }>;
  next_cursor?: string | null;
}

interface EntityDetailsGlobalResponse {
  items?: Array<{
    address: string;
    fungible_resources?: {
      items?: Array<{
        resource_address: string;
        amount?: string;
      }>;
    };
  }>;
}

const store = createScanStore<State>('xrd_domains');

const byXrdDesc = (accounts: Iterable<XrdDomainAccount>) =>
  [...accounts].toSorted(
    (a, b) => (b.xrd - a.xrd) || (b.domains - a.domains) || a.address.localeCompare(b.address),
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
  if (!res.ok) throw new Error(`Gateway ${res.status}`);
  return res.json() as Promise<T>;
}

async function fetchXrdBalances(
  network: Network,
  addresses: string[],
): Promise<Map<string, number>> {
  const xrdAddress = getXrdAddress(network);
  const balances = new Map<string, number>();

  for (let i = 0; i < addresses.length; i += DETAILS_BATCH) {
    if (i > 0) await wait();
    const chunk = addresses.slice(i, i + DETAILS_BATCH);
    const data = await post<EntityDetailsGlobalResponse>(network, '/state/entity/details', {
      addresses: chunk,
      aggregation_level: 'Global',
    });
    for (const item of data.items ?? []) {
      const xrdItem = item.fungible_resources?.items?.find(
        (f) => f.resource_address === xrdAddress,
      );
      const parsed = xrdItem?.amount ? Number(xrdItem.amount) : 0;
      balances.set(item.address, Number.isFinite(parsed) ? parsed : 0);
    }
  }

  return balances;
}

/** What to show now, and whether another background step should run. Never calls the Gateway. */
export async function readXrdDomains(
  network: Network,
): Promise<XrdDomainList & { wantsStep: boolean }> {
  const state = await store.readShown(network);
  const wantsStep = needsWork(state);
  if (state?.updatedAt) {
    return { accounts: state.accounts, partial: false, wantsStep };
  }
  return { accounts: byXrdDesc(state?.scan?.found ?? []), partial: true, wantsStep };
}

/**
 * Advances the `.xrd` domain holders scan by a few pages — or restarts it when stale.
 * Safe to call repeatedly: guarded by `shouldTry` + distributed lock (`takeLock`).
 */
export async function advanceXrdDomains(
  network: Network,
): Promise<'fresh' | 'busy' | 'advanced' | 'finished' | 'rate-limited' | 'failed'> {
  if (!needsWork(await store.readShown(network))) return 'fresh';
  if (!store.shouldTry(network, STEP_INTERVAL_S)) return 'busy';
  const before = await store.read(network);
  if (!needsWork(before)) return 'fresh';
  if (!(await store.takeLock(network, STEP_INTERVAL_S))) return 'busy';

  try {
    const rnsResource = RNS_DOMAIN_RESOURCES[network];
    let scan: Scan = before?.scan ?? { found: [] };
    const found = new Map(scan.found.map((a) => [a.address, a]));
    let { cursor } = scan;
    let finished = false;
    let limited: RateLimited | null = null;

    try {
      for (let n = 0; n < PAGES_PER_STEP; n++) {
        if (n > 0) await wait();
        const page = await post<HolderPageResponse>(network, '/extensions/resource-holders/page', {
          resource_address: rnsResource,
          limit_per_page: HOLDERS_PAGE,
          ...(cursor ? { cursor } : {}),
        });

        const accountItems = (page.items ?? []).filter((item) =>
          item.holder_address.startsWith('account_'),
        );
        if (accountItems.length > 0) {
          await wait();
          const balances = await fetchXrdBalances(
            network,
            accountItems.map((i) => i.holder_address),
          );
          for (const item of accountItems) {
            const domains =
              item.non_fungible_ids_count ??
              (item.amount ? Number(item.amount) : 1);
            found.set(item.holder_address, {
              address: item.holder_address,
              xrd: balances.get(item.holder_address) ?? 0,
              domains: Number.isFinite(domains) ? domains : 1,
            });
          }
        }

        cursor = page.next_cursor ?? undefined;
        if (!cursor) {
          finished = true;
          break;
        }
        scan = { cursor, found: [...found.values()] };
      }
    } catch (err) {
      if (!(err instanceof RateLimited)) throw err;
      limited = err;
    }

    const sorted = byXrdDesc(found.values());
    if (finished) {
      await store.write(network, { accounts: sorted, updatedAt: Date.now() });
      logger.info(
        { network, accounts: sorted.length },
        '[Rankings] XRD domain holders list complete',
      );
      return 'finished';
    }

    await store.write(network, {
      accounts: before?.accounts ?? [],
      updatedAt: before?.updatedAt,
      scan: { cursor, found: sorted },
    });
    if (limited) {
      await store.extendLock(network, limited.retryAfter + 5);
      logger.warn(
        { network, retryAfter: limited.retryAfter },
        '[Rankings] Gateway asked to slow down during XRD domain scan',
      );
      return 'rate-limited';
    }
    return 'advanced';
  } catch (err) {
    if (err instanceof RateLimited) {
      await store.extendLock(network, err.retryAfter + 5);
      return 'rate-limited';
    }
    logger.error({ err, network }, '[Rankings] XRD domain scan step failed');
    return 'failed';
  }
}
