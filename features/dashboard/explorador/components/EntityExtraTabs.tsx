'use client';

import React, { Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, Code2, Info, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SafeImage } from '@/components/ui/SafeImage';
import { Pill } from '@/components/ui/Pill';
import { useEntityData } from '@/features/dashboard/hooks/useEntityData';
import { deriveBehaviors } from '@/features/dashboard/utils/resourceUtils';
import { isDrainable, type PoolState } from '@/features/console/lib/pool-lookup';
import { RETIRED_TAG } from '@/features/console/lib/pool-manifests';
import { formatPercent, formatXRD } from '@/utils/formatters';
import type { GatewayEntityDetails, Network, TranslationsT } from '@/features/dashboard/types';
import { getKnownAccountLabel } from '../constants/wellKnownAddresses';
import { AddressChip } from './SummaryCardKit';

const LazyExpandableEntityBadge = React.lazy(() =>
    import('./ExpandableEntityBadge').then((m) => ({ default: m.ExpandableEntityBadge })),
);

type EntityCardsT = Partial<TranslationsT['dashboard']['entity_cards']>;
type TxT = Partial<TranslationsT['dashboard']['transactions']>;

const fill = (template: string | undefined, values: Record<string, string | number>) =>
    (template ?? '').replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/* ═══════ RESOURCE SECURITY TAB (0 extra API calls) ═══════ */

export function ResourceSecurityTab({
    entityData,
    tt,
    c,
}: {
    entityData: GatewayEntityDetails | null | undefined;
    tt?: TxT;
    c?: EntityCardsT;
}) {
    const ra = (entityData?.details as Record<string, unknown> | undefined)?.role_assignments;
    const behaviors = deriveBehaviors(ra, tt);

    const fixedLabels = new Set([tt?.behavior_supply_fixed, tt?.behavior_metadata_fixed].filter(Boolean));
    const highRiskLabels = new Set([tt?.behavior_recallable, tt?.behavior_freezable].filter(Boolean));

    return (
        <div className="space-y-4">
            {behaviors.length === 0 ? (
                <p className="flex items-center gap-2 text-xs text-[var(--color-accent)] font-semibold">
                    <ShieldCheck className="size-4 shrink-0" />
                    <span>{c?.security_ok}</span>
                </p>
            ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {behaviors.map((label) => {
                        const isOk = fixedLabels.has(label);
                        const isHighRisk = highRiskLabels.has(label);
                        const border = isHighRisk
                            ? 'border-red-500/30 bg-red-500/5'
                            : isOk
                                ? 'border-[var(--color-accent)]/30 bg-[var(--color-accent)]/5'
                                : 'border-amber-500/30 bg-amber-500/5';
                        const iconTone = isHighRisk
                            ? 'text-red-500'
                            : isOk
                                ? 'text-[var(--color-accent)]'
                                : 'text-amber-500';
                        return (
                            <li key={label} className={`flex items-start gap-2.5 p-3 rounded-xl border ${border}`}>
                                {isOk
                                    ? <CheckCircle2 className={`size-4 shrink-0 mt-0.5 ${iconTone}`} />
                                    : <AlertTriangle className={`size-4 shrink-0 mt-0.5 ${iconTone}`} />}
                                <div className="text-xs font-semibold text-[var(--color-text-main)] min-w-0">{label}</div>
                            </li>
                        );
                    })}
                </ul>
            )}
            <p className="flex items-start gap-1.5 text-[11px] text-[var(--color-text-muted)]">
                <Info className="size-3.5 shrink-0 mt-px" />
                <span>{c?.security_note}</span>
            </p>
        </div>
    );
}

/* ═══════ POOL SECURITY TAB (0 extra API calls) ═══════ */

export function PoolSecurityTab({
    pool,
    c,
}: {
    pool: PoolState;
    c?: EntityCardsT;
}) {
    const p = c?.pool;
    const drainable = isDrainable(pool);
    const retired = pool.tags.includes(RETIRED_TAG);
    const allRolesFixed = pool.roles.every((r) => r.fixed);

    const items: Array<{ key: string; severity: 'danger' | 'warning' | 'ok'; title: string; detail?: string }> = [];
    if (drainable) {
        items.push({ key: 'drainable', severity: 'danger', title: p?.drainable ?? '', detail: p?.drainable_warning });
    }
    if (retired) {
        items.push({ key: 'retired', severity: 'warning', title: p?.retired ?? '', detail: p?.retired_note });
    }
    items.push({
        key: 'owner',
        severity: pool.ownerUpdatable ? 'warning' : 'ok',
        title: `${p?.owner ?? ''}: ${pool.ownerUpdatable ? (p?.owner_updatable ?? '') : (p?.owner_frozen ?? '')}`,
    });
    if (!drainable && allRolesFixed && !pool.ownerUpdatable) {
        items.push({ key: 'ok', severity: 'ok', title: c?.security_ok ?? '' });
    }

    return (
        <div className="space-y-4">
            <ul className="space-y-2.5">
                {items.map((item) => {
                    const cls = item.severity === 'danger'
                        ? 'border-red-500/35 bg-red-500/8 text-red-500'
                        : item.severity === 'warning'
                            ? 'border-amber-500/30 bg-amber-500/5 text-amber-500'
                            : 'border-[var(--color-accent)]/30 bg-[var(--color-accent)]/5 text-[var(--color-accent)]';
                    return (
                        <li key={item.key} className={`flex items-start gap-2.5 p-3 rounded-xl border ${cls}`}>
                            {item.severity === 'danger'
                                ? <ShieldAlert className="size-4 shrink-0 mt-0.5" />
                                : item.severity === 'warning'
                                    ? <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                                    : <ShieldCheck className="size-4 shrink-0 mt-0.5" />}
                            <div className="min-w-0">
                                <div className="text-xs font-bold text-[var(--color-text-main)]">{item.title}</div>
                                {item.detail && <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">{item.detail}</p>}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <p className="flex items-start gap-1.5 text-[11px] text-[var(--color-text-muted)]">
                <Info className="size-3.5 shrink-0 mt-px" />
                <span>{c?.security_note}</span>
            </p>
        </div>
    );
}

/* ═══════ RESOURCE HOLDERS TAB (1 direct Gateway page, 0 Vercel, 0 Redis) ═══════ */

interface GatewayHolderItem {
    holder_address?: string;
    amount?: string;
    non_fungible_ids_count?: number;
}

interface HoldersPageResponse {
    total_count?: number;
    items?: GatewayHolderItem[];
}

const HOLDERS_LIMIT = 50;
const HOLDERS_INITIAL_ROWS = 10;

async function fetchTopHolders(resourceAddress: string, network: Network): Promise<{ holders: Array<{ address: string; amount: number }>; total: number | null }> {
    const base = network === 'stokenet' ? 'https://gateway-stokenet.radix.community' : 'https://mainnet.radixdlt.com';
    const res = await fetch(`${base}/extensions/resource-holders/page`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource_address: resourceAddress, limit_per_page: HOLDERS_LIMIT }),
    });
    if (!res.ok) throw new Error(`Gateway ${res.status}`);
    const data = (await res.json()) as HoldersPageResponse;
    const holders = (data.items ?? [])
        .filter((i): i is GatewayHolderItem & { holder_address: string } => typeof i.holder_address === 'string')
        .map((i) => ({
            address: i.holder_address,
            amount: Number(i.amount ?? i.non_fungible_ids_count ?? 0),
        }))
        .filter((h) => Number.isFinite(h.amount) && h.amount > 0);
    return { holders, total: data.total_count ?? null };
}

function HolderRow({
    holder,
    max,
    supply,
    symbol,
    network,
    locale,
    copiedAddress,
    onCopy,
    tt,
}: {
    holder: { address: string; amount: number };
    max: number;
    supply: number;
    symbol: string;
    network: Network;
    locale: string;
    copiedAddress: string | null;
    onCopy: (v: string) => void;
    tt?: TxT;
}) {
    const [expanded, setExpanded] = useState(false);
    const meta = useEntityData(holder.address, network);
    const known = getKnownAccountLabel(holder.address, network);
    const displayName = meta?.name ?? known?.name ?? null;
    const displayIcon = meta?.iconUrl ?? known?.iconUrl ?? null;
    const share = supply > 0 ? (holder.amount / supply) * 100 : null;
    const fundsText = tt?.account_summary?.funds;

    return (
        <li className="py-2.5 border-b border-[var(--color-card-border)]/50 last:border-b-0">
            <div
                role="button"
                tabIndex={0}
                aria-expanded={expanded}
                title={fundsText?.expand_address}
                onClick={() => setExpanded((v) => !v)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded((v) => !v); } }}
                className="group/row cursor-pointer rounded-lg px-2 py-1 -mx-2 -my-1 transition-colors hover:bg-[var(--color-surface-hover)]/60"
            >
                <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 min-w-0">
                        <ChevronDown className={`size-3.5 shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 ${expanded ? 'rotate-180 text-[var(--color-primary)]' : 'group-hover/row:text-[var(--color-primary)]'}`} aria-hidden="true" />
                        {displayIcon && (
                            <SafeImage
                                src={displayIcon}
                                alt={displayName ?? holder.address}
                                fallbackName={displayName ?? holder.address}
                                className={`size-5 rounded-full shrink-0 ${known?.iconUrl ? 'object-contain bg-white/90 p-0.5' : 'object-cover'}`}
                                zoomable={false}
                            />
                        )}
                        <span className="flex flex-col min-w-0">
                            {displayName && <span className="text-xs font-semibold text-[var(--color-text-main)] group-hover/row:text-[var(--color-primary)] transition-colors truncate">{displayName}</span>}
                            <span onClick={(e) => e.stopPropagation()}>
                                <AddressChip address={holder.address} name={displayName} copiedAddress={copiedAddress} onCopy={onCopy} copyTitle={fundsText?.copy ?? ''} />
                            </span>
                        </span>
                    </span>
                    <span className="text-right shrink-0">
                        <span className="block text-sm font-mono font-black text-[var(--color-text-main)]">
                            {formatXRD(holder.amount, locale)}{symbol ? ` ${symbol}` : ''}
                        </span>
                        {share !== null && (
                            <span className="block text-[10px] text-[var(--color-text-muted)] font-bold">
                                {share < 0.1 ? `<${formatPercent(0.1, 1, locale)}` : formatPercent(share, 2, locale)}
                            </span>
                        )}
                    </span>
                </div>
                <div className="mt-1.5 h-1 rounded-full bg-[var(--color-card-border)]/40 overflow-hidden" aria-hidden="true">
                    <div className="h-full rounded-full bg-[var(--color-primary)] opacity-70" style={{ width: `${Math.max(2, (holder.amount / max) * 100)}%` }} />
                </div>
            </div>
            {expanded && (
                <div className="mt-2 pt-2 border-t border-[var(--color-card-border)]/40">
                    <Suspense fallback={<p className="text-xs text-[var(--color-text-muted)]">{fundsText?.loading}</p>}>
                        <LazyExpandableEntityBadge
                            address={holder.address}
                            network={network}
                            locale={locale}
                            copiedAddress={copiedAddress}
                            onCopy={onCopy}
                            tt={tt}
                            defaultExpanded
                            frameless
                        />
                    </Suspense>
                </div>
            )}
        </li>
    );
}

export function ResourceHoldersTab({
    resourceAddress,
    supply,
    symbol,
    network,
    locale,
    copiedAddress,
    onCopy,
    tt,
    c,
}: {
    resourceAddress: string;
    supply: number;
    symbol: string;
    network: Network;
    locale: string;
    copiedAddress: string | null;
    onCopy: (v: string) => void;
    tt?: TxT;
    c?: EntityCardsT;
}) {
    const [visible, setVisible] = useState(HOLDERS_INITIAL_ROWS);
    const { data, isLoading, isError } = useQuery({
        queryKey: ['resource-holders-top', network, resourceAddress],
        queryFn: () => fetchTopHolders(resourceAddress, network),
        staleTime: 300_000,
    });

    if (isLoading) {
        return (
            <p className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
                {c?.holders_loading}
            </p>
        );
    }
    if (isError || !data) {
        return <p className="text-xs font-semibold text-[var(--color-danger)]">{c?.holders_error}</p>;
    }
    if (data.holders.length === 0) {
        return <p className="text-xs text-[var(--color-text-muted)]">{c?.holders_empty}</p>;
    }

    const shown = data.holders.slice(0, visible);
    const max = data.holders[0]?.amount || 1;
    const fundsText = tt?.account_summary?.funds;

    return (
        <div className="space-y-3">
            {data.total !== null && (
                <p className="text-xs text-[var(--color-text-muted)]">
                    {fill(c?.holders_top, { count: data.holders.length, total: data.total.toLocaleString(locale) })}
                </p>
            )}
            <ul>
                {shown.map((holder) => (
                    <HolderRow
                        key={holder.address}
                        holder={holder}
                        max={max}
                        supply={supply}
                        symbol={symbol}
                        network={network}
                        locale={locale}
                        copiedAddress={copiedAddress}
                        onCopy={onCopy}
                        tt={tt}
                    />
                ))}
            </ul>
            {data.holders.length > HOLDERS_INITIAL_ROWS && (
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                    {data.holders.length > visible && (
                        <button type="button" onClick={() => setVisible((v) => v + HOLDERS_INITIAL_ROWS)} className="text-[var(--color-primary)] hover:underline">
                            {fill(fundsText?.show_more, { n: Math.min(HOLDERS_INITIAL_ROWS, data.holders.length - visible) })}
                        </button>
                    )}
                    {visible > HOLDERS_INITIAL_ROWS && (
                        <button type="button" onClick={() => setVisible(HOLDERS_INITIAL_ROWS)} className="text-[var(--color-text-muted)] hover:underline">
                            {fundsText?.show_less}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

/* ═══════ PACKAGE BLUEPRINTS TAB (0 extra API calls) ═══════ */

interface BlueprintItem {
    name?: string;
    version?: string;
    definition?: { is_transient?: boolean };
}

export function PackageBlueprintsTab({
    entityData,
    c,
}: {
    entityData: GatewayEntityDetails | null | undefined;
    c?: EntityCardsT;
}) {
    const details = entityData?.details as { blueprints?: { items?: BlueprintItem[] } } | undefined;
    const items = details?.blueprints?.items ?? [];

    if (items.length === 0) {
        return <p className="text-xs text-[var(--color-text-muted)]">{c?.blueprints_empty}</p>;
    }

    return (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {items.map((bp, idx) => {
                const name = bp.name || `#${idx + 1}`;
                const version = bp.version || '';
                const isPrivate = bp.definition?.is_transient === true;
                return (
                    <li key={`${name}-${version}-${idx}`} className="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--color-card-border)] bg-[var(--color-surface)]/50">
                        <span className="flex items-center gap-2 min-w-0">
                            <Code2 className="size-4 text-[var(--color-primary)] shrink-0" />
                            <span className="text-xs font-mono font-bold text-[var(--color-text-main)] truncate" title={name}>{name}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                            {version && <Pill>v{version}</Pill>}
                            <Pill>{isPrivate ? c?.blueprints_private : c?.blueprints_public}</Pill>
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}
