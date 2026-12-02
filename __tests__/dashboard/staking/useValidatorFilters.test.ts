import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useValidatorFilters, getValidatorSortMetric, resolveAutoSortTransition } from '@/features/dashboard/staking/hooks/useValidatorFilters';
import { type Validator } from '@/types/radix';

describe('useValidatorFilters', () => {
  const mockValidator = (id: string, status: 'active' | 'inactive', fee: number, apy: number, stake: number): Validator => ({
    id,
    name: `Validator ${id}`,
    address: `validator_rdx${id}`,
    status,
    nominalFee: fee,
    apy,
    totalStakeXRD: stake,
    recentUptime: 99,
    tags: [],
    // ... other required fields with dummy data
    website: '',
    lsuResource: '',
    publicKey: '',
    externalStakeAccepted: true,
    registered: true,
    protocolUpdateVote: '',
    recentProposalsMissed: 0,
    recentProposalsMade: 0,
    totalProposalsMissed: 0,
    totalProposalsMade: 0,
    totalUptime: 99,
    startOfLiveProposalsMade: 0,
    startOfLiveProposalsMissed: 0,
    serverLiveProposalsMade: 0,
    serverLiveProposalsMissed: 0,
    rank: 1,
    delegators: 10,
    delegatedStake: stake,
    delegatedStakePercent: 1,
    ownerDelegation: 0,
    ownerAddress: '',
    lsu2xrdFactor: 1,
    apyProjection: apy,
    effectiveFee: fee,
    onlineStatus: true,
    acceptsConnect: true,
    provider: '',
    providerPercent: 0,
    country: '',
    countryPercent: 0,
    countryCode: '',
    version: '',
    commit: '',
    epochPerformance: [],
    feePercent: fee,
    uptimePercent: 99,
    ownerStake: 0,
    proposalsMade: 0,
    proposalsMissed: 0
  });

  const validators: Validator[] = [
    mockValidator('1', 'active', 1, 5, 1000),
    mockValidator('2', 'inactive', 5, 2, 500),
    mockValidator('3', 'active', 0.5, 6, 2000),
  ];

  const baseOptions = {
    validators,
    searchQuery: '',
    sortMode: 'random' as const,
    network: 'mainnet' as const,
    activeView: 'staking' as const,
    randomSeed: 123,
    activeTags: [] as string[],
  };

  it('filters by "Active" tag', () => {
    const { result } = renderHook(() => useValidatorFilters({
      ...baseOptions,
      activeTags: ['Active'],
    }));
    expect(result.current.filtered).toHaveLength(2);
    expect(result.current.filtered.every(v => v.status === 'active')).toBe(true);
  });

  it('filters by "Inactive" tag', () => {
    const { result } = renderHook(() => useValidatorFilters({
      ...baseOptions,
      activeTags: ['Inactive'],
    }));
    expect(result.current.filtered).toHaveLength(1);
    expect(result.current.filtered[0].id).toBe('2');
  });

  describe('wallet stake-state tags', () => {
    const stakeStates = {
      validator_rdx1: { staking: true, unstaking: false, claim: false },
      validator_rdx2: { staking: false, unstaking: true, claim: false },
      validator_rdx3: { staking: true, unstaking: false, claim: true },
    };

    it('"Staking" keeps the validators the wallet holds LSUs of', () => {
      const { result } = renderHook(() => useValidatorFilters({ ...baseOptions, activeTags: ['Staking'], stakeStates }));
      expect(result.current.filtered.map(v => v.id).sort()).toEqual(['1', '3']);
    });

    it('combines the stake-state tags with OR logic', () => {
      const { result } = renderHook(() => useValidatorFilters({ ...baseOptions, activeTags: ['Unstaking', 'Claim'], stakeStates }));
      expect(result.current.filtered.map(v => v.id).sort()).toEqual(['2', '3']);
    });

    it('is AND-ed with the other tags', () => {
      const { result } = renderHook(() => useValidatorFilters({ ...baseOptions, activeTags: ['Active', 'Unstaking'], stakeStates }));
      expect(result.current.filtered).toHaveLength(0);
    });

    it('matches nothing without stake states, instead of treating the tag as a validator tag', () => {
      const { result } = renderHook(() => useValidatorFilters({ ...baseOptions, activeTags: ['Claim'] }));
      expect(result.current.filtered).toHaveLength(0);
    });
  });

  it('combines "Active" and "Inactive" using OR logic', () => {
    const { result } = renderHook(() => useValidatorFilters({
      ...baseOptions,
      activeTags: ['Active', 'Inactive'],
    }));
    // Should show all as some are active and some are inactive
    expect(result.current.filtered).toHaveLength(3);
  });

  it('combines "Active" and "Low Fee" using AND logic', () => {
    const { result } = renderHook(() => useValidatorFilters({
      ...baseOptions,
      activeTags: ['Active', 'Low Fee'],
    }));
    // Both active validators have fee <= 2, so both should show
    expect(result.current.filtered).toHaveLength(2);
  });

  it('sorts by APY (newest/date)', () => {
    const { result } = renderHook(() => useValidatorFilters({
      ...baseOptions,
      activeTags: ['All'],
      sortMode: 'date',
    }));
    // APYs are 5, 2, 6. Sorted desc: 6, 5, 2
    expect(result.current.filtered[0].id).toBe('3');
    expect(result.current.filtered[1].id).toBe('1');
    expect(result.current.filtered[2].id).toBe('2');
  });

  /**
   * The wallet filter and the search are two halves of one answer, and the
   * grid renders whatever pair it is handed. Handing it a pair from two
   * different moments — the search already cleared, the wallet filter not yet
   * back on — is what flashed the whole network for a frame between clearing
   * the box and the wallet's own validators returning. These pin down what
   * each pair means, so the caller has something to be consistent WITH.
   */
  describe('the wallet filter', () => {
    it('keeps only the wallet\'s validators', () => {
      const { result } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        isWalletFilterActive: true,
        pinnedValidatorAddresses: ['validator_rdx2'],
      }));
      expect(result.current.filtered.map(v => v.id)).toEqual(['2']);
    });

    it('shows nothing rather than everything when the wallet stakes nowhere', () => {
      const { result } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        isWalletFilterActive: true,
        pinnedValidatorAddresses: [],
      }));
      expect(result.current.filtered).toHaveLength(0);
    });

    it('is what a cleared search must come back to, in the same pass', () => {
      // The state right after the x is pressed: no search term, filter on.
      const { result } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        searchQuery: '',
        isWalletFilterActive: true,
        pinnedValidatorAddresses: ['validator_rdx2'],
      }));
      expect(result.current.filtered.map(v => v.id)).toEqual(['2']);

      // The pair that used to appear for one render in between: search gone,
      // filter still off. It shows the whole network, which is why the two
      // values must never be read from different renders.
      const { result: mismatched } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        searchQuery: '',
        isWalletFilterActive: false,
        pinnedValidatorAddresses: ['validator_rdx2'],
      }));
      expect(mismatched.current.filtered.length).toBeGreaterThan(1);
    });

    it('pins owner validators on "All" or when the wallet filter is active, but not on specific filters with wallet filter off', () => {
      const { result: allFilter } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        activeTags: ['All'],
        sortMode: 'newest',
        isWalletFilterActive: false,
        ownerValidatorAddresses: ['validator_rdx2'],
      }));
      expect(allFilter.current.filtered.map(v => v.id)).toEqual(['2', '3', '1']);

      const uptimeValidators: Validator[] = [
        { ...mockValidator('1', 'active', 1, 5, 1000), recentUptime: 99.9, totalUptime: 99.9 },
        { ...mockValidator('2', 'active', 1, 5, 2000), recentUptime: 80.0, totalUptime: 80.0 },
        { ...mockValidator('3', 'active', 1, 5, 3000), recentUptime: 99.0, totalUptime: 99.0 },
      ];
      const { result: specificFilterOff } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: uptimeValidators,
        activeTags: ['High Uptime'],
        sortMode: 'oldest',
        isWalletFilterActive: false,
        ownerValidatorAddresses: ['validator_rdx1'],
      }));
      expect(specificFilterOff.current.filtered.map(v => v.id)).toEqual(['2', '3', '1']);

      const { result: filterOn } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        activeTags: ['Active'],
        sortMode: 'newest',
        isWalletFilterActive: true,
        pinnedValidatorAddresses: ['validator_rdx1', 'validator_rdx3'],
        ownerValidatorAddresses: ['validator_rdx1'],
      }));
      expect(filterOn.current.filtered.map(v => v.id)).toEqual(['1', '3']);
    });
  });

  describe('metric-aware sorting', () => {
    it('resolves the active sort metric from tags, favouring the most recent metric tag', () => {
      expect(getValidatorSortMetric(['All'])).toBe('default');
      expect(getValidatorSortMetric(['Active'])).toBe('default');
      expect(getValidatorSortMetric(['Community'])).toBe('default');
      expect(getValidatorSortMetric(['Staking'])).toBe('default');
      expect(getValidatorSortMetric(['Total Stake'])).toBe('stake');
      expect(getValidatorSortMetric(['Active', 'Total Stake'])).toBe('stake');
      expect(getValidatorSortMetric(['High Uptime', 'Total Stake'])).toBe('stake');
      expect(getValidatorSortMetric(['High Uptime'])).toBe('uptime');
      expect(getValidatorSortMetric(['Active', 'High Uptime'])).toBe('uptime');
      expect(getValidatorSortMetric(['Low Fee'])).toBe('fee');
      expect(getValidatorSortMetric(['Fee Change'])).toBe('fee_change');
      expect(getValidatorSortMetric(['High Uptime', 'Low Fee'])).toBe('fee');
      expect(getValidatorSortMetric(['Low Fee', 'High Uptime'])).toBe('uptime');
    });

    it('sorts active validators by totalStakeXRD when "Total Stake" is active', () => {
      const stakeValidators: Validator[] = [
        mockValidator('A', 'active', 1, 5, 1000),
        mockValidator('B', 'active', 1, 5, 5000),
        mockValidator('C', 'active', 1, 5, 3000),
        mockValidator('INACTIVE', 'inactive', 1, 5, 9000),
      ];

      const { result: newest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: stakeValidators,
        activeTags: ['Total Stake'],
        sortMode: 'newest',
        ownerValidatorAddresses: ['validator_rdxA'],
        isWalletFilterActive: false,
      }));
      expect(newest.current.filtered.map(v => v.id)).toEqual(['B', 'C', 'A']);

      const { result: oldest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: stakeValidators,
        activeTags: ['Total Stake'],
        sortMode: 'oldest',
      }));
      expect(oldest.current.filtered.map(v => v.id)).toEqual(['A', 'C', 'B']);

      const { result: def } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: stakeValidators,
        activeTags: ['Total Stake'],
        sortMode: 'random',
      }));
      expect(def.current.filtered.map(v => v.id)).toEqual(['B', 'C', 'A']);

      const { result: withInactive } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: stakeValidators,
        activeTags: ['Total Stake', 'Inactive'],
        sortMode: 'newest',
      }));
      expect(withInactive.current.filtered.map(v => v.id)).toEqual(['INACTIVE']);
    });

    it('sorts by recentUptime when "High Uptime" is active and lifts threshold on lowest-uptime sort', () => {
      const uptimeValidators: Validator[] = [
        { ...mockValidator('A', 'active', 1, 5, 5000), recentUptime: 98.7, totalUptime: 98.5 },
        { ...mockValidator('B', 'active', 1, 5, 1000), recentUptime: 99.9, totalUptime: 99.8 },
        { ...mockValidator('C', 'active', 1, 5, 3000), recentUptime: 99.2, totalUptime: 99.0 },
        { ...mockValidator('LOW', 'active', 1, 5, 4000), recentUptime: 60.0, totalUptime: 70.0 },
      ];

      const { result: newest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: uptimeValidators,
        activeTags: ['High Uptime'],
        sortMode: 'newest',
      }));
      expect(newest.current.filtered.map(v => v.id)).toEqual(['B', 'C', 'A']);

      const { result: oldest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: uptimeValidators,
        activeTags: ['High Uptime'],
        sortMode: 'oldest',
      }));
      expect(oldest.current.filtered.map(v => v.id)).toEqual(['LOW', 'A', 'C', 'B']);

      const { result: def } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: uptimeValidators,
        activeTags: ['High Uptime'],
        sortMode: 'random',
      }));
      expect(def.current.filtered.map(v => v.id)).toEqual(['B', 'C', 'A']);
    });

    it('sorts by nominalFee when "Low Fee" is active and lifts threshold on highest-fee sort', () => {
      const feeValidators: Validator[] = [
        mockValidator('A', 'active', 0.5, 5, 5000),
        mockValidator('B', 'active', 2.0, 5, 1000),
        mockValidator('C', 'active', 1.0, 5, 3000),
        mockValidator('HIGH', 'active', 10.0, 5, 4000),
      ];

      const { result: newest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: feeValidators,
        activeTags: ['Low Fee'],
        sortMode: 'newest',
      }));
      expect(newest.current.filtered.map(v => v.id)).toEqual(['HIGH', 'B', 'C', 'A']);

      const { result: oldest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: feeValidators,
        activeTags: ['Low Fee'],
        sortMode: 'oldest',
      }));
      expect(oldest.current.filtered.map(v => v.id)).toEqual(['A', 'C', 'B']);

      const { result: def } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: feeValidators,
        activeTags: ['Low Fee'],
        sortMode: 'random',
      }));
      expect(def.current.filtered.map(v => v.id)).toEqual(['A', 'C', 'B']);
    });

    it('sorts by pending fee delta when "Fee Change" is active', () => {
      const feeChangeValidators: Validator[] = [
        { ...mockValidator('A', 'active', 1, 5, 5000), hasPendingFeeChange: true, upcomingFee: 2 },
        { ...mockValidator('B', 'active', 1, 5, 1000), hasPendingFeeChange: true, upcomingFee: 5 },
        { ...mockValidator('C', 'active', 3, 5, 3000), hasPendingFeeChange: true, upcomingFee: 1 },
      ];

      const { result: newest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: feeChangeValidators,
        activeTags: ['Fee Change'],
        sortMode: 'newest',
      }));
      expect(newest.current.filtered.map(v => v.id)).toEqual(['B', 'A', 'C']);

      const { result: oldest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: feeChangeValidators,
        activeTags: ['Fee Change'],
        sortMode: 'oldest',
      }));
      expect(oldest.current.filtered.map(v => v.id)).toEqual(['C', 'A', 'B']);

      const { result: def } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: feeChangeValidators,
        activeTags: ['Fee Change'],
        sortMode: 'random',
      }));
      expect(def.current.filtered.map(v => v.id)).toEqual(['B', 'A', 'C']);
    });

    it('continues sorting by totalStakeXRD for non-metric tags', () => {
      const { result: newest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        activeTags: ['Active'],
        sortMode: 'newest',
      }));
      expect(newest.current.filtered.map(v => v.id)).toEqual(['3', '1']);

      const { result: oldest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        activeTags: ['All'],
        sortMode: 'oldest',
      }));
      expect(oldest.current.filtered.map(v => v.id)).toEqual(['2', '1', '3']);
    });
  });

  describe('auto-sort transitions', () => {
    it('activates default sort when selecting a metric filter from random and resets on deselect', () => {
      const onSelect = resolveAutoSortTransition(['All'], ['High Uptime'], 'random', false);
      expect(onSelect).toEqual({ nextSortMode: 'newest', nextWasAutoSort: true });

      const onDeselectSameDir = resolveAutoSortTransition(['High Uptime'], ['All'], 'newest', true);
      expect(onDeselectSameDir).toEqual({ nextSortMode: 'random', nextWasAutoSort: false });

      const onDeselectFlipped = resolveAutoSortTransition(['High Uptime'], ['All'], 'oldest', true);
      expect(onDeselectFlipped).toEqual({ nextSortMode: 'random', nextWasAutoSort: false });
    });

    it('preserves a manual sort when selecting and deselecting a metric filter', () => {
      const onSelect = resolveAutoSortTransition(['All'], ['High Uptime'], 'oldest', false);
      expect(onSelect).toEqual({ nextSortMode: 'oldest', nextWasAutoSort: false });

      const onDeselect = resolveAutoSortTransition(['High Uptime'], ['All'], 'oldest', false);
      expect(onDeselect).toEqual({ nextSortMode: 'oldest', nextWasAutoSort: false });
    });

    it('switches default sort across metric filters when auto-sort is active', () => {
      const lowFee = resolveAutoSortTransition(['All'], ['Low Fee'], 'random', false);
      expect(lowFee).toEqual({ nextSortMode: 'oldest', nextWasAutoSort: true });

      const switched = resolveAutoSortTransition(['Low Fee'], ['Low Fee', 'Fee Change'], 'oldest', true);
      expect(switched).toEqual({ nextSortMode: 'newest', nextWasAutoSort: true });

      const toLowFee = resolveAutoSortTransition(['High Uptime'], ['Low Fee'], 'newest', true);
      expect(toLowFee).toEqual({ nextSortMode: 'oldest', nextWasAutoSort: true });
    });
  });

  describe('implicit active filtering', () => {
    const mixedValidators: Validator[] = [
      { ...mockValidator('active_ok', 'active', 1, 5, 3000), recentUptime: 99.5, externalStakeAccepted: false, tags: ['Foundation', 'Community'], hasPendingFeeChange: true, upcomingFee: 2 },
      { ...mockValidator('inactive_perfect', 'inactive', 0.5, 5, 2000), recentUptime: 100, externalStakeAccepted: false, tags: ['Foundation', 'Community'], hasPendingFeeChange: true, upcomingFee: 5 },
      { ...mockValidator('inactive_low', 'inactive', 10, 5, 1000), recentUptime: 0, registered: false },
    ];

    it('excludes inactive validators when "High Uptime" is active in both sort directions', () => {
      const { result: newest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: mixedValidators,
        activeTags: ['High Uptime'],
        sortMode: 'newest',
      }));
      expect(newest.current.filtered.map(v => v.id)).toEqual(['active_ok']);

      const { result: oldest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: mixedValidators,
        activeTags: ['High Uptime'],
        sortMode: 'oldest',
      }));
      expect(oldest.current.filtered.map(v => v.id)).toEqual(['active_ok']);
    });

    it('excludes inactive validators for Low Fee, Fee Change, Closed, Foundation, and Community', () => {
      for (const tag of ['Low Fee', 'Fee Change', 'Closed', 'Foundation', 'Community']) {
        const { result: def } = renderHook(() => useValidatorFilters({
          ...baseOptions,
          validators: mixedValidators,
          activeTags: [tag],
          sortMode: tag === 'Low Fee' ? 'oldest' : 'newest',
        }));
        expect(def.current.filtered.map(v => v.id)).toEqual(['active_ok']);
      }

      const { result: lowFeeHighest } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: mixedValidators,
        activeTags: ['Low Fee'],
        sortMode: 'newest',
      }));
      expect(lowFeeHighest.current.filtered.map(v => v.id)).toEqual(['active_ok']);
    });

    it('allows inactive validators when explicitly combined with "Inactive"', () => {
      const { result: uptimeWithInactive } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: mixedValidators,
        activeTags: ['High Uptime', 'Inactive'],
        sortMode: 'oldest',
      }));
      expect(uptimeWithInactive.current.filtered.map(v => v.id)).toEqual(['inactive_low', 'inactive_perfect']);

      const { result: lowFeeWithInactive } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: mixedValidators,
        activeTags: ['Low Fee', 'Inactive'],
        sortMode: 'oldest',
      }));
      expect(lowFeeWithInactive.current.filtered.map(v => v.id)).toEqual(['inactive_perfect']);
    });

    it('keeps inactive validators for "Unregistered"', () => {
      const { result } = renderHook(() => useValidatorFilters({
        ...baseOptions,
        validators: mixedValidators,
        activeTags: ['Unregistered'],
      }));
      expect(result.current.filtered.map(v => v.id)).toEqual(['inactive_low']);
    });
  });

  describe('Total Stake auto-sort transitions', () => {
    it('activates newest on select, resets to random on deselect, and switches across metrics', () => {
      const onSelect = resolveAutoSortTransition(['All'], ['Total Stake'], 'random', false);
      expect(onSelect).toEqual({ nextSortMode: 'newest', nextWasAutoSort: true });

      const onDeselect = resolveAutoSortTransition(['Total Stake'], ['All'], 'newest', true);
      expect(onDeselect).toEqual({ nextSortMode: 'random', nextWasAutoSort: false });

      const fromHighUptime = resolveAutoSortTransition(['High Uptime'], ['Total Stake'], 'newest', true);
      expect(fromHighUptime).toEqual({ nextSortMode: 'newest', nextWasAutoSort: true });

      const fromLowFee = resolveAutoSortTransition(['Low Fee'], ['Total Stake'], 'oldest', true);
      expect(fromLowFee).toEqual({ nextSortMode: 'newest', nextWasAutoSort: true });
    });
  });
});
