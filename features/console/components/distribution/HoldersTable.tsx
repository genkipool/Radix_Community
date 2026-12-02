'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown } from 'lucide-react';
import { CopyButton } from '@/components/ui/CopyButton';
import { useLanguage } from '@/context/LanguageContext';
import { getKnownAccountLabel } from '@/features/dashboard/explorador/constants/wellKnownAddresses';
import { dashboardRoutes } from '@/features/dashboard/lib/routes';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { truncateAddress } from '@/utils/formatters';
import {
  cycleHolderSort,
  sortHolders,
  type HolderConnectionMember,
  type HolderSortKey,
  type HolderSortState,
} from '../../lib/holder-connections';
import type { Holder } from '../../lib/resource-holders';
import type { ConsoleDictionary } from '../../types/i18n.types';
import {
  BundleBadge,
  formatBundlePct,
  formatBundleTitle,
  getBundlePalette,
  HolderBundleExpandedRow,
  KnownAccountBadge,
} from './HolderBundleExpandedRow';

export { getBundlePalette };

const DEFAULT_ROWS = 100;

interface HoldersTableProps {
  t: ConsoleDictionary;
  holders: Holder[];
  /**
   * What the share column divides by: the total held by every holder, so
   * hiding or excluding some never inflates the others' share.
   */
  shareBase: number;
  /** What each address receives in a distribution, as an extra column. */
  received?: Record<string, string>;
  receivedSymbol?: string;
  rows?: number;
  /** Original 1-based holder rank per address so filtered views keep global positions. */
  ranks?: Record<string, number>;
  /** Detected connected-account clusters keyed by holder address. */
  connections?: Record<string, HolderConnectionMember>;
  showConnectionsColumn?: boolean;
}

/**
 * The holders of a token, styled to match the explorer's minimalist tables
 * (RewardsYearsTable): surface header band, crisp py-3 px-4 rows, hairline
 * dividers and primary hover tint. Connected rows unfold to list all bundle members.
 */
export function HoldersTable({
  t,
  holders,
  shareBase,
  received,
  receivedSymbol,
  rows = DEFAULT_ROWS,
  ranks,
  connections,
  showConnectionsColumn = false,
}: HoldersTableProps) {
  const labels = t.holders;
  const { language } = useLanguage();
  const { activeNetwork } = useRadixWallet();
  const [expandedAddress, setExpandedAddress] = useState<string | null>(null);
  const [sort, setSort] = useState<HolderSortState>(null);
  const [visibleRows, setVisibleRows] = useState(rows);
  const th = 'py-3 px-4 font-semibold whitespace-nowrap';
  const colCount = 4 + (showConnectionsColumn ? 2 : 0) + (received ? 1 : 0);

  const colWidths = showConnectionsColumn
    ? received
      ? { rank: 'w-[5%]', holder: 'w-[24%]', conn: 'w-[29%]', amount: 'w-[14%]', share: 'w-[9%]', rec: 'w-[15%]', chev: 'w-[4%]' }
      : { rank: 'w-[5%]', holder: 'w-[26%]', conn: 'w-[37%]', amount: 'w-[17%]', share: 'w-[11%]', rec: '', chev: 'w-[4%]' }
    : received
      ? { rank: 'w-[7%]', holder: 'w-[43%]', conn: '', amount: 'w-[20%]', share: 'w-[12%]', rec: 'w-[18%]', chev: '' }
      : { rank: 'w-[7%]', holder: 'w-[55%]', conn: '', amount: 'w-[24%]', share: 'w-[14%]', rec: '', chev: '' };

  const defaultRankMap = new Map(holders.map((h, idx) => [h.address, idx + 1]));
  const sortedHolders = sortHolders(holders, sort, connections, shareBase);

  const renderSortableHeader = (
    key: HolderSortKey,
    label: string,
    align: 'left' | 'right' = 'left',
    extraClass = '',
  ) => {
    const active = sort?.key === key;
    const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={`${th} ${align === 'right' ? 'text-right' : ''} ${extraClass}`}
      >
        <button
          type="button"
          onClick={() => setSort((cur) => cycleHolderSort(cur, key))}
          className={`inline-flex items-center gap-1 uppercase tracking-wider cursor-pointer transition-colors hover:text-[var(--color-primary)] ${
            align === 'right' ? 'justify-end' : ''
          } ${active ? 'text-[var(--color-primary)]' : ''}`}
        >
          {label}
          <Icon className={`size-3 shrink-0 ${active ? '' : 'opacity-40'}`} aria-hidden="true" />
        </button>
      </th>
    );
  };

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto custom-scrollbar">
        <table className={`w-full table-fixed text-left border-collapse ${showConnectionsColumn ? 'min-w-[780px]' : 'min-w-[540px]'}`}>
          <thead>
            <tr className="border-b border-[var(--color-card-border)] text-[10px] uppercase tracking-wider text-[var(--color-text-muted)] bg-[var(--color-surface)]">
              <th className={`${th} ${colWidths.rank}`}>#</th>
              <th className={`${th} ${colWidths.holder}`}>{labels.colHolder}</th>
              {showConnectionsColumn && renderSortableHeader('connections', labels.colConnections, 'left', colWidths.conn)}
              {renderSortableHeader('amount', labels.colAmount, 'right', colWidths.amount)}
              {renderSortableHeader('share', labels.colShare, 'right', `hidden sm:table-cell ${colWidths.share}`)}
              {received && (
                <th className={`${th} ${colWidths.rec} text-right`}>
                  {labels.colReceives}
                  {receivedSymbol ? ` ${receivedSymbol}` : ''}
                </th>
              )}
              {showConnectionsColumn && <th className={`${colWidths.chev} py-3 pr-3`} aria-hidden="true" />}
            </tr>
          </thead>
          <tbody>
            {sortedHolders.length === 0 && (
              <tr>
                <td colSpan={colCount} className="py-8 px-4 text-center text-xs text-[var(--color-text-muted)]">
                  {labels.noMatchingHolders}
                </td>
              </tr>
            )}
            {sortedHolders.slice(0, visibleRows).map((h, i) => {
              const known = getKnownAccountLabel(h.address, activeNetwork);
              const conn = showConnectionsColumn ? connections?.[h.address] : undefined;
              const palette = conn ? getBundlePalette(conn.bundleId) : null;
              const bundleTitle = conn ? formatBundleTitle(conn, labels) : undefined;
              const isOpen = !!conn && expandedAddress === h.address;
              const displayRank = ranks?.[h.address] ?? defaultRankMap.get(h.address) ?? i + 1;

              return (
                <React.Fragment key={h.address}>
                  <tr
                    onClick={conn ? () => setExpandedAddress(isOpen ? null : h.address) : undefined}
                    className={`border-b border-[var(--color-card-border)] last:border-b-0 hover:bg-[var(--color-surface-hover)] transition-colors ${conn ? 'cursor-pointer' : ''} ${isOpen && palette ? `border-l-2 ${palette.rowBorder} bg-[var(--color-surface-hover)]` : ''}`}
                  >
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-[var(--color-text-muted)] whitespace-nowrap">
                      {displayRank}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap overflow-hidden">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs min-w-0 max-w-full" title={h.address}>
                        {known && <KnownAccountBadge known={known} />}
                        <Link
                          href={dashboardRoutes.entity(language, h.address, { network: activeNetwork })}
                          onClick={e => e.stopPropagation()}
                          className="text-[var(--color-primary)] hover:underline font-semibold"
                        >
                          {truncateAddress(h.address, 12, 6)}
                        </Link>
                        <span onClick={e => e.stopPropagation()}>
                          <CopyButton value={h.address} size="xs" variant="ghost" title={t.common.copy} />
                        </span>
                      </span>
                    </td>
                    {showConnectionsColumn && (
                      <td className="py-3 px-4 whitespace-nowrap">
                        {conn && palette ? (
                          <span className="inline-flex items-center gap-2">
                            <BundleBadge
                              bundleId={conn.bundleId}
                              title={bundleTitle}
                              palette={palette}
                              labelTemplate={labels.bundleBadge}
                              shrinkZero
                            />
                            <span className="font-mono text-xs font-bold tabular-nums text-[var(--color-text-main)]">
                              {labels.bundleTotal.replace('{share}', formatBundlePct(conn.totalShare))}
                            </span>
                            <span className="text-[11px] text-[var(--color-text-muted)] hidden md:inline">
                              ({labels.bundleAccounts.replace('{count}', String(conn.memberCount))})
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--color-text-muted)]">—</span>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums text-[var(--color-accent)] whitespace-nowrap">
                      {Number(h.amount).toLocaleString(undefined, { maximumFractionDigits: 6 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums hidden sm:table-cell text-[var(--color-text-muted)] whitespace-nowrap">
                      {shareBase > 0 ? formatBundlePct(Number(h.amount) / shareBase) : ''}
                    </td>
                    {received && (
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-bold text-[var(--color-primary)] whitespace-nowrap">
                        {received[h.address] ?? '0'}
                      </td>
                    )}
                    {showConnectionsColumn && (
                      <td className="py-3 pr-3 text-right whitespace-nowrap">
                        {conn && (
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={h.address}
                            onClick={e => { e.stopPropagation(); setExpandedAddress(isOpen ? null : h.address); }}
                            className="p-1 text-[var(--color-text-muted)] hover:text-[var(--color-primary)] transition-colors"
                          >
                            <ChevronDown className={`size-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                  {isOpen && conn && palette && (
                    <HolderBundleExpandedRow
                      address={h.address}
                      conn={conn}
                      palette={palette}
                      bundleTitle={bundleTitle}
                      colCount={colCount}
                      labels={labels}
                      copyLabel={t.common.copy}
                      language={language}
                      activeNetwork={activeNetwork}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {sortedHolders.length > visibleRows && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-[var(--color-text-muted)]">
            {labels.showing.replace('{shown}', String(visibleRows)).replace('{total}', String(sortedHolders.length))}
          </p>
          <button
            type="button"
            onClick={() => setVisibleRows((v) => v + rows)}
            className="text-xs font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
          >
            {labels.showMore}
          </button>
        </div>
      )}
    </div>
  );
}
