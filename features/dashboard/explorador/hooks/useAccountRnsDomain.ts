'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetchNonFungibleData } from '@/features/dashboard/services/apiClient';
import {
  extractRnsNftIds,
  pickPrimaryRnsDomain,
  RNS_DOMAIN_RESOURCES,
} from '@/features/dashboard/utils/rns';
import type { GatewayEntityDetails, Network } from '@/features/dashboard/types';

const RNS_COALESCE_MS = 15;
const RNS_NFT_BATCH_LIMIT = 80;

interface RnsWaiter {
  ids: string[];
  resolve: (items: Record<string, unknown>[]) => void;
  reject: (err: unknown) => void;
}

const rnsQueue: Record<Network, RnsWaiter[]> = { mainnet: [], stokenet: [] };
const rnsTimers: Partial<Record<Network, ReturnType<typeof setTimeout>>> = {};

async function fetchRnsBatchWithRetry(
  resource: string,
  ids: string[],
  network: Network,
): Promise<Record<string, unknown>[]> {
  try {
    return await apiFetchNonFungibleData(resource, ids, network);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 429 || (status !== undefined && status >= 500)) {
      await new Promise((r) => setTimeout(r, 500));
      return apiFetchNonFungibleData(resource, ids, network);
    }
    throw err;
  }
}

async function flushRnsQueue(network: Network) {
  delete rnsTimers[network];
  const waiters = rnsQueue[network];
  rnsQueue[network] = [];
  if (waiters.length === 0) return;

  const resource = RNS_DOMAIN_RESOURCES[network];
  const uniqueIds = [...new Set(waiters.flatMap((w) => w.ids))];
  const itemById = new Map<string, Record<string, unknown>>();

  try {
    for (let i = 0; i < uniqueIds.length; i += RNS_NFT_BATCH_LIMIT) {
      const chunk = uniqueIds.slice(i, i + RNS_NFT_BATCH_LIMIT);
      const items = await fetchRnsBatchWithRetry(resource, chunk, network);
      for (const item of items) {
        const id = item.non_fungible_id;
        if (typeof id === 'string') itemById.set(id, item);
      }
    }
    for (const w of waiters) {
      w.resolve(
        w.ids
          .map((id) => itemById.get(id))
          .filter((item): item is Record<string, unknown> => Boolean(item)),
      );
    }
  } catch (err) {
    for (const w of waiters) w.reject(err);
  }
}

function fetchRnsNftDataCoalesced(
  network: Network,
  ids: string[],
): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    rnsQueue[network].push({ ids, resolve, reject });
    rnsTimers[network] ??= setTimeout(() => {
      void flushRnsQueue(network);
    }, RNS_COALESCE_MS);
  });
}

/**
 * Resolves the primary `.xrd` RNS domain held by a Radix account from its
 * already-loaded `entityData`. Coalesces NFT data fetches across cards into a
 * single Gateway request and performs zero extra requests when the account
 * holds no RNS NFTs.
 */
export function useAccountRnsDomain(
  address: string,
  network: Network,
  entityData: GatewayEntityDetails | null | undefined,
): string | null {
  const isAccount = address.startsWith('account_');
  const rnsIds = isAccount ? extractRnsNftIds(entityData, network) : [];
  const rnsResource = RNS_DOMAIN_RESOURCES[network];

  const { data } = useQuery<string | null>({
    queryKey: ['account-rns-domain', address, network, rnsIds.join(',')],
    enabled: isAccount && rnsIds.length > 0 && Boolean(rnsResource),
    queryFn: async () => {
      const items = await fetchRnsNftDataCoalesced(network, rnsIds);
      return pickPrimaryRnsDomain(items, address);
    },
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
  });

  return data ?? null;
}
