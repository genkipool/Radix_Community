/**
 * Server-side cache of existing AccountLockers on Mainnet and Stokenet, for the
 * console pickers' "Recent activity" tab. Combines a recent network transaction
 * scan with verified active ecosystem lockers so the "+" picker is never empty
 * even when the visitor's own wallet hasn't touched a locker recently.
 */
import { fetchNames, findLedgerEntities, type LedgerEntity } from '@/features/console/lib/ledger-entities';
import type { GatewayPost } from '@/features/console/lib/resource-holders';
import logger from '@/lib/logger';
import { gatewayPost } from './bases';

export const RECENT_LOCKERS_TTL_S = 10 * 60;
const TTL_MS = RECENT_LOCKERS_TTL_S * 1000;
type Network = 'mainnet' | 'stokenet';

/** Verified active AccountLockers on Mainnet discovered on-ledger. */
const KNOWN_MAINNET_LOCKERS: readonly string[] = [
  'locker_rdx1dpr2m8c7y3ynfj2uwqx67n2v4turcncyu3qvy466l5d2upsc82ffzt',
  'locker_rdx1dr4pfyuccfulqagn0jzkzk7a5h8zmu3f6ztnssnyskgv46d0w7khmv',
  'locker_rdx1dqm9n4varvxk9r06fxf8a8lumj5rqhs3g7gxwl4pnp9psrp9kasxsc',
  'locker_rdx1drxckgmq4wqdh8zvs64dz2065wq4e9q8gfj7kkc8vehnwcxp0lu94d',
];

const cache = new Map<Network, { at: number; lockers: LedgerEntity[] }>();
const inFlight = new Map<Network, Promise<LedgerEntity[]>>();

async function loadLockers(network: Network): Promise<LedgerEntity[]> {
  const post: GatewayPost = <T,>(path: string, body: Record<string, unknown>) =>
    gatewayPost(network, path, body) as Promise<T>;
  const discovered = await findLedgerEntities(post, {
    accounts: [],
    kinds: ['locker'],
    accountPages: 0,
    networkPages: 6,
  }).catch(() => [] as LedgerEntity[]);

  const seeds = network === 'mainnet' ? KNOWN_MAINNET_LOCKERS : [];
  const allAddresses = [...new Set([...discovered.map((d) => d.address), ...seeds])];
  if (allAddresses.length === 0) return [];

  const names = await fetchNames(post, allAddresses).catch(() => ({}) as Record<string, string>);
  return allAddresses
    .map((address): LedgerEntity => ({
      address,
      kind: 'locker',
      name: names[address] ?? discovered.find((d) => d.address === address)?.name ?? '',
      mine: false,
    }))
    .sort((a, b) => Number(!!b.name) - Number(!!a.name) || a.name.localeCompare(b.name));
}

export async function getRecentLockersCached(network: Network): Promise<LedgerEntity[]> {
  const cached = cache.get(network);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.lockers;

  let request = inFlight.get(network);
  if (!request) {
    request = loadLockers(network).finally(() => inFlight.delete(network));
    inFlight.set(network, request);
  }
  try {
    const lockers = await request;
    if (lockers.length > 0 || !cached) cache.set(network, { at: Date.now(), lockers });
  } catch (error) {
    logger.warn({ err: error, network }, '[RecentLockers] refresh failed');
    if (!cached) throw error;
  }
  return cache.get(network)!.lockers;
}
