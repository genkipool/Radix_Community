import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getXrdAddress } from '@/features/dashboard/explorador/constants';

vi.mock('@/lib/redis', () => ({ getRedis: () => null }));
vi.mock('@/lib/logger', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

type XrdDomainsService = typeof import('@/services/gateway/xrdDomains');

const XRD_MAINNET = getXrdAddress('mainnet');

describe('xrdDomains background scan', () => {
  let service: XrdDomainsService;

  beforeEach(async () => {
    vi.resetModules();
    service = await import('@/services/gateway/xrdDomains');
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn();
      return 0;
    }) as unknown as typeof setTimeout);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('scans paginated RNS holders, fetches Global XRD balances in batches of 20, skips components, and sorts by XRD desc', async () => {
    const p1Accounts = Array.from({ length: 22 }, (_, i) => ({
      holder_address: `account_rdx1p1_${i}`,
      non_fungible_ids_count: 100 - i,
    }));
    const p2Accounts = [
      { holder_address: 'component_rdx1registrar', non_fungible_ids_count: 999 },
      { holder_address: 'account_rdx1whale', non_fungible_ids_count: 1 },
    ];

    let holderPage = 0;
    const balanceMap = new Map<string, number>([
      ['account_rdx1whale', 5_000_000],
      ...p1Accounts.map((a, i): [string, number] => [a.holder_address, 100 + i]),
    ]);

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/extensions/resource-holders/page')) {
        holderPage += 1;
        if (holderPage === 1) {
          return new Response(JSON.stringify({ items: p1Accounts, next_cursor: 'c2' }), { status: 200 });
        }
        return new Response(JSON.stringify({ items: p2Accounts, next_cursor: null }), { status: 200 });
      }
      if (url.endsWith('/state/entity/details')) {
        const body = JSON.parse(String(init?.body)) as { addresses: string[]; aggregation_level: string };
        expect(body.aggregation_level).toBe('Global');
        expect(body.addresses.length).toBeLessThanOrEqual(20);
        return new Response(
          JSON.stringify({
            items: body.addresses.map((address) => ({
              address,
              fungible_resources: {
                items: [
                  {
                    resource_address: XRD_MAINNET,
                    amount: String(balanceMap.get(address) ?? 0),
                  },
                ],
              },
            })),
          }),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.readXrdDomains('mainnet')).toMatchObject({
      accounts: [],
      partial: true,
      wantsStep: true,
    });

    expect(await service.advanceXrdDomains('mainnet')).toBe('finished');

    const result = await service.readXrdDomains('mainnet');
    expect(result.partial).toBe(false);
    expect(result.wantsStep).toBe(false);
    expect(result.accounts).toHaveLength(23);
    // Account with only 1 domain but 5,000,000 XRD must appear first
    expect(result.accounts[0]).toEqual({
      address: 'account_rdx1whale',
      xrd: 5_000_000,
      domains: 1,
    });
    // Remaining accounts sorted by highest XRD first
    expect(result.accounts[1].address).toBe('account_rdx1p1_21');
    expect(result.accounts[1].xrd).toBe(121);
  });

  it('handles Gateway 429 rate limits gracefully by preserving progress and returning rate-limited', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      calls += 1;
      if (calls === 1 && url.endsWith('/extensions/resource-holders/page')) {
        return new Response(
          JSON.stringify({
            items: [{ holder_address: 'account_rdx1early', non_fungible_ids_count: 5 }],
            next_cursor: 'c2',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 429, headers: { 'retry-after': '10' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.advanceXrdDomains('mainnet')).toBe('rate-limited');
    expect(await service.advanceXrdDomains('mainnet')).toBe('busy');
  });
});
