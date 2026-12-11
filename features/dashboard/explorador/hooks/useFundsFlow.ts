'use client';

import { useQuery } from '@tanstack/react-query';
import type { Network } from '@/features/dashboard/types';
import type { DestinationHint, FundsFlow } from '../utils/fundsFlow';

export type AccountFunds = FundsFlow & { more: boolean };

async function get<T>(address: string, network: Network, hints: boolean, resource?: string): Promise<T> {
    const params = new URLSearchParams({ address, network });
    if (resource) params.set('resource', resource);
    if (hints) params.set('hints', '1');
    const res = await fetch(`/api/funds-flow?${params.toString()}`);
    if (!res.ok) throw new Error(`API error: ${res.status}`);
    return res.json() as Promise<T>;
}

/** Where an entity's fungible funds (XRD by default) came from and went, over its latest transactions. */
export function useFundsFlow(address: string, network: Network, resource?: string) {
    return useQuery({
        queryKey: ['funds-flow', network, address, resource ?? 'xrd'],
        queryFn: () => get<AccountFunds>(address, network, false, resource),
        staleTime: 120_000,
    });
}

/** What an account's biggest destinations do with the asset: asked once the flow is on screen. */
export function useDestinationHints(address: string, network: Network, enabled: boolean, resource?: string) {
    return useQuery({
        queryKey: ['funds-flow-hints', network, address, resource ?? 'xrd'],
        queryFn: async () => (await get<{ hints: Record<string, DestinationHint> }>(address, network, true, resource)).hints,
        enabled: enabled && address.startsWith('account_'),
        staleTime: 120_000,
        retry: 1,
    });
}
