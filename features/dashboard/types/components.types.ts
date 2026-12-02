import React from 'react';
import type { Validator, TransactionInfo, NetworkStats } from '@/types/radix';
import type { DashboardView, Network, TranslationsT, MarketData } from './core.types';
import type { CalendarTranslations } from '@/components/ui/CalendarDropdown';
import type { RnsLookupState } from '../hooks/useDashboardUrlSync';

export interface StatCardProps {
    icon: React.ReactNode;
    label: string;
    value: React.ReactNode;
    accent?: boolean;
    description?: string;
    fullValue?: string;
    copyText?: string;
    isLoading?: boolean;
    /** Let the label and value wrap onto a second line instead of being cut with an ellipsis. */
    wrap?: boolean;
}

export interface ExplorerStats {
    maxSending: number;
    maxSendingHash: string;
}

export interface DashboardStatsRowProps {
    activeView: 'staking' | 'transactions';
    stats: NetworkStats;
    marketData?: MarketData | null;
    isLoading?: boolean;
    dt?: Partial<TranslationsT['dashboard']>;
    locale: string;
}

export interface DashboardToolbarProps {
    searchQuery: string;
    onSearchChange: (q: string) => void;
    activeView: 'staking' | 'transactions';
    onViewChange: (view: 'staking' | 'transactions') => void;
    network: Network;
    onNetworkChange: (net: Network) => void;
    /** Warms the other ledger's page before the user commits to the switch. */
    onPrefetchNetwork?: (net: Network) => void;
    activeTags: string[];
    onActiveTagChange: (tag: string) => void;
    transactionActiveTag: string;
    onTransactionTagChange: (tag: string) => void;
    sortMode: 'newest' | 'oldest' | 'date' | 'random';
    onSortModeChange: (mode: 'newest' | 'oldest' | 'date' | 'random') => void;
    readingMode: boolean;
    onReadingModeChange: (v: boolean) => void;
    isReadingModeManual?: boolean;
    autoCollapse: boolean;
    onAutoCollapseChange: (v: boolean) => void;
    expandedCount: number;
    filteredCount: number;
    onToggleAll: () => void;
    calendarOpen: boolean;
    onCalendarToggle: (v: boolean) => void;
    dateRange: { start: string | null; end: string | null };
    onSelectRange: (range: { start: string | null; end: string | null }) => void;
    onResetRange: () => void;
    calendarT?: CalendarTranslations;
    columns: number;
    onColumnsChange: (cols: number) => void;
    /** Folds the network panel in and out. */
    networkPanelOpen: boolean;
    onNetworkPanelToggle: () => void;
    /** The ranking shown in place of the transactions (null: none) and its setter. */
    activeRanking: string | null;
    onRankingChange: (ranking: string | null) => void;
    /** Keys of the starred filters, and the toggle that stars / unstars one. */
    filterFavorites: string[];
    onFilterFavoriteToggle: (key: string) => void;
    isWalletFilterActive: boolean;
    onWalletFilterChange: (v: boolean) => void;
    rnsLookup?: RnsLookupState | null;
    dt?: Partial<TranslationsT['dashboard']>;
}

export interface DashboardCardGridProps {
    activeView: DashboardView;
    gridClass: string;
    filteredValidators: Validator[];
    visibleValCount: number;
    sentinelRef: React.RefObject<HTMLDivElement | null>;
    filteredTxs: TransactionInfo[];
    /** A calendar range that reaches before Babylon: its Olympia transactions follow the Babylon ones. */
    olympiaRange?: { from: number; to: number } | null;
    loadingTxs: boolean;
    txsInitialized: boolean;
    /** No validator list yet and one is on its way (first load, or a retry). */
    loadingValidators?: boolean;
    /** The wallet's pinned validators are still being read, so an empty
     *  filtered list means "not known yet", not "none". */
    pinsPending?: boolean;
    /** The list could not be read, retries included. */
    validatorsFailed?: boolean;
    /** Asks for it again, for the button that says so. */
    onRetryValidators?: () => void;
    /** Same three, for the transaction list. */
    txsFailed?: boolean;
    onRetryTxs?: () => void;
    columns: number;
    expandedPosts: Set<string>;
    readingMode: boolean;
    copiedAddress: string | null;
    searchQuery: string;
    network: Network;
    timezone: string;
    locale: string;
    /** Entity cards above the transactions, in order; each address picks its own card. */
    entitiesToShow?: string[];
    /** Exact RNS domain currently resolved from the search bar so matching cards display it directly. */
    resolvedRnsDomain?: { addresses: string[]; domain: string } | null;
    rnsLookup?: RnsLookupState | null;
    /** A ranking is on: its entities stand in for the transaction list. */
    rankingActive?: boolean;
    loadingRanking?: boolean;
    rankingFailed?: boolean;
    onRetryRanking?: () => void;
    t?: Partial<TranslationsT>;
    dt?: Partial<TranslationsT['dashboard']>;
    onExpand: (id: string) => void;
    onCopy: (addr: string) => void;
    marketData?: MarketData | null;
}

export interface DashboardModalsProps {
    activeView: DashboardView;
    readingMode: boolean;
    expandedPost: Validator | null;
    filteredValidators: Validator[];
    expandedTx: TransactionInfo | null;
    filteredTxs: TransactionInfo[];
    closeExpanded: () => void;
    setExpandedPosts: React.Dispatch<React.SetStateAction<Set<string>>>;
    t?: Partial<TranslationsT>;
    dt?: Partial<TranslationsT['dashboard']>;
    copiedAddress: string | null;
    copyAddress: (addr: string) => void;
    network: Network;
    direction: number;
    setDirection: React.Dispatch<React.SetStateAction<number>>;
    timezone: string;
    locale: string;
    marketData?: MarketData | null;
    expandedAccount?: string | null;
    resolvedRnsDomain?: { addresses: string[]; domain: string } | null;
}

export interface DetailRowProps {
    label: React.ReactNode;
    value: React.ReactNode;
    copyable?: string;
    onCopy?: (addr: string) => void;
    copiedAddress?: string | null;
}
