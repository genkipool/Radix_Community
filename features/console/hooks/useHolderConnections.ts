'use client';

import { useEffect, useState } from 'react';
import { getXrdAddress } from '@/features/dashboard/explorador/constants';
import { getKnownAccountLabel } from '@/features/dashboard/explorador/constants/wellKnownAddresses';
import type { Network } from '@/features/dashboard/types';
import { gatewayPost } from '@/services/gateway/bases';
import {
  buildHolderConnectionsReport,
  extractDirectEdges,
  mergeHolderEdges,
  selectAnalyzableHolders,
  type ConnectionTxItem,
  type HolderConnectionsReport,
  type HolderEdge,
} from '../lib/holder-connections';
import type { Holder } from '../lib/resource-holders';

const TX_LIMIT = 50;
const CONCURRENCY = 4;
const RETRY_DELAY_MS = 400;

const isCexAccount = (address: string, network: Network): boolean =>
  getKnownAccountLabel(address, network)?.category === 'cex';

interface ScanState {
  key: string;
  report: HolderConnectionsReport | null;
  edges: HolderEdge[];
  scanned: string[];
  progress: { checked: number; total: number } | null;
  isLoading: boolean;
  checkingAddress: string | null;
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

async function fetchAccountTxs(
  address: string,
  network: Network,
  signal: AbortSignal,
): Promise<ConnectionTxItem[]> {
  const request = () =>
    gatewayPost<{ items?: ConnectionTxItem[] }>(
      network,
      '/stream/transactions',
      {
        affected_global_entities_filter: [address],
        opt_ins: { balance_changes: true },
        limit_per_page: TX_LIMIT,
      },
      { signal },
    );

  try {
    const res = await request();
    return res.items ?? [];
  } catch (err) {
    if (signal.aborted || (err as { name?: string })?.name === 'AbortError') throw err;
    const status = (err as { status?: number })?.status;
    if (status === 429 || (status !== undefined && status >= 500)) {
      await wait(RETRY_DELAY_MS, signal);
      try {
        const retryRes = await request();
        return retryRes.items ?? [];
      } catch (retryErr) {
        if (signal.aborted || (retryErr as { name?: string })?.name === 'AbortError') throw retryErr;
        return [];
      }
    }
    return [];
  }
}

/**
 * Automatically detects direct account-to-account transfer links among the top 50
 * non-CEX personal account holders directly from the browser via `gatewayPost`
 * (zero Vercel serverless invocations, zero Redis usage), plus on-demand checks
 * when searching for a specific holder outside the Top 50.
 */
export function useHolderConnections(
  resource: string,
  holders: Holder[] | null,
  shareBase: number,
  network: Network,
  focusAddress?: string | null,
) {
  const scopeKey =
    holders && holders.length > 0 && resource.startsWith('resource_')
      ? `${network}:${resource}:${holders.length}`
      : '';

  const [state, setState] = useState<ScanState>({
    key: '',
    report: null,
    edges: [],
    scanned: [],
    progress: null,
    isLoading: false,
    checkingAddress: null,
  });

  useEffect(() => {
    if (!scopeKey || !holders || holders.length === 0) return;

    const controller = new AbortController();
    const { signal } = controller;
    const candidates = selectAnalyzableHolders(
      holders,
      (addr) => isCexAccount(addr, network),
    );

    const run = async () => {
      await Promise.resolve();
      if (signal.aborted) return;

      if (candidates.length < 2) {
        setState({
          key: scopeKey,
          report: { analyzedCount: candidates.length, bundles: [], byAddress: {} },
          edges: [],
          scanned: candidates,
          progress: null,
          isLoading: false,
          checkingAddress: null,
        });
        return;
      }

      setState({
        key: scopeKey,
        report: null,
        edges: [],
        scanned: [],
        progress: { checked: 0, total: candidates.length },
        isLoading: true,
        checkingAddress: null,
      });

      const perAccount: ConnectionTxItem[][] = new Array(candidates.length);
      let cursor = 0;
      let checked = 0;

      const workers = Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, async () => {
        while (cursor < candidates.length && !signal.aborted) {
          const index = cursor++;
          const items = await fetchAccountTxs(candidates[index], network, signal);
          if (signal.aborted) return;
          perAccount[index] = items;
          checked += 1;
          setState(prev =>
            prev.key === scopeKey
              ? { ...prev, progress: { checked, total: candidates.length } }
              : prev,
          );
        }
      });

      try {
        await Promise.all(workers);
        if (signal.aborted) return;

        const edges = extractDirectEdges(
          perAccount.flat(),
          new Set(candidates),
          resource,
          getXrdAddress(network),
        );
        const report = buildHolderConnectionsReport(holders, edges, shareBase, candidates.length);
        setState({
          key: scopeKey,
          report,
          edges,
          scanned: candidates,
          progress: null,
          isLoading: false,
          checkingAddress: null,
        });
      } catch (err) {
        if (signal.aborted || (err as { name?: string })?.name === 'AbortError') return;
        setState({
          key: scopeKey,
          report: null,
          edges: [],
          scanned: [],
          progress: null,
          isLoading: false,
          checkingAddress: null,
        });
      }
    };

    void run();
    return () => controller.abort();
  }, [scopeKey, holders, resource, shareBase, network]);

  const isScannedTarget =
    Boolean(focusAddress) && state.key === scopeKey && state.scanned.includes(focusAddress as string);

  useEffect(() => {
    if (
      !scopeKey ||
      !holders ||
      state.key !== scopeKey ||
      state.isLoading ||
      !focusAddress ||
      isScannedTarget ||
      !focusAddress.startsWith('account_') ||
      isCexAccount(focusAddress, network)
    ) {
      return;
    }

    const existsInHolders = holders.some((h) => h.address === focusAddress);
    if (!existsInHolders) return;

    const controller = new AbortController();
    const { signal } = controller;

    const runOne = async () => {
      await Promise.resolve();
      if (signal.aborted) return;

      setState(prev =>
        prev.key === scopeKey ? { ...prev, checkingAddress: focusAddress } : prev,
      );

      try {
        const txs = await fetchAccountTxs(focusAddress, network, signal);
        if (signal.aborted) return;

        const eligibleSet = new Set(
          holders
            .filter((h) => h.address.startsWith('account_') && !isCexAccount(h.address, network))
            .map((h) => h.address),
        );
        const newEdges = extractDirectEdges(
          txs,
          eligibleSet,
          resource,
          getXrdAddress(network),
        ).filter((e) => e.a === focusAddress || e.b === focusAddress);

        setState(prev => {
          if (prev.key !== scopeKey) return prev;
          const nextEdges = mergeHolderEdges(prev.edges, newEdges);
          const nextScanned = prev.scanned.includes(focusAddress)
            ? prev.scanned
            : [...prev.scanned, focusAddress];
          const report = buildHolderConnectionsReport(
            holders,
            nextEdges,
            shareBase,
            nextScanned.length,
          );
          return {
            ...prev,
            edges: nextEdges,
            scanned: nextScanned,
            report,
            checkingAddress: null,
          };
        });
      } catch (err) {
        if (signal.aborted || (err as { name?: string })?.name === 'AbortError') {
          setState(prev =>
            prev.key === scopeKey && prev.checkingAddress === focusAddress
              ? { ...prev, checkingAddress: null }
              : prev,
          );
          return;
        }
        setState(prev => {
          if (prev.key !== scopeKey) return prev;
          const nextScanned = prev.scanned.includes(focusAddress)
            ? prev.scanned
            : [...prev.scanned, focusAddress];
          return { ...prev, scanned: nextScanned, checkingAddress: null };
        });
      }
    };

    void runOne();
    return () => controller.abort();
  }, [scopeKey, focusAddress, isScannedTarget, state.key, state.isLoading, holders, resource, shareBase, network]);

  const current = state.key === scopeKey ? state : null;
  return {
    report: current?.report ?? null,
    progress: current?.progress ?? null,
    isLoading: current?.isLoading ?? false,
    checkingAddress: current?.checkingAddress ?? null,
  };
}
