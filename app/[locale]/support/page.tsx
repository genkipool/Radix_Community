import type { Metadata } from 'next';
import { CheckCircle2 } from 'lucide-react';
import { getFeatureDictionary, type Locale } from '@/i18n/dictionaries';
import { DictionaryEnricher } from '@/context/LanguageContext';
import { ContentHero } from '@/components/layout/ContentHero';
import { buildMetadata } from '@/lib/seo';
import {
  LegalNavTabs,
  SupportPageClient,
  type LegalCommonCopy,
  type SupportPageCopy,
} from '@/features/legal';

export async function generateStaticParams() {
  return [{ locale: 'en' }, { locale: 'es' }];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getFeatureDictionary(locale as Locale, ['legal']);

  return buildMetadata({
    locale,
    pathname: '/support',
    title: t.seo.support.title,
    description: t.seo.support.description,
    keywords: t.seo.support.keywords,
  });
}

export default async function SupportPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = (locale === 'es' ? 'es' : 'en') as Locale;
  const t = await getFeatureDictionary(safeLocale, ['legal']);
  const common = t.legal.common as LegalCommonCopy;
  const support = t.legal.support as SupportPageCopy;

  return (
    <div id="top" className="w-full">
      <DictionaryEnricher partial={t} />
      <ContentHero
        brandName={support.heroBrand}
        title={support.heroTitle}
        subtitle={support.heroSubtitle}
        heroPadding="pt-32 pb-12"
        actions={
          <div className="flex flex-col items-center gap-5">
            <LegalNavTabs locale={safeLocale} active="support" common={common} />
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[var(--color-text-muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-main)]">
                <CheckCircle2 className="size-4 text-[var(--color-accent)]" aria-hidden="true" />
                {common.verifiedBadge}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {common.lastUpdatedLabel}: <strong className="text-[var(--color-text-main)]">{common.lastUpdatedDate}</strong>
              </span>
            </div>
          </div>
        }
      />
      <SupportPageClient locale={safeLocale} common={common} support={support} />
    </div>
  );
}
