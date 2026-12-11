'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Coins } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { SafeImage } from '@/components/ui/SafeImage';
import { SelectPopup, SelectPopupEmpty, SelectPopupRow } from '@/components/ui/SelectPopup';
import { useEntityData } from '@/features/dashboard/hooks/useEntityData';
import type { Network } from '@/features/dashboard/types';
import { getXrdAddress } from '../constants';

const shortAddr = (addr: string) => (addr.length > 20 ? `${addr.slice(0, 12)}…${addr.slice(-6)}` : addr);

/** Resolves a fungible resource's display symbol/name and icon using the shared entity cache. */
export function useTokenLabel(resource: string, network: Network) {
    const isXrd = resource === getXrdAddress(network);
    const meta = useEntityData(resource, network);
    const symbol = isXrd ? 'XRD' : (meta?.symbol || meta?.name || shortAddr(resource));
    const name = isXrd ? 'Radix' : (meta?.name && meta.name !== symbol ? meta.name : shortAddr(resource));
    return { symbol, name, iconUrl: meta?.iconUrl ?? null, isXrd };
}

function TokenOptionRow({ resource, selected, query, network, onPick }: {
    resource: string;
    selected: boolean;
    query: string;
    network: Network;
    onPick: (resource: string) => void;
}) {
    const { symbol, name, iconUrl } = useTokenLabel(resource, network);
    const needle = query.trim().toLowerCase();
    if (
        needle &&
        !symbol.toLowerCase().includes(needle) &&
        !name.toLowerCase().includes(needle) &&
        !resource.toLowerCase().includes(needle)
    ) {
        return null;
    }
    return (
        <SelectPopupRow
            selected={selected}
            onClick={() => onPick(resource)}
            label={symbol}
            sublabel={name}
            title={resource}
            icon={iconUrl ? (
                <SafeImage
                    src={iconUrl}
                    alt={symbol}
                    fallbackName={symbol}
                    className="size-5 rounded-full object-cover shrink-0 border border-[var(--color-card-border)]"
                    zoomable={false}
                />
            ) : (
                <Coins className="size-4 text-[var(--color-text-muted)] shrink-0" />
            )}
        />
    );
}

interface FundsFlowTokenSelectProps {
    resources: readonly string[];
    selected: string;
    network: Network;
    onChange: (resource: string) => void;
    placeholder: string;
    closeLabel: string;
    emptyLabel: string;
}

/**
 * Searchable token selector for the Funds Flow toolbar.
 * Reuses `SelectPopup` and matches `DashboardFilterSelect` visually.
 */
export function FundsFlowTokenSelect({
    resources,
    selected,
    network,
    onChange,
    placeholder,
    closeLabel,
    emptyLabel,
}: FundsFlowTokenSelectProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);
    const { symbol, iconUrl, isXrd } = useTokenLabel(selected, network);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const list = resources.includes(selected) ? resources : [selected, ...resources];

    return (
        <div className="relative w-full sm:w-[190px] shrink-0" ref={containerRef}>
            <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                title={placeholder}
                onClick={() => { setIsOpen((open) => !open); setQuery(''); }}
                className={`flex items-center gap-2 h-9 w-full px-3 rounded-full border bg-[var(--color-bg)] shadow-sm transition-colors ${
                    isOpen || !isXrd ? 'border-[var(--color-primary)]/50' : 'border-[var(--color-card-border)]'
                }`}
            >
                {iconUrl ? (
                    <SafeImage
                        src={iconUrl}
                        alt={symbol}
                        fallbackName={symbol}
                        className="size-4 rounded-full object-cover shrink-0"
                        zoomable={false}
                    />
                ) : (
                    <Coins className={`size-4 shrink-0 ${!isXrd ? 'text-[var(--color-primary)]' : 'text-[var(--color-text-muted)]'}`} aria-hidden="true" />
                )}
                <span className={`flex-1 truncate text-center text-[13px] font-bold ${!isXrd ? 'text-[var(--color-primary)]' : 'text-[var(--color-text-main)]'}`}>
                    {symbol}
                </span>
                <ChevronDown className={`size-4 shrink-0 text-[var(--color-text-muted)] transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>

            <AnimatePresence>
                {isOpen && (
                    <SelectPopup
                        title={placeholder}
                        onClose={() => setIsOpen(false)}
                        closeLabel={closeLabel}
                        search={list.length > 5 ? { value: query, onChange: setQuery, placeholder } : undefined}
                        listClassName="max-h-60"
                        className="absolute right-0 top-full mt-2 w-64 z-50"
                    >
                        {list.length === 0 ? (
                            <SelectPopupEmpty>{emptyLabel}</SelectPopupEmpty>
                        ) : (
                            list.map((res) => (
                                <TokenOptionRow
                                    key={res}
                                    resource={res}
                                    selected={res === selected}
                                    query={query}
                                    network={network}
                                    onPick={(picked) => {
                                        onChange(picked);
                                        setIsOpen(false);
                                    }}
                                />
                            ))
                        )}
                    </SelectPopup>
                )}
            </AnimatePresence>
        </div>
    );
}
