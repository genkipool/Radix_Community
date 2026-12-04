'use client';



import React, { useState } from 'react';
import { m, AnimatePresence } from "motion/react";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Landmark, Download } from 'lucide-react';
import { formatNumber } from '@/utils/formatters';
import { getCurrencyForLocale, formatCurrency } from '@/utils/currencyUtils';

/* Dashboard & Common Components */
import { Card } from '@/components/ui/Card';
import { SafeImage } from '@/components/ui/SafeImage';
import { CloseButton } from '@/components/ui/CloseButton';
import { CopyButton } from '@/components/ui/CopyButton';
import { SaveToAddressBookButton } from '@/features/wallet/components/SaveToAddressBookButton';
import { AccountRewardsCsvModal } from './AccountRewardsCsvModal';
import { AccountTokensTab, AccountNftsTab, AccountPoolUnitsTab } from './AccountAssetsTabs';
import { AccountDepositsTab } from './AccountDepositsTab';
import { AccountSecurityTab } from './AccountSecurityTab';
import { AccountFundsFlowTab } from './AccountFundsFlowTab';
import { AccountLockersTab } from './AccountLockersTab';
import { getTabsForEntity, type EntityTab } from './ExpandableEntityBadge';
import { AccountStakingTab } from './AccountStakingTab';
import { AccountTransactionsTab } from './AccountTransactionsTab';
import { AccountOlympiaTab } from '../olympia/AccountOlympiaTab';
import { AccountAtDateTab } from './AccountAtDateTab';
import { AccountRewardsTab } from './AccountRewardsTab';
import { olympiaDict } from '../olympia/dict';
import { olympiaApi, olympiaKeys, useOlympiaLink } from '@/features/dashboard/services/olympiaApi';
import { apiFetchEntityDetails, apiFetchTransactions } from '@/features/dashboard/services/apiClient';
import { entityKeys } from '@/features/dashboard/utils/entityCache';
import { usePrefetchRewards } from '@/features/dashboard/hooks/usePrefetchRewards';
import { useValidatorsQuery } from '@/features/dashboard/staking/hooks/useValidatorsQuery';
import { useAccountStats } from '../hooks/useAccountStats';
import { useAccountRnsDomain } from '../hooks/useAccountRnsDomain';
import { formatAccountNameWithDomain } from '@/features/dashboard/utils/rns';

import {
    PanelTabBar,
    PanelMetadataTab,
    PanelConfigurationTab,
    PanelRawTab,
    getConfigEntries
} from './EntityPanelShared';
import { AccountSummaryTab } from './AccountSummaryTab';
import { getMetaValue } from '../utils/metadataUtils';
import { getKnownAccountLabel } from '../constants/wellKnownAddresses';

/* Types */
import type { AccountCardProps } from '../types/components.types';
import type { MetadataItem } from '@/features/dashboard/types';

function FiatValueDisplay({ amount, marketData, statsLoading, locale }: { amount: number; marketData: AccountCardProps['marketData']; statsLoading: boolean; locale: string }) {
    if (!marketData || statsLoading) return null;
    const currency = getCurrencyForLocale(locale);
    const price = currency === 'EUR' ? marketData.priceEur : marketData.priceUsd;
    return (
        <span className="text-[10px] text-[var(--color-text-muted)] font-mono whitespace-nowrap">
            ({formatCurrency(amount * price, currency, locale)})
        </span>
    );
}

/** `extra` (the nulls left out) right after the tab `after`, or at the end when there is no such tab. */
function insertAfter<T extends { key: EntityTab }>(tabs: T[], after: EntityTab, extra: (T | null)[]): T[] {
    const added = extra.filter((tab): tab is T => !!tab);
    if (added.length === 0) return tabs;
    const at = tabs.findIndex((tab) => tab.key === after);
    const index = at < 0 ? tabs.length : at + 1;
    return [...tabs.slice(0, index), ...added, ...tabs.slice(index)];
}

export const AccountCard = React.memo(function AccountCard({
    address,
    columns,
    isExpanded,
    onExpand,
    onCopy,
    copiedAddress,
    t,
    network,
    locale,
    marketData,
    readingMode: _readingMode,
    isModal,
    headless = false,
    preferredDomain = null,
}: AccountCardProps) {
    const tt = t?.dashboard?.transactions;
    const accT = tt?.account_summary;
    const stakingErrors = t?.dashboard?.staking?.errors;

    const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<EntityTab>('summary');

    // Layout logic matching TransactionCard
    // AccountCard has a fixed layout regardless of grid columns
    const isVertical = false;

    const { data: entityData, isError, isLoading } = useQuery({
        queryKey: entityKeys.detail(address, network),
        queryFn: () => apiFetchEntityDetails(address, network as 'mainnet' | 'stokenet'),
        enabled: true, // Always fetch for the card
        staleTime: Infinity,
        gcTime: 10 * 60_000,
    });

    const {
        isLoading: statsLoading,
        xrdAmount,
        totalLsuAmount,
        totalLsuXrdEquivalent,
        stakedTotal,
        unstakeTotal,
        claimTotal,
        stakingRows,
        currentEpoch,
    } = useAccountStats(address, network as 'mainnet' | 'stokenet', entityData || null);

    const [stickyDomain, setStickyDomain] = useState<{ address: string; domain: string | null }>({
        address,
        domain: preferredDomain,
    });
    if (stickyDomain.address !== address) {
        setStickyDomain({ address, domain: preferredDomain });
    } else if (preferredDomain && preferredDomain !== stickyDomain.domain) {
        setStickyDomain({ address, domain: preferredDomain });
    }
    const effectivePreferredDomain =
        stickyDomain.address === address ? (preferredDomain || stickyDomain.domain) : preferredDomain;

    const fetchedRnsDomain = useAccountRnsDomain(
        address,
        network as 'mainnet' | 'stokenet',
        effectivePreferredDomain ? null : (entityData ?? null),
    );
    const rnsDomain = effectivePreferredDomain || fetchedRnsDomain;

    // Accounts that existed on Olympia (same key) get an Olympia tab — lazy-loaded when expanded.
    const { data: olympiaLink } = useOlympiaLink(address, network, isExpanded);

    const { prefetchAccountRewards } = usePrefetchRewards();
    const { data: validatorsData } = useValidatorsQuery(network);

    const isCopied = copiedAddress === address;

    const handleCopy = (e: React.MouseEvent) => {
        e.stopPropagation();
        onCopy(address);
    };

    const handleDownloadClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        setIsCsvModalOpen(true);
    };

    const handleDownloadMouseEnter = () => {
        if (!validatorsData) return;
        prefetchAccountRewards(address);
    };

    const queryClient = useQueryClient();
    // Nothing is rendered until the details are in hand. The card must never
    // appear half-built: the grid holds its previous content until this
    // resolves, which is what keeps the swap in a single frame.
    if (isError || isLoading) return null;

    const handleTransactionsMouseEnter = () => {
        queryClient.prefetchInfiniteQuery({
            queryKey: ['account-transactions', address, network],
            queryFn: async ({ pageParam }) =>
                apiFetchTransactions({
                    cursor: pageParam as string | undefined,
                    limit: 15,
                    address: address,
                    network: network as 'mainnet' | 'stokenet'
                }),
            initialPageParam: undefined as string | undefined,
            getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
        });
    };

    // Expandable Tabs Data Processing
    const metadataItems: MetadataItem[] = entityData?.metadata?.items ?? [];
    const getMeta = (key: string) => getMetaValue(metadataItems, key) ?? '';
    const knownAccount = getKnownAccountLabel(address, network);
    const baseName = getMeta('name') || knownAccount?.name || '';
    const entityName = formatAccountNameWithDomain(baseName, rnsDomain);
    const iconUrl = getMeta('icon_url') || knownAccount?.iconUrl || '';

    const o = olympiaDict(tt);
    // Rewards and then Olympia right after Lockers; the account on a past day right
    // after its transactions. Rewards and dates are worked out for mainnet only.
    const tabsData = insertAfter(insertAfter(getTabsForEntity(address, tt), 'lockers', [
        network === 'mainnet' ? { key: 'rewards', label: accT?.rewards?.label ?? 'Rewards', tooltip: accT?.rewards?.tooltip } : null,
        olympiaLink ? { key: 'olympia', label: o.tab ?? 'Olympia', tooltip: o.tab_tooltip } : null,
    ]), 'transactions', [
        network === 'mainnet' ? { key: 'at_date', label: accT?.at_date?.label ?? '', tooltip: accT?.at_date?.tooltip } : null,
    ]);

    const ra = (entityData?.details as Record<string, unknown>)?.role_assignments;
    const configEntries = getConfigEntries(ra, tt);

    return (
        <>
            <Card
                onClick={(!isModal && onExpand) ? () => onExpand(address) : undefined}
                className={`p-0 shadow-md transition-all duration-300 group ${(!isModal && onExpand) ? 'cursor-pointer' : 'cursor-default'} overflow-hidden col-span-full border border-[var(--color-accent)]/30 ${isModal ? 'bg-[var(--color-bg)] h-full flex flex-col' : 'bg-[var(--color-surface)]'} ${isExpanded && !headless ? 'ring-2 ring-[var(--color-primary)]' : 'hover:shadow-lg'}`}
                innerClassName={isModal ? "flex flex-col h-full min-h-0 flex-1" : ""}
            >
                {!headless && (
                    <div className={`flex ${isVertical ? 'flex-col' : 'flex-col sm:flex-row'} shrink-0`}>
                        {/* ── AVATAR / SIDEBAR (Matching TransactionCard) ── */}
                        <div aria-hidden="true"
                            className={`${isVertical ? 'w-full p-3' : 'w-full sm:w-[140px] p-4 sm:p-6 border-r'} shrink-0 border-b sm:border-b-0 border-[var(--color-card-border)] bg-[var(--color-surface)] flex flex-row ${isVertical ? 'justify-between' : 'sm:flex-col'} items-center gap-3 text-center relative overflow-hidden cursor-pointer self-stretch justify-center`}>
                            <div className="absolute top-0 inset-x-0 h-1/2 opacity-10" style={{ background: `radial-gradient(circle at top, var(--color-accent), transparent)` }} />
                            <div className="relative z-10 p-3 sm:p-4 rounded-2xl border-2 shadow-lg bg-[var(--color-bg)] transition-all duration-300 flex items-center justify-center border-[var(--color-accent)]" style={{ boxShadow: `0 0 15px var(--color-accent)30` }}>
                                {iconUrl ? (
                                    <SafeImage
                                        src={iconUrl}
                                        alt={entityName || address}
                                        fallbackName={entityName || address}
                                        className="size-8 rounded-lg object-contain"
                                        zoomable={false}
                                    />
                                ) : (
                                    <Landmark className="size-8" style={{ color: 'var(--color-accent)' }} />
                                )}
                            </div>
                        </div>

                        {/* ── MAIN CONTENT ── */}
                        <div className="flex-1 flex flex-col min-w-0">
                            <div className={`${isVertical ? 'p-3 pt-4' : 'p-5'} flex-1 min-w-0`}>
                                {/* Header: Address + Download Button */}
                                <div className={`flex items-start justify-between gap-4 mb-3 sm:flex-nowrap`}>
                                    <div className="flex flex-col min-w-0 flex-1">
                                        <div className="flex items-center gap-2 overflow-hidden shrink min-w-0 pr-2">
                                            <h3 className={`${isVertical ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'} font-mono font-black text-[var(--color-text-main)] group-hover:text-[var(--color-secondary)] transition-colors truncate flex items-center gap-1.5 sm:gap-2 mr-2`}
                                                title={address}>
                                                <span className="truncate">{address}</span>
                                            </h3>
                                            <CopyButton
                                                value={address}
                                                variant="card-inline"
                                                size="sm"
                                                forceCopied={isCopied}
                                                onClick={handleCopy}
                                                className="shrink-0"
                                            />
                                            <SaveToAddressBookButton address={address} name={entityName || undefined} size="sm" />
                                        </div>
                                    </div>
                                    <div className="shrink-0 flex items-center mt-1 sm:mt-0 gap-2">
                                        {network === 'mainnet' && (
                                            <button
                                                type="button"
                                                onClick={handleDownloadClick}
                                                onMouseEnter={handleDownloadMouseEnter}
                                                className="inline-flex items-center justify-center px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider leading-none align-middle box-border border backdrop-blur-md transition-all duration-300 h-[22px] bg-[var(--color-surface)] border-[var(--color-card-border)] text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/40 gap-1.5"
                                                title={accT?.download_rewards_tooltip}
                                            >
                                                <Download className="size-3" />
                                                <span className="mt-[0.5px]">{accT?.csv || 'CSV'}</span>
                                            </button>
                                        )}
                                        {entityName && (
                                            <span
                                                title={entityName}
                                                className={`inline-flex items-center gap-1.5 px-2.5 h-[22px] rounded-full text-[10px] font-black tracking-wider leading-none shrink-0 max-w-[260px] bg-[var(--color-primary)]/15 text-[var(--color-primary)] border border-[var(--color-primary)]/30 ${rnsDomain ? '' : 'uppercase'}`}
                                            >
                                                {knownAccount?.iconUrl && (
                                                    <SafeImage
                                                        src={knownAccount.iconUrl}
                                                        alt={entityName}
                                                        fallbackName={entityName}
                                                        className="size-3.5 rounded-full object-contain bg-white/90 p-0.5 shrink-0"
                                                        zoomable={false}
                                                    />
                                                )}
                                                <span className="leading-none pt-[1px] truncate">{entityName}</span>
                                            </span>
                                        )}

                                        {isModal && onExpand && (
                                            <CloseButton
                                                onClose={() => onExpand(address)}
                                                title={t?.dashboard?.reading?.close || 'Close'}
                                                iconSize={20}
                                                className="shrink-0 ml-1"
                                            />
                                        )}

                                    </div>
                                </div>

                                {/* Stats Rows - 5 grid items corresponding to main balance */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-4 text-sm mt-3 items-start">
                                    <div>
                                        <div className="text-[9px] text-[var(--color-text-muted)] uppercase tracking-wider font-semibold truncate flex items-center gap-1">
                                            {accT?.total_xrd || 'TOTAL XRD'}
                                        </div>
                                        <div className="flex flex-col items-start gap-0.5">
                                            <span className="text-sm font-bold font-mono text-[var(--color-accent)]">
                                                {statsLoading ? '-' : formatNumber(parseFloat(xrdAmount), 2, locale)}
                                            </span>
                                            <FiatValueDisplay amount={parseFloat(xrdAmount)} marketData={marketData ?? undefined} statsLoading={statsLoading} locale={locale} />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] text-[var(--color-text-muted)] uppercase tracking-wider font-semibold truncate flex items-center gap-1">
                                            {accT?.total_lsu || 'TOTAL LSU'}
                                        </div>
                                        <div className="flex flex-col items-start gap-0.5">
                                            <span className="text-sm font-bold text-[var(--color-secondary)] font-mono">
                                                {statsLoading ? '-' : formatNumber(totalLsuAmount, 2, locale)}
                                            </span>
                                            <FiatValueDisplay amount={totalLsuXrdEquivalent} marketData={marketData ?? undefined} statsLoading={statsLoading} locale={locale} />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] text-[var(--color-text-muted)] uppercase tracking-wider font-semibold truncate flex items-center gap-1">
                                            {accT?.stake_xrd || 'STAKE XRD'}
                                        </div>
                                        <div className="flex flex-col items-start gap-0.5">
                                            <span className="text-sm font-bold text-[var(--color-primary)] font-mono">
                                                {statsLoading ? '-' : formatNumber(stakedTotal, 2, locale)}
                                            </span>
                                            <FiatValueDisplay amount={stakedTotal} marketData={marketData ?? undefined} statsLoading={statsLoading} locale={locale} />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] text-[var(--color-text-muted)] uppercase tracking-wider font-semibold truncate flex items-center gap-1">
                                            {accT?.unstake_xrd || 'UNSTAKE XRD'}
                                        </div>
                                        <div className="flex flex-col items-start gap-0.5">
                                            <span className="text-sm font-bold text-[var(--color-secondary)] font-mono">
                                                {statsLoading ? '-' : formatNumber(unstakeTotal, 2, locale)}
                                            </span>
                                            <FiatValueDisplay amount={unstakeTotal} marketData={marketData ?? undefined} statsLoading={statsLoading} locale={locale} />
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] text-[var(--color-text-muted)] uppercase tracking-wider font-semibold truncate flex items-center gap-1">
                                            {accT?.claim_xrd || 'CLAIM XRD'}
                                        </div>
                                        <div className="flex flex-col items-start gap-0.5">
                                            <span className="text-sm font-bold font-mono text-[var(--color-accent)]">
                                                {statsLoading ? '-' : formatNumber(claimTotal, 2, locale)}
                                            </span>
                                            <FiatValueDisplay amount={claimTotal} marketData={marketData ?? undefined} statsLoading={statsLoading} locale={locale} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <AnimatePresence initial={false}>
                    {isExpanded && (
                        <m.div
                            initial={isModal ? false : { height: 0, opacity: 0 }}
                            animate={isModal ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.3, ease: 'easeInOut' }}
                            className={`overflow-hidden bg-[var(--color-bg)] w-full ${headless ? '' : 'border-t border-[var(--color-card-border)]'} ${isModal ? 'flex-1 flex flex-col min-h-0' : ''}`}
                        >
                            <div role="presentation" onClick={(e) => e.stopPropagation()} className={`cursor-auto w-full ${isModal ? 'flex-1 flex flex-col min-h-0' : ''}`}>
                                <PanelTabBar
                                    tabs={tabsData}
                                    activeTab={activeTab}
                                    onTabChange={(t) => setActiveTab(t as EntityTab)}
                                    onTabHover={(t) => {
                                        if (t === 'transactions') {
                                            handleTransactionsMouseEnter();
                                        } else if ((t === 'olympia' || t === 'rewards') && olympiaLink?.olympiaAddress) {
                                            queryClient.prefetchQuery({
                                                queryKey: olympiaKeys.account(olympiaLink.olympiaAddress),
                                                queryFn: () => olympiaApi.account(olympiaLink.olympiaAddress),
                                                staleTime: Infinity,
                                            });
                                        }
                                    }}
                                    dense
                                />

                                <div className={`px-4 py-3 pb-6 ${isModal ? 'flex-1 overflow-y-auto min-h-0 custom-scrollbar' : ''}`}>
                                    {/* CSS Grid Wrapper injecting logic specifically for Token/NFT tabs */}
                                    <div className={`account-assets-grid-wrapper 
                                        ${columns === 1 ? 'is-grid-1' : 'is-grid-multi'} 
                                        ${isExpanded ? 'is-expanded-card' : ''}
                                    `}>
                                        <style>{`
                                            .is-expanded-card .account-assets-grid-wrapper > div > div.flex.flex-col.gap-2 {
                                                display: grid !important;
                                                grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
                                                gap: 0.75rem !important;
                                            }
                                            .is-grid-1:not(.is-expanded-card) .account-assets-grid-wrapper > div > div.flex.flex-col.gap-2 {
                                                display: grid !important;
                                                grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                                                gap: 0.75rem !important;
                                            }
                                            .is-grid-multi:not(.is-expanded-card) .account-assets-grid-wrapper > div > div.flex.flex-col.gap-2 {
                                                display: grid !important;
                                                grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
                                                gap: 0.75rem !important;
                                            }
                                            @media (max-width: 1280px) {
                                                .account-assets-grid-wrapper > div > div.flex.flex-col.gap-2 {
                                                    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                                                }
                                            }
                                            @media (max-width: 640px) {
                                                    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                                                }
                                            }
                                        `}</style>

                                        {/* ── SUMMARY ── */}
                                        {activeTab === 'summary' && (
                                            <AccountSummaryTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                entityName={entityName}
                                                iconUrl={iconUrl}
                                                getMeta={getMeta}
                                                tt={tt as Record<string, unknown>}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                                network={network as 'mainnet' | 'stokenet'}
                                                marketData={marketData ?? undefined}
                                                locale={locale}
                                                stakingErrors={stakingErrors as Record<string, string> | undefined}
                                            />
                                        )}

                                        {/* ── STAKING ── */}
                                        {activeTab === 'staking' && (
                                            <AccountStakingTab
                                                stakingRows={stakingRows}
                                                tt={tt as Record<string, unknown>}
                                                dt={t?.dashboard as import('@/features/dashboard/types').DashboardDict | undefined}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                                marketData={marketData ?? undefined}
                                                currentEpoch={currentEpoch}
                                            />
                                        )}

                                        {/* ── TOKENS ── */}
                                        {activeTab === 'tokens' && (
                                            <AccountTokensTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                tt={tt as Record<string, unknown>}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                            />
                                        )}

                                        {/* ── NFTS ── */}
                                        {activeTab === 'nfts' && (
                                            <AccountNftsTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                tt={tt as Record<string, unknown>}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                            />
                                        )}

                                        {activeTab === 'lockers' && (
                                            <AccountLockersTab
                                                address={address}
                                                tt={tt}
                                                network={network}
                                                locale={locale}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {activeTab === 'deposits' && (
                                            <AccountDepositsTab
                                                address={address}
                                                tt={tt}
                                                network={network}
                                                locale={locale}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {activeTab === 'funds' && (
                                            <AccountFundsFlowTab address={address} network={network} locale={locale ?? 'en'} onCopy={onCopy} copiedAddress={copiedAddress} tt={tt} />
                                        )}

                                        {activeTab === 'security' && (
                                            <AccountSecurityTab address={address} network={network} tt={tt} locale={locale} />
                                        )}

                                        {activeTab === 'rewards' && (
                                            <AccountRewardsTab address={address} tt={tt} locale={locale ?? 'en'} marketData={marketData ?? undefined} />
                                        )}

                                        {activeTab === 'at_date' && (
                                            <AccountAtDateTab address={address} network={network as 'mainnet' | 'stokenet'} t={t} locale={locale ?? 'en'} onCopy={onCopy} copiedAddress={copiedAddress} marketData={marketData ?? undefined} calendarT={t?.dashboard?.calendar} />
                                        )}

                                        {activeTab === 'olympia' && olympiaLink && (
                                            <AccountOlympiaTab babylonAddress={address} olympiaAddress={olympiaLink.olympiaAddress} t={t} locale={locale ?? 'en'} copiedAddress={copiedAddress} onCopy={onCopy} calendarT={t?.dashboard?.calendar} marketData={marketData ?? undefined} />
                                        )}

                                        {/* ── POOL UNITS ── */}
                                        {activeTab === 'pool_units' && (
                                            <AccountPoolUnitsTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                tt={tt as Record<string, unknown>}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                            />
                                        )}

                                        {/* ── TRANSACTIONS ── */}
                                        {activeTab === 'transactions' && (
                                            <AccountTransactionsTab
                                                accountAddress={address}
                                                network={network as 'mainnet' | 'stokenet'}
                                                tt={tt as Record<string, unknown>}
                                                locale={locale}
                                                calendarT={t?.dashboard?.calendar}
                                            />
                                        )}

                                        {/* ── METADATA ── */}
                                        {activeTab === 'metadata' && (
                                            <PanelMetadataTab metadataItems={metadataItems} tt={tt as Record<string, unknown>} onCopy={onCopy} copiedAddress={copiedAddress} />
                                        )}

                                        {/* ── CONFIGURATION ── */}
                                        {activeTab === 'configuration' && (
                                            <PanelConfigurationTab
                                                configEntries={configEntries}
                                                tt={tt as Record<string, unknown>}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {/* ── RAW ── */}
                                        {activeTab === 'raw' && (
                                            <PanelRawTab
                                                data={entityData}
                                                tt={tt as Record<string, unknown>}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}
                                    </div>
                                </div>
                            </div>
                        </m.div>
                    )}
                </AnimatePresence>
            </Card>

            <AccountRewardsCsvModal
                isOpen={isCsvModalOpen}
                onClose={() => setIsCsvModalOpen(false)}
                accountAddress={address}
                tt={accT}
                locale={locale}
                marketData={marketData ?? undefined}
            />
        </>
    );
});
