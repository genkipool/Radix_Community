'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, m } from 'motion/react';
import {
  ChevronDown,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

import { CopyButton } from '@/components/ui/CopyButton';
import { SafeImage } from '@/components/ui/SafeImage';
import { useLanguage } from '@/context/LanguageContext';
import { NftCollectionPanel } from '@/features/dashboard/explorador/components/NftCollectionPanel';
import { ResourceInlinePanel } from '@/features/dashboard/explorador/components/ResourceInlinePanel';
import dashboardExploradorEn from '@/features/dashboard/explorador/locales/en.json';
import dashboardExploradorEs from '@/features/dashboard/explorador/locales/es.json';
import { hasSelectionInside } from '@/features/dashboard/explorador/utils/selectionUtils';
import { entityKeys } from '@/features/dashboard/hooks/useEntityData';
import { apiFetchEntityDetails, apiFetchNonFungibleData } from '@/features/dashboard/services/apiClient';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { gatewayPost } from '@/services/gateway/bases';
import { formatNumber, truncateAddress } from '@/utils/formatters';
import { accountFromQuery } from '../../lib/console-query';
import {
  buildRecoveryBatches,
  parseAttos,
  RECOVERY_MARKETS,
  scanRecoverableAssets,
  sumXrdDecimals,
  verifyAndSplitRecoveryBatches,
  type RecoveryItem,
  type RecoveryMarketId,
  type RecoveryNetwork,
  type RecoveryScanResult,
} from '../../lib/contract-recovery';
import type { ConsoleToolProps } from '../ConsoleToolView';
import { AccountPicker } from '../shared/AccountPicker';
import { BatchRunner } from '../shared/BatchRunner';
import { AddressField } from '../shared/fields';
import { MessageLine } from '../shared/MessageLine';
import { ToolSection } from '../shared/ToolSection';

async function fetchAllNonFungibleData(
  resourceAddress: string,
  ids: string[],
  network: RecoveryNetwork,
): Promise<Record<string, unknown>[]> {
  const results: Record<string, unknown>[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const part = await apiFetchNonFungibleData(resourceAddress, chunk, network);
    results.push(...part);
  }
  return results;
}

interface CollectionGroup {
  resource: string;
  items: RecoveryItem[];
  nftCount: number;
  fungibleCount: number;
  xrdEarnings: string;
  markets: string[];
}

export default function NftRecoveryTool({ t }: ConsoleToolProps) {
  const labels = t.nftRecovery;
  const { language } = useLanguage();
  const { accounts, activeNetwork } = useRadixWallet();
  const queryClient = useQueryClient();

  const [initialQueryAccount] = useState(() => accountFromQuery() ?? '');
  const [walletAccount, setWalletAccount] = useState<string | null>(null);
  const [lookupInput, setLookupInput] = useState<string>(initialQueryAccount);
  const [marketFilter, setMarketFilter] = useState<RecoveryMarketId | 'all'>('all');
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(new Set());
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);

  const explorerTt = (
    language === 'es'
      ? dashboardExploradorEs.dashboard.transactions
      : dashboardExploradorEn.dashboard.transactions
  ) as Parameters<typeof NftCollectionPanel>[0]['tt'];

  const handleCopy = (val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedAddress(val);
    setTimeout(() => {
      setCopiedAddress((prev) => (prev === val ? null : prev));
    }, 1500);
  };

  const expectedPrefix = activeNetwork === 'stokenet' ? 'account_tdx_2_1' : 'account_rdx1';
  const accountRegex = activeNetwork === 'stokenet' ? /^account_tdx_2_1[a-z0-9]+$/ : /^account_rdx1[a-z0-9]+$/;

  const networkAccounts = accounts.filter((a) => a.address.startsWith(expectedPrefix));

  const trimmedLookup = lookupInput.trim();
  const lookupValid = trimmedLookup.length > 0 && accountRegex.test(trimmedLookup);
  const lookupMalformed = trimmedLookup.length > 0 && !lookupValid;

  const targetAccount = lookupValid
    ? trimmedLookup
    : trimmedLookup.length === 0 && walletAccount && accountRegex.test(walletAccount)
      ? walletAccount
      : '';

  const isTargetConnected = networkAccounts.some((a) => a.address === targetAccount);

  const {
    data: scanResult,
    isFetching: scanning,
    error: scanError,
  } = useQuery<RecoveryScanResult>({
    queryKey: ['console', 'nft-recovery', activeNetwork, targetAccount],
    queryFn: () =>
      scanRecoverableAssets(
        (ep, body) => gatewayPost(activeNetwork, ep, body),
        targetAccount,
        { network: activeNetwork },
      ),
    enabled: !!targetAccount,
    staleTime: 30_000,
  });

  const allItems = scanResult?.items ?? [];

  const marketCounts: Partial<Record<RecoveryMarketId, number>> = {};
  for (const it of allItems) {
    marketCounts[it.market] = (marketCounts[it.market] ?? 0) + 1;
  }

  const filteredItems =
    marketFilter === 'all' ? allItems : allItems.filter((it) => it.market === marketFilter);

  const groupMap = new Map<string, CollectionGroup>();
  for (const it of filteredItems) {
    const existing = groupMap.get(it.resource) ?? {
      resource: it.resource,
      items: [],
      nftCount: 0,
      fungibleCount: 0,
      xrdEarnings: '0',
      markets: [],
    };
    existing.items.push(it);
    existing.nftCount += it.ids.length;
    if (it.fungibleAmount) existing.fungibleCount += 1;
    if (!existing.markets.includes(it.marketLabel)) existing.markets.push(it.marketLabel);
    groupMap.set(it.resource, existing);
  }
  const grouped = [...groupMap.values()]
    .map((g) => ({
      ...g,
      xrdEarnings: sumXrdDecimals(g.items.map((it) => it.xrdEarnings)),
    }))
    .sort((a, b) => b.nftCount - a.nftCount);

  const selectedKeys = new Set(
    allItems.filter((it) => !excludedKeys.has(it.key)).map((it) => it.key),
  );

  const toggleKeys = (keysToToggle: string[], checked: boolean) => {
    const groupKeys = new Set<string>();
    const targetSet = new Set(keysToToggle);
    for (const it of allItems) {
      if (targetSet.has(it.key) && it.groupKey) {
        groupKeys.add(it.groupKey);
      }
    }
    setExcludedKeys((prev) => {
      const next = new Set(prev);
      for (const it of allItems) {
        if (targetSet.has(it.key) || (it.groupKey && groupKeys.has(it.groupKey))) {
          if (checked) next.delete(it.key);
          else next.add(it.key);
        }
      }
      return next;
    });
  };

  const selectedItems = filteredItems.filter((it) => !excludedKeys.has(it.key));
  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((i) => !excludedKeys.has(i.key));
  const selectedNftCount = selectedItems.reduce((sum, it) => sum + it.ids.length, 0);
  const selectedEarnings = sumXrdDecimals(selectedItems.map((it) => it.xrdEarnings));
  const hasEarnings = parseAttos(selectedEarnings) > 0n;

  const troveProRedirects = [
    ...new Set(
      selectedItems
        .filter((it) => it.market === 'trove-pro' && it.recipientAccount !== targetAccount)
        .map((it) => it.recipientAccount),
    ),
  ];

  const rawBatches = targetAccount ? buildRecoveryBatches(targetAccount, selectedItems) : [];
  const resetKey = `${activeNetwork}|${targetAccount}|${marketFilter}|${selectedItems.map((i) => i.key).join(',')}`;
  const [debouncedVerifyKey, setDebouncedVerifyKey] = useState(resetKey);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedVerifyKey(resetKey);
    }, 350);
    return () => clearTimeout(timer);
  }, [resetKey]);

  const isSelectionReadyForVerify =
    !!targetAccount && selectedItems.length > 0 && debouncedVerifyKey === resetKey;

  const {
    data: verifiedData,
    isFetching: verifying,
    error: verifyError,
  } = useQuery({
    queryKey: ['console', 'nft-recovery-verify', debouncedVerifyKey],
    queryFn: () =>
      verifyAndSplitRecoveryBatches(
        (ep, body) => gatewayPost(activeNetwork, ep, body),
        targetAccount,
        selectedItems,
      ),
    enabled: isSelectionReadyForVerify,
    staleTime: 30_000,
    retry: false,
  });

  const isAutoVerifying =
    !!targetAccount && selectedItems.length > 0 && (debouncedVerifyKey !== resetKey || verifying);
  const activeBatches = verifiedData ? verifiedData.batches : rawBatches;
  const skippedItems = verifiedData ? verifiedData.skipped : [];

  const resetSelection = () => {
    setExcludedKeys(new Set());
    setMarketFilter('all');
  };

  const sendDisabledReason =
    targetAccount && !isTargetConnected ? labels.connectOwnerAccount : undefined;

  const blockedReason = !targetAccount
    ? labels.needAccount
    : selectedItems.length === 0
      ? labels.needSelection
      : verifiedData && verifiedData.batches.length === 0
        ? labels.allItemsFailed
        : undefined;

  const marketErrorEntries = Object.entries(scanResult?.marketErrors ?? {}) as Array<[RecoveryMarketId, string]>;

  return (
    <div className="space-y-5">
      <ToolSection title={labels.accountTitle} hint={labels.accountHint}>
        {networkAccounts.length > 0 && (
          <AccountPicker
            value={trimmedLookup ? null : walletAccount}
            onChange={(next) => {
              setWalletAccount(next);
              setLookupInput('');
              resetSelection();
            }}
          />
        )}

        <AddressField
          label={labels.lookupLabel}
          value={lookupInput}
          onChange={(val) => {
            setLookupInput(val);
            resetSelection();
          }}
          placeholder={`${expectedPrefix}…`}
          categories={['account']}
          error={lookupMalformed ? labels.invalidAccount.replace('{prefix}', `${expectedPrefix}…`) : undefined}
        />

        <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
          <ShieldCheck className="size-4 shrink-0" style={{ color: 'var(--color-success)' }} />
          <span>{labels.zeroFeeNotice}</span>
        </div>
      </ToolSection>

      <ToolSection
        title={
          targetAccount
            ? labels.resultsTitle.replace('{account}', truncateAddress(targetAccount, 10, 6))
            : labels.resultsTitleEmpty
        }
        hint={labels.resultsHint}
        action={
          filteredItems.length > 0 ? (
            <button
              type="button"
              onClick={() => toggleKeys(filteredItems.map((i) => i.key), !allFilteredSelected)}
              className="text-xs font-bold hover:underline cursor-pointer"
              style={{
                color: allFilteredSelected ? 'var(--color-text-muted)' : 'var(--color-primary)',
              }}
            >
              {allFilteredSelected ? labels.deselectAll : labels.selectAll}
            </button>
          ) : undefined
        }
      >
        {allItems.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMarketFilter('all')}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
              style={{
                background: marketFilter === 'all' ? 'rgba(var(--color-primary-rgb), 0.12)' : 'var(--color-surface)',
                borderColor: marketFilter === 'all' ? 'var(--color-primary)' : 'var(--color-card-border)',
                color: marketFilter === 'all' ? 'var(--color-primary)' : 'var(--color-text-muted)',
              }}
            >
              {labels.filterAll} ({allItems.length})
            </button>
            {RECOVERY_MARKETS.map((m) => {
              const count = marketCounts[m.id] ?? 0;
              if (count === 0) return null;
              const active = marketFilter === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMarketFilter(m.id)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer"
                  style={{
                    background: active ? 'rgba(var(--color-primary-rgb), 0.12)' : 'var(--color-surface)',
                    borderColor: active ? 'var(--color-primary)' : 'var(--color-card-border)',
                    color: active ? 'var(--color-primary)' : 'var(--color-text-muted)',
                  }}
                >
                  {m.label} ({count})
                </button>
              );
            })}
          </div>
        )}

        {marketErrorEntries.length > 0 && (
          <MessageLine tone="warning">
            {labels.partialMarketError.replace(
              '{markets}',
              marketErrorEntries.map(([id, msg]) => `${id}: ${msg}`).join(' · '),
            )}
          </MessageLine>
        )}

        {!targetAccount ? (
          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {labels.needAccount}
          </p>
        ) : scanning ? (
          <div className="flex items-center gap-2 text-xs py-4" style={{ color: 'var(--color-text-muted)' }}>
            <Loader2 className="size-4 animate-spin" />
            <span>{labels.scanning}</span>
          </div>
        ) : scanError ? (
          <MessageLine tone="error">
            {labels.scanError.replace('{error}', scanError instanceof Error ? scanError.message : String(scanError))}
          </MessageLine>
        ) : grouped.length === 0 ? (
          <p className="text-xs py-2" style={{ color: 'var(--color-text-muted)' }}>
            {labels.nothingListed}
          </p>
        ) : (
          <div className="space-y-3">
            {grouped.map((group) => (
              <RecoveryCollectionRow
                key={group.resource}
                group={group}
                network={activeNetwork}
                meta={scanResult?.collections[group.resource]}
                selectedKeys={selectedKeys}
                onToggle={toggleKeys}
                labels={labels}
                explorerTt={explorerTt}
                onCopy={handleCopy}
                copiedAddress={copiedAddress}
                copyTitle={t.common.copy}
                language={language}
              />
            ))}
          </div>
        )}

        {selectedItems.length > 0 && (
          <div
            className="rounded-xl border p-3.5 space-y-2 text-xs"
            style={{ background: 'var(--color-surface)', borderColor: 'var(--color-card-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p style={{ color: 'var(--color-text-main)' }}>
                <strong>
                  {labels.summaryLine
                    .replace('{nfts}', String(selectedNftCount))
                    .replace('{txs}', String(activeBatches.length))}
                </strong>
                {hasEarnings && (
                  <span>
                    {' · '}
                    <strong>{formatNumber(parseFloat(selectedEarnings), 4, language)} XRD</strong>{' '}
                    {labels.earningsLabel}
                  </span>
                )}
              </p>
              {isAutoVerifying ? (
                <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  <Loader2 className="size-3 animate-spin" />
                  {labels.verifyingBatches}
                </span>
              ) : (
                verifiedData &&
                !verifyError &&
                activeBatches.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium"
                    style={{ color: 'var(--color-success)' }}
                    title={labels.verifyBatchesTitle}
                  >
                    <ShieldCheck className="size-3.5" />
                    {labels.batchesVerified}
                  </span>
                )
              )}
            </div>

            {hasEarnings && (
              <p style={{ color: 'var(--color-text-muted)' }}>{labels.warpieFeeNote}</p>
            )}

            {troveProRedirects.length > 0 && (
              <p style={{ color: 'var(--color-warning)' }}>
                {labels.troveProRedirectNote.replace(
                  '{accounts}',
                  troveProRedirects.map((a) => truncateAddress(a, 8, 6)).join(', '),
                )}
              </p>
            )}

            {verifyError && (
              <MessageLine tone="warning">
                {verifyError instanceof Error ? verifyError.message : String(verifyError)}
              </MessageLine>
            )}

            {skippedItems.length > 0 && (
              <div className="space-y-1 pt-1">
                <p className="font-semibold" style={{ color: 'var(--color-warning)' }}>
                  {labels.skippedWarning.replace('{count}', String(skippedItems.length))}
                </p>
                {skippedItems.map((s) => (
                  <p key={s.item.key} className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    {s.item.marketLabel} ({truncateAddress(s.item.resource, 8, 5)}): {s.error}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </ToolSection>

      {/* Recover & Simulate actions stay outside the card box (same pattern as AccountCleanupTool / AccountMigrateTool). */}
      <BatchRunner
        t={t}
        batches={activeBatches}
        resetKey={resetKey}
        blockedReason={blockedReason}
        sendDisabled={isAutoVerifying}
        sendDisabledReason={sendDisabledReason}
        sendLabel={labels.sendButton}
        onSent={() => {
          void queryClient.invalidateQueries({ queryKey: ['console', 'nft-recovery', activeNetwork, targetAccount] });
          void queryClient.invalidateQueries({ queryKey: ['console-account-resources'] });
        }}
      />
    </div>
  );
}

interface RecoveryCollectionRowProps {
  group: CollectionGroup;
  network: RecoveryNetwork;
  meta?: { resource: string; name: string; iconUrl?: string };
  selectedKeys: Set<string>;
  onToggle: (keys: string[], checked: boolean) => void;
  labels: ConsoleToolProps['t']['nftRecovery'];
  explorerTt: Parameters<typeof NftCollectionPanel>[0]['tt'];
  onCopy: (val: string) => void;
  copiedAddress: string | null;
  copyTitle: string;
  language: 'en' | 'es';
}

function RecoveryCollectionRow({
  group,
  network,
  meta,
  selectedKeys,
  onToggle,
  labels,
  explorerTt,
  onCopy,
  copiedAddress,
  copyTitle,
  language,
}: RecoveryCollectionRowProps) {
  const [expanded, setExpanded] = useState(false);

  const itemKeys = group.items.map((it) => it.key);
  const selectedCount = itemKeys.filter((k) => selectedKeys.has(k)).length;
  const allSelected = itemKeys.length > 0 && selectedCount === itemKeys.length;
  const someSelected = selectedCount > 0 && !allSelected;

  const flatNfts = group.items.flatMap((it) => it.ids.map((id) => ({ id, item: it })));
  const uniqueIds = [...new Set(flatNfts.map((entry) => entry.id))];
  const idToItem = new Map(flatNfts.map((entry) => [entry.id, entry.item]));
  const idsCacheKey = uniqueIds.toSorted().join(',');

  const { data: entityData, isLoading: isLoadingEntity } = useQuery({
    queryKey: entityKeys.full(group.resource, network),
    queryFn: () => apiFetchEntityDetails(group.resource, network),
    enabled: expanded,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
  });

  const { data: nftData = [], isLoading: isLoadingNft } = useQuery({
    queryKey: ['nft-data', group.resource, idsCacheKey, network],
    queryFn: () => fetchAllNonFungibleData(group.resource, uniqueIds, network),
    enabled: expanded && uniqueIds.length > 0,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: 1,
  });

  const displayName = meta?.name || truncateAddress(group.resource, 10, 6);
  const parts: string[] = [];
  if (group.nftCount > 0) parts.push(labels.nftCount.replace('{count}', String(group.nftCount)));
  if (group.fungibleCount > 0) {
    const amt = group.items.find((i) => i.fungibleAmount)?.fungibleAmount ?? '';
    parts.push(`${amt} tokens`);
  }
  if (parseAttos(group.xrdEarnings) > 0n) {
    parts.push(`${formatNumber(parseFloat(group.xrdEarnings), 4, language)} XRD`);
  }

  const selectionLabel = allSelected
    ? labels.selectedBadge
    : someSelected
      ? labels.partialSelectedBadge
          .replace('{selected}', String(selectedCount))
          .replace('{total}', String(itemKeys.length))
      : labels.unselectedBadge;

  const localeStr = language === 'es' ? 'es-ES' : 'en-US';

  return (
    <div
      className="rounded-xl border overflow-hidden shadow-sm"
      style={{
        background: allSelected
          ? 'rgba(var(--color-primary-rgb), 0.08)'
          : someSelected
            ? 'rgba(var(--color-primary-rgb), 0.04)'
            : 'var(--color-surface)',
        borderColor: allSelected
          ? 'var(--color-primary)'
          : someSelected
            ? 'rgba(var(--color-primary-rgb), 0.55)'
            : 'var(--color-card-border)',
      }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={(e) => {
          if (hasSelectionInside(e.currentTarget)) return;
          setExpanded((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
        className="flex items-center justify-between gap-3 p-3.5 cursor-pointer w-full text-left hover:opacity-95"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <SafeImage
            src={meta?.iconUrl}
            alt={displayName}
            fallbackName={displayName}
            zoomable={false}
            className="size-9 rounded-full object-cover shrink-0 border border-[var(--color-card-border)]"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="text-sm font-bold truncate"
                style={{
                  color: allSelected || someSelected ? 'var(--color-primary)' : 'var(--color-text-main)',
                }}
              >
                {displayName}
              </span>
              <span onClick={(e) => e.stopPropagation()} className="shrink-0 flex items-center gap-1">
                <span className="text-[10px] font-mono hidden sm:inline" style={{ color: 'var(--color-text-muted)' }}>
                  {truncateAddress(group.resource, 6, 6)}
                </span>
                <CopyButton value={group.resource} size="xs" variant="minimal" title={copyTitle} />
              </span>
            </div>
            <p className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>
              {parts.join(' · ')} · {group.markets.join(', ')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle(itemKeys, !allSelected);
            }}
            aria-pressed={allSelected}
            className="px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer hover:opacity-90"
            style={{
              background:
                allSelected || someSelected ? 'rgba(var(--color-primary-rgb), 0.14)' : 'var(--color-card-bg)',
              borderColor:
                allSelected || someSelected ? 'var(--color-primary)' : 'var(--color-card-border)',
              color:
                allSelected || someSelected ? 'var(--color-primary)' : 'var(--color-text-muted)',
            }}
          >
            {selectionLabel}
          </button>

          <ChevronDown
            className={`size-4 shrink-0 transition-transform duration-200 ${
              expanded ? 'rotate-180 text-[var(--color-primary)]' : 'text-[var(--color-text-muted)]'
            }`}
          />
        </div>
      </div>

      <AnimatePresence>
        {expanded && (
          <m.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden border-t border-[var(--color-card-border)]"
          >
            {uniqueIds.length > 0 ? (
              <NftCollectionPanel
                resourceAddress={group.resource}
                meta={entityData}
                nftData={nftData}
                nftLoading={isLoadingNft || isLoadingEntity}
                ids={uniqueIds}
                type="neutral"
                onCopy={onCopy}
                copiedAddress={copiedAddress}
                tt={explorerTt}
                network={network}
                locale={localeStr}
                isItemSelected={(id) => {
                  const it = idToItem.get(id);
                  return it ? selectedKeys.has(it.key) : false;
                }}
                renderItemAction={(id) => {
                  const it = idToItem.get(id);
                  if (!it) return null;
                  const isSel = selectedKeys.has(it.key);
                  return (
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full border hidden sm:inline"
                        style={{
                          borderColor: 'var(--color-card-border)',
                          color: 'var(--color-text-muted)',
                        }}
                      >
                        {it.marketLabel}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggle([it.key], !isSel);
                        }}
                        aria-pressed={isSel}
                        className="px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer hover:opacity-90"
                        style={{
                          background: isSel ? 'rgba(var(--color-primary-rgb), 0.14)' : 'var(--color-card-bg)',
                          borderColor: isSel ? 'var(--color-primary)' : 'var(--color-card-border)',
                          color: isSel ? 'var(--color-primary)' : 'var(--color-text-muted)',
                        }}
                      >
                        {isSel ? labels.selectedBadge : labels.unselectedBadge}
                      </button>
                    </div>
                  );
                }}
              />
            ) : (
              <ResourceInlinePanel
                address={group.resource}
                details={entityData || null}
                loading={isLoadingEntity}
                onCopy={onCopy}
                copiedAddress={copiedAddress}
                tt={explorerTt}
                network={network}
                locale={localeStr}
              />
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
