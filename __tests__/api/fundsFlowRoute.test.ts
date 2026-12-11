import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/funds-flow/route';

const readFundsFlow = vi.fn();
const readDestinationHints = vi.fn();
vi.mock('@/services/gateway/fundsFlow', () => ({
    readFundsFlow: (...args: unknown[]) => readFundsFlow(...args),
    readDestinationHints: (...args: unknown[]) => readDestinationHints(...args),
    shared: (_key: string, read: () => Promise<unknown>) => read(),
}));

const request = (query: string) => new NextRequest(`http://localhost/api/funds-flow?${query}`);

describe('GET /api/funds-flow', () => {
    it('rejects missing, invalid, and vaultless entity addresses', async () => {
        expect((await GET(request('network=mainnet'))).status).toBe(400);
        expect((await GET(request('address=package_rdx1abc'))).status).toBe(400);
        expect((await GET(request('address=resource_rdx1abc'))).status).toBe(400);
        expect((await GET(request('address=identity_rdx1abc'))).status).toBe(400);
        expect((await GET(request('address=not%20an%20address'))).status).toBe(400);
        expect((await GET(request('address=account_rdx1abc&resource=account_rdx1bad'))).status).toBe(400);
        expect(readFundsFlow).not.toHaveBeenCalled();
    });

    it('accepts accounts, components, pools, lockers, validators and access controllers, with optional resource filter', async () => {
        readFundsFlow.mockResolvedValue({ counterparties: [], received: 0, sent: 0 });
        readDestinationHints.mockResolvedValue({ account_rdx1x: { kind: 'other', hub: null, share: 0, hubSenders: 0 } });

        const flow = await (await GET(request('address=account_rdx1abc&network=stokenet'))).json();
        expect(flow).toEqual({ counterparties: [], received: 0, sent: 0 });
        expect(readFundsFlow).toHaveBeenCalledWith('account_rdx1abc', 'stokenet', undefined);

        const poolRes = await GET(request('address=pool_rdx1xyz&network=mainnet&resource=resource_rdx1tok'));
        expect(poolRes.status).toBe(200);
        expect(readFundsFlow).toHaveBeenCalledWith('pool_rdx1xyz', 'mainnet', 'resource_rdx1tok');

        for (const addr of ['component_rdx1c', 'locker_rdx1l', 'validator_rdx1v', 'accesscontroller_rdx1a']) {
            expect((await GET(request(`address=${addr}&network=mainnet`))).status).toBe(200);
        }

        const hints = await (await GET(request('address=account_rdx1abc&hints=1'))).json();
        expect(hints.hints.account_rdx1x.kind).toBe('other');
    });

    it('answers 503 without caching when the Gateway cannot be read', async () => {
        readFundsFlow.mockRejectedValue(new Error('Gateway 500'));
        const res = await GET(request('address=account_rdx1abc'));
        expect(res.status).toBe(503);
        expect(res.headers.get('Cache-Control')).toBe('no-store');
    });
});
