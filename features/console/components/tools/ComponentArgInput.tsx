'use client';

import { Plus, Trash2 } from 'lucide-react';
import type { AddressCategory } from '@/features/wallet/hooks/useAddressBook';
import type { AddressKind, ArgSchema } from '../../lib/blueprint-schema';
import { typeHintExample } from '../../lib/blueprint-schema';
import {
  type AccessRuleValue,
  type ArgErrorCode,
  type ArgValue,
  type EnumArgValue,
  type MapEntryValue,
  type NonFungibleGlobalIdValue,
  type OptionArgValue,
  type ResourceTransferValue,
  compileArgValue,
  defaultArgValue,
  INT_RANGES,
  splitNonFungibleGlobalId,
} from '../../lib/component-panel-args';
import type { NonFungibleHolding } from '../../types/console.types';
import type { ConsoleDictionary } from '../../types/i18n.types';
import { OptionButtons } from '../shared/OptionButtons';
import { NftIdPickerButton } from '../shared/NftIdPickerButton';
import {
  ALL_ADDRESS_CATEGORIES,
  AddressField,
  FieldShell,
  SelectField,
  TextField,
} from '../shared/fields';

type ComponentPanelLabels = ConsoleDictionary['componentPanel'];

export interface ComponentArgInputProps {
  label: string;
  schema: ArgSchema;
  value: ArgValue;
  onChange: (value: ArgValue) => void;
  sourceAccount: string | null;
  labels: ComponentPanelLabels;
  /** Pre-loaded NFT collections held by the wallet (used for Bucket/Proof). */
  walletNfts?: NonFungibleHolding[];
  /** Merged wallet + component NFT collections (used for ID / NFGID / AccessRule inputs). */
  availableNfts?: NonFungibleHolding[];
  /** Collection resource inferred from a sibling parameter in the same method. */
  suggestedResource?: string;
  disabled?: boolean;
  /** Shows 'required' error even if untouched; format/range errors always show. */
  showRequired?: boolean;
}

const FULL_WIDTH_KINDS = new Set<ArgSchema['kind']>([
  'bucket',
  'proof',
  'nonFungibleGlobalId',
  'accessRule',
  'option',
  'array',
  'map',
  'tuple',
]);

export function isWideArgField(schema: ArgSchema): boolean {
  if (FULL_WIDTH_KINDS.has(schema.kind)) return true;
  if (schema.kind === 'enum') {
    return schema.variants.some((v) => v.fields.length > 0) || schema.variants.length > 3;
  }
  return false;
}

function categoriesFor(kind: AddressKind): AddressCategory[] {
  switch (kind) {
    case 'resource':
      return ['resource'];
    case 'package':
      return ['package'];
    case 'component':
      return ['component', 'pool', 'validator'];
    case 'internal':
      return ['component'];
    default:
      return ALL_ADDRESS_CATEGORIES;
  }
}

function addressPlaceholder(kind: AddressKind, labels: ComponentPanelLabels): string {
  switch (kind) {
    case 'resource':
      return labels.placeholderResource;
    case 'package':
      return labels.placeholderPackage;
    case 'component':
    case 'internal':
      return labels.placeholderComponent;
    default:
      return labels.placeholderAddress;
  }
}

function errorMessage(code: ArgErrorCode | undefined, labels: ComponentPanelLabels): string | undefined {
  if (!code) return undefined;
  return (labels.errors as Record<string, string>)[code];
}

function liveError(
  schema: ArgSchema,
  value: ArgValue,
  sourceAccount: string | null,
  showRequired: boolean,
  labels: ComponentPanelLabels,
): string | undefined {
  const { error } = compileArgValue(schema, value, {
    sourceAccount,
    prelude: [],
    nextBucket: 1,
    nextProof: 1,
  });
  if (!error) return undefined;
  if (error === 'required' && !showRequired) return undefined;
  return errorMessage(error, labels);
}

function intHint(schema: Extract<ArgSchema, { kind: 'int' }>, labels: ComponentPanelLabels): string {
  if (schema.type === 'I8' || schema.type === 'I16' || schema.type === 'I32' || schema.type === 'U8' || schema.type === 'U16' || schema.type === 'U32') {
    const { min, max } = INT_RANGES[schema.type];
    return labels.hintIntRange
      .replace('{min}', min.toLocaleString())
      .replace('{max}', max.toLocaleString());
  }
  return labels.hintInt;
}

function rawPlaceholder(typeHint: string, labels: ComponentPanelLabels): string {
  const ex = typeHintExample(typeHint);
  return ex === 'Enum<0u8>()' ? labels.placeholderRaw : ex;
}

/**
 * Renders an intuitive, non-technical form control for any blueprint argument
 * type (`Bool`, numbers, `Decimal`, `Address`, `NonFungibleGlobalId`, `Bucket`,
 * `Proof`, `AccessRule`, `Option`, named `Enum`, `Array`, `Map`, `Tuple`).
 */
export function ComponentArgInput({
  label,
  schema,
  value,
  onChange,
  sourceAccount,
  labels,
  walletNfts,
  availableNfts,
  suggestedResource,
  disabled,
  showRequired = false,
}: ComponentArgInputProps) {
  const nftCatalog = availableNfts ?? walletNfts;
  switch (schema.kind) {
    case 'bool': {
      const current = typeof value === 'string' && value.toLowerCase() === 'true' ? 'true' : 'false';
      return (
        <FieldShell label={label} hint={labels.hintBool}>
          <OptionButtons
            size="sm"
            options={[
              { value: 'true', label: labels.boolTrue },
              { value: 'false', label: labels.boolFalse },
            ]}
            value={current}
            onChange={(next) => onChange(next)}
            disabled={disabled}
          />
        </FieldShell>
      );
    }

    case 'string': {
      const str = typeof value === 'string' ? value : '';
      return (
        <TextField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={labels.placeholderText}
          hint={labels.hintString}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          disabled={disabled}
        />
      );
    }

    case 'bytes': {
      const str = typeof value === 'string' ? value : '';
      return (
        <TextField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={labels.placeholderBytes}
          hint={labels.hintBytes}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          disabled={disabled}
        />
      );
    }

    case 'int': {
      const str = typeof value === 'string' ? value : '';
      return (
        <TextField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={labels.placeholderNumber}
          hint={intHint(schema, labels)}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          disabled={disabled}
        />
      );
    }

    case 'decimal': {
      const str = typeof value === 'string' ? value : '';
      return (
        <TextField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={labels.placeholderDecimal}
          hint={labels.hintDecimal}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          disabled={disabled}
        />
      );
    }

    case 'address': {
      const str = typeof value === 'string' ? value : '';
      return (
        <AddressField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={addressPlaceholder(schema.addressKind, labels)}
          hint={labels.hintAddress}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          categories={categoriesFor(schema.addressKind)}
          pickerAccount={sourceAccount}
          disabled={disabled}
        />
      );
    }

    case 'nonFungibleLocalId': {
      const str = typeof value === 'string' ? value : '';
      return (
        <TextField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={labels.placeholderNftId}
          hint={labels.hintNftId}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          trailing={
            <NftIdPickerButton
              resource={suggestedResource}
              value={str}
              onSelect={onChange}
              walletCollections={nftCatalog}
              allowAny={false}
              disabled={disabled}
            />
          }
          trailingPadding="pr-11"
          disabled={disabled}
        />
      );
    }

    case 'nonFungibleGlobalId': {
      const nfgid = (
        value && typeof value === 'object' && !Array.isArray(value) && 'localId' in value && 'resourceAddress' in value
          ? value
          : defaultArgValue(schema)
      ) as NonFungibleGlobalIdValue;
      const handleResourceChange = (nextRes: string) => {
        const split = splitNonFungibleGlobalId(nextRes);
        if (split) onChange(split);
        else onChange({ ...nfgid, resourceAddress: nextRes });
      };

      return (
        <FieldShell
          label={label}
          hint={labels.hintNfgid}
          error={liveError(schema, nfgid, sourceAccount, showRequired, labels)}
        >
          <div
            className="rounded-xl border p-3 grid grid-cols-1 sm:grid-cols-2 gap-3"
            style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
          >
            <AddressField
              label={labels.nfgidResource}
              value={nfgid.resourceAddress}
              onChange={handleResourceChange}
              placeholder={labels.placeholderResource}
              categories={['resource']}
              pickerAccount={sourceAccount}
              disabled={disabled}
            />
            <TextField
              label={labels.nfgidLocalId}
              value={nfgid.localId}
              onChange={(localId) => onChange({ ...nfgid, localId })}
              placeholder={labels.placeholderNftId}
              trailing={
                <NftIdPickerButton
                  resource={nfgid.resourceAddress.trim() || undefined}
                  value={nfgid.localId}
                  onSelect={(localId) => onChange({ ...nfgid, localId })}
                  onSelectWithResource={(resourceAddress, localId) => onChange({ resourceAddress, localId })}
                  walletCollections={nftCatalog}
                  allowAny={false}
                  disabled={disabled}
                />
              }
              trailingPadding="pr-11"
              disabled={disabled}
            />
          </div>
        </FieldShell>
      );
    }

    case 'accessRule': {
      const rule = (
        value && typeof value === 'object' && !Array.isArray(value) && 'mode' in value
          ? value
          : defaultArgValue(schema)
      ) as AccessRuleValue;

      return (
        <FieldShell
          label={label}
          hint={labels.hintAccessRule}
          error={liveError(schema, rule, sourceAccount, showRequired, labels)}
        >
          <div className="space-y-3">
            <OptionButtons
              size="sm"
              options={[
                { value: 'allowAll', label: labels.accessRuleAllowAll },
                { value: 'denyAll', label: labels.accessRuleDenyAll },
                { value: 'resource', label: labels.accessRuleResource },
                { value: 'nonFungible', label: labels.accessRuleNonFungible },
              ]}
              value={rule.mode}
              onChange={(mode) => onChange({ ...rule, mode })}
              disabled={disabled}
            />
            {rule.mode === 'resource' && (
              <div
                className="rounded-xl border p-3"
                style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
              >
                <AddressField
                  label={labels.bucketResource}
                  value={rule.resourceAddress}
                  onChange={(resourceAddress) => onChange({ ...rule, resourceAddress })}
                  placeholder={labels.placeholderResource}
                  categories={['resource']}
                  pickerAccount={sourceAccount}
                  disabled={disabled}
                />
              </div>
            )}
            {rule.mode === 'nonFungible' && (
              <div
                className="rounded-xl border p-3 grid grid-cols-1 sm:grid-cols-2 gap-3"
                style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
              >
                <AddressField
                  label={labels.nfgidResource}
                  value={rule.resourceAddress}
                  onChange={(nextRes) => {
                    const split = splitNonFungibleGlobalId(nextRes);
                    if (split) onChange({ ...rule, ...split });
                    else onChange({ ...rule, resourceAddress: nextRes });
                  }}
                  placeholder={labels.placeholderResource}
                  categories={['resource']}
                  pickerAccount={sourceAccount}
                  disabled={disabled}
                />
                <TextField
                  label={labels.nfgidLocalId}
                  value={rule.localId}
                  onChange={(localId) => onChange({ ...rule, localId })}
                  placeholder={labels.placeholderNftId}
                  trailing={
                    <NftIdPickerButton
                      resource={rule.resourceAddress.trim() || undefined}
                      value={rule.localId}
                      onSelect={(localId) => onChange({ ...rule, localId })}
                      onSelectWithResource={(resourceAddress, localId) =>
                        onChange({ ...rule, resourceAddress, localId })
                      }
                      walletCollections={nftCatalog}
                      allowAny={false}
                      disabled={disabled}
                    />
                  }
                  trailingPadding="pr-11"
                  disabled={disabled}
                />
              </div>
            )}
          </div>
        </FieldShell>
      );
    }

    case 'bucket':
    case 'proof': {
      const transfer = (
        value && typeof value === 'object' && !Array.isArray(value) && 'resourceAddress' in value
          ? value
          : defaultArgValue(schema)
      ) as ResourceTransferValue;
      const fixedKind = schema.kind === 'bucket' ? schema.bucketKind : schema.proofKind;
      const hasInput = Boolean(
        transfer.resourceAddress.trim() ||
        (transfer.mode === 'nonFungible' ? transfer.nftIds.trim() : transfer.amount.trim()),
      );
      const transferError =
        hasInput || showRequired
          ? liveError(schema, transfer, sourceAccount, showRequired, labels)
          : undefined;

      return (
        <FieldShell
          label={label}
          hint={schema.kind === 'bucket' ? labels.bucketHint : labels.proofHint}
          error={transferError}
        >
          <div
            className="rounded-xl border p-3 space-y-3"
            style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
          >
            {fixedKind === 'any' && (
              <OptionButtons
                size="sm"
                options={[
                  { value: 'fungible', label: labels.bucketModeFungible },
                  { value: 'nonFungible', label: labels.bucketModeNft },
                ]}
                value={transfer.mode}
                onChange={(mode) => onChange({ ...transfer, mode })}
                disabled={disabled}
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <AddressField
                label={labels.bucketResource}
                value={transfer.resourceAddress}
                onChange={(resourceAddress) => onChange({ ...transfer, resourceAddress })}
                placeholder={labels.placeholderResource}
                categories={['resource']}
                pickerAccount={sourceAccount}
                pickerSendableOnly={schema.kind === 'bucket'}
                disabled={disabled}
              />
              {transfer.mode === 'nonFungible' ? (
                <TextField
                  label={labels.bucketNftIds}
                  value={transfer.nftIds}
                  onChange={(nftIds) => onChange({ ...transfer, nftIds })}
                  placeholder={labels.placeholderNftId}
                  hint={labels.bucketNftIdsHint}
                  trailing={
                    <NftIdPickerButton
                      resource={transfer.resourceAddress.trim() || undefined}
                      value={transfer.nftIds}
                      onSelect={(nftIds) => onChange({ ...transfer, nftIds })}
                      onSelectWithResource={(resourceAddress, nftIds) =>
                        onChange({ ...transfer, resourceAddress, nftIds })
                      }
                      walletCollections={walletNfts}
                      allowAny={false}
                      appendMode
                      disabled={disabled}
                    />
                  }
                  trailingPadding="pr-11"
                  disabled={disabled}
                />
              ) : (
                <TextField
                  label={labels.bucketAmount}
                  value={transfer.amount}
                  onChange={(amount) => onChange({ ...transfer, amount })}
                  placeholder={labels.placeholderDecimal}
                  disabled={disabled}
                />
              )}
            </div>
          </div>
        </FieldShell>
      );
    }

    case 'option': {
      const opt = (
        value && typeof value === 'object' && !Array.isArray(value) && 'enabled' in value
          ? value
          : defaultArgValue(schema)
      ) as OptionArgValue;

      return (
        <FieldShell label={label} hint={!opt.enabled ? labels.hintOption : undefined}>
          <div className="space-y-3">
            <OptionButtons
              size="sm"
              options={[
                { value: 'none', label: labels.optionNone },
                { value: 'some', label: labels.optionSome },
              ]}
              value={opt.enabled ? 'some' : 'none'}
              onChange={(mode) => onChange({ ...opt, enabled: mode === 'some' })}
              disabled={disabled}
            />
            {opt.enabled && (
              <div
                className="rounded-xl border p-3"
                style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
              >
                <ComponentArgInput
                  label={label}
                  schema={schema.inner}
                  value={opt.value}
                  onChange={(nextVal) => onChange({ ...opt, value: nextVal })}
                  sourceAccount={sourceAccount}
                  labels={labels}
                  walletNfts={walletNfts}
                  availableNfts={availableNfts}
                  suggestedResource={suggestedResource}
                  disabled={disabled}
                  showRequired={showRequired}
                />
              </div>
            )}
          </div>
        </FieldShell>
      );
    }

    case 'enum': {
      const ev = (
        value && typeof value === 'object' && !Array.isArray(value) && 'variantId' in value
          ? value
          : defaultArgValue(schema)
      ) as EnumArgValue;
      const selected = schema.variants.find((v) => v.id === ev.variantId) ?? schema.variants[0];
      const switchVariant = (nextIdStr: string) => {
        const nextId = Number(nextIdStr);
        const variant = schema.variants.find((v) => v.id === nextId);
        onChange({
          variantId: nextId,
          fields: (variant?.fields ?? []).map((f) => defaultArgValue(f.schema)),
        });
      };

      return (
        <FieldShell label={label} hint={labels.hintEnum}>
          <div className="space-y-3">
            {schema.variants.length <= 4 ? (
              <OptionButtons
                size="sm"
                options={schema.variants.map((v) => ({
                  value: String(v.id),
                  label: v.name,
                }))}
                value={String(selected?.id ?? 0)}
                onChange={switchVariant}
                disabled={disabled}
              />
            ) : (
              <SelectField
                value={String(selected?.id ?? 0)}
                onChange={switchVariant}
                options={schema.variants.map((v) => ({
                  value: String(v.id),
                  label: v.name,
                }))}
                disabled={disabled}
              />
            )}
            {selected && selected.fields.length > 0 && (
              <div
                className="rounded-xl border p-3 space-y-3"
                style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
              >
                {selected.fields.map((field, fIdx) => (
                  <ComponentArgInput
                    key={field.name ?? fIdx}
                    label={field.name ?? labels.itemLabel.replace('{n}', String(fIdx + 1))}
                    schema={field.schema}
                    value={ev.fields[fIdx] ?? defaultArgValue(field.schema)}
                    onChange={(nextVal) => {
                      const nextFields = [...ev.fields];
                      nextFields[fIdx] = nextVal;
                      onChange({ ...ev, fields: nextFields });
                    }}
                    sourceAccount={sourceAccount}
                    labels={labels}
                    walletNfts={walletNfts}
                    availableNfts={availableNfts}
                    suggestedResource={suggestedResource}
                    disabled={disabled}
                    showRequired={showRequired}
                  />
                ))}
              </div>
            )}
          </div>
        </FieldShell>
      );
    }

    case 'array': {
      const items = Array.isArray(value) ? (value as ArgValue[]) : [];
      const addItem = () => onChange([...items, defaultArgValue(schema.element)]);
      const removeItem = (idx: number) => onChange(items.filter((_, i) => i !== idx));

      return (
        <FieldShell label={label}>
          <div
            className="rounded-xl border p-3 space-y-3"
            style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
          >
            {items.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                {labels.emptyList}
              </p>
            ) : (
              <div className="space-y-2.5">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border p-2.5 space-y-2"
                    style={{ background: 'var(--color-surface)', borderColor: 'var(--color-card-border)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold" style={{ color: 'var(--color-text-muted)' }}>
                        {labels.itemLabel.replace('{n}', String(idx + 1))}
                      </span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeItem(idx)}
                        aria-label={labels.removeItem}
                        title={labels.removeItem}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:opacity-80 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                        {labels.removeItem}
                      </button>
                    </div>
                    <ComponentArgInput
                      label=""
                      schema={schema.element}
                      value={item}
                      onChange={(nextVal) => {
                        const next = [...items];
                        next[idx] = nextVal;
                        onChange(next);
                      }}
                      sourceAccount={sourceAccount}
                      labels={labels}
                      walletNfts={walletNfts}
                      availableNfts={availableNfts}
                      suggestedResource={suggestedResource}
                      disabled={disabled}
                      showRequired={showRequired}
                    />
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={addItem}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors hover:border-[var(--color-primary)]/60 hover:text-[var(--color-primary)] disabled:opacity-40 cursor-pointer"
              style={{
                background: 'var(--color-surface)',
                borderColor: 'var(--color-card-border)',
                color: 'var(--color-text-main)',
              }}
            >
              <Plus className="size-3.5" />
              {labels.addItem}
            </button>
          </div>
        </FieldShell>
      );
    }

    case 'map': {
      const entries = Array.isArray(value) ? (value as MapEntryValue[]) : [];
      const addEntry = () =>
        onChange([
          ...entries,
          { key: defaultArgValue(schema.key), value: defaultArgValue(schema.value) },
        ]);
      const removeEntry = (idx: number) => onChange(entries.filter((_, i) => i !== idx));

      return (
        <FieldShell label={label}>
          <div
            className="rounded-xl border p-3 space-y-3"
            style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
          >
            {entries.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                {labels.emptyList}
              </p>
            ) : (
              <div className="space-y-2.5">
                {entries.map((entry, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border p-2.5 space-y-2.5"
                    style={{ background: 'var(--color-surface)', borderColor: 'var(--color-card-border)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold" style={{ color: 'var(--color-text-muted)' }}>
                        {labels.itemLabel.replace('{n}', String(idx + 1))}
                      </span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeEntry(idx)}
                        aria-label={labels.removeItem}
                        title={labels.removeItem}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:opacity-80 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="size-3" />
                        {labels.removeItem}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <ComponentArgInput
                        label={labels.mapKey}
                        schema={schema.key}
                        value={entry.key}
                        onChange={(nextKey) => {
                          const next = [...entries];
                          next[idx] = { ...entry, key: nextKey };
                          onChange(next);
                        }}
                        sourceAccount={sourceAccount}
                        labels={labels}
                        walletNfts={walletNfts}
                        availableNfts={availableNfts}
                        suggestedResource={suggestedResource}
                        disabled={disabled}
                        showRequired={showRequired}
                      />
                      <ComponentArgInput
                        label={labels.mapValue}
                        schema={schema.value}
                        value={entry.value}
                        onChange={(nextVal) => {
                          const next = [...entries];
                          next[idx] = { ...entry, value: nextVal };
                          onChange(next);
                        }}
                        sourceAccount={sourceAccount}
                        labels={labels}
                        walletNfts={walletNfts}
                        availableNfts={availableNfts}
                        suggestedResource={suggestedResource}
                        disabled={disabled}
                        showRequired={showRequired}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={addEntry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors hover:border-[var(--color-primary)]/60 hover:text-[var(--color-primary)] disabled:opacity-40 cursor-pointer"
              style={{
                background: 'var(--color-surface)',
                borderColor: 'var(--color-card-border)',
                color: 'var(--color-text-main)',
              }}
            >
              <Plus className="size-3.5" />
              {labels.addEntry}
            </button>
          </div>
        </FieldShell>
      );
    }

    case 'tuple': {
      const fields = Array.isArray(value) ? (value as ArgValue[]) : [];
      return (
        <FieldShell label={label} hint={labels.hintTuple}>
          <div
            className="rounded-xl border p-3 space-y-3"
            style={{ background: 'var(--color-bg)', borderColor: 'var(--color-card-border)' }}
          >
            {schema.fields.map((field, idx) => (
              <ComponentArgInput
                key={field.name ?? idx}
                label={field.name ?? labels.itemLabel.replace('{n}', String(idx + 1))}
                schema={field.schema}
                value={fields[idx] ?? defaultArgValue(field.schema)}
                onChange={(nextVal) => {
                  const next = [...fields];
                  next[idx] = nextVal;
                  onChange(next);
                }}
                sourceAccount={sourceAccount}
                labels={labels}
                walletNfts={walletNfts}
                availableNfts={availableNfts}
                suggestedResource={suggestedResource}
                disabled={disabled}
                showRequired={showRequired}
              />
            ))}
          </div>
        </FieldShell>
      );
    }

    case 'raw': {
      const str = typeof value === 'string' ? value : '';
      return (
        <TextField
          label={label}
          value={str}
          onChange={onChange}
          placeholder={rawPlaceholder(schema.typeHint, labels)}
          hint={labels.hintRaw.replace('{type}', schema.typeHint)}
          error={liveError(schema, value, sourceAccount, showRequired, labels)}
          disabled={disabled}
        />
      );
    }
  }
}
