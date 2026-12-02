'use client';

/**
 * features/dashboard/staking/hooks/useValidatorFilters.ts
 *
 * Memoized filtering + sorting of the validator list, plus progressive
 * rendering via an IntersectionObserver sentinel.
 */

import { useState, useEffect, useRef } from 'react';
import type { Validator } from '@/types/radix';
import { VALIDATOR_PAGE_SIZE } from '@/constants/dashboard';
import type { SortMode } from '@/features/dashboard/types';
import type { StakeState } from './useStakeStates';

/** Tags answered by what the connected wallet holds, not by the validator. */
export const STAKE_STATE_TAGS = ['Staking', 'Unstaking', 'Claim'] as const;
const STAKE_STATE_KEY = { Staking: 'staking', Unstaking: 'unstaking', Claim: 'claim' } as const;

/**
 * Tags that must NOT implicitly restrict results to active validators:
 * - `Active` / `Inactive` control status explicitly.
 * - `Unregistered` validators are inactive by protocol design.
 * - Wallet stake-state tags can match inactive validators (e.g. pending unstakes/claims).
 */
const NON_IMPLICIT_ACTIVE_TAGS = new Set<string>([
  'Active',
  'Inactive',
  'Unregistered',
  ...STAKE_STATE_TAGS,
]);

export type ValidatorSortMetric = 'default' | 'stake' | 'uptime' | 'fee' | 'fee_change';

/**
 * Determines which metric the validator sort buttons operate on based on active tags.
 * When multiple metric-specific filters are active, the most recently selected one wins.
 */
export function getValidatorSortMetric(activeTags: readonly string[]): ValidatorSortMetric {
  for (let i = activeTags.length - 1; i >= 0; i--) {
    const tag = activeTags[i];
    if (tag === 'Total Stake') return 'stake';
    if (tag === 'High Uptime') return 'uptime';
    if (tag === 'Low Fee') return 'fee';
    if (tag === 'Fee Change') return 'fee_change';
  }
  return 'default';
}

const feeChangeDelta = (v: Validator) => (v.upcomingFee ?? v.nominalFee) - v.nominalFee;

const METRIC_ASC_COMPARATORS: Partial<Record<ValidatorSortMetric, (a: Validator, b: Validator) => number>> = {
  stake: (a, b) => a.totalStakeXRD - b.totalStakeXRD,
  uptime: (a, b) =>
    (a.recentUptime - b.recentUptime) ||
    (a.totalUptime - b.totalUptime) ||
    (a.totalStakeXRD - b.totalStakeXRD),
  fee: (a, b) => (a.nominalFee - b.nominalFee) || (a.totalStakeXRD - b.totalStakeXRD),
  fee_change: (a, b) =>
    (feeChangeDelta(a) - feeChangeDelta(b)) ||
    ((a.upcomingFee ?? a.nominalFee) - (b.upcomingFee ?? b.nominalFee)),
};

export function getDefaultSortModeForMetric(metric: ValidatorSortMetric): 'newest' | 'oldest' | null {
  if (metric === 'stake') return 'newest';
  if (metric === 'uptime') return 'newest';
  if (metric === 'fee') return 'oldest';
  if (metric === 'fee_change') return 'newest';
  return null;
}

export function resolveAutoSortTransition(
  prevTags: readonly string[],
  nextTags: readonly string[],
  currentSortMode: SortMode,
  wasAutoSort: boolean,
): { nextSortMode: SortMode; nextWasAutoSort: boolean } {
  const prevMetric = getValidatorSortMetric(prevTags);
  const nextMetric = getValidatorSortMetric(nextTags);
  if (prevMetric === nextMetric) {
    return { nextSortMode: currentSortMode, nextWasAutoSort: wasAutoSort };
  }
  const nextDefault = getDefaultSortModeForMetric(nextMetric);
  if (nextDefault) {
    if (currentSortMode === 'random' || wasAutoSort) {
      return { nextSortMode: nextDefault, nextWasAutoSort: true };
    }
    return { nextSortMode: currentSortMode, nextWasAutoSort: false };
  }
  if (wasAutoSort) {
    return { nextSortMode: 'random', nextWasAutoSort: false };
  }
  return { nextSortMode: currentSortMode, nextWasAutoSort: false };
}

interface UseValidatorFiltersOptions {
  validators:  Validator[];
  activeTags:  string[];
  searchQuery: string;
  sortMode:    SortMode;
  network:     string;
  activeView:  'staking' | 'transactions';
  randomSeed:  number;
  pinnedValidatorAddresses?: string[];
  ownerValidatorAddresses?: string[];
  isWalletFilterActive?: boolean;
  /** Validator address → what the wallet has with it; feeds the Staking / Unstaking / Claim tags. */
  stakeStates?: Record<string, StakeState>;
}

interface UseValidatorFiltersReturn {
  filtered:        Validator[];
  visibleValCount: number;
  sentinelRef:     React.RefObject<HTMLDivElement | null>;
}

export function useValidatorFilters({
  validators, activeTags, searchQuery, sortMode, network, activeView, randomSeed, pinnedValidatorAddresses, ownerValidatorAddresses, isWalletFilterActive, stakeStates
}: UseValidatorFiltersOptions): UseValidatorFiltersReturn {

  // React Compiler automatically memoizes this derived calculation.
  const filtered = (() => {
    let result = [...validators];
    const sortMetric = getValidatorSortMetric(activeTags);

    // 1. Filter by Tags
    if (!activeTags.includes('All')) {
      const hasActive = activeTags.includes('Active');
      const hasInactive = activeTags.includes('Inactive');

      // Status filters (OR logic between them).
      // Attribute/category filters implicitly require active validators unless
      // the user explicitly selected `Active` or `Inactive`.
      const requiresImplicitActive =
        !hasActive &&
        !hasInactive &&
        activeTags.some(tag => !NON_IMPLICIT_ACTIVE_TAGS.has(tag));

      if (hasActive || hasInactive) {
        result = result.filter(v => {
          if (hasActive && v.status === 'active') return true;
          if (hasInactive && v.status === 'inactive') return true;
          return false;
        });
      } else if (requiresImplicitActive) {
        result = result.filter(v => v.status === 'active');
      }

      // Wallet-state filters (OR logic between them)
      const stakeTags = STAKE_STATE_TAGS.filter(tag => activeTags.includes(tag));
      if (stakeTags.length > 0) {
        result = result.filter(v => stakeTags.some(tag => stakeStates?.[v.address]?.[STAKE_STATE_KEY[tag]]));
      }

      // Attribute filters (AND logic)
      activeTags.forEach(tag => {
        if (tag === 'Active' || tag === 'Inactive' || tag === 'Total Stake') return;
        if ((STAKE_STATE_TAGS as readonly string[]).includes(tag)) return;

        if (tag === 'Low Fee') {
          if (!(sortMetric === 'fee' && sortMode === 'newest')) {
            result = result.filter(v => v.nominalFee <= 2);
          }
        } else if (tag === 'High Uptime') {
          if (!(sortMetric === 'uptime' && sortMode === 'oldest')) {
            result = result.filter(v => v.recentUptime >= 98.5);
          }
        } else if (tag === 'Fee Change') {
          result = result.filter(v => v.hasPendingFeeChange);
        } else if (tag === 'Closed') {
          result = result.filter(v => !v.externalStakeAccepted);
        } else if (tag === 'Unregistered') {
          result = result.filter(v => !v.registered);
        } else if (tag === 'Community') {
          result = result.filter(v =>
            (v.tags ?? []).includes('Community') || (v.tags ?? []).includes('Hispanic Community'),
          );
        } else {
          result = result.filter(v => (v.tags ?? []).includes(tag));
        }
      });
    }

    // 2. Search
    const query = searchQuery.toLowerCase().trim();
    if (query) {
      result = result.filter(v =>
        v.name.toLowerCase().includes(query) ||
        v.address.toLowerCase().includes(query) ||
        (v.country ?? '').toLowerCase().includes(query),
      );
    }

    // 3. Sort
    const metricAsc = METRIC_ASC_COMPARATORS[sortMetric];
    if (sortMode === 'date') {
      result.sort((a, b) => b.apy - a.apy);
    } else if (metricAsc) {
      const dir = sortMetric === 'fee'
        ? (sortMode === 'newest' ? -1 : 1)
        : (sortMode === 'oldest' ? 1 : -1);
      result.sort((a, b) => metricAsc(a, b) * dir);
    } else {
      if (sortMode === 'newest') result.sort((a, b) => b.totalStakeXRD - a.totalStakeXRD);
      if (sortMode === 'oldest') result.sort((a, b) => a.totalStakeXRD - b.totalStakeXRD);

      // Deterministic Random Sorting (using stable seed)
      if (sortMode === 'random') {
        // Mulberry32 PRNG — simple, fast, and deterministic
        const mulberry32 = (seed: number) => {
          return () => {
            let t = (seed += 0x6D2B79F5);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          };
        };

        const rand = mulberry32(randomSeed);

        // 1. Assign random 'eligibility' (Lottery only in 'All' view)
        const isMixedView = activeTags.includes('All') && !searchQuery.trim();

        const scored = result.map(v => {
          let p = 1.0;
          if (isMixedView) {
            if (v.status !== 'active') p = 0.05;
            else if (v.delegatedStakePercent > 2) p = 0.25;
          }

          // Lottery winner (deterministic based on seed + validator address)
          const vSeed = v.address.split('').reduce((acc, char) => acc + char.charCodeAt(0), randomSeed);
          const vRand = mulberry32(vSeed)();

          const lotteryWinner = vRand < p;
          return { v, lotteryWinner, tieBreaker: rand() };
        });

        // 2. Sort by lottery victory, then by random tie-breaker
        scored.sort((a, b) => {
          if (a.lotteryWinner !== b.lotteryWinner) {
            return a.lotteryWinner ? -1 : 1;
          }
          return b.tieBreaker - a.tieBreaker;
        });

        result = scored.map(s => s.v);
      }
    }

    // 4. Wallet Exclusive Filter
    if (isWalletFilterActive) {
      if (pinnedValidatorAddresses && pinnedValidatorAddresses.length > 0) {
        result = result.filter(v => pinnedValidatorAddresses.includes(v.address));
      } else {
        // If the wallet filter is active but there are no pinned validators, return empty
        result = [];
      }
    }

    // 5. Pin Owner Validators to the Top on "All" or while the wallet filter is active
    if (
      (isWalletFilterActive || activeTags.includes('All')) &&
      ownerValidatorAddresses &&
      ownerValidatorAddresses.length > 0 &&
      result.length > 0
    ) {
      const ownerValidators = result.filter(v => ownerValidatorAddresses.includes(v.address));
      const otherValidators = result.filter(v => !ownerValidatorAddresses.includes(v.address));
      result = [...ownerValidators, ...otherValidators];
    }

    return result;
  })();

  const [visibleValCount, setVisibleValCount] = useState(VALIDATOR_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const [prevDeps, setPrevDeps] = useState({ activeTags, searchQuery, sortMode, network, randomSeed, isWalletFilterActive });
  if (
    activeTags !== prevDeps.activeTags ||
    searchQuery !== prevDeps.searchQuery ||
    sortMode !== prevDeps.sortMode ||
    network !== prevDeps.network ||
    randomSeed !== prevDeps.randomSeed ||
    isWalletFilterActive !== prevDeps.isWalletFilterActive
  ) {
    setPrevDeps({ activeTags, searchQuery, sortMode, network, randomSeed, isWalletFilterActive });
    setVisibleValCount(VALIDATOR_PAGE_SIZE);
  }

  useEffect(() => {
    if (activeView !== 'staking' || visibleValCount >= filtered.length) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting)
          setVisibleValCount(prev => Math.min(prev + VALIDATOR_PAGE_SIZE, filtered.length));
      },
      { rootMargin: '200px' },
    );
    const el = sentinelRef.current;
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [activeView, visibleValCount, filtered.length, filtered]);

  return { filtered, visibleValCount, sentinelRef };
}
