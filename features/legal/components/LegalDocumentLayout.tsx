import Link from 'next/link';
import {
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { ContentHero } from '@/components/layout/ContentHero';
import { LegalNavTabs } from './LegalNavTabs';
import type { LegalCommonCopy, LegalDocumentCopy, LegalPageKey } from '../types';

interface LegalDocumentLayoutProps {
  locale: string;
  pageKey: Exclude<LegalPageKey, 'support'>;
  common: LegalCommonCopy;
  document: LegalDocumentCopy;
}

export function LegalDocumentLayout({
  locale,
  pageKey,
  common,
  document,
}: LegalDocumentLayoutProps) {
  return (
    <div id="top" className="w-full pb-28">
      <ContentHero
        brandName={document.heroBrand}
        title={document.heroTitle}
        subtitle={document.heroSubtitle}
        heroPadding="pt-32 pb-10"
        actions={
          <div className="flex flex-col items-center gap-6">
            <LegalNavTabs locale={locale} active={pageKey} common={common} />
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs sm:text-sm text-[var(--color-text-muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-main)]">
                <CheckCircle2 className="size-4 text-[var(--color-accent)]" aria-hidden="true" />
                {common.verifiedBadge}
              </span>
              <span aria-hidden="true" className="opacity-40">·</span>
              <span>
                {common.lastUpdatedLabel}:{' '}
                <strong className="font-semibold text-[var(--color-text-main)]">
                  {common.lastUpdatedDate}
                </strong>
              </span>
            </div>
            <p className="text-xs text-[var(--color-text-muted)] opacity-75">
              {common.operatorNote}
            </p>
          </div>
        }
      />

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12">
        {/* Open editorial key-principles strip (hairlines, no boxes) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-[var(--color-card-border)] divide-y sm:divide-y-0 lg:divide-x divide-[var(--color-card-border)] mb-16">
          {document.summaryCards.map((card, index) => (
            <div
              key={card.title}
              className="py-6 sm:px-6 first:sm:pl-0 last:lg:pr-0"
            >
              <span className="block font-mono text-[11px] font-bold tracking-widest text-[var(--color-primary)] mb-2">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h2 className="text-sm font-bold text-[var(--color-text-main)] mb-1.5 leading-snug">
                {card.title}
              </h2>
              <p className="text-xs sm:text-[13px] text-[var(--color-text-muted)] leading-relaxed">
                {card.body}
              </p>
            </div>
          ))}
        </section>

        {/* Main 2-column editorial layout: floating left-rail TOC + open prose */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          <aside className="lg:col-span-3 lg:sticky lg:top-28">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[var(--color-text-muted)] opacity-70 mb-4">
              {common.tocTitle}
            </p>
            <ul className="border-l border-[var(--color-card-border)] space-y-1">
              {document.sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="block -ml-px border-l-2 border-transparent pl-4 py-1.5 text-[13px] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:border-[var(--color-primary)] transition-colors leading-snug"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-6 pl-4">
              <a
                href="#top"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:opacity-80 transition-opacity"
              >
                <ArrowUp className="size-3.5" aria-hidden="true" />
                <span>{common.backToTop}</span>
              </a>
            </div>
          </aside>

          <article className="lg:col-span-9 divide-y divide-[var(--color-card-border)]">
            {document.sections.map((section, idx) => (
              <section
                key={section.id}
                id={section.id}
                className={`scroll-mt-28 ${idx === 0 ? 'pb-12' : 'py-12'}`}
              >
                <h2 className="text-xl sm:text-2xl font-bold text-[var(--color-text-main)] mb-5 tracking-tight">
                  {section.title}
                </h2>

                <div className="space-y-4 text-[15px] text-[var(--color-text-muted)] leading-[1.8] max-w-3xl">
                  {section.paragraphs.map((paragraph, pIdx) => (
                    <p key={pIdx}>{paragraph}</p>
                  ))}
                </div>

                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-6 space-y-3.5 max-w-3xl border-l border-[var(--color-card-border)] pl-5">
                    {section.bullets.map((bullet, bIdx) => (
                      <li
                        key={bIdx}
                        className="text-[14px] sm:text-[15px] text-[var(--color-text-muted)] leading-[1.75]"
                      >
                        {bullet}
                      </li>
                    ))}
                  </ul>
                )}

                {section.table && (
                  <div className="mt-8 overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm border-y border-[var(--color-card-border)]">
                      <thead>
                        <tr className="border-b border-[var(--color-card-border)]">
                          {section.table.headers.map((header) => (
                            <th
                              key={header}
                              scope="col"
                              className="py-3.5 pr-6 first:pl-0 last:pr-0 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--color-text-muted)]"
                            >
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-card-border)]">
                        {section.table.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="align-top transition-colors hover:bg-[var(--color-surface)]/50"
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className={`py-4 pr-6 first:pl-0 last:pr-0 leading-relaxed ${
                                  cIdx === 0
                                    ? 'font-mono text-[13px] font-semibold text-[var(--color-text-main)] whitespace-nowrap sm:whitespace-normal'
                                    : 'text-[14px] text-[var(--color-text-muted)]'
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))}

            {/* Clean editorial footer band */}
            <div className="pt-12 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="max-w-xl">
                <h2 className="text-lg font-bold text-[var(--color-text-main)] mb-2">
                  {common.questionsTitle}
                </h2>
                <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                  {common.questionsBody}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-6 shrink-0">
                <Link
                  href={`/${locale}/support`}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-primary)] hover:opacity-80 transition-opacity group"
                >
                  <span>{common.questionsCta}</span>
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <a
                  href="https://github.com/genkipool/Radix_Community"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors"
                >
                  <span>{common.sourceCodeCta}</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
