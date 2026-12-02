import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  domainToRnsNftId,
  extractRnsNftIds,
  formatAccountNameWithDomain,
  isXrdDomain,
  normalizeXrdDomain,
  pickPrimaryRnsDomain,
  RNS_DOMAIN_RESOURCES,
} from '@/features/dashboard/utils/rns';
import type { GatewayEntityDetails } from '@/features/dashboard/types';

vi.mock('@/lib/logger', () => ({ default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('isXrdDomain & normalizeXrdDomain', () => {
  it('accepts valid root domains and subdomains and rejects malformed inputs', () => {
    expect(normalizeXrdDomain('  Kadafi.XRD ')).toBe('kadafi.xrd');
    expect(isXrdDomain('kadafi.xrd')).toBe(true);
    expect(isXrdDomain('ab.xrd')).toBe(true);
    expect(isXrdDomain('sub.kadafi.xrd')).toBe(true);
    expect(isXrdDomain('my-node-1.xrd')).toBe(true);

    expect(isXrdDomain('a.xrd')).toBe(false);
    expect(isXrdDomain('bad_name.xrd')).toBe(false);
    expect(isXrdDomain('kadafi.com')).toBe(false);
    expect(isXrdDomain('.xrd')).toBe(false);
    expect(isXrdDomain('account_rdx1abc')).toBe(false);
  });
});

describe('domainToRnsNftId', () => {
  it('matches live RNS mainnet NFT local IDs', async () => {
    await expect(domainToRnsNftId('lena.xrd')).resolves.toBe('[42961d9940635228ab727950aafb6641]');
    await expect(domainToRnsNftId('kadafi.xrd')).resolves.toBe('[e04c824a3eb0c5dbbea7b668185b79e9]');
    await expect(domainToRnsNftId('genesisclown.xrd')).resolves.toBe('[c02023c8a86ffa764d196aab02e3659b]');
    await expect(domainToRnsNftId('KADAFI.XRD')).resolves.toBe('[e04c824a3eb0c5dbbea7b668185b79e9]');
  });
});

describe('resolveXrdDomain', () => {
  let service: typeof import('@/services/gateway/rns');
  beforeEach(async () => {
    vi.resetModules();
    service = await import('@/services/gateway/rns');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('prefers the holding account address and falls back to the domain record address', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/state/non-fungible/location')) {
        return new Response(JSON.stringify({
          non_fungible_ids: [{
            non_fungible_id: '[e04c824a3eb0c5dbbea7b668185b79e9]',
            owning_vault_global_ancestor_address: 'account_rdx1owner',
            is_burned: false,
          }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        non_fungible_ids: [{
          is_burned: false,
          data: {
            programmatic_json: {
              fields: [{
                field_name: 'address',
                kind: 'Enum',
                fields: [{ kind: 'Reference', value: 'account_rdx1record' }],
              }],
            },
          },
        }],
      }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await service.resolveXrdDomain('kadafi.xrd', 'mainnet');
    expect(res).toEqual({
      domain: 'kadafi.xrd',
      found: true,
      address: 'account_rdx1owner',
      addresses: ['account_rdx1owner', 'account_rdx1record'],
      ownerAddress: 'account_rdx1owner',
      recordAddress: 'account_rdx1record',
      nftId: '[e04c824a3eb0c5dbbea7b668185b79e9]',
    });
  });

  it('returns found: false when the domain NFT is missing or burned', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
      non_fungible_ids: [],
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await service.resolveXrdDomain('nonexistent-xyz.xrd', 'mainnet');
    expect(res.found).toBe(false);
    expect(res.address).toBeNull();
  });
});

describe('formatAccountNameWithDomain', () => {
  it('formats name and domain according to availability', () => {
    expect(formatAccountNameWithDomain('Radix Foundation', null)).toBe('Radix Foundation');
    expect(formatAccountNameWithDomain('', 'kadafi.xrd')).toBe('kadafi.xrd');
    expect(formatAccountNameWithDomain('Radix Foundation', 'kadafi.xrd')).toBe('Radix Foundation - kadafi.xrd');
    expect(formatAccountNameWithDomain('kadafi.xrd', 'kadafi.xrd')).toBe('kadafi.xrd');
    expect(formatAccountNameWithDomain('', '')).toBe('');
  });
});

describe('extractRnsNftIds & pickPrimaryRnsDomain', () => {
  it('extracts unique RNS NFT IDs across vaults and ignores unrelated NFT collections', () => {
    const entity = {
      non_fungible_resources: {
        items: [
          {
            resource_address: 'resource_rdx1other',
            vaults: { items: [{ items: ['#1#', '#2#'] }] },
          },
          {
            resource_address: RNS_DOMAIN_RESOURCES.mainnet,
            vaults: {
              items: [
                { items: ['[aaa]', '[bbb]'] },
                { non_fungible_ids: { items: ['[bbb]', '[ccc]'] } },
              ],
            },
          },
        ],
      },
    } as unknown as GatewayEntityDetails;

    expect(extractRnsNftIds(entity, 'mainnet')).toEqual(['[aaa]', '[bbb]', '[ccc]']);
    expect(extractRnsNftIds(entity, 'stokenet')).toEqual([]);
  });

  it('prefers primary_domain, then matching record address, then root domain over subdomain', () => {
    const addr = 'account_rdx1target';
    const mkNft = (
      domain: string,
      opts: { primary?: boolean; recordAddr?: string; burned?: boolean } = {},
    ) => ({
      is_burned: opts.burned ?? false,
      data: {
        programmatic_json: {
          fields: [
            { field_name: 'name', kind: 'String', value: domain },
            {
              field_name: 'address',
              kind: 'Enum',
              variant_name: opts.recordAddr ? 'Some' : 'None',
              fields: opts.recordAddr ? [{ kind: 'Reference', value: opts.recordAddr }] : [],
            },
            {
              field_name: 'primary_domain',
              kind: 'Enum',
              variant_name: opts.primary ? 'Some' : 'None',
              fields: [],
            },
          ],
        },
      },
    });

    // Primary wins even if another matches address
    expect(pickPrimaryRnsDomain([
      mkNft('sub.other.xrd', { recordAddr: addr }),
      mkNft('kadafi.xrd', { primary: true }),
    ], addr)).toBe('kadafi.xrd');

    // Matching record address wins over plain held domain
    expect(pickPrimaryRnsDomain([
      mkNft('alpha.xrd'),
      mkNft('beta.xrd', { recordAddr: addr }),
    ], addr)).toBe('beta.xrd');

    // Root domain wins over subdomain and burned NFTs are ignored
    expect(pickPrimaryRnsDomain([
      mkNft('burned.xrd', { primary: true, burned: true }),
      mkNft('sub.longer.xrd'),
      mkNft('root.xrd'),
    ], addr)).toBe('root.xrd');
  });
});
