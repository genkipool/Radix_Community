import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Inbox,
  Archive,
  Waves,
  Binary,
  Blocks,
  BadgePlus,
  BookUser,
  Bot,
  Coins,
  Droplets,
  HandCoins,
  FileCode2,
  FileLock2,
  FileSearch,
  FileSignature,
  FlaskConical,
  Gift,
  Undo2,
  Send,
  Users,
  Vault,
  Landmark,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareLock,
  Rocket,
  ScanSearch,
  ShieldCheck,
  ShieldQuestion,
  Settings2,
  Sparkles,
  Stamp,
  Tags,
  Info,
  Wrench,
} from 'lucide-react';
import { RadixIcon } from '@/components/shared/RadixIcon';
import type { ReactNode } from 'react';
import type { ConsoleToolSlug } from '../types/console.types';

/* ─── Tool metadata ───────────────────────────────────────────────────────── */

export interface ConsoleToolMeta {
  slug: ConsoleToolSlug;
  icon: ReactNode;
  gradient: string;
  accentRgb: string;
  /** Tools that build and send wallet transactions need a connected wallet */
  requiresWallet: boolean;
  /** Tools with a collapsible side panel get a wider content column */
  wide?: boolean;
}

export const CONSOLE_TOOLS: Record<ConsoleToolSlug, ConsoleToolMeta> = {
  mcp: {
    slug: 'mcp',
    icon: <Bot className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: false,
    wide: true,
  },
  'send-transaction': {
    slug: 'send-transaction',
    icon: <RadixIcon className="size-5 text-white" strokeColor="currentColor" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '59,130,246',
    requiresWallet: true,
    wide: true,
  },
  'validator-info': {
    slug: 'validator-info',
    icon: <Info className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'lsu-info': {
    slug: 'lsu-info',
    icon: <Layers className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'validator-registration': {
    slug: 'validator-registration',
    icon: <ShieldCheck className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'validator-profile': {
    slug: 'validator-profile',
    icon: <Tags className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'validator-create': {
    slug: 'validator-create',
    icon: <BadgePlus className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'account-deposits': {
    slug: 'account-deposits',
    icon: <Inbox className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '16,185,129',
    requiresWallet: true,
    wide: true,
  },
  'account-migrate': {
    slug: 'account-migrate',
    icon: <ArrowLeftRight className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '16,185,129',
    requiresWallet: true,
    wide: true,
  },
  'account-cleanup': {
    slug: 'account-cleanup',
    icon: <ShieldCheck className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '239,68,68',
    requiresWallet: true,
    wide: true,
  },
  'nft-recovery': {
    slug: 'nft-recovery',
    icon: <LifeBuoy className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '245,158,11',
    requiresWallet: false,
    wide: true,
  },
  'atomic-swap': {
    slug: 'atomic-swap',
    icon: <ArrowLeftRight className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'pool-info': {
    slug: 'pool-info',
    icon: <Info className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-create': {
    slug: 'pool-create',
    icon: <BadgePlus className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-contribute': {
    slug: 'pool-contribute',
    icon: <ArrowDownToLine className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-dex-add': {
    slug: 'pool-dex-add',
    icon: <Droplets className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-dex-swap': {
    slug: 'pool-dex-swap',
    icon: <ArrowLeftRight className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-reserves': {
    slug: 'pool-reserves',
    icon: <HandCoins className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-redeem': {
    slug: 'pool-redeem',
    icon: <ArrowUpFromLine className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-positions': {
    slug: 'pool-positions',
    icon: <HandCoins className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-profile': {
    slug: 'pool-profile',
    icon: <Tags className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'pool-manage': {
    slug: 'pool-manage',
    icon: <Archive className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'resource-holders': {
    slug: 'resource-holders',
    icon: <Users className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    requiresWallet: true,
    wide: true,
  },
  'bulk-send': {
    slug: 'bulk-send',
    icon: <Send className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    requiresWallet: true,
    wide: true,
  },
  'locker-info': {
    slug: 'locker-info',
    icon: <Info className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    requiresWallet: true,
    wide: true,
  },
  'locker-airdrop': {
    slug: 'locker-airdrop',
    icon: <Vault className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    requiresWallet: true,
    wide: true,
  },
  'locker-claim': {
    slug: 'locker-claim',
    icon: <Gift className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    requiresWallet: true,
    wide: true,
  },  'locker-recover': {
    slug: 'locker-recover',
    icon: <Undo2 className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    requiresWallet: true,
    wide: true,
  },


  staking: {
    slug: 'staking',
    icon: <Landmark className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '16,185,129',
    requiresWallet: true,
    wide: true,
  },
  'create-token': {
    slug: 'create-token',
    icon: <Coins className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '251,191,36',
    requiresWallet: true,
  },
  'build-manifest': {
    slug: 'build-manifest',
    icon: <Blocks className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '99,102,241',
    requiresWallet: true,
    wide: true,
  },
  'deploy-package': {
    slug: 'deploy-package',
    icon: <Rocket className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '139,92,246',
    requiresWallet: true,
  },
  'component-info': {
    slug: 'component-info',
    icon: <Info className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
    wide: true,
  },
  'component-panel': {
    slug: 'component-panel',
    icon: <LayoutDashboard className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '6,182,212',
    requiresWallet: true,
  },
  'transaction-manifest': {
    slug: 'transaction-manifest',
    icon: <FileCode2 className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '52,211,153',
    requiresWallet: true,
    wide: true,
  },
  'configure-metadata': {
    slug: 'configure-metadata',
    icon: <Settings2 className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '14,165,233',
    requiresWallet: true,
  },
  'convert-olympia-address': {
    slug: 'convert-olympia-address',
    icon: <ArrowLeftRight className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '244,63,94',
    requiresWallet: false,
  },
  'my-resources': {
    slug: 'my-resources',
    icon: <Sparkles className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '251,191,36',
    requiresWallet: true,
  },
  'sbor-decoder': {
    slug: 'sbor-decoder',
    icon: <Binary className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '100,116,139',
    requiresWallet: false,
  },
  'account-security': {
    slug: 'account-security',
    icon: <ShieldQuestion className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '16,185,129',
    requiresWallet: false,
  },
  'address-utils': {
    slug: 'address-utils',
    icon: <ScanSearch className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '20,184,166',
    requiresWallet: false,
  },
  'address-book': {
    slug: 'address-book',
    icon: <BookUser className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '99,102,241',
    // Local + on-ledger verification only; no wallet connection required.
    requiresWallet: false,
  },
  'crypto-compare': {
    slug: 'crypto-compare',
    icon: <ArrowLeftRight className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '16,185,129',
    requiresWallet: false,
    wide: true,
  },
  faucet: {
    slug: 'faucet',
    icon: <Droplets className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '56,189,248',
    requiresWallet: true,
  },
  'wallet-playground': {
    slug: 'wallet-playground',
    icon: <FlaskConical className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '217,70,239',
    requiresWallet: true,
  },
  'claim-package-royalties': {
    slug: 'claim-package-royalties',
    icon: <Coins className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '234,179,8',
    requiresWallet: true,
  },
  'sign-collection': {
    slug: 'sign-collection',
    icon: <Layers className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '168,85,247',
    requiresWallet: true,
    wide: true,
  },
  'sign-document': {
    slug: 'sign-document',
    icon: <FileSignature className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '236,72,153',
    // Verify works without a wallet; the Sign tab self-gates on connection.
    requiresWallet: false,
    wide: true,
  },
  'sign-audit': {
    slug: 'sign-audit',
    icon: <FileSearch className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '56,189,248',
    // Works both with a connected wallet (all shared accounts) and read-only for external auditors.
    requiresWallet: false,
    wide: true,
  },
  'encrypt-document': {
    slug: 'encrypt-document',
    icon: <FileLock2 className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '34,197,94',
    // Receiving/decrypting works without a wallet; the Encrypt tab self-gates.
    requiresWallet: false,
    wide: true,
  },
  chat: {
    slug: 'chat',
    icon: <MessageSquareLock className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    accentRgb: '14,165,233',
    // Both sides sign, but the tool self-gates with its own explanatory copy.
    requiresWallet: false,
  },
};

/* ─── Sidebar groups ──────────────────────────────────────────────────────── */

export interface ConsoleGroup {
  id: string;
  icon: ReactNode;
  gradient: string;
  tools: ConsoleToolSlug[];
}

export const CONSOLE_GROUPS: ConsoleGroup[] = [
  {
    id: 'ai',
    icon: <Bot className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: ['mcp'],
  },
  {
    id: 'assets',
    icon: <Coins className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: [
      'send-transaction',
      'atomic-swap',
      'bulk-send',
      'lsu-info',
      'create-token',
      'my-resources',
      'account-deposits',
      'account-migrate',
      'account-cleanup',
      'nft-recovery',
      'resource-holders',
      'faucet',
      'claim-package-royalties',
    ],
  },
  {
    // Validator: staking and node-operator tools together.
    id: 'validator',
    icon: <ShieldCheck className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: ['validator-info', 'staking', 'validator-create', 'validator-registration', 'validator-profile'],
  },
  {
    // Pools: the native pool blueprints, one tool per thing a pool lets you
    // do. Who may do it is the engine's call (manager badge, owner badge or
    // anyone), and every form says which one it needs.
    id: 'pools',
    icon: <Waves className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: ['pool-info', 'pool-positions', 'pool-dex-swap', 'pool-dex-add', 'pool-create', 'pool-contribute', 'pool-reserves', 'pool-redeem', 'pool-profile', 'pool-manage'],
  },
  {
    // Locker: the native AccountLocker, from both sides. The badge holder
    // airdrops into it; each recipient claims what it keeps for them.
    id: 'locker',
    icon: <Vault className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: ['locker-info', 'locker-airdrop', 'locker-claim', 'locker-recover'],
  },
  {
    id: 'deploy',
    icon: <Rocket className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: ['build-manifest', 'transaction-manifest', 'deploy-package', 'component-info', 'component-panel'],
  },
  {
    // Radix Seal: the self-custody suite (sign, encrypt, chat) that all share
    // the same wallet-derived trust model.
    id: 'radix-seal',
    icon: <Stamp className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: ['sign-collection', 'sign-document', 'sign-audit', 'encrypt-document', 'chat'],
  },
  {
    id: 'utilities',
    icon: <Wrench className="size-5" />,
    gradient: 'from-[var(--color-gradient-start)] to-[var(--color-gradient-end)]',
    tools: [
      'configure-metadata',
      'account-security',
      'address-utils',
      'address-book',
      'crypto-compare',
      'sbor-decoder',
      'convert-olympia-address',
      'wallet-playground',
    ],
  },
];

/** Tools highlighted on the console landing page. */
export const FEATURED_TOOL_SLUGS: ConsoleToolSlug[] = [
  'send-transaction',
  'build-manifest',
  'component-panel',
  'create-token',
];

export const groupForTool = (slug: ConsoleToolSlug): ConsoleGroup =>
  CONSOLE_GROUPS.find((group) => group.tools.includes(slug)) ?? CONSOLE_GROUPS[0];
