'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { computeMinOutput, swapDexManifest, type SwapPool } from '../lib/dex-pools';
import { previewTransaction } from '../services/transactionPreview';

interface UseDexSwapQuoteParams {
  network: 'mainnet' | 'stokenet';
  account: string | null;
  dex: SwapPool | null | undefined;
  inputResource: string;
  outputResource: string;
  cleanAmount: string;
  amountError?: string;
  slippagePct: number;
  fallbackError: string;
}

export interface DexSwapQuoteState {
  manifest: string;
  manifestError: string;
  isQuoting: boolean;
  expectedOutput: number;
  effectiveRate: number;
  minOutputAmount: string;
  quoteError?: string;
}

/**
 * Debounced on-ledger quote hook for direct DEX pool swaps.
 * Runs `/transaction/preview` against the live ledger to compute the exact
 * swap output, effective exchange rate, and `ASSERT_WORKTOP_CONTAINS` floor.
 */
export function useDexSwapQuote({
  network,
  account,
  dex,
  inputResource,
  outputResource,
  cleanAmount,
  amountError,
  slippagePct,
  fallbackError,
}: UseDexSwapQuoteParams): DexSwapQuoteState {
  let quoteManifest = '';
  let baseError = '';
  if (account && dex && inputResource && cleanAmount && !amountError) {
    try {
      quoteManifest = swapDexManifest({ account, dex, inputResource, inputAmount: cleanAmount });
    } catch (e) {
      baseError = e instanceof Error ? e.message : String(e);
    }
  }

  const quoteKey = `${network}|${quoteManifest}`;
  const [debouncedKey, setDebouncedKey] = useState(quoteKey);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKey(quoteKey), quoteManifest ? 300 : 0);
    return () => clearTimeout(timer);
  }, [quoteKey, quoteManifest]);

  const ready = !!quoteManifest && debouncedKey === quoteKey;

  const query = useQuery({
    queryKey: ['console', 'dex-swap-quote', debouncedKey],
    queryFn: async () => {
      const preview = await previewTransaction(quoteManifest, network);
      if (preview.status !== 'Succeeded') {
        return {
          status: preview.status,
          errorMessage: preview.errorMessage ?? fallbackError,
          outputAmount: 0,
        };
      }
      const received = preview.balanceChanges
        .filter(
          (c) =>
            c.entityAddress === account &&
            c.resourceAddress === outputResource &&
            Number(c.amount) > 0,
        )
        .reduce((sum, c) => sum + Number(c.amount), 0);
      return { status: preview.status, errorMessage: undefined, outputAmount: received };
    },
    enabled: ready,
    staleTime: 15_000,
    retry: false,
  });

  const isQuoting = !!quoteManifest && (!ready || query.isFetching);
  const expectedOutput = query.data?.status === 'Succeeded' ? query.data.outputAmount : 0;
  const quoteError =
    query.data && query.data.status !== 'Succeeded' ? query.data.errorMessage : undefined;

  const minOutputAmount =
    expectedOutput > 0 && slippagePct > 0 ? computeMinOutput(expectedOutput, slippagePct) : '';

  let manifest = '';
  let manifestError = baseError;
  if (quoteManifest && !baseError) {
    if (!minOutputAmount) {
      manifest = quoteManifest;
    } else {
      try {
        manifest = swapDexManifest({
          account: account!,
          dex: dex!,
          inputResource,
          inputAmount: cleanAmount,
          minOutputAmount,
        });
      } catch (e) {
        manifestError = e instanceof Error ? e.message : String(e);
      }
    }
  }

  const inputNum = Number(cleanAmount);
  const effectiveRate = inputNum > 0 && expectedOutput > 0 ? expectedOutput / inputNum : 0;

  return {
    manifest,
    manifestError,
    isQuoting,
    expectedOutput,
    effectiveRate,
    minOutputAmount,
    quoteError,
  };
}
