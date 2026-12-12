import commonEn from './locales/common/en.json';
import commonEs from './locales/common/es.json';

import academyEn from '@/features/academy/locales/en.json';
import academyEs from '@/features/academy/locales/es.json';

import blogEn from '@/features/blog/locales/en.json';
import blogEs from '@/features/blog/locales/es.json';

import communityEn from '@/features/community/locales/en.json';
import communityEs from '@/features/community/locales/es.json';

import chatEn from '@/features/chat/locales/en.json';
import chatEs from '@/features/chat/locales/es.json';

import cipherEn from '@/features/cipher/locales/en.json';
import cipherEs from '@/features/cipher/locales/es.json';

import consoleEn from '@/features/console/locales/en.json';
import consoleEs from '@/features/console/locales/es.json';
// The account-security labels are their own file: the console and the dashboard's account cards both draw them.
import consoleSecurityEn from '@/features/console/locales/accountSecurity.en.json';
import consoleSecurityEs from '@/features/console/locales/accountSecurity.es.json';

import dappsEn from '@/features/dapps/locales/en.json';
import dappsEs from '@/features/dapps/locales/es.json';

import dashboardEn from '@/features/dashboard/locales/en.json';
import dashboardEs from '@/features/dashboard/locales/es.json';

import dashboardStakingEn from '@/features/dashboard/staking/locales/en.json';
import dashboardStakingEs from '@/features/dashboard/staking/locales/es.json';

import dashboardExploradorEn from '@/features/dashboard/explorador/locales/en.json';
import dashboardExploradorEs from '@/features/dashboard/explorador/locales/es.json';

import docsEn from '@/features/docs/locales/en.json';
import docsEs from '@/features/docs/locales/es.json';

import forumEn from '@/features/forum/locales/en.json';
import forumEs from '@/features/forum/locales/es.json';

import gamesEn from '@/features/games/locales/en.json';
import gamesEs from '@/features/games/locales/es.json';

import governanceEn from '@/features/governance/locales/en.json';
import governanceEs from '@/features/governance/locales/es.json';
import googleWalletEn from '@/features/google-wallet/locales/en.json';
import googleWalletEs from '@/features/google-wallet/locales/es.json';

import homeEn from '@/features/home/locales/en.json';
import homeEs from '@/features/home/locales/es.json';

import hyperscaleEn from '@/features/hyperscale/locales/en.json';
import hyperscaleEs from '@/features/hyperscale/locales/es.json';

import infrastructureEn from '@/features/infrastructure/locales/en.json';
import infrastructureEs from '@/features/infrastructure/locales/es.json';

import legalEn from '@/features/legal/locales/en.json';
import legalEs from '@/features/legal/locales/es.json';

import radixDaoEn from '@/features/radix-dao/locales/en.json';
import radixDaoEs from '@/features/radix-dao/locales/es.json';

import sealEn from '@/features/seal/locales/en.json';
import sealEs from '@/features/seal/locales/es.json';

import signEn from '@/features/sign/locales/en.json';
import signEs from '@/features/sign/locales/es.json';

type TranslationModule = { seo?: Record<string, unknown> } & Record<string, unknown>;

export const mergeTranslations = (common: TranslationModule, features: TranslationModule[]) => {
  const isObject = (item: unknown): item is Record<string, unknown> => {
    return !!item && typeof item === 'object' && !Array.isArray(item);
  };

  const deepMerge = (target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> => {
    const output = { ...target };
    if (isObject(target) && isObject(source)) {
      Object.keys(source).forEach((key) => {
        if (isObject(source[key])) {
          if (!(key in target)) {
            output[key] = source[key];
          } else {
            output[key] = deepMerge(
              target[key] as Record<string, unknown>,
              source[key] as Record<string, unknown>
            );
          }
        } else {
          output[key] = source[key];
        }
      });
    }
    return output;
  };

  let result = { ...common } as Record<string, unknown>;
  features.forEach((feature) => {
    result = deepMerge(result, feature as Record<string, unknown>);
  });
  return result;
};

const en = mergeTranslations(commonEn, [
  academyEn,
  blogEn,
  chatEn,
  cipherEn,
  communityEn,
  consoleEn,
  consoleSecurityEn,
  dappsEn,
  dashboardEn,
  dashboardStakingEn,
  dashboardExploradorEn,
  docsEn,
  forumEn,
  gamesEn,
  googleWalletEn,
  governanceEn,
  homeEn,
  hyperscaleEn,
  infrastructureEn,
  legalEn,
  radixDaoEn,
  sealEn,
  signEn,
]);

const es = mergeTranslations(commonEs, [
  academyEs,
  blogEs,
  chatEs,
  cipherEs,
  communityEs,
  consoleEs,
  consoleSecurityEs,
  dappsEs,
  dashboardEs,
  dashboardStakingEs,
  dashboardExploradorEs,
  docsEs,
  forumEs,
  gamesEs,
  googleWalletEs,
  governanceEs,
  homeEs,
  hyperscaleEs,
  infrastructureEs,
  legalEs,
  radixDaoEs,
  sealEs,
  signEs,
]);

export type Dictionary = typeof commonEn &
  typeof academyEn &
  typeof blogEn &
  typeof chatEn &
  typeof cipherEn &
  typeof communityEn &
  typeof consoleEn &
  typeof consoleSecurityEn &
  typeof dappsEn &
  typeof dashboardEn &
  typeof dashboardStakingEn &
  typeof dashboardExploradorEn &
  typeof docsEn &
  typeof forumEn &
  typeof gamesEn &
  typeof googleWalletEn &
  typeof governanceEn &
  typeof homeEn &
  typeof hyperscaleEn &
  typeof infrastructureEn &
  typeof legalEn &
  typeof radixDaoEn &
  typeof sealEn &
  typeof signEn;

export const translations = {
  en: en as unknown as Dictionary,
  es: es as unknown as Dictionary,
};

export type FeatureKey =
  | 'academy' | 'blog' | 'chat' | 'cipher' | 'community' | 'console' | 'consoleSecurity' | 'dapps' | 'dashboard'
  | 'dashboardStaking' | 'dashboardExplorador' | 'docs' | 'forum'
  | 'games' | 'googleWallet' | 'governance' | 'home' | 'hyperscale' | 'infrastructure' | 'legal'
  | 'radixDao' | 'seal' | 'sign';

const featureLoaders: Record<'en' | 'es', Record<FeatureKey, () => Promise<{ default: Record<string, unknown> }>>> = {
  en: {
    academy: () => import('@/features/academy/locales/en.json'),
    blog: () => import('@/features/blog/locales/en.json'),
    chat: () => import('@/features/chat/locales/en.json'),
    cipher: () => import('@/features/cipher/locales/en.json'),
    community: () => import('@/features/community/locales/en.json'),
    console: () => import('@/features/console/locales/en.json'),
    consoleSecurity: () => import('@/features/console/locales/accountSecurity.en.json'),
    dapps: () => import('@/features/dapps/locales/en.json'),
    dashboard: () => import('@/features/dashboard/locales/en.json'),
    dashboardStaking: () => import('@/features/dashboard/staking/locales/en.json'),
    dashboardExplorador: () => import('@/features/dashboard/explorador/locales/en.json'),
    docs: () => import('@/features/docs/locales/en.json'),
    forum: () => import('@/features/forum/locales/en.json'),
    games: () => import('@/features/games/locales/en.json'),
    googleWallet: () => import('@/features/google-wallet/locales/en.json'),
    governance: () => import('@/features/governance/locales/en.json'),
    home: () => import('@/features/home/locales/en.json'),
    hyperscale: () => import('@/features/hyperscale/locales/en.json'),
    infrastructure: () => import('@/features/infrastructure/locales/en.json'),
    legal: () => import('@/features/legal/locales/en.json'),
    radixDao: () => import('@/features/radix-dao/locales/en.json'),
    seal: () => import('@/features/seal/locales/en.json'),
    sign: () => import('@/features/sign/locales/en.json'),
  },
  es: {
    academy: () => import('@/features/academy/locales/es.json'),
    blog: () => import('@/features/blog/locales/es.json'),
    chat: () => import('@/features/chat/locales/es.json'),
    cipher: () => import('@/features/cipher/locales/es.json'),
    community: () => import('@/features/community/locales/es.json'),
    console: () => import('@/features/console/locales/es.json'),
    consoleSecurity: () => import('@/features/console/locales/accountSecurity.es.json'),
    dapps: () => import('@/features/dapps/locales/es.json'),
    dashboard: () => import('@/features/dashboard/locales/es.json'),
    dashboardStaking: () => import('@/features/dashboard/staking/locales/es.json'),
    dashboardExplorador: () => import('@/features/dashboard/explorador/locales/es.json'),
    docs: () => import('@/features/docs/locales/es.json'),
    forum: () => import('@/features/forum/locales/es.json'),
    games: () => import('@/features/games/locales/es.json'),
    googleWallet: () => import('@/features/google-wallet/locales/es.json'),
    governance: () => import('@/features/governance/locales/es.json'),
    home: () => import('@/features/home/locales/es.json'),
    hyperscale: () => import('@/features/hyperscale/locales/es.json'),
    infrastructure: () => import('@/features/infrastructure/locales/es.json'),
    legal: () => import('@/features/legal/locales/es.json'),
    radixDao: () => import('@/features/radix-dao/locales/es.json'),
    seal: () => import('@/features/seal/locales/es.json'),
    sign: () => import('@/features/sign/locales/es.json'),
  }
};

export async function loadFeatureDictionaries(
  locale: 'en' | 'es',
  features: FeatureKey[],
): Promise<Dictionary> {
  const common = locale === 'es' ? commonEs : commonEn;
  if (features.length === 0) return common as unknown as Dictionary;
  
  const modules = await Promise.all(
    features.map(f => featureLoaders[locale][f]())
  );
  return mergeTranslations(common, modules.map(m => m.default)) as unknown as Dictionary;
}