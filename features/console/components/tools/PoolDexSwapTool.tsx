'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpDown,
  BadgeCheck,
  Loader2,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
} from 'lucide-react';

import { CopyButton } from '@/components/ui/CopyButton';
import { useLanguage } from '@/context/LanguageContext';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { formatNumber, truncateAddress } from '@/utils/formatters';
import { ConsoleToolLink } from '../../ConsoleNav';
import { useAccountResources } from '../../hooks/useAccountResources';
import { useConsoleQueryState } from '../../hooks/useConsoleQueryState';
import { useConsoleTransaction } from '../../hooks/useConsoleTransaction';
import { useDexListing, useSwapPool } from '../../hooks/useDexPools';
import { useDexSwapQuote } from '../../hooks/useDexSwapQuote';
import { useResourceLabels } from '../../hooks/useResourceLabels';
import { useTransactionPreview } from '../../hooks/useTransactionPreview';
import { accountFromQuery, consoleQueryParam, toolQuery } from '../../lib/console-query';
import { isPositiveDecimal, lteDecimal, normalizeDecimal } from '../../lib/decimal';
import { toDecimalFloorString, type SwapPool } from '../../lib/dex-pools';
import type { ConsoleToolSlug } from '../../types/console.types';
import type { ConsoleToolProps } from '../ConsoleToolView';
import { AccountPicker } from '../shared/AccountPicker';
import { CollapsibleManifest } from '../shared/CollapsibleManifest';
import { AddressField } from '../shared/fields';
import { MessageLine } from '../shared/MessageLine';
import { OptionButtons } from '../shared/OptionButtons';
import { SimulateResultCard } from '../shared/SimulatePanel';
import { ToolSection } from '../shared/ToolSection';
import { TxActions } from '../shared/TxActions';
import { TxResultBanner } from '../shared/TxResultBanner';

type SlippagePreset = '0.5' | '1' | '3' | '0';

const PERCENT_PRESETS = [
  { label: '25%', factor: 0.25 },
  { label: '50%', factor: 0.5 },
  { label: '75%', factor: 0.75 },
  { label: 'MAX', factor: 1 },
] as const;

/**
 * Direct single-pool swap on a verified DEX component (Ociswap Basic, Flex,
 * Precision, or DefiPlaza) on both Mainnet and Stokenet.
 *
 * Engineered for zero CLS (fixed-height status/quote/rate slots with
 * `tabular-nums`) and fast INP (guarded resets, React Compiler auto-memoization,
 * debounced on-ledger quoting via `useDexSwapQuote`).
 */
export default function PoolDexSwapTool({ t }: ConsoleToolProps) {
  const labels = t.poolDexSwap;
  const { language } = useLanguage();
  const { activeNetwork } = useRadixWallet();
  const [account, setAccount] = useConsoleQueryState<string | null>(accountFromQuery, null);
  const [address, setAddress] = useConsoleQueryState<string>(() => consoleQueryParam('pool') ?? '', '');
  const target = address.trim();

  const { data: dex, isFetching: resolving, isFetched } = useSwapPool(target);
  const listing = useDexListing(dex ? dex.component : null);
  const holdings = useAccountResources(account);

  const [direction, setDirection] = useState<'xToY' | 'yToX'>('xToY');
  const [rawAmount, setRawAmount] = useState('');
  const [slippage, setSlippage] = useState<SlippagePreset>('1');
  const [acknowledged, setAcknowledged] = useState(false);

  const { sendTransaction, isSending, result, error: sendError, reset } = useConsoleTransaction();
  const simulate = useTransactionPreview();
  const queryClient = useQueryClient();

  const names = useResourceLabels(dex ? [dex.x, dex.y] : []);
  const nameOf = (resource: string) => names[resource] ?? truncateAddress(resource, 10, 6);
  const fmt = (value: number) => formatNumber(value, 6, language);

  const inputResource = dex ? (direction === 'xToY' ? dex.x : dex.y) : '';
  const outputResource = dex ? (direction === 'xToY' ? dex.y : dex.x) : '';

  const inputBalance =
    holdings.data?.fungibles.find((f) => f.resourceAddress === inputResource)?.amount ?? '0';
  const outputBalance =
    holdings.data?.fungibles.find((f) => f.resourceAddress === outputResource)?.amount ?? '0';

  const cleanAmount = normalizeDecimal(rawAmount);

  const amountError = !cleanAmount
    ? undefined
    : !isPositiveDecimal(cleanAmount)
      ? labels.amountError
      : account && !lteDecimal(cleanAmount, inputBalance)
        ? labels.balanceError
        : undefined;

  const {
    manifest,
    manifestError,
    isQuoting,
    expectedOutput,
    effectiveRate,
    minOutputAmount,
    quoteError,
  } = useDexSwapQuote({
    network: activeNetwork,
    account,
    dex,
    inputResource,
    outputResource,
    cleanAmount,
    amountError,
    slippagePct: Number(slippage),
    fallbackError: labels.quoteFailed,
  });

  // Guarded reset avoids unnecessary state writes on every keystroke (INP).
  const resetTxIfNeeded = () => {
    if (simulate.preview || simulate.error) simulate.reset();
    if (result || sendError) reset();
  };

  const handleFlip = () => {
    setDirection((d) => (d === 'xToY' ? 'yToX' : 'xToY'));
    setRawAmount('');
    resetTxIfNeeded();
  };

  const applyPercent = (factor: number) => {
    const bal = Number(inputBalance);
    if (!(bal > 0)) return;
    setRawAmount(factor === 1 ? inputBalance : toDecimalFloorString(bal * factor, 8));
    resetTxIfNeeded();
  };

  const handleSend = async () => {
    if (!manifest || !dex) return;
    const res = await sendTransaction(manifest, {
      message: `Swap ${cleanAmount} ${nameOf(inputResource)} -> ${nameOf(outputResource)}`,
    });
    if (res) {
      queryClient.invalidateQueries({ queryKey: ['console', 'account-resources'] });
      queryClient.invalidateQueries({ queryKey: ['console', 'dex-pool'] });
      queryClient.invalidateQueries({ queryKey: ['console', 'dex-swap-quote'] });
    }
  };

  const needsAck = activeNetwork === 'mainnet' && listing.isFetched && listing.data === null;
  const blocked =
    !account ||
    !dex ||
    !manifest ||
    !!amountError ||
    !!manifestError ||
    !!quoteError ||
    isQuoting ||
    (needsAck && !acknowledged);

  const slippageOptions: Array<{ value: SlippagePreset; label: string }> = [
    { value: '0.5', label: '0.5%' },
    { value: '1', label: '1%' },
    { value: '3', label: '3%' },
    { value: '0', label: labels.slippageOff },
  ];

  const quickLinks: Array<{ slug: ConsoleToolSlug; query: string; label: string }> = [
    { slug: 'pool-positions', query: toolQuery({ account }), label: labels.linkPositions },
    { slug: 'pool-dex-add', query: toolQuery({ account, pool: dex?.component }), label: labels.linkAddLiquidity },
    { slug: 'staking', query: toolQuery({ account }), label: labels.linkStaking },
  ];

  const activeError = quoteError || manifestError;

  return (
    <div className="space-y-5">
      <ToolSection title={labels.accountTitle} hint={labels.accountHint}>
        <AccountPicker
          value={account}
          onChange={(next) => {
            setAccount(next);
            resetTxIfNeeded();
          }}
        />
      </ToolSection>

      <ToolSection title={labels.poolTitle} hint={labels.poolHint}>
        <AddressField
          label={labels.poolLabel}
          value={address}
          onChange={(next) => {
            setAddress(next);
            setRawAmount('');
            setAcknowledged(false);
            resetTxIfNeeded();
          }}
          placeholder={
            activeNetwork === 'stokenet'
              ? 'component_tdx_2_1… / pool_tdx_2_1…'
              : 'component_rdx1… / pool_rdx1…'
          }
          categories={['pool', 'component']}
        />

        {/* Fixed min-height slot prevents vertical CLS while resolving a pool */}
        {target && (
          <div className="min-h-[54px] flex flex-col justify-center">
            {resolving ? (
              <div
                className="h-[54px] rounded-xl animate-pulse flex items-center px-3.5 text-xs"
                style={{
                  background: 'var(--color-card-bg)',
                  border: '1px solid var(--color-card-border)',
                  color: 'var(--color-text-muted)',
                }}
              >
                {labels.resolving}
              </div>
            ) : dex ? (
              <DexSwapHeader
                dex={dex}
                listed={listing.data}
                listingChecked={listing.isFetched}
                isStokenet={activeNetwork === 'stokenet'}
                pairLabel={`${nameOf(dex.x)} / ${nameOf(dex.y)}`}
                labels={labels}
                needsAck={needsAck}
                acknowledged={acknowledged}
                onAcknowledge={setAcknowledged}
              />
            ) : isFetched ? (
              <MessageLine tone="error">{labels.notDex}</MessageLine>
            ) : null}
          </div>
        )}
      </ToolSection>

      {dex && (
        <ToolSection title={labels.swapTitle} hint={labels.swapHint}>
          {/* You pay card */}
          <div
            className="rounded-xl p-4 space-y-2.5"
            style={{
              background: 'var(--color-card-bg)',
              border: '1px solid var(--color-card-border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                {labels.youPay}
              </span>
              <span className="tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                {labels.balance}: <strong style={{ color: 'var(--color-text)' }}>{fmt(Number(inputBalance))}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 min-h-[36px]">
              <input
                type="text"
                inputMode="decimal"
                value={rawAmount}
                onChange={(e) => {
                  setRawAmount(e.target.value);
                  resetTxIfNeeded();
                }}
                placeholder="0.0"
                aria-label={labels.youPay}
                className="flex-1 min-w-[140px] bg-transparent text-2xl font-bold leading-9 tabular-nums outline-none"
                style={{ color: 'var(--color-text)' }}
              />
              <TokenPill label={nameOf(inputResource)} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 min-h-[22px]">
              <div className="flex flex-wrap gap-1.5">
                {PERCENT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    disabled={!(Number(inputBalance) > 0)}
                    onClick={() => applyPercent(p.factor)}
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-80 disabled:opacity-35 cursor-pointer"
                    style={{
                      background: 'var(--color-bg)',
                      border: '1px solid var(--color-card-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span
                className="text-xs font-medium min-h-[16px]"
                style={{ color: 'var(--color-error)' }}
                role={amountError ? 'alert' : undefined}
              >
                {amountError ?? ''}
              </span>
            </div>
          </div>

          {/* Flip direction button */}
          <div className="flex justify-center -my-1.5 relative z-10">
            <button
              type="button"
              onClick={handleFlip}
              title={labels.flipDirection}
              aria-label={labels.flipDirection}
              className="inline-flex items-center justify-center size-9 rounded-full shadow-sm transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              style={{
                background: 'var(--color-bg)',
                border: '1px solid var(--color-card-border)',
                color: 'var(--color-primary)',
              }}
            >
              <ArrowUpDown className="size-4" />
            </button>
          </div>

          {/* You receive card (fixed heights prevent CLS during quoting) */}
          <div
            className="rounded-xl p-4 space-y-2.5"
            style={{
              background: 'var(--color-card-bg)',
              border: '1px solid var(--color-card-border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                {labels.youReceive}
              </span>
              <span className="tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                {labels.balance}: <strong style={{ color: 'var(--color-text)' }}>{fmt(Number(outputBalance))}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 min-h-[36px]">
              <div
                className="flex items-center gap-2 text-2xl font-bold leading-9 tabular-nums"
                style={{ color: 'var(--color-text)' }}
              >
                {isQuoting ? (
                  <span
                    className="inline-flex items-center gap-2 text-base font-medium leading-9"
                    style={{ color: 'var(--color-text-muted)' }}
                  >
                    <Loader2 className="size-4 animate-spin" />
                    {labels.quoting}
                  </span>
                ) : expectedOutput > 0 ? (
                  fmt(expectedOutput)
                ) : (
                  <span style={{ color: 'var(--color-text-muted)' }}>0.0</span>
                )}
              </div>
              <TokenPill label={nameOf(outputResource)} />
            </div>

            {/* Always-mounted summary bar prevents CLS when quote appears/clears */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 pt-2 min-h-[26px] text-xs tabular-nums border-t"
              style={{ borderColor: 'var(--color-card-border)', color: 'var(--color-text-muted)' }}
            >
              <span>
                {labels.rate}:{' '}
                <strong style={{ color: 'var(--color-text)' }}>
                  {effectiveRate > 0
                    ? `1 ${nameOf(inputResource)} ≈ ${fmt(effectiveRate)} ${nameOf(outputResource)}`
                    : '—'}
                </strong>
              </span>
              <span>
                {labels.minReceived}:{' '}
                <strong style={{ color: minOutputAmount ? 'var(--color-success)' : 'var(--color-text-muted)' }}>
                  {minOutputAmount ? `${fmt(Number(minOutputAmount))} ${nameOf(outputResource)}` : '—'}
                </strong>
              </span>
            </div>
          </div>

          {activeError && <MessageLine tone="error">{activeError}</MessageLine>}

          {/* Slippage selector */}
          <div className="pt-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                {labels.slippageLabel}
              </span>
              <span className="inline-flex items-center gap-1" style={{ color: 'var(--color-success)' }}>
                <ShieldCheck className="size-3.5" />
                {labels.zeroFeeBadge}
              </span>
            </div>
            <OptionButtons
              options={slippageOptions}
              value={slippage}
              onChange={(next) => {
                setSlippage(next);
                resetTxIfNeeded();
              }}
            />
          </div>
        </ToolSection>
      )}

      {dex && (
        <div className="space-y-4" style={{ contentVisibility: 'auto' }}>
          <CollapsibleManifest
            manifest={manifest}
            showLabel={labels.showManifest}
            hideLabel={labels.hideManifest}
            copyLabel={t.common.copy}
          />
          <TxActions
            t={t}
            onSend={handleSend}
            onSimulate={() => simulate.simulate(manifest)}
            sendDisabled={blocked || isSending}
            simulateDisabled={!manifest || isSending}
            sending={isSending}
            simulating={simulate.isSimulating}
            sendLabel={labels.sendButton}
            sendingLabel={t.common.sending}
          />
          <SimulateResultCard
            t={t.simulate}
            preview={simulate.preview}
            error={simulate.error}
            onClose={simulate.reset}
          />
          <TxResultBanner t={t.common} result={result} error={sendError} onReset={reset} />
        </div>
      )}

      {/* Quick links to related DEX & Staking tools */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs"
        style={{
          background: 'var(--color-card-bg)',
          border: '1px solid var(--color-card-border)',
          color: 'var(--color-text-muted)',
        }}
      >
        <span>{labels.relatedHint}</span>
        <div className="flex flex-wrap gap-3 font-semibold">
          {quickLinks.map((link) => (
            <ConsoleToolLink
              key={link.slug}
              slug={link.slug}
              query={link.query}
              href={`/${language}/console/${link.slug}${link.query ? `?${link.query}` : ''}`}
              className="hover:underline"
              style={{ color: 'var(--color-primary)' }}
            >
              {link.label}
            </ConsoleToolLink>
          ))}
        </div>
      </div>
    </div>
  );
}

function TokenPill({ label }: { label: string }) {
  return (
    <span
      className="inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-bold shrink-0"
      style={{
        background: 'var(--color-bg)',
        border: '1px solid var(--color-card-border)',
        color: 'var(--color-text)',
      }}
    >
      {label}
    </span>
  );
}

function DexSwapHeader({
  dex,
  listed,
  listingChecked,
  isStokenet,
  pairLabel,
  labels,
  needsAck,
  acknowledged,
  onAcknowledge,
}: {
  dex: SwapPool;
  listed: { dex: string; name?: string } | null | undefined;
  listingChecked: boolean;
  isStokenet: boolean;
  pairLabel: string;
  labels: ConsoleToolProps['t']['poolDexSwap'];
  needsAck: boolean;
  acknowledged: boolean;
  onAcknowledge: (v: boolean) => void;
}) {
  return (
    <div
      className="rounded-xl p-3.5 space-y-2 text-xs"
      style={{
        background: 'var(--color-card-bg)',
        border: '1px solid var(--color-card-border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center rounded-md px-2 py-0.5 font-bold"
            style={{ background: 'var(--color-bg)', color: 'var(--color-primary)' }}
          >
            {labels.kinds[dex.kind]}
          </span>
          <span className="font-bold text-sm" style={{ color: 'var(--color-text)' }}>
            {listed?.name || pairLabel}
          </span>
          {!isStokenet && listingChecked && listed && (
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--color-success)' }}>
              <BadgeCheck className="size-3.5" />
              {labels.listed}
            </span>
          )}
          {isStokenet && (
            <span className="inline-flex items-center gap-1 font-medium" style={{ color: 'var(--color-text-muted)' }}>
              <ShieldQuestion className="size-3.5" />
              {labels.stokenetNote}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 font-mono" style={{ color: 'var(--color-text-muted)' }}>
          {truncateAddress(dex.component, 10, 6)}
          <CopyButton value={dex.component} size="xs" variant="ghost" />
        </span>
      </div>

      {needsAck && (
        <label
          className="flex items-start gap-2 rounded-lg p-2.5 cursor-pointer"
          style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: 'var(--color-text)',
          }}
        >
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => onAcknowledge(e.target.checked)}
            className="mt-0.5 accent-amber-500"
          />
          <span className="flex items-center gap-1.5">
            <TriangleAlert className="size-3.5 shrink-0 text-amber-500" />
            {labels.unlistedAck}
          </span>
        </label>
      )}
    </div>
  );
}
