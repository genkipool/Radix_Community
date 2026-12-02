/**
 * Pure detection and clustering of connected account holders ("bundles")
 * from direct account-to-account transfers on Radix.
 */

import { sumDecimals } from './decimal';
import type { Holder } from './resource-holders';

export const MAX_ANALYZED_HOLDERS = 50;
export const MAX_ACCOUNTS_PER_TX = 10;
export const MIN_XRD_LINK = 0.5;

export type ConnectionKind = 'token' | 'xrd' | 'both';

export interface HolderEdge {
  a: string;
  b: string;
  kind: ConnectionKind;
  txCount: number;
}

export interface HolderPeerLink {
  address: string;
  rank: number;
  kind: ConnectionKind;
  txCount: number;
}

export interface HolderBundle {
  id: number;
  members: string[];
  totalAmount: string;
  totalShare: number;
}

export interface HolderBundleMemberDetail {
  address: string;
  rank: number;
  amount: string;
  share: number;
  directLink: { kind: ConnectionKind; txCount: number } | null;
}

export interface HolderConnectionMember {
  bundleId: number;
  memberCount: number;
  totalAmount: string;
  totalShare: number;
  peers: HolderPeerLink[];
  /** Every member of this bundle (ordered by rank), with directLink relative to this row's address. */
  members: HolderBundleMemberDetail[];
}

export interface HolderConnectionsReport {
  analyzedCount: number;
  bundles: HolderBundle[];
  byAddress: Record<string, HolderConnectionMember>;
}

export interface ConnectionTxItem {
  intent_hash?: string | null;
  balance_changes?: {
    fungible_balance_changes?: Array<{
      entity_address: string;
      resource_address: string;
      balance_change: string;
    }>;
    non_fungible_balance_changes?: Array<{
      entity_address: string;
      resource_address: string;
      added?: string[];
      removed?: string[];
    }>;
  } | null;
}

/**
 * Selects the top personal `account_` holders eligible for connection analysis,
 * skipping pools, components, validators, lockers, and excluded addresses (such as CEXes).
 */
export function selectAnalyzableHolders(
  holders: Holder[],
  isExcluded: (address: string) => boolean = () => false,
  limit = MAX_ANALYZED_HOLDERS,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const h of holders) {
    if (out.length >= limit) break;
    if (!h.address.startsWith('account_') || seen.has(h.address) || isExcluded(h.address)) {
      continue;
    }
    seen.add(h.address);
    out.push(h.address);
  }
  return out;
}

function mergeKind(prev: ConnectionKind, next: 'token' | 'xrd'): ConnectionKind {
  if (prev === 'both' || prev === next) return prev;
  return 'both';
}

function isIntermediaryEntity(address: string): boolean {
  return address.startsWith('pool_') || address.startsWith('component_');
}

/**
 * Extracts direct `account <-> account` transfer edges among `candidateSet`
 * for the target `resourceAddress` (fungible or non-fungible) and `xrdAddress`.
 * Ignores transactions involving pool/component intermediaries for that resource,
 * bulk distributions touching more than `MAX_ACCOUNTS_PER_TX` accounts, and XRD dust.
 */
export function extractDirectEdges(
  transactions: ConnectionTxItem[],
  candidateSet: ReadonlySet<string>,
  resourceAddress: string,
  xrdAddress: string,
): HolderEdge[] {
  const seenHashes = new Set<string>();
  const edgeMap = new Map<string, { a: string; b: string; kind: ConnectionKind; txHashes: Set<string>; fallbackCount: number }>();

  const recordEdge = (u: string, v: string, kind: 'token' | 'xrd', txKey: string | null) => {
    if (u === v) return;
    const [a, b] = u < v ? [u, v] : [v, u];
    const mapKey = `${a}|${b}`;
    const existing = edgeMap.get(mapKey);
    if (!existing) {
      edgeMap.set(mapKey, {
        a,
        b,
        kind,
        txHashes: txKey ? new Set([txKey]) : new Set(),
        fallbackCount: txKey ? 0 : 1,
      });
      return;
    }
    existing.kind = mergeKind(existing.kind, kind);
    if (txKey) existing.txHashes.add(txKey);
    else existing.fallbackCount += 1;
  };

  for (const tx of transactions) {
    const hash = tx.intent_hash ?? null;
    if (hash) {
      if (seenHashes.has(hash)) continue;
      seenHashes.add(hash);
    }

    const fungible = tx.balance_changes?.fungible_balance_changes ?? [];
    const targetResources: Array<{ resource: string; kind: 'token' | 'xrd'; minDelta: number }> = [
      { resource: resourceAddress, kind: 'token', minDelta: 0 },
    ];
    if (xrdAddress && xrdAddress !== resourceAddress) {
      targetResources.push({ resource: xrdAddress, kind: 'xrd', minDelta: MIN_XRD_LINK });
    }

    for (const { resource, kind, minDelta } of targetResources) {
      const relevant = fungible.filter(c => c.resource_address === resource);
      if (relevant.length === 0) continue;

      const byEntity = new Map<string, number>();
      let hasIntermediary = false;

      for (const c of relevant) {
        const delta = Number(c.balance_change);
        if (!Number.isFinite(delta) || delta === 0) continue;
        if (isIntermediaryEntity(c.entity_address)) {
          hasIntermediary = true;
          break;
        }
        byEntity.set(c.entity_address, (byEntity.get(c.entity_address) ?? 0) + delta);
      }
      if (hasIntermediary) continue;

      const senders: string[] = [];
      const receivers: string[] = [];
      let distinctAccounts = 0;

      for (const [entity, net] of byEntity.entries()) {
        if (!entity.startsWith('account_')) continue;
        if (Math.abs(net) <= minDelta) continue;
        distinctAccounts += 1;
        if (net < 0 && candidateSet.has(entity)) senders.push(entity);
        if (net > 0 && candidateSet.has(entity)) receivers.push(entity);
      }

      if (distinctAccounts > MAX_ACCOUNTS_PER_TX) continue;

      for (const s of senders) {
        for (const r of receivers) {
          recordEdge(s, r, kind, hash);
        }
      }
    }

    const nonFungible = tx.balance_changes?.non_fungible_balance_changes ?? [];
    const nftRelevant = nonFungible.filter(c => c.resource_address === resourceAddress);
    if (nftRelevant.length > 0) {
      let hasIntermediary = false;
      const nftSenders = new Set<string>();
      const nftReceivers = new Set<string>();
      const nftAccounts = new Set<string>();

      for (const c of nftRelevant) {
        if (isIntermediaryEntity(c.entity_address)) {
          hasIntermediary = true;
          break;
        }
        if (!c.entity_address.startsWith('account_')) continue;
        const added = c.added?.length ?? 0;
        const removed = c.removed?.length ?? 0;
        if (added === 0 && removed === 0) continue;
        nftAccounts.add(c.entity_address);
        if (removed > 0 && candidateSet.has(c.entity_address)) nftSenders.add(c.entity_address);
        if (added > 0 && candidateSet.has(c.entity_address)) nftReceivers.add(c.entity_address);
      }

      if (!hasIntermediary && nftAccounts.size <= MAX_ACCOUNTS_PER_TX) {
        for (const s of nftSenders) {
          for (const r of nftReceivers) {
            recordEdge(s, r, 'token', hash);
          }
        }
      }
    }
  }

  return [...edgeMap.values()].map(({ a, b, kind, txHashes, fallbackCount }) => ({
    a,
    b,
    kind,
    txCount: txHashes.size + fallbackCount,
  }));
}

/**
 * Groups directly connected holders into clusters ("bundles") using Union-Find,
 * calculates combined balances and supply shares, and ranks bundles by combined share.
 */
export function buildHolderConnectionsReport(
  holders: Holder[],
  edges: HolderEdge[],
  shareBase: number,
  analyzedCount: number,
): HolderConnectionsReport {
  const rankOf = new Map<string, number>();
  const amountOf = new Map<string, string>();
  holders.forEach((h, idx) => {
    rankOf.set(h.address, idx + 1);
    amountOf.set(h.address, h.amount);
  });

  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p !== x) {
      const root = find(p);
      parent.set(x, root);
      return root;
    }
    return p;
  };
  const union = (x: string, y: string) => {
    const rx = find(x);
    const ry = find(y);
    if (rx !== ry) parent.set(ry, rx);
  };

  const peersMap = new Map<string, HolderPeerLink[]>();
  const pushPeer = (owner: string, peer: string, kind: ConnectionKind, txCount: number) => {
    const rank = rankOf.get(peer);
    if (!rank) return;
    const list = peersMap.get(owner) ?? [];
    list.push({ address: peer, rank, kind, txCount });
    peersMap.set(owner, list);
  };

  for (const edge of edges) {
    if (!rankOf.has(edge.a) || !rankOf.has(edge.b) || edge.a === edge.b) continue;
    union(edge.a, edge.b);
    pushPeer(edge.a, edge.b, edge.kind, edge.txCount);
    pushPeer(edge.b, edge.a, edge.kind, edge.txCount);
  }

  const groups = new Map<string, string[]>();
  for (const address of peersMap.keys()) {
    const root = find(address);
    const list = groups.get(root) ?? [];
    list.push(address);
    groups.set(root, list);
  }

  const rawBundles = [...groups.values()]
    .filter(members => members.length >= 2)
    .map(members => {
      const ordered = [...members].sort((x, y) => (rankOf.get(x) ?? 0) - (rankOf.get(y) ?? 0));
      const totalAmount = sumDecimals(ordered.map(addr => amountOf.get(addr) ?? '0'));
      const totalShare = shareBase > 0 ? Number(totalAmount) / shareBase : 0;
      return { members: ordered, totalAmount, totalShare };
    })
    .sort((a, b) => (b.totalShare - a.totalShare) || (b.members.length - a.members.length));

  const bundles: HolderBundle[] = rawBundles.map((b, idx) => ({
    id: idx + 1,
    members: b.members,
    totalAmount: b.totalAmount,
    totalShare: b.totalShare,
  }));

  const byAddress: Record<string, HolderConnectionMember> = {};
  for (const bundle of bundles) {
    for (const addr of bundle.members) {
      const peers = (peersMap.get(addr) ?? []).toSorted((x, y) => x.rank - y.rank);
      const directByPeer = new Map(peers.map(p => [p.address, { kind: p.kind, txCount: p.txCount }]));
      const members: HolderBundleMemberDetail[] = bundle.members.map(memberAddr => {
        const amount = amountOf.get(memberAddr) ?? '0';
        return {
          address: memberAddr,
          rank: rankOf.get(memberAddr) ?? 0,
          amount,
          share: shareBase > 0 ? Number(amount) / shareBase : 0,
          directLink: memberAddr === addr ? null : (directByPeer.get(memberAddr) ?? null),
        };
      });
      byAddress[addr] = {
        bundleId: bundle.id,
        memberCount: bundle.members.length,
        totalAmount: bundle.totalAmount,
        totalShare: bundle.totalShare,
        peers,
        members,
      };
    }
  }

  return { analyzedCount, bundles, byAddress };
}

export type HolderSortKey = 'connections' | 'amount' | 'share';

/**
 * Merges newly discovered direct edges into an existing edge list, normalizing pair ordering,
 * combining transfer types (`token` + `xrd` -> `both`), and avoiding double-counting `txCount`.
 */
export function mergeHolderEdges(existing: HolderEdge[], incoming: HolderEdge[]): HolderEdge[] {
  const map = new Map<string, HolderEdge>();

  const push = (edge: HolderEdge) => {
    const [a, b] = edge.a < edge.b ? [edge.a, edge.b] : [edge.b, edge.a];
    if (!a || !b || a === b) return;
    const key = `${a}|${b}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { a, b, kind: edge.kind, txCount: edge.txCount });
      return;
    }
    map.set(key, {
      a,
      b,
      kind: prev.kind === edge.kind ? prev.kind : 'both',
      txCount: Math.max(prev.txCount, edge.txCount),
    });
  };

  for (const e of existing) push(e);
  for (const e of incoming) push(e);
  return [...map.values()];
}

export type HolderSortState = {
  key: HolderSortKey;
  direction: 'desc' | 'asc';
} | null;

/**
 * Cycles column sort through three clicks: descending -> ascending -> default (none).
 * Clicking a different column starts descending on that column.
 */
export function cycleHolderSort(current: HolderSortState, key: HolderSortKey): HolderSortState {
  if (!current || current.key !== key) return { key, direction: 'desc' };
  if (current.direction === 'desc') return { key, direction: 'asc' };
  return null;
}

/**
 * Sorts holders by connections bundle share, token amount, or supply share.
 * Unconnected rows have score `-1`, so descending shows largest bundles first (unconnected last)
 * and ascending shows unconnected rows first followed by smallest-to-largest bundles.
 * Members of the same bundle stay grouped together when bundle shares tie.
 */
export function sortHolders<T extends { address: string; amount: string }>(
  holders: T[],
  sort: HolderSortState,
  connections?: Record<string, HolderConnectionMember>,
  shareBase?: number,
): T[] {
  if (!sort) return holders;
  const dir = sort.direction === 'asc' ? 1 : -1;

  return [...holders].sort((a, b) => {
    if (sort.key === 'connections') {
      const ca = connections?.[a.address];
      const cb = connections?.[b.address];
      const sa = ca ? ca.totalShare : -1;
      const sb = cb ? cb.totalShare : -1;
      if (sa !== sb) return (sa - sb) * dir;
      if (ca && cb && ca.bundleId !== cb.bundleId) {
        return ca.bundleId - cb.bundleId;
      }
      return Number(b.amount) - Number(a.amount);
    }

    const base = shareBase && shareBase > 0 && sort.key === 'share' ? shareBase : 1;
    const va = Number(a.amount) / base;
    const vb = Number(b.amount) / base;
    return (va - vb) * dir;
  });
}

/**
 * Returns the target `account_` address when a holder search uniquely (or exactly) identifies
 * a single personal account holder, enabling automatic on-demand connection checks.
 */
export function findFocusedHolderAccount(
  holders: Holder[] | null | undefined,
  ranks: Record<string, number>,
  rawQuery: string,
): string | null {
  const needle = rawQuery.trim().toLowerCase();
  if (!holders || !needle) return null;

  const exact = holders.find(
    (h) => h.address.toLowerCase() === needle && h.address.startsWith('account_'),
  );
  if (exact) return exact.address;

  const partial = holders.filter(
    (h) =>
      h.address.startsWith('account_') &&
      (h.address.toLowerCase().includes(needle) || `#${ranks[h.address]}` === needle),
  );
  return partial.length === 1 ? partial[0].address : null;
}

export interface FilterHoldersOptions {
  query: string;
  connectedOnly: boolean;
  connections?: Record<string, HolderConnectionMember>;
  ranks: Record<string, number>;
  getKnownName?: (address: string) => string | undefined;
  formatBundleLabel?: (bundleId: number) => string;
}

/**
 * Filters holders by connection status and search query (address, known label, `#rank`, or bundle `#id`).
 */
export function filterHolders(
  holders: Holder[],
  { query, connectedOnly, connections, ranks, getKnownName, formatBundleLabel }: FilterHoldersOptions,
): Holder[] {
  const needle = query.trim().toLowerCase();
  return holders.filter((h) => {
    const conn = connections?.[h.address];
    if (connectedOnly && connections && !conn) return false;
    if (!needle) return true;
    if (h.address.toLowerCase().includes(needle)) return true;
    if (getKnownName?.(h.address)?.toLowerCase().includes(needle)) return true;
    const rank = ranks[h.address];
    if (rank !== undefined && `#${rank}` === needle) return true;
    if (conn) {
      const bundleLabel = formatBundleLabel?.(conn.bundleId).toLowerCase();
      if (bundleLabel?.includes(needle) || `#${conn.bundleId}` === needle) return true;
    }
    return false;
  });
}
