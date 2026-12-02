'use client';

import Link from 'next/link';
import { ArrowLeftRight, GitBranch, Link2 } from 'lucide-react';
import { CopyButton } from '@/components/ui/CopyButton';
import { SafeImage } from '@/components/ui/SafeImage';
import {
  getKnownAccountLabel,
  type KnownAccountLabel,
} from '@/features/dashboard/explorador/constants/wellKnownAddresses';
import { dashboardRoutes } from '@/features/dashboard/lib/routes';
import type { Network } from '@/features/dashboard/types';
import { truncateAddress } from '@/utils/formatters';
import type { ConnectionKind, HolderConnectionMember } from '../../lib/holder-connections';
import type { ConsoleDictionary } from '../../types/i18n.types';

export const formatBundlePct = (share: number) =>
  `${(share * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} %`;

const BUNDLE_PALETTE = [
  { badge: 'bg-amber-500/15 text-amber-500 border-amber-500/35', rowBorder: 'border-l-amber-500', bar: 'bg-amber-500' },
  { badge: 'bg-sky-500/15 text-sky-500 border-sky-500/35', rowBorder: 'border-l-sky-500', bar: 'bg-sky-500' },
  { badge: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35', rowBorder: 'border-l-emerald-500', bar: 'bg-emerald-500' },
  { badge: 'bg-violet-500/15 text-violet-500 border-violet-500/35', rowBorder: 'border-l-violet-500', bar: 'bg-violet-500' },
  { badge: 'bg-rose-500/15 text-rose-500 border-rose-500/35', rowBorder: 'border-l-rose-500', bar: 'bg-rose-500' },
  { badge: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/35', rowBorder: 'border-l-cyan-500', bar: 'bg-cyan-500' },
] as const;

export type BundlePalette = (typeof BUNDLE_PALETTE)[number];

export function getBundlePalette(bundleId: number): BundlePalette {
  return BUNDLE_PALETTE[(bundleId - 1) % BUNDLE_PALETTE.length];
}

export function formatBundleTitle(
  conn: HolderConnectionMember,
  labels: ConsoleDictionary['holders'],
): string {
  return labels.bundleBadgeTitle
    .replace('{id}', String(conn.bundleId))
    .replace('{count}', String(conn.memberCount))
    .replace('{share}', formatBundlePct(conn.totalShare))
    .replace('{amount}', Number(conn.totalAmount).toLocaleString(undefined, { maximumFractionDigits: 4 }));
}

function peerKindLabel(
  kind: ConnectionKind,
  txCount: number,
  labels: ConsoleDictionary['holders'],
): string {
  const tpl = kind === 'both'
    ? labels.linkKindBoth
    : kind === 'xrd'
      ? labels.linkKindXrd
      : labels.linkKindToken;
  return tpl.replace('{txs}', String(txCount));
}

export function KnownAccountBadge({ known }: { known: KnownAccountLabel }) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 h-[20px] rounded-full font-sans text-[10px] font-bold uppercase tracking-wider leading-none bg-[var(--color-primary)]/15 text-[var(--color-primary)] border border-[var(--color-primary)]/30 shrink-0">
      {known.iconUrl && (
        <SafeImage
          src={known.iconUrl}
          alt={known.name}
          fallbackName={known.name}
          className="size-3.5 rounded-full object-contain bg-white/90 p-0.5 shrink-0"
          zoomable={false}
        />
      )}
      <span className="leading-none pt-[1px]">{known.name}</span>
    </span>
  );
}

export function BundleBadge({
  bundleId,
  title,
  palette,
  labelTemplate,
  shrinkZero = false,
}: {
  bundleId: number;
  title?: string;
  palette: BundlePalette;
  labelTemplate: string;
  shrinkZero?: boolean;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center px-2 h-[20px] rounded-full font-sans text-[10px] font-bold uppercase tracking-wider leading-none border ${shrinkZero ? 'shrink-0 ' : ''}${palette.badge}`}
    >
      <span className="leading-none pt-[1px]">{labelTemplate.replace('{id}', String(bundleId))}</span>
    </span>
  );
}

interface HolderBundleExpandedRowProps {
  address: string;
  conn: HolderConnectionMember;
  palette: BundlePalette;
  bundleTitle?: string;
  colCount: number;
  labels: ConsoleDictionary['holders'];
  copyLabel: string;
  language: string;
  activeNetwork: Network;
}

/**
 * Flush expanded row displaying a connected bundle's summary strip and
 * the aligned list of peer holder accounts linked to the row's address.
 */
export function HolderBundleExpandedRow({
  address,
  conn,
  palette,
  bundleTitle,
  colCount,
  labels,
  copyLabel,
  language,
  activeNetwork,
}: HolderBundleExpandedRowProps) {
  return (
    <tr className="bg-[var(--color-bg)]/40 border-b border-[var(--color-card-border)]">
      <td colSpan={colCount} className="p-0">
        <div className={`border-l-2 ${palette.rowBorder}`}>
          <div className="flex flex-wrap items-center justify-between gap-3 pl-6 pr-4 py-2 bg-[var(--color-surface)]/50 border-b border-[var(--color-card-border)]/50">
            <div className="flex items-center gap-2.5">
              <BundleBadge
                bundleId={conn.bundleId}
                title={bundleTitle}
                palette={palette}
                labelTemplate={labels.bundleBadge}
              />
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-muted)]">
                <Link2 className="size-3.5" />
                {labels.bundleAccounts.replace('{count}', String(conn.memberCount))}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-bold tabular-nums text-[var(--color-accent)]">
                {Number(conn.totalAmount).toLocaleString(undefined, { maximumFractionDigits: 4 })}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--color-text-main)]">
                {labels.bundleTotal.replace('{share}', formatBundlePct(conn.totalShare))}
              </span>
              <div className="hidden sm:block w-16 h-1.5 rounded-full bg-[var(--color-card-border)] overflow-hidden">
                <div
                  className={`h-full rounded-full ${palette.bar}`}
                  style={{ width: `${Math.min(100, conn.totalShare * 100)}%` }}
                />
              </div>
            </div>
          </div>
          <ul className="divide-y divide-[var(--color-card-border)]/50">
            {conn.members
              .filter(m => m.address !== address)
              .map(m => {
                const mKnown = getKnownAccountLabel(m.address, activeNetwork);
                const memberBundlePct = conn.totalShare > 0
                  ? Math.min(100, (m.share / conn.totalShare) * 100)
                  : 0;
                return (
                  <li
                    key={m.address}
                    className="grid grid-cols-1 md:grid-cols-[minmax(0,30%)_minmax(0,38%)_1fr] items-center gap-x-4 gap-y-2 pl-6 pr-4 py-2.5 text-xs hover:bg-[var(--color-surface-hover)] transition-colors"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="min-w-[2.25rem] font-mono text-[11px] tabular-nums text-[var(--color-text-muted)]">
                        #{m.rank}
                      </span>
                      {mKnown && <KnownAccountBadge known={mKnown} />}
                      <Link
                        href={dashboardRoutes.entity(language, m.address, { network: activeNetwork })}
                        className="font-mono font-semibold text-[var(--color-primary)] hover:underline"
                        title={m.address}
                      >
                        {truncateAddress(m.address, 14, 8)}
                      </Link>
                      <CopyButton value={m.address} size="xs" variant="ghost" title={copyLabel} />
                    </div>
                    <div className="justify-self-start">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                          m.directLink
                            ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border-[var(--color-primary)]/25'
                            : 'bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-card-border)]'
                        }`}
                      >
                        {m.directLink
                          ? <ArrowLeftRight className="size-3 shrink-0" />
                          : <GitBranch className="size-3 shrink-0" />}
                        {m.directLink
                          ? peerKindLabel(m.directLink.kind, m.directLink.txCount, labels)
                          : labels.linkKindIndirect}
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-3 font-mono tabular-nums">
                      <span className="font-bold text-[var(--color-accent)]">
                        {Number(m.amount).toLocaleString(undefined, { maximumFractionDigits: 4 })}
                      </span>
                      <span className="min-w-[4.5rem] text-right text-[var(--color-text-muted)]">
                        {formatBundlePct(m.share)}
                      </span>
                      <div className="hidden sm:block w-14 h-1.5 rounded-full bg-[var(--color-card-border)] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${palette.bar}`}
                          style={{ width: `${memberBundlePct}%` }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
          </ul>
        </div>
      </td>
    </tr>
  );
}
