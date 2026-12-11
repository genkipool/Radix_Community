import logger from '@/lib/logger';
import { getXrdAddress } from '@/features/dashboard/explorador/constants';
import {
    availableFlowResources, classifyDestination, forwardingPattern, summarizeFunds,
    type DestinationHint, type FlowItem, type FundsFlow,
} from '@/features/dashboard/explorador/utils/fundsFlow';
import { withRetry, type Network } from './client';
import { gatewayRestBase } from './validatorList';

/** Transactions per Gateway page, and how many pages an account's flow reads: its latest 300. */
const PAGE = 100;
const FLOW_PAGES = 3;
/** The biggest places the account sent XRD to that are looked into, and how far back each is read. */
const DESTINATIONS_LOOKED_INTO = 3;

type StreamPage = { items?: FlowItem[]; next_cursor?: string | null };

/** Newest first, the pages of an account's transactions with their balance changes. */
async function readTransactions(
    address: string,
    network: Network,
    pages: number,
    filter: Record<string, unknown> = { affected_global_entities_filter: [address] },
): Promise<{ items: FlowItem[]; more: boolean }> {
    const base = gatewayRestBase(network);
    const items: FlowItem[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < pages; i++) {
        const page: StreamPage = await withRetry(async () => {
            const res = await fetch(`${base}/stream/transactions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...filter,
                    opt_ins: { balance_changes: true },
                    limit_per_page: PAGE,
                    ...(cursor ? { cursor } : {}),
                }),
            });
            if (!res.ok) throw Object.assign(new Error(`Gateway ${res.status}`), { status: res.status });
            return res.json() as Promise<StreamPage>;
        });
        items.push(...(page.items ?? []));
        cursor = page.next_cursor ?? undefined;
        if (!cursor) return { items, more: false };
    }
    return { items, more: true };
}

function dedupeItems(lists: FlowItem[][]): FlowItem[] {
    const seen = new Set<string>();
    const out: FlowItem[] = [];
    for (const list of lists) {
        for (const item of list) {
            const key = item.intent_hash;
            if (key) {
                if (seen.has(key)) continue;
                seen.add(key);
            }
            out.push(item);
        }
    }
    return out;
}

/**
 * Reads an entity's transactions for fungible flow analysis.
 * When the latest 300 transactions are crowded out by other activity
 * and older transactions exist, falls back to targeted Gateway manifest filters
 * so real movements of `resource` are still found.
 */
async function readEntityFlowItems(
    address: string,
    network: Network,
    resource: string,
    xrd: string,
    pages: number,
): Promise<{ items: FlowItem[]; more: boolean; availableResources: string[] }> {
    const recent = await readTransactions(address, network, pages);
    const availableResources = availableFlowResources(address, recent.items, xrd);
    if (!availableResources.includes(resource)) availableResources.push(resource);

    if (!recent.more || summarizeFunds(address, recent.items, resource).moved > 0) {
        return { ...recent, availableResources };
    }

    const resourceManifest = await readTransactions(address, network, pages, {
        affected_global_entities_filter: [address],
        manifest_resources_filter: [resource],
    });
    if (summarizeFunds(address, resourceManifest.items, resource).moved > 0) {
        return { ...resourceManifest, availableResources };
    }

    if (address.startsWith('account_')) {
        const [deposited, withdrawn] = await Promise.all([
            readTransactions(address, network, 1, { manifest_accounts_deposited_into_filter: [address] }),
            readTransactions(address, network, 1, { manifest_accounts_withdrawn_from_filter: [address] }),
        ]);
        const combined = dedupeItems([deposited.items, withdrawn.items]);
        if (summarizeFunds(address, combined, resource).moved > 0) {
            return { items: combined, more: deposited.more || withdrawn.more, availableResources };
        }
    }
    return { ...recent, availableResources };
}

export type { DestinationHint };

export interface AccountFunds extends FundsFlow {
    /** The latest transactions were not all of them: the entity has older ones. */
    more: boolean;
}

export async function readFundsFlow(address: string, network: Network, resource?: string): Promise<AccountFunds> {
    const xrd = getXrdAddress(network);
    const targetResource = resource || xrd;
    const { items, more, availableResources } = await shared(
        `raw:${network}:${address}:${targetResource}`,
        () => readEntityFlowItems(address, network, targetResource, xrd, FLOW_PAGES),
    );
    const byResource: Record<string, FundsFlow> = {};
    for (const res of availableResources) {
        byResource[res] = summarizeFunds(address, items, res);
    }
    const primary = byResource[targetResource] ?? summarizeFunds(address, items, targetResource);
    return { ...primary, resource: targetResource, availableResources, byResource, more };
}

/**
 * What an account's biggest destinations do with the XRD they are given: for
 * each, its latest transactions and those of the place it passes the XRD on to.
 * Only applies to `account_` addresses (in pools/components/lockers destinations
 * are users/traders rather than forwarding deposit wallets).
 */
export async function readDestinationHints(address: string, network: Network, resource?: string): Promise<Record<string, DestinationHint>> {
    if (!address.startsWith('account_')) return {};
    const xrd = getXrdAddress(network);
    const targetResource = resource || xrd;
    const { items } = await shared(
        `raw:${network}:${address}:${targetResource}`,
        () => readEntityFlowItems(address, network, targetResource, xrd, FLOW_PAGES),
    );
    const targets = summarizeFunds(address, items, targetResource).counterparties
        .filter(c => c.sent > 0 && c.address.startsWith('account_'))
        .toSorted((a, b) => b.sent - a.sent)
        .slice(0, DESTINATIONS_LOOKED_INTO);

    const entries = await Promise.all(targets.map(async ({ address: target }) => {
        const own = await readTransactions(target, network, 1);
        const pattern = forwardingPattern(target, own.items, targetResource);
        let hubFacts: { senders: number; txs: number } | null = null;
        if (pattern.hub?.startsWith('account_') && pattern.share > 0.7) {
            const hub = await readTransactions(pattern.hub, network, 1);
            hubFacts = { senders: forwardingPattern(pattern.hub, hub.items, targetResource).senders, txs: hub.items.length };
        }
        const hint: DestinationHint = {
            kind: classifyDestination(pattern, hubFacts),
            hub: pattern.hub,
            share: pattern.share,
            hubSenders: hubFacts?.senders ?? 0,
        };
        return [target, hint] as const;
    }));
    return Object.fromEntries(entries);
}

const FRESH_MS = 120_000;
const cache = new Map<string, { at: number; value: unknown }>();
const reading = new Map<string, Promise<unknown>>();

/** One read per key at a time, and the answer kept for two minutes: a crowd on one account asks the Gateway once. */
export async function shared<T>(key: string, read: () => Promise<T>): Promise<T> {
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < FRESH_MS) return cached.value as T;
    let pending = reading.get(key) as Promise<T> | undefined;
    if (!pending) {
        pending = read()
            .then(value => {
                cache.set(key, { at: Date.now(), value });
                // A busy server must not grow this without end.
                if (cache.size > 200) cache.delete(cache.keys().next().value as string);
                return value;
            })
            .catch(err => {
                logger.error({ err, key }, '[fundsFlow] Read failed: %s', err instanceof Error ? err.message : String(err));
                throw err;
            })
            .finally(() => reading.delete(key));
        reading.set(key, pending);
    }
    return pending;
}
