'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Hash, Layers, Plus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { SafeImage } from '@/components/ui/SafeImage';
import { SelectPopup, SelectPopupEmpty, SelectPopupRow } from '@/components/ui/SelectPopup';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { gatewayPost } from '@/services/gateway/bases';
import { truncateAddress } from '@/utils/formatters';
import { usePickerPopup } from '../../hooks/usePickerPopup';
import { useConsoleDictionary } from '../../hooks/useConsoleDictionary';
import { getMetadataString, type GatewayMetadataItem } from '../../lib/metadata-manifests';
import type { NonFungibleHolding } from '../../types/console.types';

/** Pages read at most: enough to pick from, without walking a huge collection. */
const MAX_PAGES = 3;
/** Maximum number of NFTs enriched with individual image/name metadata per popup open. */
const MAX_META_ITEMS = 50;

const IMAGE_FIELDS = new Set(['key_image_url', 'image_url', 'image', 'icon_url']);
const NAME_FIELDS = new Set(['name', 'title']);

interface IdsPage {
  non_fungible_ids?: { total_count?: number; items?: string[]; next_cursor?: string | null };
}

interface NftDataResponse {
  non_fungible_ids?: Array<{
    non_fungible_id?: string;
    data?: {
      programmatic_json?: {
        fields?: Array<{ field_name?: string; value?: unknown }>;
      };
    };
  }>;
}

interface NftMetaEntry {
  name?: string;
  imageUrl?: string;
}

interface NftMetaResult {
  items: Record<string, NftMetaEntry>;
  collection?: { name?: string; iconUrl?: string };
}

interface CandidateRow {
  key: string;
  resourceAddress: string;
  id: string;
  collectionName?: string;
  collectionIconUrl?: string;
}

function readNftField(
  fields: Array<{ field_name?: string; value?: unknown }>,
  names: Set<string>,
): string | undefined {
  for (const field of fields) {
    if (field.field_name && names.has(field.field_name) && typeof field.value === 'string') {
      const trimmed = field.value.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}

export interface NftIdPickerButtonProps {
  /** Collection resource address (`resource_...`). Optional when `walletCollections` is provided. */
  resource?: string;
  value: string;
  onSelect: (id: string) => void;
  /** Called with both resource and next value when picked; useful when collection input was empty. */
  onSelectWithResource?: (resourceAddress: string, id: string) => void;
  /** Pre-loaded NFT collections from wallet or component state. */
  walletCollections?: NonFungibleHolding[];
  /** Shows "Any of the collection" row (default true). */
  allowAny?: boolean;
  /** Appends selected ID to a comma-separated list instead of replacing. */
  appendMode?: boolean;
  disabled?: boolean;
}

/**
 * The "+" beside an NFT id input: lists ids of the given collection from the
 * Gateway + pre-loaded holdings, or browses pre-loaded wallet/component NFTs
 * directly when no collection is chosen yet.
 */
export function NftIdPickerButton({
  resource,
  value,
  onSelect,
  onSelectWithResource,
  walletCollections,
  allowAny = true,
  appendMode = false,
  disabled = false,
}: NftIdPickerButtonProps) {
  const L = useConsoleDictionary().nftIdPicker;
  const { activeNetwork } = useRadixWallet();
  const { open, show, close, buttonRef, popupRef, style, direction } = usePickerPopup();
  const [query, setQuery] = useState('');

  const trimmedResource = resource?.trim() ?? '';
  const hasResource = trimmedResource.startsWith('resource_');

  const { data, isLoading } = useQuery({
    queryKey: ['console-nft-ids', activeNetwork, trimmedResource],
    enabled: open && hasResource,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const ids: string[] = [];
      let total = 0;
      let cursor: string | null | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const res = await gatewayPost<IdsPage>(activeNetwork, '/state/non-fungible/ids', {
          resource_address: trimmedResource,
          ...(cursor ? { cursor } : {}),
        });
        ids.push(...(res.non_fungible_ids?.items ?? []));
        total = res.non_fungible_ids?.total_count ?? ids.length;
        cursor = res.non_fungible_ids?.next_cursor;
        if (!cursor) break;
      }
      return { ids, total };
    },
  });

  const selectedTokens = value
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const selectedSet = new Set(selectedTokens);

  const q = query.trim().toLowerCase();

  const walletMatch = hasResource
    ? (walletCollections ?? []).find((c) => c.resourceAddress === trimmedResource)
    : undefined;

  const allCandidates: CandidateRow[] = hasResource
    ? (() => {
        const preloaded = (walletCollections ?? [])
          .filter((c) => c.resourceAddress === trimmedResource)
          .flatMap((c) => c.ids);
        const merged = [...new Set([...preloaded, ...(data?.ids ?? [])])];
        return merged.map((id) => ({
          key: `${trimmedResource}:${id}`,
          resourceAddress: trimmedResource,
          id,
          collectionName: walletMatch?.name || undefined,
          collectionIconUrl: walletMatch?.iconUrl,
        }));
      })()
    : (walletCollections ?? []).flatMap((col) =>
        col.ids.map((id) => ({
          key: `${col.resourceAddress}:${id}`,
          resourceAddress: col.resourceAddress,
          id,
          collectionName: col.name || undefined,
          collectionIconUrl: col.iconUrl,
        })),
      );

  const metaTargets = allCandidates.slice(0, MAX_META_ITEMS);
  const needsCollectionFallback = hasResource && (!walletMatch?.iconUrl || !walletMatch?.name);
  const metaSignature = `${needsCollectionFallback ? trimmedResource : ''}|${metaTargets.map((c) => c.key).join(',')}`;

  const { data: meta } = useQuery<NftMetaResult>({
    queryKey: ['console-nft-meta', activeNetwork, metaSignature],
    enabled: open && (metaTargets.length > 0 || needsCollectionFallback),
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const byResource = new Map<string, string[]>();
      for (const candidate of metaTargets) {
        const list = byResource.get(candidate.resourceAddress) ?? [];
        list.push(candidate.id);
        byResource.set(candidate.resourceAddress, list);
      }

      const items: Record<string, NftMetaEntry> = {};
      let collection: NftMetaResult['collection'];

      await Promise.all([
        needsCollectionFallback
          ? gatewayPost<{ items?: Array<{ explicit_metadata?: { items?: GatewayMetadataItem[] } }> }>(
              activeNetwork,
              '/state/entity/details',
              { addresses: [trimmedResource], opt_ins: { explicit_metadata: ['name', 'icon_url'] } },
            )
              .then((res) => {
                const metaItems = res.items?.[0]?.explicit_metadata?.items;
                collection = {
                  name: getMetadataString(metaItems, 'name') || undefined,
                  iconUrl: getMetadataString(metaItems, 'icon_url') || undefined,
                };
              })
              .catch(() => {})
          : Promise.resolve(),
        ...[...byResource.entries()].map(async ([resourceAddress, nonFungibleIds]) => {
          try {
            const res = await gatewayPost<NftDataResponse>(activeNetwork, '/state/non-fungible/data', {
              resource_address: resourceAddress,
              non_fungible_ids: nonFungibleIds,
            });
            for (const entry of res.non_fungible_ids ?? []) {
              if (!entry.non_fungible_id) continue;
              const fields = entry.data?.programmatic_json?.fields ?? [];
              items[`${resourceAddress}:${entry.non_fungible_id}`] = {
                name: readNftField(fields, NAME_FIELDS),
                imageUrl: readNftField(fields, IMAGE_FIELDS),
              };
            }
          } catch {
            // Keep basic ID/collection fallback when individual NFT data fails.
          }
        }),
      ]);

      return { items, collection };
    },
  });

  const enrichedRows = allCandidates.map((candidate) => {
    const entry = meta?.items[candidate.key];
    const collectionName = candidate.collectionName || (hasResource ? meta?.collection?.name : undefined);
    const imageUrl =
      entry?.imageUrl || candidate.collectionIconUrl || (hasResource ? meta?.collection?.iconUrl : undefined);
    return {
      ...candidate,
      nftName: entry?.name,
      collectionName,
      imageUrl,
    };
  });
  const rows = !q
    ? enrichedRows
    : enrichedRows.filter(
        (row) =>
          row.id.toLowerCase().includes(q) ||
          (row.nftName?.toLowerCase().includes(q) ?? false) ||
          (row.collectionName?.toLowerCase().includes(q) ?? false) ||
          row.resourceAddress.toLowerCase().includes(q),
      );

  const pick = (rowResource: string, id: string) => {
    if (!id) {
      onSelect('');
      close();
      return;
    }

    const nextValue =
      appendMode && (!hasResource || rowResource === trimmedResource)
        ? selectedSet.has(id)
          ? selectedTokens.join(', ')
          : [...selectedTokens, id].join(', ')
        : id;

    if (onSelectWithResource && rowResource) {
      onSelectWithResource(rowResource, nextValue);
    } else {
      onSelect(nextValue);
    }
    close();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          setQuery('');
          show();
        }}
        aria-label={L.pick}
        title={L.pick}
        className="flex size-7 items-center justify-center rounded-lg border transition-colors hover:border-[var(--color-primary)]/50 hover:text-[var(--color-primary)] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
        style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-muted)' }}
      >
        <Plus className="size-3.5" strokeWidth={3} />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <SelectPopup
                ref={popupRef}
                style={style}
                direction={direction}
                onClose={close}
                closeLabel={L.close}
                title={L.pick}
                search={{ value: query, onChange: setQuery, placeholder: L.search, clearLabel: L.clearSearch, autoFocus: true }}
              >
                {allowAny && hasResource && !q && (
                  <SelectPopupRow
                    selected={!value}
                    onClick={() => pick('', '')}
                    icon={
                      <span className="flex size-8 items-center justify-center rounded-lg bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
                        <Layers className="size-4" />
                      </span>
                    }
                    label={L.any}
                    sublabel={L.anyHint}
                  />
                )}
                {hasResource && isLoading ? (
                  <SelectPopupEmpty>{L.loading}</SelectPopupEmpty>
                ) : rows.length === 0 ? (
                  <SelectPopupEmpty>
                    {q ? L.noMatch : hasResource ? L.empty : L.emptyWallet}
                  </SelectPopupEmpty>
                ) : (
                  rows.map((row) => (
                    <SelectPopupRow
                      key={row.key}
                      selected={selectedSet.has(row.id) && (!hasResource || row.resourceAddress === trimmedResource)}
                      onClick={() => pick(row.resourceAddress, row.id)}
                      title={`${row.nftName ? `${row.nftName} — ` : ''}${row.resourceAddress}:${row.id}`}
                      icon={
                        row.imageUrl ? (
                          <span className="flex size-8 items-center justify-center overflow-hidden rounded-lg border border-[var(--color-card-border)] bg-[var(--color-bg)]">
                            <SafeImage
                              src={row.imageUrl}
                              alt=""
                              fallbackName={row.nftName || row.collectionName || row.id}
                              zoomable={false}
                              className="size-8 rounded-lg object-cover"
                            />
                          </span>
                        ) : (
                          <span
                            className="flex size-8 items-center justify-center rounded-lg border"
                            style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text-muted)' }}
                          >
                            <Hash className="size-3.5" />
                          </span>
                        )
                      }
                      label={row.nftName || <span className="font-mono">{row.id}</span>}
                      sublabel={
                        row.nftName ? (
                          <>
                            <span className="font-mono">{row.id}</span>
                            {row.collectionName ? ` · ${row.collectionName}` : ''}
                          </>
                        ) : (
                          row.collectionName || (!hasResource ? truncateAddress(row.resourceAddress, 8, 6) : undefined)
                        )
                      }
                    />
                  ))
                )}
                {hasResource && data && data.total > data.ids.length && (
                  <SelectPopupEmpty>{L.more.replace('{count}', String(data.ids.length))}</SelectPopupEmpty>
                )}
              </SelectPopup>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
