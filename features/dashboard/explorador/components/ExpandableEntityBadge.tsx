'use client';

/**
 * ExpandableEntityBadge.tsx
 *
 * Wraps the existing EntityBadge visual with expand/collapse behaviour.
 * When expanded, shows tabbed detail panels (Summary, Metadata,
 * Configuration, Raw) for the entity, fetched lazily from the Gateway.
 */

import React, { useState } from 'react';
import { m, AnimatePresence } from 'motion/react';
import { ChevronDown, Check, Copy, Download } from 'lucide-react';
import { SaveToAddressBookButton } from '@/features/wallet/components/SaveToAddressBookButton';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sanitizeText } from '@/utils/sanitize';
import { SafeImage } from '@/components/ui/SafeImage';
import { Pill } from '@/components/ui/Pill';
import {
    useEntityData,
    getEntityType,
    entityKeys,
} from '@/features/dashboard/hooks/useEntityData';
import { apiFetchEntityDetails } from '@/features/dashboard/services/apiClient';
import { getMetaValue } from '../utils/metadataUtils';
import { hasSelectionInside } from '../utils/selectionUtils';
import { getConfigEntries } from '../../utils/resourceUtils';
import { parseTags, deriveBehaviors } from '../../utils/resourceUtils';
import { getWellKnownKey, getGenericTooltipKey } from '@/features/dashboard/explorador/constants/wellKnownAddresses';
import {
    SummaryInlineRow,
    PanelTabBar,
    PanelMetadataTab,
    PanelConfigurationTab,
    PanelRawTab,
} from './EntityPanelShared';
import { ValidatorSummaryMetrics } from './ValidatorSummaryMetrics';
import { ResourceCardHeader, StakeColumns, resourceCardFrameClass, type StakeColumn } from './ResourceCardParts';
import { formatNumber } from '@/utils/formatters';
import { AccountSummaryTab } from './AccountSummaryTab';
import {
    AccountRewardsCsvModal
} from './AccountRewardsCsvModal';
import { usePrefetchRewards } from '@/features/dashboard/hooks/usePrefetchRewards';
import { AccountTokensTab, AccountNftsTab, AccountPoolUnitsTab } from './AccountAssetsTabs';
import { AccountDepositsTab } from './AccountDepositsTab';
import { AccountSecurityTab } from './AccountSecurityTab';
import { AccountFundsFlowTab } from './AccountFundsFlowTab';
import { supportsEntityAssets, supportsEntityTransactions, supportsFundsFlow } from '@/features/dashboard/lib/entityKinds';
import { AccountLockersTab } from './AccountLockersTab';
import { HeldResourcesList, type FungibleItem } from './HeldResourcesList';
const AccountStakingTab = React.lazy(() =>
    import('./AccountStakingTab').then(m => ({ default: m.AccountStakingTab }))
);
import { AccountTransactionsTab } from './AccountTransactionsTab';
import { useAccountStats } from '../hooks/useAccountStats';
import { useAccountRnsDomain } from '../hooks/useAccountRnsDomain';
import { formatAccountNameWithDomain } from '@/features/dashboard/utils/rns';
import type {
    MetadataItem,
    MarketData,
    TranslationsT,
    DashboardDict,
    Network,
    GatewayEntityDetails
} from '@/features/dashboard/types';
import type { AccountRewardsCsvModalDict } from '../types/components.types';

/* ─── Types ─────────────────────────────────────────── */
export type EntityTab = 'summary' | 'staking' | 'tokens' | 'nfts' | 'pool_units' | 'lockers' | 'rewards' | 'transactions' | 'at_date' | 'deposits' | 'funds' | 'security' | 'olympia' | 'metadata' | 'configuration' | 'raw';

interface ExpandableEntityBadgeProps {
    address: string;
    tt?: Partial<TranslationsT['dashboard']['transactions']> & { account_summary?: AccountRewardsCsvModalDict };
    onCopy: (v: string) => void;
    copiedAddress: string | null;
    onResourceClick?: (addr: string) => void;
    network: Network;
    locale?: string;
    marketData?: MarketData | null;
    dt?: Partial<DashboardDict>;
    stakeAmount?: number;
    unstakeAmount?: number;
    claimAmount?: number;
    unstakes?: { amount: number; epoch: number }[];
    currentEpoch?: number;
    accountAddress?: string;
    /** `transfer-card` matches the asset rows of a transfer box (BalanceChangeRow). */
    variant?: 'default' | 'resource-card' | 'transfer-card';
    /** Start with the detail panel expanded (used when opened inline from another list). */
    defaultExpanded?: boolean;
    /** Omit the outer bordered box and duplicate header bar (render tabs/panel directly). */
    frameless?: boolean;
}

/* ─── Helpers ───────────────────────────────────────── */

/** Determines which tabs to show based on entity prefix */
export function getTabsForEntity(
    prefix: string,
    tt?: Partial<TranslationsT['dashboard']['transactions']> & { account_summary?: AccountRewardsCsvModalDict },
    opts?: { hasNfts?: boolean; hasBalances?: boolean },
): { key: EntityTab; label: string; tooltip?: string }[] {
    const isAccountAddr = prefix.startsWith('account_');
    const accT = tt?.account_summary;

    const base: { key: EntityTab; label: string; tooltip?: string }[] = [
        {
            key: 'summary',
            label: tt?.resource_panel_summary || 'Summary',
            tooltip: tt?.tab_summary_tooltip
        },
    ];

    const fundsTab: { key: EntityTab; label: string; tooltip?: string } = {
        key: 'funds',
        label: accT?.funds?.label || 'Funds flow',
        tooltip: accT?.funds?.tooltip
    };
    const tokensTab: { key: EntityTab; label: string; tooltip?: string } = {
        key: 'tokens',
        label: accT?.tokens_tab || 'Tokens',
        tooltip: tt?.tab_tokens_tooltip
    };
    const nftsTab: { key: EntityTab; label: string; tooltip?: string } = {
        key: 'nfts',
        label: accT?.nfts_tab || 'NFTs',
        tooltip: tt?.tab_nfts_tooltip
    };
    const transactionsTab: { key: EntityTab; label: string; tooltip?: string } = {
        key: 'transactions',
        label: accT?.transactions_tab || 'Transactions',
        tooltip: tt?.tab_transactions_tooltip
    };

    if (isAccountAddr) {
        base.push({
            key: 'staking',
            label: accT?.staking_tab || 'Staking',
            tooltip: tt?.tab_staking_tooltip
        });
        base.push(tokensTab);
        base.push(nftsTab);
        base.push({
            key: 'pool_units',
            label: accT?.pool_units || 'Pool Units',
            tooltip: tt?.tab_pool_units_tooltip
        });
        base.push({
            key: 'lockers',
            label: accT?.lockers?.label || 'Lockers',
            tooltip: accT?.lockers?.tooltip
        });
        base.push(transactionsTab);
        // After the transactions: where the funds came from and went.
        base.push(fundsTab);
        // Just before Metadata: who else may deposit into the account.
        base.push({
            key: 'deposits',
            label: accT?.deposits?.label || 'Deposits',
            tooltip: accT?.deposits?.tooltip
        });
        // Right after Deposits: who controls the account.
        base.push({
            key: 'security',
            label: accT?.security?.label || 'Account security',
            tooltip: accT?.security?.tooltip
        });
    } else {
        if (supportsEntityAssets(prefix)) {
            base.push(tokensTab);
            if (opts?.hasNfts) base.push(nftsTab);
        }
        // Only show Transactions on non-accounts when the entity can have balance amounts.
        const showTx = supportsEntityTransactions(prefix) && opts?.hasBalances !== false;
        if (showTx) {
            base.push(transactionsTab);
        }
        // Always place Funds flow immediately to the right of Transactions (when present).
        if (supportsFundsFlow(prefix)) {
            base.push(fundsTab);
        }
    }

    base.push({
        key: 'metadata',
        label: tt?.resource_panel_metadata || 'Metadata',
        tooltip: tt?.tab_metadata_tooltip
    });

    // Packages and identities don't have role_assignments typically
    const hasConfig = !prefix.startsWith('package_') && !prefix.startsWith('identity_');

    if (hasConfig) {
        base.push({
            key: 'configuration',
            label: tt?.resource_panel_configuration || 'Configuration',
            tooltip: tt?.tab_configuration_tooltip
        });
    }

    base.push({
        key: 'raw',
        label: tt?.resource_panel_raw || 'Raw',
        tooltip: tt?.tab_raw_tooltip
    });
    return base;
}

/** Human-readable entity type for the summary */
function getEntityDetailType(
    details: GatewayEntityDetails | null,
    address: string,
): string {
    if (details?.details?.type) return details.details.type;

    if (address.startsWith('account_')) return 'Account';
    if (address.startsWith('resource_')) return 'Resource';
    if (address.startsWith('component_')) return 'Component';
    if (address.startsWith('validator_')) return 'Validator';
    if (address.startsWith('package_')) return 'Package';
    if (address.startsWith('identity_')) return 'Identity';
    return 'Entity';
}

/* ─── Component ──────────────────────────────────── */
export function ExpandableEntityBadge({
    address,
    tt,
    onCopy,
    copiedAddress,
    onResourceClick,
    network,
    locale = 'en',
    marketData,
    dt,
    stakeAmount,
    unstakeAmount,
    claimAmount,
    unstakes,
    currentEpoch,
    variant = 'default',
    defaultExpanded = false,
    frameless = false,
}: ExpandableEntityBadgeProps) {
    const [expanded, setExpanded] = useState(defaultExpanded);
    const [activeTab, setActiveTab] = useState<EntityTab>('summary');
    const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
    const { prefetchAccountRewards } = usePrefetchRewards();

    const isAccountAddr = address.startsWith('account_');

    const clean = sanitizeText(address);
    const { label, color, bg } = getEntityType(clean, tt);
    const meta = useEntityData(clean, network);
    const iconUrl = meta?.iconUrl;
    const isResourceCard = variant === 'resource-card';
    const isTransferCard = variant === 'transfer-card';
    const short = clean.length > 20
        ? (isResourceCard ? `${clean.slice(0, 10)}...${clean.slice(-6)}` : `${clean.slice(0, 12)}...${clean.slice(-6)}`)
        : clean;

    const wellKnownKey = getWellKnownKey(clean, network);
    const genericKey = !wellKnownKey ? getGenericTooltipKey(clean) : null;
    const wellKnownTip = wellKnownKey
        ? tt?.well_known_tooltips?.[wellKnownKey as keyof typeof tt.well_known_tooltips]
        : genericKey
            ? tt?.type_tooltips?.[genericKey as keyof typeof tt.type_tooltips]
            : null;

    // Lazy fetch — only when expanded (eager for pools)
    const { data: entityData } = useQuery<GatewayEntityDetails | null>({
        queryKey: entityKeys.full(clean, network),
        queryFn: () => apiFetchEntityDetails(clean, network as 'mainnet' | 'stokenet'),
        enabled: expanded || clean.startsWith('pool_'),
        gcTime: 10 * 60_000,
        retry: 1,
        retryOnMount: false,
    });

    const metadataItems: MetadataItem[] = entityData?.metadata?.items ?? [];
    const getMeta = (key: string) => getMetaValue(metadataItems, key) ?? '';
    const blueprintName = entityData?.details?.blueprint_name;
    const hasNfts = (entityData?.non_fungible_resources?.items?.length ?? 0) > 0;
    const hasBalances = entityData
        ? ((entityData.fungible_resources?.items?.length ?? 0) + (entityData.non_fungible_resources?.items?.length ?? 0)) > 0
        : undefined;
    const tabs = getTabsForEntity(clean, tt, { hasNfts, hasBalances });
    const ra = (entityData?.details as Record<string, unknown>)?.role_assignments;
    const configEntries = getConfigEntries(ra, tt);

    const { stakingRows } = useAccountStats(clean, network as 'mainnet' | 'stokenet', isAccountAddr ? (entityData ?? null) : null);
    const rnsDomain = useAccountRnsDomain(clean, network as 'mainnet' | 'stokenet', isAccountAddr ? (entityData ?? null) : null);
    const baseEntityName = meta?.name || (isAccountAddr ? getMeta('name') : '') || '';
    const entityName = isAccountAddr
        ? (formatAccountNameWithDomain(baseEntityName, rnsDomain) || undefined)
        : meta?.name;

    const stakeColumns: StakeColumn[] = [
        ...(stakeAmount !== undefined ? [{ label: tt?.stake_history?.stake || tt?.account_summary?.stake_xrd || 'Stake', amount: stakeAmount, unit: 'XRD' }] : []),
        ...(unstakeAmount !== undefined ? [{ label: tt?.stake_history?.unstake || tt?.account_summary?.unstake_xrd || 'Unstake', amount: unstakeAmount, tone: 'text-[var(--color-warning)]', unit: 'XRD' }] : []),
        ...(claimAmount !== undefined ? [{ label: tt?.stake_history?.claim || tt?.account_summary?.claim_xrd || 'Claim', amount: claimAmount, tone: 'text-[var(--color-success)]', unit: 'XRD' }] : []),
    ];
    const csvButton = isAccountAddr && network === 'mainnet' ? (
        <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setIsCsvModalOpen(true); }}
            onPointerEnter={() => prefetchAccountRewards(clean)}
            className="p-1 rounded transition-colors text-[var(--color-text-muted)] hover:text-[var(--color-primary)]"
            title={tt?.account_summary?.download_rewards_tooltip || tt?.account_summary?.download_account_rewards}
        >
            <Download className="size-3" />
        </button>
    ) : null;

    /* ── Click handler (prevents text selection from collapsing) ── */
    const handleToggle = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (hasSelectionInside(e.currentTarget)) return;
        setExpanded((v) => !v);
    };

    return (
        <div className={frameless ? 'flex flex-col' : `flex flex-col ${isTransferCard ? 'bg-[var(--color-surface)] border border-[var(--color-card-border)] overflow-hidden' : isResourceCard ? resourceCardFrameClass(expanded) : `border ${bg} overflow-hidden transition-all ${expanded ? 'shadow-lg shadow-black/10' : ''}`} rounded-xl`}>
            {/* ── Clickable header ─────────────────────── */}
            {frameless ? null : isTransferCard ? (
                // Same markup and spacing as an asset row (BalanceChangeRow), so both columns read alike.
                <div
                    // sm:min-h: an asset row's height on wide screens (its amount block sets it), less the 2px of
                    // border it draws itself and that here sit on the card around this header.
                    className="flex items-center justify-between gap-3 p-3 sm:p-4 sm:min-h-[80px] cursor-pointer transition-all hover:bg-[var(--color-surface-hover)] group/entity"
                    onClick={handleToggle}
                >
                    <div className="flex items-center gap-3 min-w-0">
                        {iconUrl
                            ? <SafeImage src={iconUrl} alt={entityName || label} fallbackName={entityName || label} className="size-10 rounded-full bg-white/10 shadow-sm border border-[var(--color-card-border)] shrink-0" />
                            : <div className="size-10 rounded-full bg-[var(--color-primary)]/20 text-[var(--color-primary)] flex items-center justify-center font-bold text-sm shadow-inner border border-[var(--color-primary)]/30 shrink-0">{(entityName || label).slice(0, 2).toUpperCase()}</div>}
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0 flex-nowrap">
                                <div className="font-bold text-sm sm:text-base text-[var(--color-text-main)] group-hover/entity:text-[var(--color-primary)] transition-colors truncate min-w-0">{entityName || label}</div>
                                <ChevronDown className={`size-3.5 text-[var(--color-text-muted)] transition-transform duration-200 shrink-0 ${expanded ? 'rotate-180 text-[var(--color-primary)]' : ''}`} />
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                                <div className="text-[10px] text-[var(--color-text-muted)] font-mono truncate max-w-[150px] sm:max-w-[200px]" title={wellKnownTip || clean}>{short}</div>
                                <span
                                    onClick={(e) => { e.stopPropagation(); onCopy(clean); }}
                                    className={`p-1 rounded-md transition-colors cursor-pointer ${copiedAddress === clean ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-white/5'}`}
                                    title="Copy address"
                                >
                                    {copiedAddress === clean ? <Check className="size-3" /> : <Copy className="size-3" />}
                                </span>
                                <SaveToAddressBookButton address={clean} name={entityName} size="xs" />
                            </div>
                        </div>
                    </div>
                </div>
            ) : isResourceCard ? (
                <ResourceCardHeader
                    address={clean}
                    shortAddress={short}
                    name={clean.startsWith('pool_') && blueprintName ? blueprintName : entityName}
                    nameColor={color}
                    iconUrl={iconUrl}
                    addressTitle={wellKnownTip || clean}
                    onToggle={handleToggle}
                    onCopy={onCopy}
                    copiedAddress={copiedAddress}
                    expanded={expanded}
                    right={<StakeColumns columns={stakeColumns} locale={locale} />}
                    actions={csvButton}
                    copyLabel={tt?.copy_address}
                />
            ) : (
            <div
                className={`flex-1 flex items-center justify-between ${isResourceCard ? 'gap-3 p-3' : 'gap-2 p-2.5 hover:bg-white/5'} min-h-[52px] cursor-pointer transition-colors group/entity`}
                onClick={handleToggle}
            >
                <div className="flex items-center gap-2 min-w-0">
                    {(stakeAmount !== undefined || unstakeAmount !== undefined || claimAmount !== undefined || isResourceCard) ? null : (
                        <span
                            className={`text-[9px] uppercase font-black tracking-wider px-1.5 pt-[2px] pb-[1px] leading-none rounded ${bg} ${color} shrink-0 ${wellKnownTip ? 'cursor-help' : ''}`}
                            title={wellKnownTip ?? undefined}
                        >
                            {label}
                        </span>
                    )}
                    {iconUrl && (
                        <div className={`${isResourceCard ? 'size-8' : 'size-6'} rounded-full shrink-0 overflow-hidden bg-[var(--color-card-border)] flex items-center justify-center border border-[var(--color-card-border)] shadow-sm`}>
                            <SafeImage
                                src={iconUrl}
                                alt={entityName || 'Token'}
                                fallbackName={entityName || 'Token'}
                                className="w-full h-full object-cover"
                            />
                        </div>
                    )}
                    <div className="min-w-0 flex-1 flex flex-col">
                        {clean.startsWith('pool_') && blueprintName ? (
                            <span className={`${isResourceCard ? 'text-sm font-bold group-hover:text-[var(--color-secondary)] transition-colors' : 'text-[11px] font-semibold'} truncate ${color}`}>
                                {blueprintName}
                            </span>
                        ) : entityName ? (
                            <span className={`${isResourceCard ? 'text-sm font-bold group-hover:text-[var(--color-secondary)] transition-colors' : 'text-[11px] font-semibold'} truncate ${color}`}>
                                {entityName}
                            </span>
                        ) : null}
                        <div className="flex items-center gap-1 mt-0.5">
                            <span
                                className={`font-mono ${isResourceCard ? 'text-[10px]' : 'text-xs'} truncate ${(entityName || (clean.startsWith('pool_') && blueprintName)) ? 'text-[var(--color-text-muted)]' : 'text-[var(--color-text-main)]'}`}
                                title={wellKnownTip || clean}
                            >
                                {short}
                            </span>
                            {isResourceCard && (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onCopy(clean); }}
                                    className={`p-0.5 rounded transition-colors ${copiedAddress === clean
                                        ? 'text-[var(--color-accent)]'
                                        : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'
                                        }`}
                                    title="Copy address"
                                >
                                    {copiedAddress === clean
                                        ? <Check className="size-2.5" />
                                        : <Copy className="size-2.5" />}
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    <StakeColumns columns={stakeColumns} locale={locale} compact />
                    {!isResourceCard && (
                        <>
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onCopy(clean); }}
                                className={`p-1 rounded transition-colors ${copiedAddress === clean
                                    ? 'text-[var(--color-accent)]'
                                    : 'text-[var(--color-text-muted)] hover:text-[var(--color-primary)]'
                                    }`}
                                title="Copy address"
                            >
                                {copiedAddress === clean
                                    ? <Check className="size-3" />
                                    : <Copy className="size-3" />}
                            </button>
                            <SaveToAddressBookButton address={clean} name={entityName} size="xs" />
                        </>
                    )}
                    {csvButton}
                    <ChevronDown
                        className={`${isResourceCard ? 'size-4' : 'size-3.5'} text-[var(--color-text-muted)] transition-transform duration-200 ${expanded ? 'rotate-180 text-[var(--color-primary)]' : ''}`}
                    />
                </div>
            </div>
            )}

            {/* CSV Modal rendering outside of list interactions for clarity */}
            {isCsvModalOpen && (
                <AccountRewardsCsvModal
                    accountAddress={clean}
                    isOpen={isCsvModalOpen}
                    onClose={() => setIsCsvModalOpen(false)}
                    locale={locale}
                    tt={tt?.account_summary}
                    marketData={marketData ?? undefined}
                />
            )}

            {/* ── Expandable panel ────────────────────── */}
            <AnimatePresence initial={false}>
                {expanded && (
                    <m.div
                        key="expanded-panel"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3 }}
                        className="overflow-hidden bg-[var(--color-bg)]"
                    >
                        <div
                            className={`${isTransferCard ? '' : 'border-t border-[var(--color-card-border)]'} bg-[var(--color-surface)]`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <PanelTabBar tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />

                            {/* A transfer card's panel has the padding of a resource's (ResourceInlinePanel). */}
                            <div className={isTransferCard ? 'px-5 py-4' : 'px-4 py-3 min-h-[200px]'}>
                                    <>
                                        {/* ── SUMMARY ── */}
                                        {activeTab === 'summary' && (
                                            address.startsWith('account_') ? (
                                                <AccountSummaryTab
                                                    address={clean}
                                                    entityData={entityData ?? null}
                                                    entityName={entityName}
                                                    iconUrl={iconUrl}
                                                    getMeta={getMeta}
                                                    tt={tt}
                                                    onCopy={onCopy}
                                                    copiedAddress={copiedAddress}
                                                    network={network}
                                                    marketData={marketData ?? undefined}
                                                    locale={locale}
                                                    isBadge={true}
                                                />
                                            ) : (
                                                <EntitySummaryTab
                                                    address={clean}
                                                    entityData={entityData ?? null}
                                                    entityName={entityName}
                                                    iconUrl={iconUrl}
                                                    metadataItems={metadataItems}
                                                    getMeta={getMeta}
                                                    tt={tt}
                                                    onCopy={onCopy}
                                                    copiedAddress={copiedAddress}
                                                    onResourceClick={onResourceClick}
                                                    locale={locale}
                                                    network={network}
                                                    marketData={marketData ?? undefined}
                                                    dt={dt as DashboardDict | undefined}
                                                    stakeAmount={stakeAmount}
                                                    unstakeAmount={unstakeAmount}
                                                    claimAmount={claimAmount}
                                                    unstakes={unstakes}
                                                    currentEpoch={currentEpoch}
                                                />
                                            )
                                        )}

                                        {/* ── STAKING ── */}
                                        {activeTab === 'staking' && (
                                            <React.Suspense fallback={null}>
                                                <AccountStakingTab
                                                    stakingRows={stakingRows}
                                                    tt={tt}
                                                    network={network}
                                                    locale={locale}
                                                    marketData={marketData ?? undefined}
                                                    dt={dt as DashboardDict | undefined}
                                                />
                                            </React.Suspense>
                                        )}

                                        {/* ── TOKENS ── */}
                                        {activeTab === 'tokens' && (
                                            <AccountTokensTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                tt={tt}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {/* ── NFTS ── */}
                                        {activeTab === 'nfts' && (
                                            <AccountNftsTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                tt={tt}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {activeTab === 'lockers' && (
                                            <AccountLockersTab
                                                address={address}
                                                tt={tt}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale ?? 'en'}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {activeTab === 'deposits' && (
                                            <AccountDepositsTab
                                                address={address}
                                                tt={tt}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale ?? 'en'}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {activeTab === 'funds' && (
                                            <AccountFundsFlowTab address={address} network={network} locale={locale ?? 'en'} onCopy={onCopy} copiedAddress={copiedAddress} tt={tt} />
                                        )}

                                        {activeTab === 'security' && (
                                            <AccountSecurityTab address={address} network={network} tt={tt} />
                                        )}

                                        {/* ── POOL UNITS ── */}
                                        {activeTab === 'pool_units' && (
                                            <AccountPoolUnitsTab
                                                address={address}
                                                entityData={entityData ?? null}
                                                tt={tt}
                                                network={network as 'mainnet' | 'stokenet'}
                                                locale={locale}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {/* ── TRANSACTIONS ── */}
                                        {activeTab === 'transactions' && (
                                            <AccountTransactionsTab
                                                accountAddress={clean}
                                                network={network as 'mainnet' | 'stokenet'}
                                                tt={tt}
                                                locale={locale}
                                            />
                                        )}

                                        {/* ── METADATA ── */}
                                        {activeTab === 'metadata' && (
                                            <PanelMetadataTab
                                                metadataItems={(() => {
                                                    // For validators, the pool unit resource address is in details.state
                                                    const details = entityData?.details as { state?: { pool_unit_resource_address?: string } } | undefined;
                                                    const poolResourceAddr = address.startsWith('validator_') ? details?.state?.pool_unit_resource_address : undefined;

                                                    if (poolResourceAddr) {
                                                        return [
                                                            ...metadataItems,
                                                            {
                                                                key: 'pool_resources',
                                                                value: {
                                                                    typed: {
                                                                        type: 'String',
                                                                        value: poolResourceAddr
                                                                    }
                                                                }
                                                            } as MetadataItem
                                                        ];
                                                    }
                                                    return metadataItems;
                                                })()}
                                                tt={tt}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {/* ── CONFIGURATION ── */}
                                        {activeTab === 'configuration' && (
                                            <PanelConfigurationTab
                                                configEntries={configEntries}
                                                tt={tt}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}

                                        {/* ── RAW ── */}
                                        {activeTab === 'raw' && (
                                            <PanelRawTab
                                                data={entityData}
                                                tt={tt}
                                                onCopy={onCopy}
                                                copiedAddress={copiedAddress}
                                            />
                                        )}
                                    </>
                            </div>
                        </div>
                    </m.div>
                )}
            </AnimatePresence>
        </div>
    );
}

/* ─── Summary Sub-Component ─────────────────────── */

export function EntitySummaryTab({
    address,
    entityData,
    entityName,
    iconUrl,
    metadataItems,
    getMeta,
    tt,
    onCopy,
    copiedAddress,
    onResourceClick,
    locale,
    network,
    dt,
    stakeAmount: _stakeAmount,
    unstakeAmount: _unstakeAmount,
    claimAmount: _claimAmount,
}: {
    address: string;
    entityData: GatewayEntityDetails | null;
    entityName: string | null | undefined;
    iconUrl: string | null | undefined;
    metadataItems: MetadataItem[];
    getMeta: (key: string) => string;
    tt?: Partial<TranslationsT['dashboard']['transactions']>;
    onCopy: (v: string) => void;
    copiedAddress: string | null;
    onResourceClick?: (addr: string) => void;
    locale: string;
    network: Network;
    marketData?: MarketData | null;
    dt?: Partial<DashboardDict>;
    stakeAmount?: number;
    unstakeAmount?: number;
    claimAmount?: number;
    unstakes?: { amount: number; epoch: number }[];
    currentEpoch?: number;
}) {
    const qc = useQueryClient();
    const entityType = getEntityDetailType(entityData, address);
    const description = getMeta('description');
    const infoUrl = getMeta('info_url');
    const symbol = getMeta('symbol');
    const tagsMeta = metadataItems.find((m) => m.key === 'tags');
    const tags = tagsMeta ? parseTags(tagsMeta) : [];

    const poolUnit = metadataItems.find((m) => m.key === 'pool_unit')?.value?.typed?.value || (entityData?.details?.state as Record<string, unknown> | undefined)?.pool_unit_resource_address as string | undefined;
    const poolVaultNumber = metadataItems.find((m) => m.key === 'pool_vault_number')?.value?.typed?.value;
    // Its own fungible vaults; for a pool without them in the answer, the
    // resources its metadata names (address only, amount unknown).
    const poolResourcesMeta = metadataItems.find((m) => m.key === 'pool_resources')?.value?.typed;
    const heldResources: FungibleItem[] = entityData?.fungible_resources?.items?.length
        ? entityData.fungible_resources.items
        : (poolResourcesMeta?.values || (poolResourcesMeta?.value ? [poolResourcesMeta.value] : [])).map((resource_address: string) => ({ resource_address }));

    const blueprintName = entityData?.details?.blueprint_name;
    const blueprintVersion = entityData?.details?.blueprint_version;
    const packageAddress = entityData?.details?.package_address;

    // Resource-specific fields
    const divisibility = entityData?.details?.divisibility;
    const totalSupply = entityData?.details?.total_supply;
    const totalMinted = entityData?.details?.total_minted;
    const totalBurned = entityData?.details?.total_burned;

    // Clickable resource address
    const isClickable = !!onResourceClick && (
        address.startsWith('resource_') ||
        address.startsWith('account_') ||
        address.startsWith('component_') ||
        address.startsWith('package_')
    );

    const ra = entityData?.details?.role_assignments;
    const behaviors = deriveBehaviors(ra, tt);

    return (
        <div>
            {/* Header with icon + name */}
            {!address.startsWith('pool_') && !address.startsWith('validator_') && (
                <>
                    <div className="flex items-center gap-3 mb-3">
                        {iconUrl && (
                            <div className="size-9 rounded-xl overflow-hidden border border-[var(--color-card-border)] shrink-0 bg-[var(--color-surface)]">
                                <SafeImage
                                    src={iconUrl}
                                    alt={entityName || address}
                                    fallbackName={entityName || address}
                                    className="w-full h-full object-cover"
                                />
                            </div>
                        )}
                        <div className="min-w-0">
                            {entityName && (
                                <p className="font-bold text-sm text-[var(--color-text-main)] truncate">
                                    {entityName}
                                    {symbol && (
                                        <span className="ml-1.5 text-[var(--color-text-muted)] font-mono text-xs">
                                            ({symbol})
                                        </span>
                                    )}
                                </p>
                            )}
                            {!entityName && entityData?.details?.blueprint_name && (
                                <p className="text-[10px] font-semibold text-[var(--color-primary)] mt-1 mb-0.5">
                                    {entityData.details.blueprint_name}
                                </p>
                            )}
                            <div className="flex items-center gap-1 mt-0.5">
                                <span
                                    className={`text-[10px] font-mono text-[var(--color-text-muted)] ${address.startsWith('pool_') ? 'break-all' : 'truncate max-w-[200px]'} ${isClickable ? 'cursor-pointer hover:text-[var(--color-primary)] transition-colors' : ''}`}
                                    title={address}
                                    onClick={() => isClickable && onResourceClick?.(address)}
                                >
                                    {address.startsWith('pool_') ? address : `${address.slice(0, 14)}...${address.slice(-6)}`}
                                </span>
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onCopy(address); }}
                                    className={`p-0.5 rounded transition-colors ${copiedAddress === address ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'}`}
                                >
                                    {copiedAddress === address ? <Check className="size-2.5" /> : <Copy className="size-2.5" />}
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="border-t border-[var(--color-card-border)] mb-3" />
                </>
            )}
            {/* Description */}
            {!address.startsWith('pool_') && !address.startsWith('validator_') && description && (
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed mb-3 italic border-l-2 border-[var(--color-primary)]/30 pl-3">
                    {description}
                </p>
            )}

            {/* Detail rows */}
            <dl className="space-y-2.5">
                {/* Type */}
                {!address.startsWith('validator_') && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_type || 'Type'}
                        value={entityType.replace(/_/g, ' ')}
                    />
                )}

                {/* Parent Package */}
                {packageAddress && !address.startsWith('validator_') && (
                    <SummaryInlineRow label={tt?.resource_panel_package || 'Parent Package'}>
                        <div className="flex items-center gap-1">
                            <span className="text-xs font-mono text-[var(--color-text-main)] truncate max-w-[120px] sm:max-w-none" title={packageAddress}>
                                {packageAddress.length > 20 ? `${packageAddress.slice(0, 12)}...${packageAddress.slice(-6)}` : packageAddress}
                            </span>
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onCopy(packageAddress); }}
                                className={`p-0.5 rounded transition-colors ${copiedAddress === packageAddress ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'}`}
                            >
                                {copiedAddress === packageAddress ? <Check className="size-2.5" /> : <Copy className="size-2.5" />}
                            </button>
                        </div>
                    </SummaryInlineRow>
                )}

                {/* Blueprint Name */}
                {blueprintName && !address.startsWith('validator_') && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_blueprint || 'Blueprint'}
                        value={blueprintName}
                    />
                )}

                {/* Blueprint Version */}
                {blueprintVersion && !address.startsWith('validator_') && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_blueprint_version || 'Blueprint Version'}
                        value={blueprintVersion}
                    />
                )}

                {/* Validator Metrics & Technical Info */}
                {(() => {
                    if (!address.startsWith('validator_')) return null;
                    const validatorsData = qc.getQueryData<{ validators: import('@/types/radix').Validator[] }>(['validators', network]);
                    const validator = validatorsData?.validators?.find((v) => v.address === address);
                    if (!validator) return null;


                    return (
                        <ValidatorSummaryMetrics
                            validator={validator}
                            address={address}
                            onCopy={onCopy}
                            copiedAddress={copiedAddress}
                            locale={locale}
                            dt={dt as DashboardDict | undefined}
                            isModal={true}
                        />
                    );
                })()}

                {/* Pool Unit */}
                {poolUnit && !address.startsWith('validator_') && (
                    <SummaryInlineRow label="Pool Unit">
                        <div className="flex items-center gap-1">
                            <span className="text-xs font-mono text-[var(--color-text-main)] truncate max-w-[120px] sm:max-w-none" title={poolUnit}>
                                {poolUnit.length > 20 ? `${poolUnit.slice(0, 12)}...${poolUnit.slice(-6)}` : poolUnit}
                            </span>
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onCopy(poolUnit); }}
                                className={`p-0.5 rounded transition-colors ${copiedAddress === poolUnit ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'}`}
                            >
                                {copiedAddress === poolUnit ? <Check className="size-2.5" /> : <Copy className="size-2.5" />}
                            </button>
                        </div>
                    </SummaryInlineRow>
                )}

                {/* Pool Vault Number */}
                {poolVaultNumber && (
                    <SummaryInlineRow label="Pool Vault Number" value={String(poolVaultNumber)} />
                )}

                {/* Resource-only fields */}
                {divisibility !== undefined && divisibility !== null && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_divisibility || 'Divisibility'}
                        value={String(divisibility)}
                    />
                )}
                {totalSupply !== undefined && totalSupply !== null && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_total_supply || 'Total Supply'}
                        value={formatNumber(Number(totalSupply), 2, locale)}
                        mono
                    />
                )}
                {totalMinted !== undefined && totalMinted !== null && Number(totalMinted) > 0 && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_total_minted || 'Total Minted'}
                        value={formatNumber(Number(totalMinted), 2, locale)}
                        mono
                    />
                )}
                {totalBurned !== undefined && totalBurned !== null && Number(totalBurned) > 0 && (
                    <SummaryInlineRow
                        label={tt?.resource_panel_total_burned || 'Total Burned'}
                        value={formatNumber(Number(totalBurned), 2, locale)}
                        mono
                    />
                )}

                {/* Info URL */}
                {infoUrl && !address.startsWith('validator_') && !address.startsWith('resource_') && (
                    <SummaryInlineRow label={tt?.meta_key_info_url || 'Website'}>
                        <a
                            href={infoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--color-primary)] hover:underline"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {infoUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                        </a>
                    </SummaryInlineRow>
                )}

                {/* Behavior */}
                {behaviors.length > 0 && address.startsWith('resource_') && (
                    <div className="flex flex-col gap-1">
                        <dt className="text-[10px] uppercase tracking-wider font-bold text-[var(--color-text-muted)] mb-1">
                            {tt?.resource_panel_behavior || 'Behavior'}
                        </dt>
                        <dd className="space-y-1.5 pl-4 pt-1">
                            {behaviors.map((b) => (
                                <div key={b} className="flex items-start gap-2 text-xs text-[var(--color-text-muted)]">
                                    <span className="size-1 rounded-full bg-[var(--color-primary)]/60 mt-1.5 shrink-0" />
                                    {b}
                                </div>
                            ))}
                        </dd>
                    </div>
                )}

                {/* Multi-item fields (Vertical format) */}

                {/* What it holds: a pool's reserves, any other component's treasury */}
                {heldResources.length > 0 && !address.startsWith('validator_') && !address.startsWith('resource_') && (
                    <HeldResourcesList
                        network={network as 'mainnet' | 'stokenet'}
                        title={(address.startsWith('pool_') ? tt?.summary_pool_resources : tt?.summary_held_resources) || 'Resources held'}
                        items={heldResources}
                        locale={locale || 'en-US'}
                        copiedAddress={copiedAddress}
                        onCopy={onCopy}
                        copyTitle={tt?.copy_address || 'Copy address'}
                    />
                )}

                {/* Tags */}
                {tags.length > 0 && !address.startsWith('validator_') && (
                    <div className="flex flex-col gap-1">
                        <dt className="text-[10px] uppercase tracking-wider font-bold text-[var(--color-text-muted)]">
                            {tt?.resource_panel_tags || 'Tags'}
                        </dt>
                        <dd className="flex flex-wrap gap-1 pl-4 pt-1">
                            {tags.map((tag) => (
                                <Pill key={tag}>{tag}</Pill>
                            ))}
                        </dd>
                    </div>
                )}
            </dl>
        </div>
    );
}





/**
 * Helper row for metadata summary
 */
// SummaryInlineRow removed - now imported from EntityPanelShared
