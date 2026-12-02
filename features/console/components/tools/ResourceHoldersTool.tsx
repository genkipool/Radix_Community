'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Link2 } from 'lucide-react';

import { SearchBar } from '@/components/ui/SearchBar';
import { getKnownAccountLabel } from '@/features/dashboard/explorador/constants/wellKnownAddresses';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { gatewayPost } from '@/services/gateway/bases';
import { truncateAddress } from '@/utils/formatters';
import { useHolderConnections } from '../../hooks/useHolderConnections';
import { useResourceHolders } from '../../hooks/useResourceHolders';
import { useResourceLabels } from '../../hooks/useResourceLabels';
import { isNonFungibleResource } from '../../lib/bulk-send';
import { downloadTextFile } from '../../lib/file-utils';
import { filterHolders, findFocusedHolderAccount } from '../../lib/holder-connections';
import { holderStats, holdersToCsv } from '../../lib/resource-holders';
import type { ConsoleToolProps } from '../ConsoleToolView';
import { HoldersTable } from '../distribution/HoldersTable';
import { MessageLine } from '../shared/MessageLine';
import { ToolSection } from '../shared/ToolSection';
import { AddressField } from '../shared/fields';

const pct = (share: number) => `${(share * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} %`;

/**
 * Who holds a token or NFT collection: every holder (page by page from the Gateway),
 * how concentrated it is, automatic connected-account bundle detection, and CSV export.
 * Selecting or pasting a resource loads its holders automatically without an extra click.
 */
export default function ResourceHoldersTool({ t }: ConsoleToolProps) {
  const labels = t.holders;
  const { activeNetwork } = useRadixWallet();
  const [resource, setResource] = useState('');
  const { holders, total, truncated, progress, error, load } = useResourceHolders();
  const names = useResourceLabels([resource]);

  const trimmed = resource.trim();
  const stats = holderStats(holders ?? []);
  const scopeKey = `${activeNetwork}:${trimmed}`;
  const [prevScope, setPrevScope] = useState(scopeKey);
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  if (scopeKey !== prevScope) {
    setPrevScope(scopeKey);
    setConnectedOnly(false);
    setSearchQuery('');
  }

  const ranks: Record<string, number> = {};
  if (holders) {
    holders.forEach((h, i) => {
      ranks[h.address] = i + 1;
    });
  }

  const focusedAccount = findFocusedHolderAccount(holders, ranks, searchQuery);

  const {
    report: connectionsReport,
    progress: connectionsProgress,
    isLoading: connectionsLoading,
    checkingAddress,
  } = useHolderConnections(trimmed, holders, Number(stats.total), activeNetwork, focusedAccount);

  const { data: detectedNft } = useQuery({
    queryKey: ['console', 'resource-kind', activeNetwork, trimmed],
    enabled: trimmed.startsWith('resource_') && trimmed.length >= 20,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const res = await gatewayPost<{ items?: Array<{ details?: { type?: string } }> }>(
        activeNetwork,
        '/state/entity/details',
        { addresses: [trimmed] },
      );
      return res.items?.[0]?.details?.type === 'NonFungibleResource';
    },
  });
  const isNft = detectedNft ?? isNonFungibleResource(trimmed);

  const lastLoadedRef = useRef('');

  // Auto-fetch as soon as a valid resource address is selected or pasted.
  useEffect(() => {
    const key = `${activeNetwork}:${trimmed}`;
    if (trimmed.startsWith('resource_') && trimmed.length >= 20 && lastLoadedRef.current !== key) {
      lastLoadedRef.current = key;
      void load(trimmed);
    }
  }, [activeNetwork, trimmed, load]);

  const connectedCount = connectionsReport ? Object.keys(connectionsReport.byAddress).length : 0;
  const visibleHolders = holders
    ? filterHolders(holders, {
        query: searchQuery,
        connectedOnly,
        connections: connectionsReport?.byAddress,
        ranks,
        getKnownName: (addr) => getKnownAccountLabel(addr, activeNetwork)?.name,
        formatBundleLabel: (id) => labels.bundleBadge.replace('{id}', String(id)),
      })
    : undefined;

  const resourceLabel = names[trimmed] ?? truncateAddress(trimmed, 10, 6);

  return (
    <div className="space-y-5">
      <ToolSection title={isNft ? labels.nftTitle : labels.resourceTitle} hint={labels.resourceHint}>
        <AddressField
          categories={['resource']}
          value={resource}
          onChange={setResource}
          placeholder={t.buildManifest.fieldPlaceholders.resource}
        />
        <MessageLine tone={error ? 'error' : 'muted'}>
          {error
            ? labels.error.replace('{message}', error)
            : progress
              ? labels.loading
                  .replace('{loaded}', String(progress.loaded))
                  .replace('{total}', progress.total === null ? '…' : String(progress.total))
              : undefined}
        </MessageLine>
      </ToolSection>

      {holders && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xs uppercase font-black tracking-widest" style={{ color: 'var(--color-text-main)' }}>
              {labels.summaryTitle.replace('{resource}', resourceLabel)}
            </h2>
            <button
              type="button"
              onClick={() => downloadTextFile(`holders-${trimmed.slice(-8)}.csv`, holdersToCsv(holders))}
              disabled={holders.length === 0}
              className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer hover:opacity-70 disabled:opacity-40"
              style={{ color: 'var(--color-primary)' }}
            >
              <Download className="size-3.5" />
              {labels.exportCsv}
            </button>
          </div>

          {truncated && (
            <p className="text-xs" style={{ color: 'var(--color-warning)' }}>
              {labels.truncated.replace('{loaded}', String(holders.length)).replace('{total}', String(total ?? '?'))}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [labels.statHolders, `${stats.count}${total !== null ? ` / ${total}` : ''}`],
              [labels.statTotal, Number(stats.total).toLocaleString(undefined, { maximumFractionDigits: 4 })],
              [labels.statTop1, pct(stats.top1Share)],
              [labels.statTop10, pct(stats.top10Share)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border p-3" style={{ borderColor: 'var(--color-card-border)', background: 'var(--color-surface)' }}>
                <span className="block text-[10px] uppercase tracking-wider font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                  {label}
                </span>
                <span className="block text-base font-bold font-mono tabular-nums mt-0.5" style={{ color: 'var(--color-text-main)' }}>
                  {value}
                </span>
              </div>
            ))}
          </div>

          {connectionsLoading && connectionsProgress && (
            <p className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
              <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
              {labels.detectingConnectionsProgress
                .replaceAll('{checked}', String(connectionsProgress.checked))
                .replaceAll('{total}', String(connectionsProgress.total))}
            </p>
          )}

          {!connectionsLoading && checkingAddress && (
            <p className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
              <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
              {labels.checkingAddressConnections.replace('{address}', truncateAddress(checkingAddress, 12, 6))}
            </p>
          )}

          {!connectionsLoading && connectionsReport && connectionsReport.analyzedCount >= 2 && (
            <p className="text-xs text-[var(--color-text-muted)]">
              {connectionsReport.bundles.length > 0
                ? labels.connectionsHint
                    .replace('{bundles}', String(connectionsReport.bundles.length))
                    .replace('{analyzed}', String(connectionsReport.analyzedCount))
                : labels.noConnectionsFound.replace('{analyzed}', String(connectionsReport.analyzedCount))}
            </p>
          )}

          {holders.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <SearchBar
                variant="sidebar"
                id="holders-search"
                className="flex-1 min-w-[220px]"
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder={labels.searchPlaceholder}
              />
              {!connectionsLoading && connectionsReport && connectionsReport.bundles.length > 0 && (
                <button
                  type="button"
                  aria-pressed={connectedOnly}
                  onClick={() => setConnectedOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                    connectedOnly
                      ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-card-border)] hover:text-[var(--color-text-main)] hover:border-[var(--color-primary)]/50'
                  }`}
                >
                  <Link2 className="size-3.5" />
                  {labels.filterConnectedOnly.replace('{count}', String(connectedCount))}
                </button>
              )}
            </div>
          )}

          <HoldersTable
            key={scopeKey}
            t={t}
            holders={visibleHolders ?? []}
            ranks={ranks}
            shareBase={Number(stats.total)}
            connections={connectionsReport?.byAddress}
            showConnectionsColumn
          />
        </section>
      )}
    </div>
  );
}
