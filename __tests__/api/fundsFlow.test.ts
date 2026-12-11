import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { availableFlowResources, buildFundsFlowExport, classifyDestination, filterFundsFlow, forwardingPattern, summarizeFunds, xrdLegs, type FlowItem, type FundsFlow } from '@/features/dashboard/explorador/utils/fundsFlow';

vi.mock('@/lib/logger', () => ({ default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const XRD = 'resource_rdx1tknxxxxxxxxxradxrdxxxxxxxxx009923554798xxxxxxxxxradxrd';
const ME = 'account_rdx1me';
const tx = (at: string, ...changes: [string, number, string?][]): FlowItem => ({
    confirmed_at: at,
    balance_changes: { fungible_balance_changes: changes.map(([entity_address, amount, resource_address]) => ({ entity_address, resource_address: resource_address ?? XRD, balance_change: String(amount) })) },
});

describe('xrdLegs', () => {
    it('shares the account change between the parties on the other side, in proportion', () => {
        const legs = xrdLegs(ME, [tx('2026-01-01', [ME, 100], ['account_rdx1a', -75], ['account_rdx1b', -25])], XRD);
        expect(legs.map(l => [l.counterparty, l.amount, l.incoming])).toEqual([['account_rdx1a', 75, true], ['account_rdx1b', 25, true]]);
    });

    it('ignores other resources, dust and transactions the account did not move XRD in', () => {
        const items = [
            tx('2026-01-01', [ME, 5, 'resource_rdx1other'], ['account_rdx1a', -5, 'resource_rdx1other']),
            tx('2026-01-02', [ME, 0.001], ['account_rdx1a', -0.001]),
            tx('2026-01-03', ['account_rdx1a', 10], ['account_rdx1b', -10]),
        ];
        expect(xrdLegs(ME, items, XRD)).toEqual([]);
    });
});

describe('summarizeFunds', () => {
    it('totals what came in and went out per counterparty, the biggest dealings first', () => {
        const items = [
            tx('2026-01-03', [ME, -40], ['account_rdx1b', 40]),
            tx('2026-01-02', [ME, 10], ['account_rdx1a', -10]),
            tx('2026-01-01', [ME, 100], ['account_rdx1a', -100]),
        ];
        const flow = summarizeFunds(ME, items, XRD);
        expect(flow.counterparties).toEqual([
            { address: 'account_rdx1a', received: 110, sent: 0, txs: 2, lastAt: '2026-01-02' },
            { address: 'account_rdx1b', received: 0, sent: 40, txs: 1, lastAt: '2026-01-03' },
        ]);
        expect(flow).toMatchObject({ received: 110, sent: 40, txs: 3, moved: 3, from: '2026-01-01', to: '2026-01-03' });
    });
});

describe('forwardingPattern and classifyDestination', () => {
    // An address that is fed by many and passes it all to one place.
    const fed = Array.from({ length: 12 }, (_, i) => tx(`2026-01-${10 + i}`, ['account_rdx1dep', 10], [`account_rdx1s${i}`, -10]));
    const passes = tx('2026-02-01', ['account_rdx1dep', -120], ['account_rdx1hub', 120]);

    it('measures how much of what an address receives it passes to its biggest destination', () => {
        const pattern = forwardingPattern('account_rdx1dep', [passes, ...fed], XRD);
        expect(pattern).toMatchObject({ hub: 'account_rdx1hub', share: 1, senders: 12, received: 120 });
    });

    it('calls it a collector only when the hub is an account many others feed', () => {
        const pattern = forwardingPattern('account_rdx1dep', [passes, ...fed], XRD);
        expect(classifyDestination(pattern, { senders: 12, txs: 100 })).toBe('collector');
        expect(classifyDestination(pattern, { senders: 3, txs: 100 })).toBe('other');
        expect(classifyDestination(pattern, { senders: 12, txs: 20 })).toBe('other');
        expect(classifyDestination(pattern, null)).toBe('other');
    });

    it('says on-chain when it passes the XRD to something that is not an account, and other when it keeps it', () => {
        const toPool = tx('2026-02-01', ['account_rdx1dep', -120], ['pool_rdx1p', 120]);
        expect(classifyDestination(forwardingPattern('account_rdx1dep', [toPool, ...fed], XRD), null)).toBe('onchain');
        expect(classifyDestination(forwardingPattern('account_rdx1dep', fed, XRD), null)).toBe('other');
    });
});

describe('buildFundsFlowExport', () => {
    const flow = {
        ...summarizeFunds(ME, [tx('2026-01-03', [ME, -40], ['account_rdx1b', 40]), tx('2026-01-01', [ME, 100], ['account_rdx1a', -100])], XRD),
        more: true,
    };
    const now = new Date('2026-02-01T00:00:00.000Z');

    it('lists every counterparty with the window and totals, and says the patterns were not checked yet', () => {
        const file = buildFundsFlowExport(ME, 'mainnet', flow, undefined, now);
        expect(file).toMatchObject({
            address: ME, network: 'mainnet', asset: 'XRD', generatedAt: '2026-02-01T00:00:00.000Z',
            window: { transactions: 2, from: '2026-01-01', to: '2026-01-03', olderTransactionsNotIncluded: true },
            totals: { received: 100, sent: 40 },
            destinationPatternsChecked: false,
        });
        expect(file.counterparties).toEqual([
            { address: 'account_rdx1a', received: 100, receivedShare: 1, sent: 0, sentShare: 0, movements: 1, lastAt: '2026-01-01' },
            { address: 'account_rdx1b', received: 0, receivedShare: 0, sent: 40, sentShare: 1, movements: 1, lastAt: '2026-01-03' },
        ]);
    });

    it('adds the destination pattern of a counterparty once it was worked out', () => {
        const hints = { account_rdx1b: { kind: 'collector' as const, hub: 'account_rdx1hub', share: 0.9, hubSenders: 14 } };
        const file = buildFundsFlowExport(ME, 'mainnet', flow, hints, now);
        expect(file.destinationPatternsChecked).toBe(true);
        expect(file.counterparties[1]).toMatchObject({ destinationPattern: { kind: 'collector', passesOnTo: 'account_rdx1hub', share: 0.9, hubDistinctSenders: 14 } });
        expect(file.counterparties[0]).not.toHaveProperty('destinationPattern');
    });
});

describe('readFundsFlow', () => {
    let service: typeof import('@/services/gateway/fundsFlow');
    beforeEach(async () => {
        vi.resetModules();
        service = await import('@/services/gateway/fundsFlow');
    });
    afterEach(() => vi.unstubAllGlobals());

    it('reads up to three pages, and says when the account has older transactions', async () => {
        const page = (cursor?: string) => new Response(JSON.stringify({ items: [tx('2026-01-01', [ME, 1], ['account_rdx1a', -1])], next_cursor: cursor }), { status: 200 });
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(page('c1')).mockResolvedValueOnce(page('c2')).mockResolvedValueOnce(page('c3'));
        vi.stubGlobal('fetch', fetchMock);

        const flow = await service.readFundsFlow(ME, 'mainnet');

        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(JSON.parse(fetchMock.mock.calls[2][1].body).cursor).toBe('c2');
        expect(flow).toMatchObject({ txs: 3, more: true, received: 3 });
    });

    it('falls back to XRD manifest filter when the latest 300 transactions contain only non-XRD noise', async () => {
        const noisePage = (cursor?: string) => new Response(JSON.stringify({
            items: [tx('2026-11-01', [ME, 5, 'resource_rdx1spam'], ['account_rdx1spam', -5, 'resource_rdx1spam'])],
            next_cursor: cursor,
        }), { status: 200 });
        const xrdPage = new Response(JSON.stringify({
            items: [tx('2025-08-28', [ME, 50], ['account_rdx1sender', -50])],
            next_cursor: null,
        }), { status: 200 });
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(noisePage('c1'))
            .mockResolvedValueOnce(noisePage('c2'))
            .mockResolvedValueOnce(noisePage('c3'))
            .mockResolvedValueOnce(xrdPage);
        vi.stubGlobal('fetch', fetchMock);

        const flow = await service.readFundsFlow(ME, 'mainnet');

        expect(fetchMock).toHaveBeenCalledTimes(4);
        expect(JSON.parse(fetchMock.mock.calls[3][1].body).manifest_resources_filter).toEqual([XRD]);
        expect(flow).toMatchObject({ received: 50, sent: 0, moved: 1, more: false });
        expect(flow.counterparties[0].address).toBe('account_rdx1sender');
    });

    it('stops at the last page', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        const flow = await service.readFundsFlow(ME, 'mainnet');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(flow.more).toBe(false);
    });

    it('answers a repeat within two minutes from memory, and a crowd with one read', async () => {
        const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        const read = () => service.shared('k', () => service.readFundsFlow(ME, 'mainnet'));
        await Promise.all([read(), read(), read()]);
        await read();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('discovers available tokens (XRD first) and filters by custom token on pools without calling account-only fallbacks', async () => {
        const POOL = 'pool_rdx1samplepool';
        const HUG = 'resource_rdx1hug';
        const items = [
            tx('2026-05-01', [POOL, 200, HUG], ['account_rdx1a', -200, HUG]),
            tx('2026-05-02', [POOL, -50, HUG], ['account_rdx1b', 50, HUG]),
        ];
        expect(availableFlowResources(POOL, items, XRD)).toEqual([XRD, HUG]);

        const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ items, next_cursor: null }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);

        const flow = await service.readFundsFlow(POOL, 'mainnet', HUG);
        expect(flow).toMatchObject({ received: 200, sent: 50, moved: 2, resource: HUG, availableResources: [XRD, HUG] });
        expect(flow.byResource?.[HUG]).toMatchObject({ received: 200, sent: 50, moved: 2 });
        expect(flow.byResource?.[XRD]).toMatchObject({ received: 0, sent: 0, moved: 0 });
        const exported = buildFundsFlowExport(POOL, 'mainnet', flow, undefined, new Date('2026-05-03T00:00:00Z'), 'HUG');
        expect(exported.allTokens?.[HUG]?.totals).toEqual({ received: 200, sent: 50 });
        expect(exported.allTokens?.[XRD]?.totals).toEqual({ received: 0, sent: 0 });
        expect(await service.readDestinationHints(POOL, 'mainnet', HUG)).toEqual({});
    });
});

describe('filterFundsFlow', () => {
    const sampleFlow: FundsFlow = {
        counterparties: [
            { address: 'account_rdx1peer', received: 100, sent: 40, txs: 3, lastAt: '2026-02-01' },
            { address: 'account_rdx1cex', received: 0, sent: 200, txs: 1, lastAt: '2026-02-02' },
            { address: 'account_rdx1known', received: 50, sent: 0, txs: 1, lastAt: '2026-02-03' },
            { address: 'pool_rdx1dex', received: 30, sent: 20, txs: 2, lastAt: '2026-02-04' },
            { address: 'component_rdx1dapp', received: 0, sent: 15, txs: 1, lastAt: '2026-02-05' },
        ],
        received: 180,
        sent: 275,
        txs: 8,
        moved: 8,
        from: '2026-02-01',
        to: '2026-02-05',
    };

    const opts = {
        isKnownAccount: (addr: string) => addr === 'account_rdx1cex' || addr === 'account_rdx1known',
        isCexAccount: (addr: string) => addr === 'account_rdx1cex',
        hints: {
            account_rdx1peer: { kind: 'other' as const, hub: null, share: 0.2, hubSenders: 0 },
            account_rdx1known: { kind: 'collector' as const, hub: 'account_rdx1hub', share: 0.9, hubSenders: 12 },
        },
    };

    it('filters accounts_only, non_accounts_only, and combines them with OR logic', () => {
        const accounts = filterFundsFlow(sampleFlow, ['accounts_only'], opts);
        expect(accounts.counterparties.map(c => c.address)).toEqual(['account_rdx1peer', 'account_rdx1cex', 'account_rdx1known']);
        expect(accounts.received).toBe(150);
        expect(accounts.sent).toBe(240);

        const nonAccounts = filterFundsFlow(sampleFlow, ['non_accounts_only'], opts);
        expect(nonAccounts.counterparties.map(c => c.address)).toEqual(['pool_rdx1dex', 'component_rdx1dapp']);
        expect(nonAccounts.received).toBe(30);
        expect(nonAccounts.sent).toBe(35);

        const both = filterFundsFlow(sampleFlow, ['accounts_only', 'non_accounts_only'], opts);
        expect(both.counterparties).toHaveLength(5);
    });

    it('excludes CEX and collector hints, filters known entities, and filters bidirectional', () => {
        const noCex = filterFundsFlow(sampleFlow, ['exclude_cex'], opts);
        expect(noCex.counterparties.map(c => c.address)).toEqual(['account_rdx1peer', 'pool_rdx1dex', 'component_rdx1dapp']);

        const onlyKnown = filterFundsFlow(sampleFlow, ['only_known'], opts);
        expect(onlyKnown.counterparties.map(c => c.address)).toEqual(['account_rdx1cex', 'account_rdx1known']);

        const bidirectional = filterFundsFlow(sampleFlow, ['bidirectional'], opts);
        expect(bidirectional.counterparties.map(c => c.address)).toEqual(['account_rdx1peer', 'pool_rdx1dex']);
    });

    it('controls column visibility for received_only and sent_only', () => {
        expect(filterFundsFlow(sampleFlow, ['received_only'], opts)).toMatchObject({ showReceived: true, showSent: false });
        expect(filterFundsFlow(sampleFlow, ['sent_only'], opts)).toMatchObject({ showReceived: false, showSent: true });
        expect(filterFundsFlow(sampleFlow, ['received_only', 'sent_only'], opts)).toMatchObject({ showReceived: true, showSent: true });
    });
});
