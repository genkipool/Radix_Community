'use client';

import { useState } from 'react';
import { AlertTriangle, Braces, CheckCircle2, ChevronDown, Code2, Database, Eye, Lock, PencilLine, Play, ScanSearch, ShieldCheck } from 'lucide-react';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { CopyButton } from '@/components/ui/CopyButton';
import { SaveToAddressBookButton } from '@/features/wallet/components/SaveToAddressBookButton';
import { truncateAddress } from '@/utils/formatters';
import { useAccountResources } from '../../hooks/useAccountResources';
import { useComponentBlueprint, type ComponentBlueprint } from '../../hooks/useComponentBlueprint';
import { useConsoleTransaction } from '../../hooks/useConsoleTransaction';
import { useTransactionPreview } from '../../hooks/useTransactionPreview';
import {
  RESERVED_METHODS,
  schemaFromTypeHint,
  type BlueprintFunction,
  type BlueprintReceiver,
} from '../../lib/blueprint-schema';
import {
  type ArgValue,
  buildComponentCallManifest,
  defaultArgValue,
  findMatchingBadgeProofs,
  resolveMethodRequiredBadges,
} from '../../lib/component-panel-args';
import type { AccountHoldings, BadgeProofSelection, NonFungibleHolding } from '../../types/console.types';
import type { ConsoleDictionary } from '../../types/i18n.types';
import type { ConsoleToolProps } from '../ConsoleToolView';
import { ToolSection } from '../shared/ToolSection';
import { AccountPicker } from '../shared/AccountPicker';
import { BadgeProofPicker } from '../shared/BadgeProofPicker';
import { OptionButtons } from '../shared/OptionButtons';
import { TextAreaField, AddressField } from '../shared/fields';
import { ManifestCode } from '../shared/ManifestCode';
import { SimulateResultCard } from '../shared/SimulatePanel';
import { TxResultBanner } from '../shared/TxResultBanner';
import { useConsoleQueryState } from '../../hooks/useConsoleQueryState';
import { consoleQueryParam } from '../../lib/console-query';
import { ComponentArgInput, isWideArgField } from './ComponentArgInput';

/* ─── Manifest assembly ───────────────────────────────────────────────────── */

interface ExecutionOptions {
  proof: BadgeProofSelection | null;
  proofAccount: string | null;
  holdingsByAccount: Record<string, AccountHoldings> | undefined;
  walletNfts: NonFungibleHolding[];
  availableNfts: NonFungibleHolding[];
  sourceAccount: string | null;
  depositAccount: string | null;
}

function mergeNftCollections(a: NonFungibleHolding[], b: NonFungibleHolding[]): NonFungibleHolding[] {
  const byResource = new Map<string, NonFungibleHolding>();
  for (const col of [...a, ...b]) {
    if (col.ids.length === 0) continue;
    const existing = byResource.get(col.resourceAddress);
    if (existing) {
      existing.ids = [...new Set([...existing.ids, ...col.ids])];
      if (!existing.name && col.name) existing.name = col.name;
    } else {
      byResource.set(col.resourceAddress, { ...col, ids: [...col.ids] });
    }
  }
  return [...byResource.values()];
}

/* ─── Receiver chip ───────────────────────────────────────────────────────── */

const RECEIVER_STYLE: Record<BlueprintReceiver, { icon: React.ReactNode; accentRgb: string }> = {
  method: { icon: <Eye className="size-3" />, accentRgb: '16,185,129' },
  mutMethod: { icon: <PencilLine className="size-3" />, accentRgb: '245,158,11' },
  function: { icon: <Braces className="size-3" />, accentRgb: '139,92,246' },
};

function ReceiverChip({ receiver, t }: { receiver: BlueprintReceiver; t: ConsoleDictionary['componentPanel'] }) {
  const style = RECEIVER_STYLE[receiver];
  const labels: Record<BlueprintReceiver, { label: string; hint: string }> = {
    method: { label: t.receiver_method, hint: t.receiver_method_hint },
    mutMethod: { label: t.receiver_mutMethod, hint: t.receiver_mutMethod_hint },
    function: { label: t.receiver_function, hint: t.receiver_function_hint },
  };
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md border cursor-help"
      title={labels[receiver].hint}
      style={{
        color: `rgb(${style.accentRgb})`,
        borderColor: `rgba(${style.accentRgb},0.35)`,
        background: `rgba(${style.accentRgb},0.08)`,
      }}
    >
      {style.icon}
      {labels[receiver].label}
    </span>
  );
}

/* ─── Method card ─────────────────────────────────────────────────────────── */

interface MethodCardProps {
  t: ConsoleDictionary;
  blueprint: ComponentBlueprint;
  fn: BlueprintFunction;
  options: ExecutionOptions;
  onExecute: (fn: BlueprintFunction, manifest: string) => void;
  isSending: boolean;
  isActive: boolean;
}

function MethodCard({ t, blueprint, fn, options, onExecute, isSending, isActive }: MethodCardProps) {
  const labels = t.componentPanel;
  const [argValues, setArgValues] = useState<ArgValue[]>(() =>
    (fn.inputs ?? []).map((input) =>
      defaultArgValue(input.schema ?? schemaFromTypeHint(input.typeHint)),
    ),
  );
  const [rawMode, setRawMode] = useState(false);
  const [rawArgs, setRawArgs] = useState('');
  const [showManifest, setShowManifest] = useState(false);
  const preview = useTransactionPreview();

  const isReserved = RESERVED_METHODS.has(fn.name);
  const requiredBadges = resolveMethodRequiredBadges(fn.allowedRoles, blueprint.roles);
  const badgeMatch = findMatchingBadgeProofs(
    requiredBadges,
    options.holdingsByAccount,
    options.proofAccount,
  );
  const { manifest, complete: argsComplete } = buildComponentCallManifest({
    blueprint,
    fn,
    inputs: fn.inputs,
    values: argValues,
    rawMode,
    rawArgs,
    options: {
      proof: options.proof,
      proofs: badgeMatch.matched,
      sourceAccount: options.sourceAccount,
      depositAccount: options.depositAccount,
    },
  });

  const formatBadge = (b: { resourceAddress: string; nonFungibleId?: string }) =>
    b.nonFungibleId
      ? `${truncateAddress(b.resourceAddress, 8, 5)}:${b.nonFungibleId}`
      : truncateAddress(b.resourceAddress, 8, 5);

  return (
    <div
      className="rounded-2xl border p-4 space-y-3"
      style={{ background: 'var(--color-card-bg)', borderColor: 'var(--color-card-border)', opacity: isReserved ? 0.55 : 1 }}
      title={isReserved ? labels.reservedHint : undefined}
    >
      <div className="flex flex-wrap items-center gap-2">
        <code className="text-sm font-bold" style={{ color: 'var(--color-text-main)' }}>
          {fn.name}
        </code>
        <ReceiverChip receiver={fn.receiver} t={labels} />
        {fn.allowedRoles && fn.allowedRoles.length > 0 && (
          <span
            className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md border"
            title={labels.roleProtectedHint}
            style={{
              color: 'rgb(217,119,6)',
              borderColor: 'rgba(217,119,6,0.35)',
              background: 'rgba(217,119,6,0.08)',
            }}
          >
            <Lock className="size-3" />
            {fn.allowedRoles.join(', ')}
          </span>
        )}
        <div className="flex-1" />
        {!isReserved && (
          <>
            {fn.inputs !== null && fn.inputs.length > 0 && (
              <button
                type="button"
                onClick={() => setRawMode((prev) => !prev)}
                title={labels.advancedModeHint}
                className="inline-flex items-center gap-1 text-[11px] font-semibold transition-colors hover:text-[var(--color-accent)] cursor-pointer"
                style={{ color: rawMode ? 'var(--color-primary)' : 'var(--color-text-muted)' }}
              >
                <Code2 className="size-3" />
                {rawMode ? labels.simpleMode : labels.advancedMode}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowManifest((prev) => !prev)}
              aria-expanded={showManifest}
              className="inline-flex items-center gap-1 text-[11px] font-semibold transition-colors hover:text-[var(--color-accent)] cursor-pointer"
              style={{ color: 'var(--color-text-muted)' }}
            >
              <ChevronDown className={`size-3 transition-transform ${showManifest ? 'rotate-180' : ''}`} />
              {showManifest ? labels.hideManifest : labels.viewManifest}
            </button>
            <button
              type="button"
              disabled={!argsComplete || isSending || preview.isSimulating}
              onClick={() => preview.simulate(manifest)}
              title={t.simulate.buttonHint}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-bold border transition-all hover:-translate-y-px active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              style={{
                background: 'var(--color-surface)',
                borderColor: 'var(--color-card-border)',
                color: 'var(--color-text-main)',
              }}
            >
              {preview.isSimulating ? (
                <span className="size-3 rounded-full border-2 border-[var(--color-primary)] border-t-transparent animate-spin" />
              ) : null}
              {t.simulate.button}
            </button>
            <button
              type="button"
              disabled={!argsComplete || isSending}
              onClick={() => onExecute(fn, manifest)}
              title={labels.executeHint}
              className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-full text-xs font-bold text-white bg-gradient-to-r from-[var(--color-accent)] to-[var(--color-primary)] shadow transition-all hover:opacity-90 active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
            >
              {isActive && isSending ? (
                <span className="size-3 rounded-full border-2 border-white/40 border-t-white animate-spin" />
              ) : (
                <Play className="size-3" />
              )}
              {labels.execute}
            </button>
          </>
        )}
      </div>

      {!isReserved && fn.inputs !== null && fn.inputs.length > 0 && !rawMode && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fn.inputs.map((input, index) => {
            const schema = input.schema ?? schemaFromTypeHint(input.typeHint);
            const siblingResource = fn.inputs
              ?.map((other, oIdx) => {
                if (oIdx === index) return '';
                const otherSchema = other.schema ?? schemaFromTypeHint(other.typeHint);
                if (otherSchema.kind !== 'address') return '';
                const rawVal = argValues[oIdx];
                if (typeof rawVal !== 'string') return '';
                const trimmed = rawVal.trim().replace(/^Address\("(.*)"\)$/, '$1');
                return trimmed.startsWith('resource_') ? trimmed : '';
              })
              .find(Boolean);
            return (
              <div key={input.name} className={isWideArgField(schema) ? 'sm:col-span-2' : undefined}>
                <ComponentArgInput
                  label={input.name}
                  schema={schema}
                  value={argValues[index] ?? defaultArgValue(schema)}
                  onChange={(value) =>
                    setArgValues((prev) => {
                      const next = [...prev];
                      next[index] = value;
                      return next;
                    })
                  }
                  sourceAccount={options.sourceAccount}
                  labels={labels}
                  walletNfts={options.walletNfts}
                  availableNfts={options.availableNfts}
                  suggestedResource={siblingResource}
                  disabled={isSending}
                />
              </div>
            );
          })}
        </div>
      )}

      {!isReserved && (fn.inputs === null || rawMode) && (
        <TextAreaField
          label={labels.rawArgs}
          hint={labels.rawArgsHint}
          value={rawArgs}
          onChange={setRawArgs}
          rows={2}
          mono
          disabled={isSending}
        />
      )}

      {!isReserved && showManifest && <ManifestCode code={manifest} />}
      {!isReserved && requiredBadges.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs"
          style={
            badgeMatch.missing.length === 0 || options.proof
              ? {
                  background: 'rgba(16,185,129,0.08)',
                  borderColor: 'rgba(16,185,129,0.28)',
                  color: 'rgb(16,185,129)',
                }
              : {
                  background: 'rgba(245,158,11,0.08)',
                  borderColor: 'rgba(245,158,11,0.3)',
                  color: 'rgb(217,119,6)',
                }
          }
        >
          {badgeMatch.missing.length === 0 || options.proof ? (
            <>
              <CheckCircle2 className="size-3.5 shrink-0" />
              <span>
                {badgeMatch.matched.length > 0
                  ? labels.badgeAutoAttached.replace(
                      '{badges}',
                      badgeMatch.matched.map(formatBadge).join(', '),
                    )
                  : labels.badgeManualAttached}
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>
                {labels.badgeMissing.replace(
                  '{badges}',
                  badgeMatch.missing.map(formatBadge).join(', '),
                )}
              </span>
            </>
          )}
        </div>
      )}
      {!isReserved && <SimulateResultCard t={t.simulate} preview={preview.preview} error={preview.error} onClose={preview.reset} />}
    </div>
  );
}

/* ─── Tool ────────────────────────────────────────────────────────────────── */

export default function ComponentPanelTool({ t }: ConsoleToolProps) {
  const common = t.common;
  const labels = t.componentPanel;
  const { isLoading: walletLoading, accounts, activeNetwork } = useRadixWallet();

  // `?component=…` (the component info card links here) opens with it loaded.
  const [linked] = useConsoleQueryState(() => consoleQueryParam('component') ?? '', '');
  const [typedAddress, setAddressInput] = useState<string | null>(null);
  const addressInput = typedAddress ?? linked;
  const [chosenAddress, setLoadedAddress] = useState<string | null>(null);
  const loadedAddress = chosenAddress ?? (linked || null);
  const { data: blueprint, isFetching, isError } = useComponentBlueprint(loadedAddress);

  const expectedPrefix = activeNetwork === 'stokenet' ? 'account_tdx_2_' : 'account_rdx';
  const networkAccountAddresses = accounts
    .filter((a) => a.address.startsWith(expectedPrefix))
    .map((a) => a.address);

  const [proofAccount, setProofAccount] = useState<string | null>(null);
  const [proof, setProof] = useState<BadgeProofSelection | null>(null);
  const { data: allHoldings } = useAccountResources(networkAccountAddresses);
  const proofHoldings = proofAccount ? allHoldings?.byAccount?.[proofAccount] : undefined;
  const [depositEnabled, setDepositEnabled] = useState(true);
  const [depositAccount, setDepositAccount] = useState<string | null>(accounts[0]?.address ?? null);

  const { sendTransaction, isSending, result, error, reset } = useConsoleTransaction();
  const [activeMethod, setActiveMethod] = useState<string | null>(null);

  const walletNfts = allHoldings?.nonFungibles ?? [];
  const availableNfts = mergeNftCollections(blueprint?.heldNonFungibles ?? [], walletNfts);

  const options: ExecutionOptions = {
    proof,
    proofAccount,
    holdingsByAccount: allHoldings?.byAccount,
    walletNfts,
    availableNfts,
    sourceAccount: depositAccount ?? proofAccount ?? networkAccountAddresses[0] ?? null,
    depositAccount: depositEnabled ? depositAccount : null,
  };

  const execute = async (fn: BlueprintFunction, manifest: string) => {
    setActiveMethod(fn.name);
    await sendTransaction(manifest);
    setActiveMethod(null);
  };

  const methods = (blueprint?.functions ?? [])
    .filter((fn) => fn.receiver !== 'function')
    .sort((a, b) => a.name.localeCompare(b.name));
  const functions = (blueprint?.functions ?? [])
    .filter((fn) => fn.receiver === 'function')
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-5">
      <ToolSection title={labels.searchLabel}>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <AddressField
              value={addressInput}
              onChange={setAddressInput}
              placeholder={labels.searchPlaceholder}
              error={isError ? labels.loadError : undefined}
              categories={['component']}
            />
          </div>
          <button
            type="button"
            onClick={() => addressInput.trim() && setLoadedAddress(addressInput.trim())}
            disabled={!addressInput.trim() || isFetching}
            title={labels.loadHint}
            className="inline-flex items-center justify-center gap-2 px-5 h-11 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-[var(--color-accent)] to-[var(--color-primary)] shadow transition-all hover:opacity-90 active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
          >
            {isFetching ? (
              <span className="size-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            ) : (
              <ScanSearch className="size-4" />
            )}
            {labels.load}
          </button>
        </div>

        {blueprint && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            <span className="inline-flex items-center">
              {labels.infoBlueprint}:&nbsp;
              <code className="font-bold" style={{ color: 'var(--color-text-main)' }}>{blueprint.blueprintName}</code>
              {blueprint.version && <span className="ml-1.5">v{blueprint.version}</span>}
            </span>
            <span className="inline-flex items-center gap-1" title={blueprint.packageAddress}>
              {labels.infoPackage}:
              <code style={{ color: 'var(--color-text-main)' }}>{truncateAddress(blueprint.packageAddress, 10, 6)}</code>
              <CopyButton value={blueprint.packageAddress} size="xs" variant="minimal" />
            </span>
          </div>
        )}
      </ToolSection>

      {blueprint && (
        <>
          {(blueprint.stateFields.length > 0 || blueprint.roles) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {blueprint.stateFields.length > 0 && (
                <ToolSection
                  title={labels.stateTitle}
                  hint={labels.stateHint}
                  className="min-w-0 overflow-hidden"
                >
                  <div className="space-y-1.5 min-w-0">
                    {blueprint.stateFields.map((field) => {
                      const trimmedValue = field.value.trim();
                      const isAddress = trimmedValue.length > 0 && isRadixAddress(trimmedValue);
                      return (
                        <div key={field.name} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
                          <Database className="size-3 shrink-0" style={{ color: 'var(--color-text-muted)' }} />
                          <code className="font-bold break-all" style={{ color: 'var(--color-text-main)' }}>{field.name}</code>
                          <span className="break-all" style={{ color: 'var(--color-text-muted)' }}>{field.typeName}</span>
                          {trimmedValue && (
                            isAddress ? (
                              <span className="inline-flex items-center gap-1 max-w-full min-w-0">
                                <code
                                  className="truncate min-w-0"
                                  title={trimmedValue}
                                  style={{ color: 'var(--color-primary)' }}
                                >
                                  {truncateStateAddress(trimmedValue)}
                                </code>
                                <CopyButton value={trimmedValue} size="xs" variant="minimal" />
                                <SaveToAddressBookButton address={trimmedValue} name={field.name} size="xs" />
                              </span>
                            ) : (
                              <code
                                className="truncate max-w-full min-w-0"
                                title={field.value}
                                style={{ color: 'var(--color-primary)' }}
                              >
                                {field.value.length > 40 ? `${field.value.slice(0, 40)}…` : field.value}
                              </code>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                </ToolSection>
              )}
              {blueprint.roles && (
                <ToolSection title={labels.rolesTitle} hint={labels.rolesHint} className="min-w-0 overflow-hidden">
                  <div className="space-y-1.5 text-xs min-w-0">
                    <div className="flex items-start gap-2 min-w-0">
                      <ShieldCheck className="size-3 shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
                      <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                        <code className="font-bold mr-2" style={{ color: 'var(--color-text-main)' }}>owner</code>
                        <span style={{ color: 'var(--color-text-muted)' }}>{blueprint.roles.owner}</span>
                      </div>
                    </div>
                    {blueprint.roles.entries.map((entry, index) => (
                      <div key={`${entry.module}:${entry.name}:${index}`} className="flex items-start gap-2 min-w-0">
                        <ShieldCheck className="size-3 shrink-0 mt-0.5" style={{ color: 'var(--color-text-muted)' }} />
                        <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
                          <code className="mr-2" style={{ color: 'var(--color-text-main)' }}>
                            {entry.module !== 'Main' ? `${entry.module}: ` : ''}
                            {entry.name}
                          </code>
                          <span style={{ color: 'var(--color-text-muted)' }}>{entry.rule}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </ToolSection>
              )}
            </div>
          )}

          <ToolSection title={labels.options} hint={labels.optionsHint}>
            <AccountPicker value={proofAccount} onChange={setProofAccount} disabled={isSending} />
            <BadgeProofPicker
              label={common.createProof}
              noneLabel={t.metadata.proofNone}
              accountAddress={proofAccount}
              holdings={proofHoldings}
              value={proof}
              onChange={setProof}
              disabled={isSending}
            />
            <div className="space-y-3">
              <span className="block text-xs font-bold uppercase tracking-wider cursor-help mb-3" style={{ color: 'var(--color-text-muted)' }} title={labels.depositHint}>
                {labels.depositLabel}
              </span>
              <OptionButtons
                options={[
                  { value: 'on', label: labels.depositOn, title: labels.depositHint },
                  { value: 'off', label: labels.depositOff },
                ]}
                value={depositEnabled ? 'on' : 'off'}
                onChange={(value) => setDepositEnabled(value === 'on')}
                size="sm"
                disabled={isSending}
              />
              {depositEnabled && (
                <AccountPicker value={depositAccount} onChange={setDepositAccount} disabled={isSending} />
              )}
            </div>
          </ToolSection>

          <ToolSection title={labels.methods} hint={labels.methodsHint}>
            {methods.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>{labels.noMethods}</p>
            ) : (
              <div className="space-y-3">
                {methods.map((fn) => (
                  <MethodCard
                    key={fn.name}
                    t={t}
                    blueprint={blueprint}
                    fn={fn}
                    options={options}
                    onExecute={execute}
                    isSending={isSending || walletLoading}
                    isActive={activeMethod === fn.name}
                  />
                ))}
              </div>
            )}
          </ToolSection>

          {functions.length > 0 && (
            <ToolSection title={labels.functions} hint={labels.functionsHint}>
              <div className="space-y-3">
                {functions.map((fn) => (
                  <MethodCard
                    key={fn.name}
                    t={t}
                    blueprint={blueprint}
                    fn={fn}
                    options={options}
                    onExecute={execute}
                    isSending={isSending || walletLoading}
                    isActive={activeMethod === fn.name}
                  />
                ))}
              </div>
            </ToolSection>
          )}
        </>
      )}

      <TxResultBanner t={common} result={result} error={error} onReset={reset} />
    </div>
  );
}

/* ─── State address helpers ────────────────────────────────────────────────── */

const RADIX_ADDRESS_RE = /^[a-z]+(?:_[a-z]+)*_(?:rdx|tdx_\d+_|sim)1[0-9a-z]{20,}$/i;

function isRadixAddress(value: string): boolean {
  return RADIX_ADDRESS_RE.test(value.trim());
}

function truncateStateAddress(address: string): string {
  const sepIndex = address.search(/_(?:rdx|tdx_\d+_|sim)1/i);
  const prefixEnd = sepIndex >= 0 ? address.indexOf('1', sepIndex) + 1 : 14;
  return truncateAddress(address, Math.max(22, prefixEnd + 10), 12);
}
