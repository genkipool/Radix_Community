import { describe, expect, it } from 'vitest';
import {
  buildHolderConnectionsReport,
  cycleHolderSort,
  extractDirectEdges,
  filterHolders,
  findFocusedHolderAccount,
  mergeHolderEdges,
  selectAnalyzableHolders,
  sortHolders,
  type ConnectionTxItem,
} from '@/features/console/lib/holder-connections';

const TOKEN = 'resource_rdx1t4token';
const XRD = 'resource_rdx1tknxxxxxxxxxradxrdxxxxxxxxx009923554798xxxxxxxxxradxrd';

const A1 = 'account_rdx1a1';
const A2 = 'account_rdx1a2';
const A3 = 'account_rdx1a3';
const A4 = 'account_rdx1a4';
const CEX = 'account_rdx1cex';

describe('selectAnalyzableHolders', () => {
  it('picks top personal account holders and skips pools, components, and excluded CEXes', () => {
    const holders = [
      { address: 'pool_rdx1pool', amount: '500' },
      { address: CEX, amount: '400' },
      { address: A1, amount: '300' },
      { address: 'component_rdx1comp', amount: '250' },
      { address: A2, amount: '200' },
      { address: A1, amount: '100' },
    ];
    expect(selectAnalyzableHolders(holders, (addr) => addr === CEX, 30)).toEqual([A1, A2]);
  });
});

describe('extractDirectEdges', () => {
  it('detects direct token and XRD account-to-account transfers and merges into both', () => {
    const candidates = new Set([A1, A2, A3]);
    const txs: ConnectionTxItem[] = [
      {
        intent_hash: 'txid_1',
        balance_changes: {
          fungible_balance_changes: [
            { entity_address: A1, resource_address: TOKEN, balance_change: '-100' },
            { entity_address: A2, resource_address: TOKEN, balance_change: '100' },
          ],
        },
      },
      // Duplicate hash from A2's stream must be deduplicated
      {
        intent_hash: 'txid_1',
        balance_changes: {
          fungible_balance_changes: [
            { entity_address: A1, resource_address: TOKEN, balance_change: '-100' },
            { entity_address: A2, resource_address: TOKEN, balance_change: '100' },
          ],
        },
      },
      {
        intent_hash: 'txid_2',
        balance_changes: {
          fungible_balance_changes: [
            { entity_address: A1, resource_address: XRD, balance_change: '-25' },
            { entity_address: A2, resource_address: XRD, balance_change: '25' },
          ],
        },
      },
      {
        intent_hash: 'txid_3',
        balance_changes: {
          fungible_balance_changes: [
            { entity_address: A2, resource_address: XRD, balance_change: '-10' },
            { entity_address: A3, resource_address: XRD, balance_change: '10' },
          ],
        },
      },
    ];

    const edges = extractDirectEdges(txs, candidates, TOKEN, XRD);
    expect(edges).toEqual([
      { a: A1, b: A2, kind: 'both', txCount: 2 },
      { a: A2, b: A3, kind: 'xrd', txCount: 1 },
    ]);
  });

  it('ignores DEX swaps via pool/component, bulk airdrops (>10 accounts), and XRD fee dust', () => {
    const candidates = new Set([A1, A2, A3]);
    const bulkChanges = Array.from({ length: 11 }, (_, i) => ({
      entity_address: i === 0 ? A1 : `account_rdx1drop${i}`,
      resource_address: TOKEN,
      balance_change: i === 0 ? '-100' : '10',
    }));
    bulkChanges[1].entity_address = A2;

    const txs: ConnectionTxItem[] = [
      // DEX swap involving a pool
      {
        intent_hash: 'tx_swap',
        balance_changes: {
          fungible_balance_changes: [
            { entity_address: A1, resource_address: TOKEN, balance_change: '-50' },
            { entity_address: 'pool_rdx1p', resource_address: TOKEN, balance_change: '50' },
            { entity_address: A2, resource_address: TOKEN, balance_change: '10' },
          ],
        },
      },
      // Bulk airdrop touching > 10 accounts
      {
        intent_hash: 'tx_airdrop',
        balance_changes: { fungible_balance_changes: bulkChanges },
      },
      // XRD dust <= 0.5
      {
        intent_hash: 'tx_dust',
        balance_changes: {
          fungible_balance_changes: [
            { entity_address: A1, resource_address: XRD, balance_change: '-0.2' },
            { entity_address: A3, resource_address: XRD, balance_change: '0.2' },
          ],
        },
      },
    ];

    expect(extractDirectEdges(txs, candidates, TOKEN, XRD)).toEqual([]);
  });

  it('supports non-fungible resource transfers between accounts', () => {
    const candidates = new Set([A1, A2]);
    const txs: ConnectionTxItem[] = [
      {
        intent_hash: 'tx_nft',
        balance_changes: {
          non_fungible_balance_changes: [
            { entity_address: A1, resource_address: TOKEN, removed: ['#1#'], added: [] },
            { entity_address: A2, resource_address: TOKEN, removed: [], added: ['#1#'] },
          ],
        },
      },
    ];
    expect(extractDirectEdges(txs, candidates, TOKEN, XRD)).toEqual([
      { a: A1, b: A2, kind: 'token', txCount: 1 },
    ]);
  });
});

describe('buildHolderConnectionsReport', () => {
  it('clusters transitive links into bundles, calculates combined shares, and sorts by share', () => {
    const holders = [
      { address: A1, amount: '10' },
      { address: A4, amount: '40' },
      { address: A2, amount: '20' },
      { address: A3, amount: '5' },
      { address: 'account_rdx1solo', amount: '25' },
    ];
    const edges = [
      { a: A1, b: A2, kind: 'token' as const, txCount: 1 },
      { a: A2, b: A3, kind: 'xrd' as const, txCount: 1 },
    ];
    const report = buildHolderConnectionsReport(holders, edges, 100, 5);

    expect(report.bundles).toEqual([
      { id: 1, members: [A1, A2, A3], totalAmount: '35', totalShare: 0.35 },
    ]);
    expect(report.byAddress[A1]).toMatchObject({
      bundleId: 1,
      memberCount: 3,
      totalAmount: '35',
      totalShare: 0.35,
      peers: [{ address: A2, rank: 3, kind: 'token', txCount: 1 }],
      members: [
        { address: A1, rank: 1, amount: '10', share: 0.1, directLink: null },
        { address: A2, rank: 3, amount: '20', share: 0.2, directLink: { kind: 'token', txCount: 1 } },
        { address: A3, rank: 4, amount: '5', share: 0.05, directLink: null },
      ],
    });
    expect(report.byAddress[A4]).toBeUndefined();
  });
});

describe('cycleHolderSort & sortHolders', () => {
  it('cycles desc -> asc -> null on the same column and resets to desc when switching columns', () => {
    let sort = cycleHolderSort(null, 'amount');
    expect(sort).toEqual({ key: 'amount', direction: 'desc' });
    sort = cycleHolderSort(sort, 'amount');
    expect(sort).toEqual({ key: 'amount', direction: 'asc' });
    sort = cycleHolderSort(sort, 'amount');
    expect(sort).toBeNull();

    const switched = cycleHolderSort({ key: 'amount', direction: 'asc' }, 'connections');
    expect(switched).toEqual({ key: 'connections', direction: 'desc' });
  });

  it('sorts by amount/share and keeps unconnected holders last when sorting by connections', () => {
    const holders = [
      { address: A1, amount: '30' },
      { address: A4, amount: '40' },
      { address: A2, amount: '10' },
      { address: A3, amount: '5' },
      { address: 'account_rdx1b1', amount: '8' },
      { address: 'account_rdx1b2', amount: '7' },
    ];
    const edges = [
      { a: A1, b: A2, kind: 'token' as const, txCount: 1 }, // bundle total 40 (0.40)
      { a: 'account_rdx1b1', b: 'account_rdx1b2', kind: 'xrd' as const, txCount: 1 }, // bundle total 15 (0.15)
    ];
    const report = buildHolderConnectionsReport(holders, edges, 100, 6);

    // Original order when sort is null
    expect(sortHolders(holders, null, report.byAddress, 100).map(h => h.address)).toEqual([
      A1, A4, A2, A3, 'account_rdx1b1', 'account_rdx1b2',
    ]);

    // Amount ascending
    expect(sortHolders(holders, { key: 'amount', direction: 'asc' }, report.byAddress, 100).map(h => h.address)).toEqual([
      A3, 'account_rdx1b2', 'account_rdx1b1', A2, A1, A4,
    ]);

    // Share descending
    expect(sortHolders(holders, { key: 'share', direction: 'desc' }, report.byAddress, 100).map(h => h.address)).toEqual([
      A4, A1, A2, 'account_rdx1b1', 'account_rdx1b2', A3,
    ]);

    // Connections desc: largest bundle first, unconnected last
    expect(sortHolders(holders, { key: 'connections', direction: 'desc' }, report.byAddress, 100).map(h => h.address)).toEqual([
      A1, A2, 'account_rdx1b1', 'account_rdx1b2', A4, A3,
    ]);

    // Connections asc: unconnected first, then smallest-to-largest bundle
    expect(sortHolders(holders, { key: 'connections', direction: 'asc' }, report.byAddress, 100).map(h => h.address)).toEqual([
      A4, A3, 'account_rdx1b1', 'account_rdx1b2', A1, A2,
    ]);
  });
});

describe('mergeHolderEdges', () => {
  it('merges newly discovered edges with existing edges without double-counting and forms bundles', () => {
    const existing = [
      { a: A1, b: A2, kind: 'token' as const, txCount: 2 },
    ];
    const incoming = [
      // Same pair reversed with xrd link upgrades to 'both' and takes max txCount
      { a: A2, b: A1, kind: 'xrd' as const, txCount: 1 },
      // Searched account outside top 50 linking to A2
      { a: 'account_rdx1lowrank', b: A2, kind: 'token' as const, txCount: 3 },
    ];

    const merged = mergeHolderEdges(existing, incoming);
    expect(merged).toEqual([
      { a: A1, b: A2, kind: 'both', txCount: 2 },
      { a: A2, b: 'account_rdx1lowrank', kind: 'token', txCount: 3 },
    ]);

    const holders = [
      { address: A1, amount: '30' },
      { address: A2, amount: '20' },
      { address: 'account_rdx1lowrank', amount: '5' },
    ];
    const report = buildHolderConnectionsReport(holders, merged, 100, 51);
    expect(report.bundles).toEqual([
      { id: 1, members: [A1, A2, 'account_rdx1lowrank'], totalAmount: '55', totalShare: 0.55 },
    ]);
    expect(report.byAddress['account_rdx1lowrank']?.bundleId).toBe(1);
  });
});

describe('findFocusedHolderAccount & filterHolders', () => {
  const holders = [
    { address: A1, amount: '50' },
    { address: A2, amount: '30' },
    { address: 'pool_rdx1p', amount: '20' },
  ];
  const ranks = { [A1]: 1, [A2]: 2, pool_rdx1p: 3 };

  it('focuses an account on exact match or unique substring / #rank match, and ignores pools or ambiguous matches', () => {
    expect(findFocusedHolderAccount(holders, ranks, A1)).toBe(A1);
    expect(findFocusedHolderAccount(holders, ranks, 'rdx1a2')).toBe(A2);
    expect(findFocusedHolderAccount(holders, ranks, '#2')).toBe(A2);
    expect(findFocusedHolderAccount(holders, ranks, 'account_rdx')).toBeNull();
    expect(findFocusedHolderAccount(holders, ranks, 'pool_rdx1p')).toBeNull();
    expect(findFocusedHolderAccount(holders, ranks, '')).toBeNull();
  });

  it('filters holders by connectedOnly, address, known name, rank, and bundle id', () => {
    const report = buildHolderConnectionsReport(
      holders,
      [{ a: A1, b: A2, kind: 'token', txCount: 1 }],
      100,
      2,
    );
    const baseOpts = {
      connections: report.byAddress,
      ranks,
      getKnownName: (addr: string) => (addr === 'pool_rdx1p' ? 'Ociswap Pool' : undefined),
      formatBundleLabel: (id: number) => `Grupo #${id}`,
    };

    expect(filterHolders(holders, { ...baseOpts, query: '', connectedOnly: true }).map(h => h.address)).toEqual([A1, A2]);
    expect(filterHolders(holders, { ...baseOpts, query: 'ociswap', connectedOnly: false }).map(h => h.address)).toEqual(['pool_rdx1p']);
    expect(filterHolders(holders, { ...baseOpts, query: 'grupo #1', connectedOnly: false }).map(h => h.address)).toEqual([A1, A2]);
    expect(filterHolders(holders, { ...baseOpts, query: '#2', connectedOnly: false }).map(h => h.address)).toEqual([A2]);
  });
});
