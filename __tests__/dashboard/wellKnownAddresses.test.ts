import { describe, it, expect } from 'vitest';
import {
  getKnownAccountLabel,
  getKnownAccountAddresses,
  isKnownAccountRankingKey,
  KNOWN_ACCOUNT_RANKING_KEYS,
} from '@/features/dashboard/explorador/constants/wellKnownAddresses';
import { parseDashboardQuery } from '@/features/dashboard/lib/routes';

const MEXC_ADDRESS = 'account_rdx16xnjj8vzw7h30ct6n4rad43tspxrk9spdffq5djfesell6taxd8z92';

const FOUNDATION_ADDRESSES = [
  'account_rdx168vjll6crfsyyxew9t73vtr5vacxp43wrmww9pkavx8m9zqjskz6xh',
  'account_rdx16y76fepuvxqpv6gp6qswqymwhj5ng6sduugj4z6yysccvdg95g0dtr',
  'account_rdx16yvycd79gwj2lezn5ag426z6qf78dmzmtvq3pacgxl7x3rl3em7xz3',
  'account_rdx16ynzsmy4j3f6w5fa5kkpgt8zff2hwvsextgyx30ud8pnk5cct9azt8',
];

const SAMPLE_RDXW_ADDRESSES = [
  'account_rdx16ytpxdpjpmfzq2tjlszn2x89vnm9k5naxleareqja4cqwxjy65wr6q',
  'account_rdx16xd60a6dv7z8vll74d265lnf97mgvgey6p7qxu4ssjmp33c7fdzycy',
  'account_rdx169mw3qdwka430lujg2uwx3egxctln8thfagnpk37mpygswfe7t3van',
];

describe('getKnownAccountLabel', () => {
  it('returns MEXC label on mainnet and null on stokenet', () => {
    expect(getKnownAccountLabel(MEXC_ADDRESS, 'mainnet')).toEqual({
      name: 'MEXC',
      category: 'cex',
      iconUrl: '/images/exchanges/mexc.svg',
    });
    expect(getKnownAccountLabel(MEXC_ADDRESS, 'stokenet')).toBeNull();
  });

  it('returns Radix Foundation labels for all 4 foundation addresses', () => {
    for (const addr of FOUNDATION_ADDRESSES) {
      const label = getKnownAccountLabel(addr, 'mainnet');
      expect(label).not.toBeNull();
      expect(label?.category).toBe('foundation');
      expect(label?.iconUrl).toBe('/images/entities/radix-foundation.png');
    }
    expect(getKnownAccountLabel(FOUNDATION_ADDRESSES[0], 'mainnet')?.name).toBe('Radix Foundation');
    expect(getKnownAccountLabel(FOUNDATION_ADDRESSES[2], 'mainnet')?.name).toBe(
      'Radix Foundation (Bounties / Subsidy)',
    );
  });

  it('returns RDX Works label for RDX Works addresses', () => {
    for (const addr of SAMPLE_RDXW_ADDRESSES) {
      expect(getKnownAccountLabel(addr, 'mainnet')).toEqual({
        name: 'RDX Works',
        category: 'rdx_works',
        iconUrl: '/images/entities/rdx-works.png',
      });
    }
  });
});

describe('getKnownAccountAddresses', () => {
  it('returns expected unique counts for each ranking key on mainnet', () => {
    const mexc = getKnownAccountAddresses('mainnet', 'cex_mexc');
    expect(mexc).toEqual([MEXC_ADDRESS]);

    const exchanges = getKnownAccountAddresses('mainnet', 'exchanges');
    expect(new Set(exchanges).size).toBe(8);
    expect(exchanges).toContain(MEXC_ADDRESS);

    const foundation = getKnownAccountAddresses('mainnet', 'radix_foundation');
    expect(new Set(foundation).size).toBe(4);
    for (const addr of FOUNDATION_ADDRESSES) {
      expect(foundation).toContain(addr);
    }

    const rdxw = getKnownAccountAddresses('mainnet', 'rdx_works');
    expect(new Set(rdxw).size).toBe(42);
  });

  it('returns empty array on stokenet', () => {
    expect(getKnownAccountAddresses('stokenet', 'radix_foundation')).toEqual([]);
    expect(getKnownAccountAddresses('stokenet', 'cex_mexc')).toEqual([]);
    expect(getKnownAccountAddresses('stokenet', 'rdx_works')).toEqual([]);
  });
});

describe('isKnownAccountRankingKey', () => {
  it('recognizes all KNOWN_ACCOUNT_RANKING_KEYS and rejects others', () => {
    for (const key of KNOWN_ACCOUNT_RANKING_KEYS) {
      expect(isKnownAccountRankingKey(key)).toBe(true);
    }
    expect(isKnownAccountRankingKey('top_accounts')).toBe(false);
    expect(isKnownAccountRankingKey(null)).toBe(false);
    expect(isKnownAccountRankingKey(undefined)).toBe(false);
  });
});

describe('parseDashboardQuery ranking support', () => {
  it('accepts cex_mexc, radix_foundation, and rdx_works as valid ranking values', () => {
    expect(parseDashboardQuery({ ranking: 'cex_mexc' }).ranking).toBe('cex_mexc');
    expect(parseDashboardQuery({ ranking: 'radix_foundation' }).ranking).toBe('radix_foundation');
    expect(parseDashboardQuery({ ranking: 'rdx_works' }).ranking).toBe('rdx_works');
  });
});
