'use client';

/**
 * Dashboard view state that the URL is the source of truth for.
 *
 * The local state here exists only so the UI paints immediately; every change
 * is also written to the URL through `useDashboardNavigation`, which re-runs
 * the server component so the prefetch stays in play. Nothing in this file
 * touches `window.history` any more.
 */
import { useState, useDeferredValue, useEffect, useRef } from 'react';
import type { DashboardView, Network } from '../types';
import { resolveEntityKind, segmentToView, type RankingKey } from '../lib/routes';
import { detectAddressNetwork, isRadixAddress } from '../utils/radixAddress';
import { isXrdDomain, normalizeXrdDomain } from '../utils/rns';
import { useDashboardNavigation } from './useDashboardNavigation';

export interface RnsLookupState {
  domain: string;
  status: 'resolving' | 'resolved' | 'not_found' | 'error';
  address: string | null;
  addresses?: string[];
}

/**
 * Remembers the last resolved `.xrd` domain in memory across Next.js route
 * transitions (`/dashboard/explorer` -> `/dashboard/account/[address]`) so
 * mounting the target route keeps showing the searched `.xrd` domain instead
 * of reverting to a different domain held by the same wallet.
 */
interface RememberedRns {
  domain: string;
  addresses: string[];
}

let rememberedRns: RememberedRns | null = null;

function readRememberedRns(address: string): RememberedRns | null {
  const clean = address.trim();
  if (!rememberedRns || !clean || !rememberedRns.addresses.includes(clean)) return null;
  return rememberedRns;
}

function writeRememberedRns(next: RememberedRns | null) {
  rememberedRns = next;
}

export interface UseDashboardUrlSyncOptions {
  initialView: DashboardView;
  initialNetwork: Network;
  initialSearchQuery: string;
  initialDateRange?: { start: string | null; end: string | null };
  /** Active locale, needed to build canonical dashboard paths. */
  locale: string;
}

export function useDashboardUrlSync({
  initialView,
  initialNetwork,
  initialSearchQuery,
  initialDateRange = { start: null, end: null },
  locale,
}: UseDashboardUrlSyncOptions) {
  // The URL is still the source of truth, but the view is held in state so a
  // switch is instant: the History API moves the address without unmounting the
  // dashboard, and the effect below keeps the two in step for back/forward.
  const [activeView, setActiveView] = useState<DashboardView>(initialView);

  // Back/forward move through the History API without a navigation, so the view
  // is re-read from the address rather than left behind.
  useEffect(() => {
    const syncFromUrl = () => {
      const segment = window.location.pathname.split('/').filter(Boolean).pop() ?? '';
      const fromUrl = segmentToView(segment);
      if (fromUrl) setActiveView(fromUrl);
    };
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);
  const [network, setNetwork] = useState<Network>(initialNetwork);
  const deferredNetwork = useDeferredValue(network);

  const [initialMatchedRns] = useState(() => readRememberedRns(initialSearchQuery));

  const [searchQuery, _setSearchQuery] = useState(
    initialMatchedRns ? initialMatchedRns.domain : initialSearchQuery,
  );
  const laggingSearch = useDeferredValue(searchQuery);
  const [dateRange, setDateRange] = useState(initialDateRange);
  const [rnsLookup, setRnsLookup] = useState<RnsLookupState | null>(() =>
    initialMatchedRns
      ? {
          domain: initialMatchedRns.domain,
          status: 'resolved',
          address: initialSearchQuery.trim(),
          addresses: initialMatchedRns.addresses,
        }
      : null,
  );
  const rnsSeqRef = useRef(0);
  const rnsAbortRef = useRef<AbortController | null>(null);

  const resolvedRnsAddress =
    rnsLookup?.status === 'resolved' &&
    rnsLookup.address &&
    normalizeXrdDomain(searchQuery) === rnsLookup.domain
      ? rnsLookup.address
      : null;

  // Deferring keeps typing smooth, but CLEARING has to land at once: switching
  // view resets the search, and a stale term would filter the incoming list for
  // a frame and flash an empty state. When an `.xrd` domain resolves, pass its
  // ledger address downstream while keeping the typed domain visible in the box.
  const deferredSearch = resolvedRnsAddress ?? (searchQuery === '' ? '' : laggingSearch);

  useEffect(() => {
    writeRememberedRns(
      rnsLookup?.status === 'resolved' && rnsLookup.addresses?.length
        ? { domain: rnsLookup.domain, addresses: rnsLookup.addresses }
        : null,
    );
  }, [rnsLookup]);

  useEffect(() => () => {
    rnsAbortRef.current?.abort();
  }, []);

  const nav = useDashboardNavigation({ locale, view: activeView });
  const [activeRanking, setActiveRanking] = useState<string | null>(nav.committedRanking);

  // Keep activeRanking in sync when back/forward or route transitions change `?ranking=`.
  const [urlRanking, setUrlRanking] = useState(nav.committedRanking);
  if (nav.committedRanking !== urlRanking) {
    setUrlRanking(nav.committedRanking);
    setActiveRanking(nav.committedRanking);
  }

  // The URL can name another entity without the box being typed in: a link
  // to a pool or locker inside a card, or back / forward. The box follows it
  // then, so the grid shows that entity's card. Typing a full address moves
  // the URL to the same value, so this never fights the user.
  const [urlEntity, setUrlEntity] = useState(nav.committedEntity);
  if (nav.committedEntity !== urlEntity) {
    setUrlEntity(nav.committedEntity);
    const matchesResolvedDomain =
      rnsLookup?.status === 'resolved' &&
      Boolean(nav.committedEntity) &&
      (rnsLookup.address === nav.committedEntity ||
        Boolean(rnsLookup.addresses?.includes(nav.committedEntity as string))) &&
      normalizeXrdDomain(searchQuery) === rnsLookup.domain;
    if (!matchesResolvedDomain) {
      setRnsLookup(null);
      if ((nav.committedEntity ?? '') !== searchQuery.trim()) {
        _setSearchQuery(nav.committedEntity ?? '');
      }
    }
  }

  const cancelRnsLookup = () => {
    rnsAbortRef.current?.abort();
    rnsSeqRef.current += 1;
    writeRememberedRns(null);
    setRnsLookup(null);
  };

  const focusResolvedAddress = (address: string) => {
    setActiveRanking(null);
    if (activeView === 'staking' && resolveEntityKind(address) !== 'validator') {
      setActiveView('transactions');
    }
    const detected = detectAddressNetwork(address);
    if (detected && detected !== network) {
      setNetwork(detected);
      nav.focusEntity(address, detected);
    } else {
      nav.focusEntity(address);
    }
  };

  /**
   * Typing filters on the client instantly. Only a COMPLETE address is a
   * shareable destination, so only then does the URL move (to that entity's
   * page); clearing the box returns to the list.
   */
  const setSearchQuery = (query: string) => {
    _setSearchQuery(query);
    const trimmed = query.trim();
    rnsAbortRef.current?.abort();
    rnsSeqRef.current += 1;

    if (isXrdDomain(trimmed)) {
      const domain = normalizeXrdDomain(trimmed);
      const seq = rnsSeqRef.current;
      const controller = new AbortController();
      rnsAbortRef.current = controller;
      setRnsLookup({ domain, status: 'resolving', address: null });

      fetch(`/api/rns/resolve?domain=${encodeURIComponent(domain)}&network=${network}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json() as Promise<{
            domain: string;
            found: boolean;
            address: string | null;
            addresses?: string[];
          }>;
        })
        .then((data) => {
          if (seq !== rnsSeqRef.current) return;
          if (data.found && data.address) {
            const addresses = data.addresses?.length ? data.addresses : [data.address];
            writeRememberedRns({ domain: data.domain, addresses });
            setRnsLookup({
              domain: data.domain,
              status: 'resolved',
              address: data.address,
              addresses,
            });
            focusResolvedAddress(data.address);
          } else {
            writeRememberedRns(null);
            setRnsLookup({ domain: data.domain, status: 'not_found', address: null });
          }
        })
        .catch((err) => {
          if ((err as { name?: string })?.name === 'AbortError') return;
          if (seq !== rnsSeqRef.current) return;
          writeRememberedRns(null);
          setRnsLookup({ domain, status: 'error', address: null });
        });
      return;
    }

    writeRememberedRns(null);
    setRnsLookup(null);

    if (isRadixAddress(trimmed)) {
      focusResolvedAddress(trimmed);
    } else if (!trimmed) {
      nav.focusEntity(null);
    }
  };

  const handleRankingChange = (ranking: string | null) => {
    setActiveRanking(ranking);
    if (ranking) {
      cancelRnsLookup();
      _setSearchQuery('');
      nav.setRanking(ranking as RankingKey, network);
    } else {
      nav.setRanking(null, network);
    }
  };

  const handleDateRangeChange = (range: { start: string | null; end: string | null }) => {
    setDateRange(range);
    nav.setDateRange(range);
  };

  /**
   * Each view is a route of its own, so switching is a real navigation: the URL
   * becomes canonical, the server re-runs its prefetch and the back button
   * undoes it.
   *
   * The view is NOT flipped locally first. Doing so made the still-mounted page
   * render the other view for a frame, which showed the wrong grid column count
   * (the deferred value still held the previous view's) and made the toolbar
   * button's active styling bounce. Inside a transition React keeps the current
   * UI untouched until the new route is ready, so the switch stays clean.
   */
  const handleViewChange = (view: DashboardView) => {
    cancelRnsLookup();
    _setSearchQuery('');
    setActiveRanking(null);
    setDateRange({ start: null, end: null });
    setActiveView(view);
    nav.goToView(view);
  };

  const handleNetworkChange = (net: Network) => {
    cancelRnsLookup();
    _setSearchQuery('');
    setActiveRanking(null);
    setDateRange({ start: null, end: null });
    setNetwork(net);
    nav.setNetwork(net);
  };

  return {
    activeView,
    network,
    deferredNetwork,
    searchQuery,
    setSearchQuery,
    rnsLookup,
    deferredSearch,
    activeRanking,
    handleRankingChange,
    dateRange,
    handleDateRangeChange,
    handleViewChange,
    handleNetworkChange,
    /** Lets the UI show a pending state while the server catches up. */
    isNavigating: nav.isNavigating,
    /**
     * The entity the URL is committed to. Lags the search box during a
     * navigation, which is exactly what keeps the entity card and the
     * transactions beneath it changing in the same frame.
     */
    committedEntity: nav.committedEntity,
    /** Query-only URL writes, for state owned elsewhere (e.g. the tag filter). */
    setTagInUrl: nav.setTag,
  };
}

export interface UseDashboardUrlEffectsOptions {
  searchQuery: string;
  activeView: DashboardView;
  network: Network;
  setExpandedTxs: (ids: Set<string>) => void;
}

/**
 * Expands the transaction a link points at. The entity now lives in the path,
 * so it arrives through `searchQuery` (the server seeds it from the route) and
 * no longer has to be read back out of `window.location`.
 */
export function useDashboardUrlEffects({
  searchQuery,
  setExpandedTxs,
}: UseDashboardUrlEffectsOptions) {
  useEffect(() => {
    const value = searchQuery.trim();
    if (value.startsWith('txid_')) setExpandedTxs(new Set([value]));
  }, [searchQuery, setExpandedTxs]);
}
