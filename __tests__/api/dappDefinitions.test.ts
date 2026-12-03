import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getXrdAddress } from '@/features/dashboard/explorador/constants';

const memStore = new Map<string, string>();
function setKey(key: string, value: string, opts?: { nx?: boolean }) {
  if (opts?.nx && memStore.has(key)) return null;
  memStore.set(key, value);
  return 'OK';
}
vi.mock('@/lib/redis', () => ({
  getRedis: () => ({
    get: vi.fn(async (key: string) => memStore.get(key) ?? null),
    set: vi.fn(async (key: string, value: string, opts?: { nx?: boolean }) => setKey(key, value, opts)),
    del: vi.fn(async (key: string) => {
      memStore.delete(key);
      return 1;
    }),
    pipeline: () => {
      const ops: Array<() => void> = [];
      const pipe = {
        set: (key: string, value: string, opts?: { nx?: boolean }) => {
          ops.push(() => { setKey(key, value, opts); });
          return pipe;
        },
        exec: async () => ops.map((fn) => fn()),
      };
      return pipe;
    },
  }),
}));
vi.mock('@/lib/logger', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

type DappDefinitionsService = typeof import('@/services/gateway/dappDefinitions');

const XRD_MAINNET = getXrdAddress('mainnet');
const XRD_STOKENET = getXrdAddress('stokenet');
const MAINNET_SEED = 'account_rdx1283533slsjtx5r5efdj8c9864vsrg3p3vrw9cr25qyq8f0adlvvuc7';
const STOKENET_SEED = 'account_tdx_2_129grv2vv4q3w7aqzzwesc5k0xp4lg5dj4p78q80ca79rj5rct8mujk';

function metadataResponse(
  addresses: string[],
  resolve: (address: string) => Record<string, unknown>,
) {
  return new Response(
    JSON.stringify({
      items: addresses.map((address) => ({
        address,
        ...resolve(address),
      })),
    }),
    { status: 200 },
  );
}

describe('dappDefinitions background scan', () => {
  let service: DappDefinitionsService;

  beforeEach(async () => {
    memStore.clear();
    vi.resetModules();
    service = await import('@/services/gateway/dappDefinitions');
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn();
      return 0;
    }) as unknown as typeof setTimeout);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('discovers candidates from Ociswap/DefiPlaza/governance, filters non-dapp accounts, and sorts by name, claimed, XRD', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('https://api.ociswap.com/tokens')) {
        return new Response(
          JSON.stringify({
            data: [{ address: 'resource_rdx1oci_token' }],
            next_cursor: null,
          }),
          { status: 200 },
        );
      }
      if (url === 'https://radix.defiplaza.net/api/pairs') {
        return new Response(
          JSON.stringify({
            data: [{
              address: 'component_rdx1dfp_pool',
              dexAddress: 'component_rdx1dfp_dex',
              baseToken: 'resource_rdx1dfp_token',
              quoteToken: XRD_MAINNET,
            }],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/state/entity/details')) {
        const body = JSON.parse(String(init?.body)) as {
          addresses: string[];
          aggregation_level?: string;
          opt_ins?: { explicit_metadata?: string[] };
        };
        expect(body.addresses.length).toBeLessThanOrEqual(20);

        if (body.opt_ins?.explicit_metadata?.includes('dapp_definition')) {
          return metadataResponse(body.addresses, (addr) => {
            if (addr === 'resource_rdx1oci_token') {
              return {
                explicit_metadata: {
                  items: [
                    {
                      key: 'dapp_definition',
                      value: { typed: { type: 'GlobalAddress', value: 'account_rdx1oci_dapp' } },
                    },
                  ],
                },
              };
            }
            if (addr === 'component_rdx1dfp_pool') {
              return {
                explicit_metadata: {
                  items: [
                    {
                      key: 'dapp_definitions',
                      value: {
                        typed: {
                          type: 'GlobalAddressArray',
                          values: ['account_rdx1dfp_dapp', 'account_rdx1not_dapp', 'resource_rdx1ignored'],
                        },
                      },
                    },
                  ],
                },
              };
            }
            return { explicit_metadata: { items: [] } };
          });
        }

        expect(body.aggregation_level).toBe('Global');
        return metadataResponse(body.addresses, (addr) => {
          if (addr === 'account_rdx1oci_dapp') {
            return {
              explicit_metadata: {
                items: [
                  { key: 'account_type', value: { typed: { type: 'String', value: ' dApp Definition ' } } },
                  { key: 'name', value: { typed: { type: 'String', value: 'Ociswap' } } },
                  { key: 'claimed_entities', value: { typed: { type: 'GlobalAddressArray', values: ['component_1', 'resource_1'] } } },
                  { key: 'claimed_websites', value: { typed: { type: 'OriginArray', values: ['https://ociswap.com'] } } },
                ],
              },
              fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '500' }] },
            };
          }
          if (addr === 'account_rdx1dfp_dapp') {
            return {
              explicit_metadata: {
                items: [
                  { key: 'account_type', value: { typed: { type: 'String', value: 'dapp definition' } } },
                  { key: 'name', value: { typed: { type: 'String', value: 'DefiPlaza' } } },
                  { key: 'claimed_entities', value: { typed: { type: 'GlobalAddressArray', values: ['component_2'] } } },
                ],
              },
              fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '9000' }] },
            };
          }
          if (addr === MAINNET_SEED) {
            return {
              explicit_metadata: {
                items: [
                  { key: 'account_type', value: { typed: { type: 'String', value: 'dapp definition' } } },
                ],
              },
              fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '120000' }] },
            };
          }
          return {
            explicit_metadata: {
              items: [{ key: 'account_type', value: { typed: { type: 'String', value: 'general' } } }],
            },
            fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '999999' }] },
          };
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.readDappDefinitions('mainnet')).toMatchObject({
      accounts: [],
      partial: true,
      wantsStep: true,
    });

    expect(await service.advanceDappDefinitions('mainnet')).toBe('finished');

    const result = await service.readDappDefinitions('mainnet');
    expect(result.partial).toBe(false);
    expect(result.wantsStep).toBe(false);
    expect(result.accounts).toEqual([
      { address: 'account_rdx1oci_dapp', name: 'Ociswap', claimed: 3, xrd: 500 },
      { address: 'account_rdx1dfp_dapp', name: 'DefiPlaza', claimed: 1, xrd: 9000 },
      { address: MAINNET_SEED, name: '', claimed: 0, xrd: 120000 },
    ]);
  });

  it('produces verified dApp definitions immediately on Step 1 before all sources finish', async () => {
    const tokens = Array.from({ length: 120 }, (_, i) => ({
      address: `resource_rdx1tok${i}`,
    }));
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('https://api.ociswap.com/tokens')) {
        return new Response(JSON.stringify({ data: tokens, next_cursor: null }), { status: 200 });
      }
      if (url === 'https://radix.defiplaza.net/api/pairs') {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.endsWith('/state/entity/details')) {
        const body = JSON.parse(String(init?.body)) as {
          addresses: string[];
          opt_ins?: { explicit_metadata?: string[] };
        };
        if (body.opt_ins?.explicit_metadata?.includes('dapp_definition')) {
          return metadataResponse(body.addresses, (addr) => ({
            explicit_metadata: {
              items: [
                {
                  key: 'dapp_definition',
                  value: {
                    typed: { type: 'GlobalAddress', value: `account_rdx1dapp_${addr.slice(12)}` },
                  },
                },
              ],
            },
          }));
        }
        return metadataResponse(body.addresses, (addr) => ({
          explicit_metadata: {
            items: [
              { key: 'account_type', value: { typed: { type: 'String', value: 'dapp definition' } } },
              { key: 'name', value: { typed: { type: 'String', value: addr === MAINNET_SEED ? 'Radix Community' : `App ${addr}` } } },
            ],
          },
          fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '50' }] },
        }));
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    // First step only processes 3 discovery batches (60 sources out of 120+), yet must already verify candidates.
    expect(await service.advanceDappDefinitions('mainnet')).toBe('advanced');
    const step1 = await service.readDappDefinitions('mainnet');
    expect(step1.partial).toBe(true);
    expect(step1.wantsStep).toBe(true);
    expect(step1.accounts.length).toBeGreaterThan(20);
  });

  it('bisects and skips malformed Bech32M addresses on Gateway HTTP 400 without failing valid siblings', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('https://api.ociswap.com/tokens')) {
        return new Response(
          JSON.stringify({ data: [{ address: 'resource_rdx1has_bad_ref' }], next_cursor: null }),
          { status: 200 },
        );
      }
      if (url === 'https://radix.defiplaza.net/api/pairs') {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.endsWith('/state/entity/details')) {
        const body = JSON.parse(String(init?.body)) as {
          addresses: string[];
          opt_ins?: { explicit_metadata?: string[] };
        };
        if (body.addresses.includes('account_rdx1malformed_bad')) {
          return new Response(JSON.stringify({ code: 400 }), { status: 400 });
        }
        if (body.opt_ins?.explicit_metadata?.includes('dapp_definition')) {
          return metadataResponse(body.addresses, (addr) =>
            addr === 'resource_rdx1has_bad_ref'
              ? {
                  explicit_metadata: {
                    items: [
                      {
                        key: 'dapp_definitions',
                        value: {
                          typed: {
                            type: 'GlobalAddressArray',
                            values: ['account_rdx1malformed_bad', 'account_rdx1valid_dapp'],
                          },
                        },
                      },
                    ],
                  },
                }
              : { explicit_metadata: { items: [] } },
          );
        }
        return metadataResponse(body.addresses, (addr) => ({
          explicit_metadata: {
            items: [
              { key: 'account_type', value: { typed: { type: 'String', value: 'dapp definition' } } },
              { key: 'name', value: { typed: { type: 'String', value: addr === MAINNET_SEED ? 'Seed App' : 'Valid App' } } },
            ],
          },
          fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '100' }] },
        }));
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.advanceDappDefinitions('mainnet')).toBe('finished');
    const result = await service.readDappDefinitions('mainnet');
    expect(result.accounts.map((a) => a.address)).toEqual([MAINNET_SEED, 'account_rdx1valid_dapp']);
  });

  it('continues cleanly when external Ociswap and DefiPlaza APIs fail', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('https://api.ociswap.com')) {
        throw new Error('Ociswap offline');
      }
      if (url === 'https://radix.defiplaza.net/api/pairs') {
        return new Response('error', { status: 502 });
      }
      if (url.endsWith('/state/entity/details')) {
        const body = JSON.parse(String(init?.body)) as {
          addresses: string[];
          opt_ins?: { explicit_metadata?: string[] };
        };
        if (body.opt_ins?.explicit_metadata?.includes('dapp_definition')) {
          return metadataResponse(body.addresses, () => ({ explicit_metadata: { items: [] } }));
        }
        return metadataResponse(body.addresses, () => ({
          explicit_metadata: {
            items: [
              { key: 'account_type', value: { typed: { type: 'String', value: 'dapp definition' } } },
              { key: 'name', value: { typed: { type: 'String', value: 'Radix Community' } } },
            ],
          },
          fungible_resources: { items: [{ resource_address: XRD_MAINNET, amount: '42' }] },
        }));
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.advanceDappDefinitions('mainnet')).toBe('finished');
    const result = await service.readDappDefinitions('mainnet');
    expect(result.partial).toBe(false);
    expect(result.accounts).toEqual([
      {
        address: MAINNET_SEED,
        name: 'Radix Community',
        claimed: 0,
        xrd: 42,
      },
    ]);
  });

  it('skips mainnet DEX APIs on stokenet and verifies stokenet seeds', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain('stokenet');
      const body = JSON.parse(String(init?.body)) as {
        addresses: string[];
        opt_ins?: { explicit_metadata?: string[] };
      };
      if (body.opt_ins?.explicit_metadata?.includes('dapp_definition')) {
        return metadataResponse(body.addresses, () => ({ explicit_metadata: { items: [] } }));
      }
      return metadataResponse(body.addresses, () => ({
        explicit_metadata: {
          items: [
            { key: 'account_type', value: { typed: { type: 'String', value: 'dapp definition' } } },
            { key: 'name', value: { typed: { type: 'String', value: 'Stokenet Console' } } },
          ],
        },
        fungible_resources: { items: [{ resource_address: XRD_STOKENET, amount: '10' }] },
      }));
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.advanceDappDefinitions('stokenet')).toBe('finished');
    const result = await service.readDappDefinitions('stokenet');
    expect(result.accounts).toEqual([
      {
        address: STOKENET_SEED,
        name: 'Stokenet Console',
        claimed: 0,
        xrd: 10,
      },
    ]);
  });

  it('preserves scan progress and backs off on Gateway 429 rate limits', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('https://api.ociswap.com')) {
        return new Response(JSON.stringify({ data: [{ address: 'resource_rdx1a' }], next_cursor: null }), { status: 200 });
      }
      if (url === 'https://radix.defiplaza.net/api/pairs') {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.endsWith('/state/entity/details')) {
        calls += 1;
        const body = JSON.parse(String(init?.body)) as { addresses: string[] };
        if (calls === 1) {
          return metadataResponse(body.addresses, () => ({
            explicit_metadata: {
              items: [{ key: 'dapp_definition', value: { typed: { type: 'GlobalAddress', value: 'account_rdx1found_early' } } }],
            },
          }));
        }
        return new Response('{}', { status: 429, headers: { 'retry-after': '10' } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.advanceDappDefinitions('mainnet')).toBe('rate-limited');
    expect(await service.advanceDappDefinitions('mainnet')).toBe('busy');
    const interim = await service.readDappDefinitions('mainnet');
    expect(interim.partial).toBe(true);
    expect(interim.wantsStep).toBe(true);
  });
});
