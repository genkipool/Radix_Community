'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

const POPUP_WIDTH = 256;
const POPUP_GAP = 8;
const VIEWPORT_MARGIN = 8;

interface PopupPlacement {
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
    direction: 'down' | 'up';
}

function computePlacement(trigger: HTMLElement): PopupPlacement {
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(POPUP_WIDTH, vw - VIEWPORT_MARGIN * 2);

    // Open horizontally toward whichever side has more viewport space, clamped inside the viewport.
    const spaceRight = vw - rect.left;
    const spaceLeft = rect.right;
    const preferredLeft = spaceRight >= spaceLeft ? rect.left : rect.right - width;
    const left = Math.max(VIEWPORT_MARGIN, Math.min(preferredLeft, vw - width - VIEWPORT_MARGIN));

    // Open vertically toward whichever side has more viewport space (prefer down if >= 260px).
    const spaceBelow = vh - rect.bottom - POPUP_GAP - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - POPUP_GAP - VIEWPORT_MARGIN;
    const openDown = spaceBelow >= 260 || spaceBelow >= spaceAbove;

    if (openDown) {
        return {
            left,
            top: rect.bottom + POPUP_GAP,
            maxHeight: Math.max(160, Math.min(340, spaceBelow)),
            direction: 'down',
        };
    }
    return {
        left,
        bottom: vh - rect.top + POPUP_GAP,
        maxHeight: Math.max(160, Math.min(340, spaceAbove)),
        direction: 'up',
    };
}

/**
 * Searchable token selector for the Funds Flow toolbar.
 * Renders its `SelectPopup` in a `document.body` portal with `position: fixed`
 * so ancestor `overflow-hidden` cards never clip it on any side.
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
    const [placement, setPlacement] = useState<PopupPlacement | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const popupRef = useRef<HTMLDivElement>(null);
    const { symbol, iconUrl, isXrd } = useTokenLabel(selected, network);

    useEffect(() => {
        if (!isOpen) return;
        const updatePlacement = () => {
            if (containerRef.current) setPlacement(computePlacement(containerRef.current));
        };
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (containerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
            setIsOpen(false);
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('scroll', updatePlacement, true);
        window.addEventListener('resize', updatePlacement);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('scroll', updatePlacement, true);
            window.removeEventListener('resize', updatePlacement);
        };
    }, [isOpen]);

    const handleToggle = () => {
        if (!isOpen && containerRef.current) {
            setPlacement(computePlacement(containerRef.current));
        }
        setIsOpen((open) => !open);
        setQuery('');
    };

    const list = resources.includes(selected) ? resources : [selected, ...resources];

    return (
        <div className="relative w-full sm:w-[190px] shrink-0" ref={containerRef}>
            <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                title={placeholder}
                onClick={handleToggle}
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

            {typeof document !== 'undefined' && createPortal(
                <AnimatePresence>
                    {isOpen && placement && (
                        <SelectPopup
                            ref={popupRef}
                            title={placeholder}
                            onClose={() => setIsOpen(false)}
                            closeLabel={closeLabel}
                            search={list.length > 5 ? { value: query, onChange: setQuery, placeholder } : undefined}
                            direction={placement.direction}
                            listClassName="max-h-60"
                            className="fixed w-64 max-w-[calc(100vw-1rem)] z-[9999]"
                            style={{
                                left: placement.left,
                                top: placement.top,
                                bottom: placement.bottom,
                                maxHeight: placement.maxHeight,
                            }}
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
                </AnimatePresence>,
                document.body,
            )}
        </div>
    );
}
