'use client';

import React, { Suspense, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Info } from 'lucide-react';
import { SafeImage } from '@/components/ui/SafeImage';
import { useEntityData } from '@/features/dashboard/hooks/useEntityData';
import { getXrdAddress } from '../constants';
import { getKnownAccountLabel } from '../constants/wellKnownAddresses';
import type { Network, TranslationsT } from '@/features/dashboard/types';
import { formatPercent, formatXRD } from '@/utils/formatters';
import { useDestinationHints, useFundsFlow } from '../hooks/useFundsFlow';
import { DashboardFilterSelect, type FilterSelectOption } from '@/features/dashboard/components/DashboardFilterSelect';
import {
    buildFundsFlowExport,
    filterFundsFlow,
    FUNDS_FLOW_FILTER_KEYS,
    type Counterparty,
    type DestinationHint,
    type FundsFlow,
    type FundsFlowFilterKey,
} from '../utils/fundsFlow';
import { mergeFunds } from '../utils/olympiaFlow';
import { useOlympiaFunds, useOlympiaLink } from '@/features/dashboard/services/olympiaApi';
import { olympiaDict } from '../olympia/dict';
import { NetworkScopePills, OlympiaBadge, type NetworkScope } from '../olympia/OlympiaParts';
import { OlympiaCsvButton } from '../olympia/OlympiaCsvButton';
import { AddressChip, CopyButton } from './SummaryCardKit';
import { FundsFlowTokenSelect, useTokenLabel } from './FundsFlowTokenSelect';

const LazyExpandableEntityBadge = React.lazy(() =>
    import('./ExpandableEntityBadge').then(m => ({ default: m.ExpandableEntityBadge }))
);

type Tt = Partial<TranslationsT['dashboard']['transactions']>;

/** Counterparties listed on each side at first, and how many more each press of "Show more" adds. */
const ROWS = 8;
/** A share of what an address receives that is worth saying it passes on. */
const NOTABLE_SHARE = 0.5;

const fill = (template: string | undefined, values: Record<string, string | number>) =>
    (template ?? '').replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** What part of the column's total a counterparty is; a sliver is said as such rather than as 0.0 %. */
function percentOf(amount: number, total: number, locale: string) {
    if (total <= 0) return '';
    const percent = (amount / total) * 100;
    return percent < 0.1 ? `<${formatPercent(0.1, 1, locale)}` : formatPercent(percent, 1, locale);
}

function Row({ row, side, max, total, tokenSymbol, hint, network, locale, text, tt, copiedAddress, onCopy }: {
    row: Counterparty; side: 'in' | 'out'; max: number; total: number; tokenSymbol: string; hint?: DestinationHint; network: Network; locale: string;
    text: NonNullable<NonNullable<Tt['account_summary']>['funds']> | undefined; tt?: Tt; copiedAddress: string | null; onCopy: (v: string) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const [hubExpanded, setHubExpanded] = useState(false);
    const meta = useEntityData(row.address, network);
    const known = getKnownAccountLabel(row.address, network);
    const displayName = meta?.name ?? known?.name ?? null;
    const displayIcon = meta?.iconUrl ?? known?.iconUrl ?? null;
    const amount = side === 'in' ? row.received : row.sent;
    const tone = side === 'in' ? 'var(--color-accent)' : 'var(--color-danger)';
    const passesOn = hint?.hub && hint.share >= NOTABLE_SHARE;
    const hubLabel = hint?.hub ? getKnownAccountLabel(hint.hub, network) : null;
    return (
        <li className="py-2.5 border-b border-[var(--color-card-border)]/50 last:border-b-0">
            <div
                role="button"
                tabIndex={0}
                aria-expanded={expanded}
                title={text?.expand_address}
                onClick={() => setExpanded(v => !v)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded(v => !v); } }}
                className="group/row cursor-pointer rounded-lg px-2 py-1 -mx-2 -my-1 transition-colors hover:bg-[var(--color-surface-hover)]/60"
            >
                <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 min-w-0">
                        <ChevronDown className={`size-3.5 shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 ${expanded ? 'rotate-180 text-[var(--color-primary)]' : 'group-hover/row:text-[var(--color-primary)]'}`} aria-hidden="true" />
                        {displayIcon && (
                            <SafeImage
                                src={displayIcon}
                                alt={displayName ?? row.address}
                                fallbackName={displayName ?? row.address}
                                className={`size-5 rounded-full shrink-0 ${known?.iconUrl ? 'object-contain bg-white/90 p-0.5' : 'object-cover'}`}
                                zoomable={false}
                            />
                        )}
                        <span className="flex flex-col min-w-0">
                            {displayName && <span className="text-xs font-semibold text-[var(--color-text-main)] group-hover/row:text-[var(--color-primary)] transition-colors truncate">{displayName}</span>}
                            <span className="flex items-center gap-0.5 min-w-0" onClick={(e) => e.stopPropagation()}>
                                <AddressChip address={row.address} name={displayName} copiedAddress={copiedAddress} onCopy={onCopy} copyTitle={text?.copy ?? 'Copy'} />
                                <OlympiaCsvButton address={row.address} />
                            </span>
                        </span>
                    </span>
                    <span className="text-right shrink-0">
                        <span className="block text-sm font-mono font-black" style={{ color: tone }}>{formatXRD(amount, locale)} {tokenSymbol}</span>
                        <span className="block text-[10px] text-[var(--color-text-muted)]">
                            <span className="font-bold" title={text?.share_title}>{percentOf(amount, total, locale)}</span>
                            {' · '}{fill(text?.txs, { n: row.txs })}
                        </span>
                    </span>
                </div>
                <div className="mt-1.5 h-1 rounded-full bg-[var(--color-card-border)]/40 overflow-hidden" aria-hidden="true">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(2, (amount / max) * 100)}%`, background: tone, opacity: 0.7 }} />
                </div>
            </div>
            {expanded && (
                <div className="mt-2 pt-2 border-t border-[var(--color-card-border)]/40">
                    <Suspense fallback={<FundsFlowLoading text={text} />}>
                        <LazyExpandableEntityBadge
                            address={row.address}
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
            {side === 'out' && hint && (hint.kind === 'collector' || passesOn) && (
                <div className="mt-1.5 space-y-2">
                    <p className="flex items-start gap-1.5 text-[11px] text-[var(--color-text-muted)]">
                        <Info className="size-3 shrink-0 mt-0.5" />
                        <span>
                            {passesOn && (
                                <>
                                    {fill(text?.passes_on, { share: formatPercent(hint.share * 100, 0, locale) })}{' '}
                                    <span className="inline-flex items-center gap-1 align-middle">
                                        <button
                                            type="button"
                                            onClick={() => setHubExpanded(v => !v)}
                                            aria-expanded={hubExpanded}
                                            title={text?.expand_address}
                                            className="inline-flex items-center gap-1 hover:text-[var(--color-primary)] transition-colors"
                                        >
                                            {hubLabel?.iconUrl && <SafeImage src={hubLabel.iconUrl} alt={hubLabel.name} fallbackName={hubLabel.name} className="size-3.5 rounded-full object-contain bg-white/90 p-0.5 shrink-0" zoomable={false} />}
                                            {hubLabel && <span className="font-semibold text-[var(--color-primary)]">{hubLabel.name}</span>}
                                            <span className="font-mono underline decoration-dotted underline-offset-2">{hint.hub!.slice(0, 12)}…{hint.hub!.slice(-6)}</span>
                                        </button>
                                        <CopyButton value={hint.hub!} copiedAddress={copiedAddress} onCopy={onCopy} title={text?.copy ?? 'Copy'} />
                                    </span>.{' '}
                                </>
                            )}
                            {hint.kind === 'collector' && <span className="font-semibold text-[var(--color-text-main)]">{fill(text?.collector, { n: hint.hubSenders })}</span>}
                        </span>
                    </p>
                    {hubExpanded && hint.hub && (
                        <div className="pt-2 border-t border-[var(--color-card-border)]/40">
                            <Suspense fallback={<FundsFlowLoading text={text} />}>
                                <LazyExpandableEntityBadge
                                    address={hint.hub}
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
                </div>
            )}
        </li>
    );
}

function Side({ title, icon, total, totalLabel, emptyLabel, tokenSymbol, rows, side, hints, network, locale, text, tt, copiedAddress, onCopy }: {
    title: string; icon: React.ReactNode; total: number; totalLabel?: string; emptyLabel?: string; tokenSymbol: string; rows: Counterparty[]; side: 'in' | 'out'; hints?: Record<string, DestinationHint>; network: Network; locale: string;
    text: NonNullable<NonNullable<Tt['account_summary']>['funds']> | undefined; tt?: Tt; copiedAddress: string | null; onCopy: (v: string) => void;
}) {
    const [visible, setVisible] = useState(ROWS);
    const amountOf = (c: Counterparty) => (side === 'in' ? c.received : c.sent);
    const listed = rows.filter(c => amountOf(c) > 0).toSorted((a, b) => amountOf(b) - amountOf(a));
    const shown = listed.slice(0, visible);
    const max = amountOf(shown[0] ?? ({ received: 1, sent: 1 } as Counterparty)) || 1;
    return (
        <section className="min-w-0">
            {/* The column's total, over its title. */}
            <div className="mb-3">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--color-text-muted)]">{totalLabel}</div>
                <div className={`text-base font-mono font-black ${total > 0 ? (side === 'in' ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]') : 'text-[var(--color-text-muted)]'}`}>{formatXRD(total, locale)} {tokenSymbol}</div>
            </div>
            <h4 className="flex items-center gap-1.5 text-[11px] uppercase font-black tracking-widest text-[var(--color-text-muted)] mb-1">{icon}{title}</h4>
            {shown.length === 0
                ? <p className="text-xs text-[var(--color-text-muted)] py-3">{emptyLabel}</p>
                : (
                    <ul>
                        {shown.map(row => (
                            <Row key={row.address} row={row} side={side} max={max} total={total} tokenSymbol={tokenSymbol} hint={hints?.[row.address]} network={network} locale={locale} text={text} tt={tt} copiedAddress={copiedAddress} onCopy={onCopy} />
                        ))}
                    </ul>
                )}
            {listed.length > ROWS && (
                <div className="mt-1 flex items-center gap-3 text-[11px] font-semibold">
                    {listed.length > visible && (
                        <button type="button" onClick={() => setVisible(v => v + ROWS)} className="text-[var(--color-primary)] hover:underline">
                            {fill(text?.show_more, { n: Math.min(ROWS, listed.length - visible) })}
                        </button>
                    )}
                    {visible > ROWS && (
                        <button type="button" onClick={() => setVisible(ROWS)} className="text-[var(--color-text-muted)] hover:underline">
                            {text?.show_less}
                        </button>
                    )}
                </div>
            )}
        </section>
    );
}

type FundsText = NonNullable<NonNullable<Tt['account_summary']>['funds']>;
/** A flow and whether the account has older activity the flow did not read. */
type AccountFunds = FundsFlow & { more: boolean };

/**
 * The funds flow drawn: window, JSON export, the two columns of counterparties
 * and the notes. Knows nothing of where the flow was read, so a Babylon flow,
 * an Olympia one or both merged look the same.
 */
export function FundsFlowView({ flow, hints, hintsLoading = false, exportFor, network, locale, text, tt, copiedAddress, onCopy, extraNote, tokenSymbol = 'XRD', tokenSelector }: {
    flow: AccountFunds; hints?: Record<string, DestinationHint>; hintsLoading?: boolean;
    /** Address and network the JSON export is labelled with. */
    exportFor: string; network: Network; locale: string; text: FundsText | undefined; tt?: Tt;
    copiedAddress: string | null; onCopy: (v: string) => void; extraNote?: React.ReactNode;
    tokenSymbol?: string; tokenSelector?: React.ReactNode;
}) {
    const [copied, setCopied] = useState(false);
    const [activeFilters, setActiveFilters] = useState<FundsFlowFilterKey[]>([]);

    const filtered = filterFundsFlow(flow, activeFilters, {
        isKnownAccount: (addr) => !!getKnownAccountLabel(addr, network),
        isCexAccount: (addr) => getKnownAccountLabel(addr, network)?.category === 'cex',
        hints,
    });

    const toggleFilter = (key: FundsFlowFilterKey) => {
        setActiveFilters(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
    };

    const filterOptions: FilterSelectOption[] = FUNDS_FLOW_FILTER_KEYS.map(key => ({
        key,
        label: text?.filters?.[key] ?? '',
        active: activeFilters.includes(key),
        onToggle: () => toggleFilter(key),
    }));

    const exported = () => JSON.stringify(
        buildFundsFlowExport(
            exportFor,
            network,
            {
                ...flow,
                counterparties: filtered.counterparties,
                received: filtered.received,
                sent: filtered.sent,
            },
            hints,
            new Date(),
            tokenSymbol,
        ),
        null,
        2,
    );
    const copyJson = async () => {
        try {
            await navigator.clipboard.writeText(exported());
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            setCopied(false);
        }
    };
    const downloadJson = () => {
        const url = URL.createObjectURL(new Blob([exported()], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `funds-flow-${exportFor.slice(-8)}-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
    };
    const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
    const bothSides = filtered.showReceived && filtered.showSent;
    const totalReceivedLabel = text?.total_received_token ? fill(text.total_received_token, { token: tokenSymbol }) : text?.total_received;
    const totalSentLabel = text?.total_sent_token ? fill(text.total_sent_token, { token: tokenSymbol }) : text?.total_sent;
    const emptyLabel = text?.empty_token ? fill(text.empty_token, { token: tokenSymbol }) : text?.empty;
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--color-text-muted)]">
                    {fill(text?.window, { n: flow.txs, from: date(flow.from), to: date(flow.to) })}
                    {flow.more && <> {text?.window_more}</>}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {tokenSelector}
                    <DashboardFilterSelect
                        width="w-full sm:w-[230px]"
                        allOption={{
                            label: text?.filter_all ?? '',
                            onSelect: () => setActiveFilters([]),
                        }}
                        options={filterOptions}
                        placeholder={text?.filter_placeholder ?? ''}
                        closeLabel={text?.filter_close ?? ''}
                        emptyLabel={text?.filter_empty ?? ''}
                    />
                    <div className="flex items-center gap-3 shrink-0 text-[11px] font-semibold">
                        <button type="button" onClick={copyJson} className="text-[var(--color-primary)] hover:underline">
                            {copied ? text?.copied : text?.copy_json}
                        </button>
                        <button type="button" onClick={downloadJson} className="text-[var(--color-primary)] hover:underline">
                            {text?.download_json}
                        </button>
                    </div>
                </div>
            </div>
            {extraNote}
            <div className={`grid grid-cols-1 ${bothSides ? 'lg:grid-cols-2' : ''} gap-x-8 gap-y-5`}>
                {filtered.showReceived && (
                    <Side title={text?.received_title ?? 'Received from'} icon={<ArrowDownLeft className="size-3.5 text-[var(--color-accent)]" />} total={filtered.received} totalLabel={totalReceivedLabel} emptyLabel={emptyLabel} tokenSymbol={tokenSymbol} rows={filtered.counterparties} side="in" network={network} locale={locale} text={text} tt={tt} copiedAddress={copiedAddress} onCopy={onCopy} />
                )}
                {filtered.showSent && (
                    <Side title={text?.sent_title ?? 'Sent to'} icon={<ArrowUpRight className="size-3.5 text-[var(--color-danger)]" />} total={filtered.sent} totalLabel={totalSentLabel} emptyLabel={emptyLabel} tokenSymbol={tokenSymbol} rows={filtered.counterparties} side="out" hints={hints} network={network} locale={locale} text={text} tt={tt} copiedAddress={copiedAddress} onCopy={onCopy} />
                )}
            </div>
            {hintsLoading && <p className="text-[11px] text-[var(--color-text-muted)]">{text?.hints_loading}</p>}
            <p className="flex items-start gap-1.5 text-[11px] text-[var(--color-text-muted)]">
                <Info className="size-3.5 shrink-0 mt-px" />
                <span>{text?.note}</span>
            </p>
        </div>
    );
}

export function FundsFlowLoading({ text }: { text: FundsText | undefined }) {
    return (
        <p className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
            <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
            {text?.loading ?? 'Reading the latest transactions…'}
        </p>
    );
}

/**
 * Where an account's XRD comes from and where it goes: its biggest
 * counterparties over the latest 300 transactions. For the biggest places it sent
 * XRD to, a second read says whether they pass it on to one wallet many others
 * also feed — the way a deposit address behaves, shown as a pattern and not as a fact.
 *
 * An account that existed on Olympia (same key) also counts its Olympia
 * transfers: both histories are merged into one flow.
 */
export function AccountFundsFlowTab({ address, network, locale, copiedAddress, onCopy, tt }: {
    address: string; network: Network; locale: string; copiedAddress: string | null; onCopy: (v: string) => void; tt?: Tt;
}) {
    const text = tt?.account_summary?.funds;
    const o = olympiaDict(tt);
    const xrdAddress = getXrdAddress(network);
    const isAccount = address.startsWith('account_');
    const [scope, setScope] = useState<NetworkScope>('all');
    const [picked, setPicked] = useState<{ forKey: string; resource: string } | null>(null);
    const key = `${network}:${address}`;
    const selectedResource = picked && picked.forKey === key ? picked.resource : xrdAddress;
    const isXrd = selectedResource === xrdAddress;
    const { symbol: tokenSymbol } = useTokenLabel(selectedResource, network);

    // Single API fetch returns XRD + `byResource` for all tokens in the window (0 extra Vercel/Gateway calls on token switch).
    const { data: flow, isLoading, isError } = useFundsFlow(address, network);
    const activeFlow: AccountFunds | undefined = flow
        ? (flow.byResource?.[selectedResource]
            ? {
                ...flow.byResource[selectedResource],
                resource: selectedResource,
                availableResources: flow.availableResources,
                byResource: flow.byResource,
                more: flow.more,
            }
            : flow)
        : undefined;
    const { data: hints, isLoading: hintsLoading } = useDestinationHints(
        address,
        network,
        isAccount && isXrd && !!activeFlow && activeFlow.sent > 0,
    );
    const { data: link } = useOlympiaLink(isAccount && isXrd ? address : '', network);
    const { data: olympia, isLoading: olympiaLoading } = useOlympiaFunds(isAccount && isXrd && link ? address : null);

    const availableResources = flow?.availableResources?.length ? flow.availableResources : [xrdAddress];
    const tokenSelector = (
        <FundsFlowTokenSelect
            resources={availableResources}
            selected={selectedResource}
            network={network}
            onChange={(res) => setPicked({ forKey: key, resource: res })}
            placeholder={text?.token_placeholder ?? ''}
            closeLabel={text?.filter_close ?? ''}
            emptyLabel={text?.token_empty ?? ''}
        />
    );

    const pills = isAccount && isXrd && link ? <NetworkScopePills o={o} value={scope} onChange={setScope} /> : null;
    const wrap = (body: React.ReactNode) => <div className="space-y-4">{pills}{body}</div>;

    const showOlympia = isAccount && isXrd && !!link && scope !== 'babylon';
    const showBabylon = !showOlympia || scope !== 'olympia';
    if ((showBabylon && isLoading) || (showOlympia && olympiaLoading)) return wrap(<FundsFlowLoading text={text} />);

    if (isAccount && isXrd && scope === 'olympia' && link) {
        if (!olympia) return wrap(<p className="text-xs font-semibold text-[var(--color-danger)]">{o.error ?? text?.error ?? ''}</p>);
        return wrap(
            <FundsFlowView
                flow={olympia}
                exportFor={olympia.olympiaAddress}
                network={network}
                locale={locale}
                text={text}
                tt={tt}
                copiedAddress={copiedAddress}
                onCopy={onCopy}
                tokenSymbol="XRD"
                tokenSelector={tokenSelector}
                extraNote={(
                    <p className="flex items-start gap-2 text-[11px] text-[var(--color-text-muted)]">
                        <OlympiaBadge o={o} />
                        <span>{fill(o.funds_desc, { address: `${olympia.olympiaAddress.slice(0, 14)}…`, n: 5000 })}</span>
                    </p>
                )}
            />
        );
    }

    if (isError || !activeFlow) return wrap(<p className="text-xs font-semibold text-[var(--color-danger)]">{text?.error ?? 'Could not read the transactions.'}</p>);

    const merged = isAccount && isXrd && scope === 'all' && olympia && olympia.txs > 0
        ? { ...mergeFunds(activeFlow, olympia), resource: activeFlow.resource, availableResources: activeFlow.availableResources, byResource: activeFlow.byResource, more: activeFlow.more || olympia.more }
        : activeFlow;
    return wrap(
        <FundsFlowView
            flow={merged}
            hints={isXrd ? hints : undefined}
            hintsLoading={isXrd ? hintsLoading : false}
            exportFor={address}
            network={network}
            locale={locale}
            text={text}
            tt={tt}
            copiedAddress={copiedAddress}
            onCopy={onCopy}
            tokenSymbol={tokenSymbol}
            tokenSelector={tokenSelector}
            extraNote={merged !== activeFlow && (
                <p className="flex items-start gap-2 text-[11px] text-[var(--color-text-muted)]">
                    <OlympiaBadge o={o} />
                    <span>{o.funds_merged_note}</span>
                </p>
            )}
        />
    );
}
