import type { Metadata } from 'next';
import { getFeatureDictionary, type Locale } from '@/i18n/dictionaries';
import { DictionaryEnricher } from '@/context/LanguageContext';
import { buildMetadata } from '@/lib/seo';
import {
  LegalDocumentLayout,
  type LegalCommonCopy,
  type LegalDocumentCopy,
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
    pathname: '/terms',
    title: t.seo.terms.title,
    description: t.seo.terms.description,
    keywords: t.seo.terms.keywords,
  });
}

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = (locale === 'es' ? 'es' : 'en') as Locale;
  const t = await getFeatureDictionary(safeLocale, ['legal']);

  return (
    <>
      <DictionaryEnricher partial={t} />
      <LegalDocumentLayout
        locale={safeLocale}
        pageKey="terms"
        common={t.legal.common as LegalCommonCopy}
        document={t.legal.terms as LegalDocumentCopy}
      />
    </>
  );
}
