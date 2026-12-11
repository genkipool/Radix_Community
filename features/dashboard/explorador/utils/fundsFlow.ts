/*
 * Where an account's XRD comes from and where it goes, worked out from the
 * balance changes of its transactions. Pure: the Gateway is read in
 * services/gateway/fundsFlow.ts and only handed over here.
 */

/** The part of a Gateway stream item this reads. */
export interface FlowItem {
    intent_hash?: string | null;
    confirmed_at?: string | null;
    balance_changes?: {
        fungible_balance_changes?: { entity_address: string; resource_address: string; balance_change: string }[];
    } | null;
}

/** One side of the account's dealings with another address. */
export interface Counterparty {
    address: string;
    /** XRD that came from it. */
    received: number;
    /** XRD that went to it. */
    sent: number;
    /** Transactions the two shared with a movement between them. */
    txs: number;
    lastAt: string | null;
}

export interface FundsFlow {
    counterparties: Counterparty[];
    received: number;
    sent: number;
    /** Transactions read, of which the entity moved the selected resource in `moved`. */
    txs: number;
    moved: number;
    /** Newest and oldest transaction read. */
    to: string | null;
    from: string | null;
    /** Fungible resource address summarized (defaults to XRD). */
    resource?: string;
    /** Fungible resources that moved for this entity in the read window, default resource first. */
    availableResources?: string[];
    /** Per-resource summaries computed from the same read window (avoids extra API calls on token switch). */
    byResource?: Record<string, FundsFlow>;
}

/** Movements smaller than this are noise: fee dust, rounding. */
const DUST = 0.01;

interface Leg {
    counterparty: string;
    amount: number;
    /** True when the account is the one that received. */
    incoming: boolean;
    at: string | null;
}

/**
 * The XRD movements of one account, one entry per counterparty of each
 * transaction. A transaction is a set of net balance changes with no pairing
 * between who paid and who was paid, so the account's change is shared out
 * between the opposite-signed changes in proportion to their size: nothing is
 * counted twice when several parties are on the other side.
 */
export function xrdLegs(address: string, items: FlowItem[], xrd: string): Leg[] {
    const legs: Leg[] = [];
    for (const item of items) {
        const changes = (item.balance_changes?.fungible_balance_changes ?? []).filter(c => c.resource_address === xrd);
        const own = changes.filter(c => c.entity_address === address).reduce((sum, c) => sum + Number(c.balance_change), 0);
        if (!Number.isFinite(own) || Math.abs(own) < DUST) continue;
        const opposite = changes.filter(c => c.entity_address !== address && Math.sign(Number(c.balance_change)) === -Math.sign(own));
        const total = opposite.reduce((sum, c) => sum + Math.abs(Number(c.balance_change)), 0);
        if (total === 0) continue;
        for (const other of opposite) {
            legs.push({
                counterparty: other.entity_address,
                amount: Math.abs(own) * (Math.abs(Number(other.balance_change)) / total),
                incoming: own > 0,
                at: item.confirmed_at ?? null,
            });
        }
    }
    return legs;
}

/**
 * Fungible resources that moved for `address` in `items` (above `DUST`),
 * ranked by number of transactions with movement, with `defaultResource` always first.
 */
export function availableFlowResources(address: string, items: FlowItem[], defaultResource: string): string[] {
    const counts = new Map<string, number>();
    for (const item of items) {
        const movedInTx = new Set<string>();
        const sums = new Map<string, number>();
        for (const c of item.balance_changes?.fungible_balance_changes ?? []) {
            if (c.entity_address !== address) continue;
            sums.set(c.resource_address, (sums.get(c.resource_address) ?? 0) + Number(c.balance_change));
        }
        for (const [res, own] of sums) {
            if (Number.isFinite(own) && Math.abs(own) >= DUST) movedInTx.add(res);
        }
        for (const res of movedInTx) {
            counts.set(res, (counts.get(res) ?? 0) + 1);
        }
    }
    const others = [...counts.entries()]
        .filter(([res]) => res !== defaultResource)
        .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([res]) => res);
    return [defaultResource, ...others];
}

/** An entity's counterparties for a given resource, the biggest dealings first. */
export function summarizeFunds(address: string, items: FlowItem[], xrd: string): FundsFlow {
    const byAddress = new Map<string, Counterparty>();
    let moved = 0;
    for (const item of items) {
        const legs = xrdLegs(address, [item], xrd);
        if (legs.length > 0) moved += 1;
        for (const leg of legs) {
            const row = byAddress.get(leg.counterparty) ?? { address: leg.counterparty, received: 0, sent: 0, txs: 0, lastAt: null };
            if (leg.incoming) row.received += leg.amount;
            else row.sent += leg.amount;
            row.txs += 1;
            if (leg.at && (!row.lastAt || leg.at > row.lastAt)) row.lastAt = leg.at;
            byAddress.set(leg.counterparty, row);
        }
    }
    const counterparties = [...byAddress.values()].toSorted((a, b) => (b.received + b.sent) - (a.received + a.sent));
    const dates = items.map(i => i.confirmed_at).filter((d): d is string => !!d).toSorted();
    return {
        counterparties,
        received: counterparties.reduce((sum, c) => sum + c.received, 0),
        sent: counterparties.reduce((sum, c) => sum + c.sent, 0),
        txs: items.length,
        moved,
        to: dates.at(-1) ?? null,
        from: dates.at(0) ?? null,
    };
}

/** What an address does with the XRD it is given: how much it passes on, and to whom. */
export interface ForwardingPattern {
    /** Share of the XRD it received that went to its single biggest destination (0–1). */
    share: number;
    /** That destination. */
    hub: string | null;
    /** Distinct addresses that sent it XRD. */
    senders: number;
    received: number;
}

export function forwardingPattern(address: string, items: FlowItem[], xrd: string): ForwardingPattern {
    const legs = xrdLegs(address, items, xrd);
    const received = legs.filter(l => l.incoming).reduce((sum, l) => sum + l.amount, 0);
    const senders = new Set(legs.filter(l => l.incoming).map(l => l.counterparty));
    const out = new Map<string, number>();
    for (const leg of legs) if (!leg.incoming) out.set(leg.counterparty, (out.get(leg.counterparty) ?? 0) + leg.amount);
    const [hub, amount] = [...out].toSorted((a, b) => b[1] - a[1])[0] ?? [null, 0];
    return { share: received > 0 ? Math.min(1, amount / received) : 0, hub, senders: senders.size, received };
}

/** The thresholds that call a forwarding pattern a collection wallet. */
export const COLLECTOR = { share: 0.7, hubSenders: 10, hubTxs: 100 } as const;

export type DestinationKind =
    /** Passes most of what it gets to one account that many others also feed: how a deposit address behaves. */
    | 'collector'
    /** Passes most of it to something that is not an account: a pool, a validator, a component. */
    | 'onchain'
    | 'other';

/**
 * What the pattern suggests about a destination. It is a pattern and nothing
 * more: nothing on the ledger says an address belongs to an exchange.
 */
export function classifyDestination(pattern: ForwardingPattern, hub: { senders: number; txs: number } | null): DestinationKind {
    if (!pattern.hub || pattern.share <= COLLECTOR.share) return 'other';
    if (!pattern.hub.startsWith('account_')) return 'onchain';
    return hub && hub.senders >= COLLECTOR.hubSenders && hub.txs >= COLLECTOR.hubTxs ? 'collector' : 'other';
}

export interface DestinationHint {
    kind: DestinationKind;
    /** Where it passes the XRD on to, when it does. */
    hub: string | null;
    /** Share of what it received that it passed to that one place (0–1). */
    share: number;
    /** Distinct addresses that fed the hub in what was read of its history. */
    hubSenders: number;
}

/**
 * The flow as a file to keep or analyse elsewhere: every counterparty, not only
 * the ones the tab lists. The destination patterns are included when they had
 * been worked out, and the file says whether that was the case.
 */
function formatExportCounterparties(flow: FundsFlow, hints?: Record<string, DestinationHint>) {
    return flow.counterparties.map(c => ({
        address: c.address,
        received: c.received,
        /** Part of the entity's total received that came from it (0–1). */
        receivedShare: flow.received > 0 ? c.received / flow.received : 0,
        sent: c.sent,
        sentShare: flow.sent > 0 ? c.sent / flow.sent : 0,
        movements: c.txs,
        lastAt: c.lastAt,
        ...(hints?.[c.address]
            ? { destinationPattern: { kind: hints[c.address].kind, passesOnTo: hints[c.address].hub, share: hints[c.address].share, hubDistinctSenders: hints[c.address].hubSenders } }
            : {}),
    }));
}

export function buildFundsFlowExport(
    address: string,
    network: string,
    flow: FundsFlow & { more: boolean },
    hints: Record<string, DestinationHint> | undefined,
    generatedAt: Date,
    assetLabel = 'XRD',
) {
    const allTokens = flow.byResource
        ? Object.fromEntries(
            Object.entries(flow.byResource).map(([res, sub]) => [
                res,
                {
                    withMovement: sub.moved,
                    totals: { received: sub.received, sent: sub.sent },
                    counterparties: formatExportCounterparties(sub, res === flow.resource ? hints : undefined),
                },
            ]),
        )
        : undefined;

    return {
        address,
        network,
        asset: assetLabel,
        ...(flow.resource ? { resource: flow.resource } : {}),
        generatedAt: generatedAt.toISOString(),
        window: { transactions: flow.txs, withXrdMovement: flow.moved, from: flow.from, to: flow.to, olderTransactionsNotIncluded: flow.more },
        totals: { received: flow.received, sent: flow.sent },
        destinationPatternsChecked: hints !== undefined,
        counterparties: formatExportCounterparties(flow, hints),
        ...(allTokens ? { allTokens } : {}),
        notes: 'Counterparties are worked out from each transaction\'s net balance changes; where several are on the other side the amount is shared in proportion. A destination pattern of kind "collector" only describes behaviour (it passes most of what it receives to an account many others also feed); nothing on the ledger says an address belongs to an exchange.',
    };
}

export const FUNDS_FLOW_FILTER_KEYS = [
    'accounts_only',
    'non_accounts_only',
    'exclude_cex',
    'only_known',
    'bidirectional',
    'received_only',
    'sent_only',
] as const;

export type FundsFlowFilterKey = (typeof FUNDS_FLOW_FILTER_KEYS)[number];

export interface FilteredFundsFlowResult {
    counterparties: Counterparty[];
    received: number;
    sent: number;
    showReceived: boolean;
    showSent: boolean;
}

const isAccountCounterparty = (address: string) =>
    address.startsWith('account_') || address.startsWith('rdx1');

export function filterFundsFlow(
    flow: FundsFlow,
    activeFilters: readonly FundsFlowFilterKey[],
    options: {
        isKnownAccount?: (address: string) => boolean;
        isCexAccount?: (address: string) => boolean;
        hints?: Record<string, DestinationHint>;
    } = {},
): FilteredFundsFlowResult {
    const hasIn = activeFilters.includes('received_only');
    const hasOut = activeFilters.includes('sent_only');
    const showReceived = !hasOut || hasIn;
    const showSent = !hasIn || hasOut;

    const wantAccounts = activeFilters.includes('accounts_only');
    const wantNonAccounts = activeFilters.includes('non_accounts_only');
    const excludeCex = activeFilters.includes('exclude_cex');
    const onlyKnown = activeFilters.includes('only_known');
    const bidirectional = activeFilters.includes('bidirectional');

    const counterparties = flow.counterparties.filter((c) => {
        if (wantAccounts && !wantNonAccounts && !isAccountCounterparty(c.address)) return false;
        if (wantNonAccounts && !wantAccounts && isAccountCounterparty(c.address)) return false;
        if (excludeCex && (options.isCexAccount?.(c.address) || options.hints?.[c.address]?.kind === 'collector')) {
            return false;
        }
        if (onlyKnown && !options.isKnownAccount?.(c.address)) return false;
        if (bidirectional && !(c.received > 0 && c.sent > 0)) return false;
        return true;
    });

    return {
        counterparties,
        received: counterparties.reduce((sum, c) => sum + c.received, 0),
        sent: counterparties.reduce((sum, c) => sum + c.sent, 0),
        showReceived,
        showSent,
    };
}
