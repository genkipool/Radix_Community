'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Github,
  LifeBuoy,
  Mail,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type { Locale } from '@/i18n/dictionaries';
import { sendSupportMessage, type SupportActionError } from '../actions/support';
import type {
  FaqCategoryKey,
  LegalCommonCopy,
  SupportCategoryKey,
  SupportPageCopy,
} from '../types';

interface SupportPageClientProps {
  locale: Locale;
  common: LegalCommonCopy;
  support: SupportPageCopy;
}

const CHANNEL_ICONS: Record<string, typeof Mail> = {
  email: Mail,
  github: Github,
  discord: MessageSquare,
  telegram: Send,
  forum: MessageSquare,
  docs: BookOpen,
};

const FAQ_CATEGORY_KEYS: FaqCategoryKey[] = [
  'wallet',
  'staking',
  'seal',
  'developers',
  'general',
];

const SUPPORT_CATEGORY_KEYS: SupportCategoryKey[] = [
  'general',
  'bug',
  'wallet',
  'seal',
  'privacy',
  'security',
];

export function SupportPageClient({
  locale,
  support,
}: SupportPageClientProps) {
  const [selectedFaqCategory, setSelectedFaqCategory] = useState<'all' | FaqCategoryKey>('all');

  const [category, setCategory] = useState<SupportCategoryKey>('general');
  const [email, setEmail] = useState('');
  const [context, setContext] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorKey, setErrorKey] = useState<SupportActionError | null>(null);

  const filteredFaqs =
    selectedFaqCategory === 'all'
      ? support.faqs
      : support.faqs.filter((item) => item.category === selectedFaqCategory);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorKey(null);

    if (!email.trim() || message.trim().length < 10 || message.trim().length > 2000) {
      setErrorKey('errorInvalidInput');
      return;
    }

    setSubmitting(true);
    try {
      const result = await sendSupportMessage({
        category,
        email: email.trim(),
        context: context.trim(),
        message: message.trim(),
        lang: locale,
      });

      if (result.success) {
        setSubmitted(true);
        setEmail('');
        setContext('');
        setMessage('');
      } else {
        setErrorKey(result.error);
      }
    } catch {
      setErrorKey('errorGeneric');
    } finally {
      setSubmitting(false);
    }
  };

  const formatChannelHref = (href: string, external: boolean) => {
    if (external || href.startsWith('mailto:') || href.startsWith('http')) {
      return href;
    }
    return `/${locale}${href.startsWith('/') ? href : `/${href}`}`;
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-12 space-y-20 pb-28">
      {/* Subtle left-accented anti-scam notice + verified stat strip */}
      <div className="space-y-10">
        <section
          role="note"
          className="border-l-2 border-amber-500 bg-gradient-to-r from-amber-500/10 to-transparent pl-5 sm:pl-6 py-4 pr-4 flex items-start gap-3.5"
        >
          <AlertTriangle className="size-5 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="max-w-4xl">
            <h2 className="text-sm sm:text-[15px] font-bold text-[var(--color-text-main)] mb-1">
              {support.scamAlert.title}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
              {support.scamAlert.body}
            </p>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-[var(--color-card-border)] divide-y sm:divide-y-0 lg:divide-x divide-[var(--color-card-border)]">
          {support.quickStats.map((stat) => (
            <div key={stat.label} className="py-5 sm:px-6 first:sm:pl-0 last:lg:pr-0">
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--color-text-muted)] opacity-75 mb-1">
                {stat.label}
              </p>
              <p className="text-sm sm:text-[15px] font-bold text-[var(--color-text-main)] break-all">
                {stat.value}
              </p>
            </div>
          ))}
        </section>
      </div>

      {/* Verified Support Channels — open 2-column hairline directory */}
      <section id="channels" className="scroll-mt-28">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-main)] tracking-tight mb-2">
            {support.channelsTitle}
          </h2>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)] leading-relaxed">
            {support.channelsSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 border-t border-[var(--color-card-border)]">
          {support.channels.map((channel, index) => {
            const Icon = CHANNEL_ICONS[channel.id] ?? LifeBuoy;
            const resolvedHref = formatChannelHref(channel.href, channel.external);
            const isInternalRoute = !channel.external && channel.href.startsWith('/');
            const isRightColumn = index % 2 === 1;

            const innerContent = (
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="mt-0.5 text-[var(--color-primary)] shrink-0">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
                      <h3 className="text-base font-bold text-[var(--color-text-main)] group-hover:text-[var(--color-primary)] transition-colors">
                        {channel.title}
                      </h3>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] opacity-70">
                        {channel.badge}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--color-text-muted)] leading-relaxed mb-3">
                      {channel.description}
                    </p>
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-primary)] break-all">
                      <span>{channel.actionLabel}</span>
                      <ArrowUpRight
                        className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </div>
              </div>
            );

            const rowClasses = `group block py-7 border-b border-[var(--color-card-border)] transition-colors hover:bg-[var(--color-surface)]/40 ${
              isRightColumn ? 'md:pl-10 md:border-l' : 'md:pr-10'
            }`;

            return isInternalRoute ? (
              <Link key={channel.id} href={resolvedHref} className={rowClasses}>
                {innerContent}
              </Link>
            ) : (
              <a
                key={channel.id}
                href={resolvedHref}
                target={channel.external ? '_blank' : undefined}
                rel={channel.external ? 'noopener noreferrer' : undefined}
                className={rowClasses}
              >
                {innerContent}
              </a>
            );
          })}
        </div>
      </section>

      {/* FAQ Section — open hairline accordion */}
      <section id="faq" className="scroll-mt-28 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
        <div className="lg:col-span-4 lg:sticky lg:top-28">
          <h2 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-main)] tracking-tight mb-2">
            {support.faqTitle}
          </h2>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)] leading-relaxed mb-6">
            {support.faqSubtitle}
          </p>

          <div className="flex flex-wrap lg:flex-col items-start gap-1.5 lg:border-l lg:border-[var(--color-card-border)]">
            <button
              type="button"
              onClick={() => setSelectedFaqCategory('all')}
              aria-pressed={selectedFaqCategory === 'all'}
              className={`px-3 py-1.5 lg:px-0 lg:pl-4 lg:-ml-px lg:border-l-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                selectedFaqCategory === 'all'
                  ? 'text-[var(--color-primary)] lg:border-[var(--color-primary)] underline lg:no-underline underline-offset-4'
                  : 'text-[var(--color-text-muted)] lg:border-transparent hover:text-[var(--color-text-main)]'
              }`}
            >
              {support.faqAllCategory}
            </button>
            {FAQ_CATEGORY_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedFaqCategory(key)}
                aria-pressed={selectedFaqCategory === key}
                className={`px-3 py-1.5 lg:px-0 lg:pl-4 lg:-ml-px lg:border-l-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  selectedFaqCategory === key
                    ? 'text-[var(--color-primary)] lg:border-[var(--color-primary)] underline lg:no-underline underline-offset-4'
                    : 'text-[var(--color-text-muted)] lg:border-transparent hover:text-[var(--color-text-main)]'
                }`}
              >
                {support.faqCategories[key]}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 border-y border-[var(--color-card-border)] divide-y divide-[var(--color-card-border)]">
          {filteredFaqs.map((faq) => (
            <details key={faq.question} className="group">
              <summary className="list-none cursor-pointer py-5 flex items-center justify-between gap-4 text-left font-semibold text-sm sm:text-[15px] text-[var(--color-text-main)] hover:text-[var(--color-primary)] transition-colors">
                <span>{faq.question}</span>
                <ChevronDown
                  className="size-4 shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="pb-6 pr-6 text-sm text-[var(--color-text-muted)] leading-[1.8]">
                {faq.answer}
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* Contact Form + Responsible Security Disclosure — open editorial split */}
      <section
        id="contact"
        className="scroll-mt-28 border-t border-[var(--color-card-border)] pt-16 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start"
      >
        <div className="lg:col-span-7">
          <h2 className="text-2xl sm:text-3xl font-bold text-[var(--color-text-main)] tracking-tight mb-2">
            {support.form.title}
          </h2>
          <p className="text-sm text-[var(--color-text-muted)] mb-8 leading-relaxed max-w-xl">
            {support.form.subtitle}
          </p>

          {submitted ? (
            <div className="border-l-2 border-emerald-500 pl-6 py-2 space-y-4">
              <div className="flex items-center gap-2.5 text-emerald-500">
                <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
                <h3 className="text-lg font-bold text-[var(--color-text-main)]">
                  {support.form.successTitle}
                </h3>
              </div>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                {support.form.successBody}
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
              >
                {support.form.sendAnother}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="support-category"
                    className="block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--color-text-muted)] mb-2"
                  >
                    {support.form.categoryLabel}
                  </label>
                  <select
                    id="support-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportCategoryKey)}
                    className="w-full rounded-lg bg-transparent border border-[var(--color-card-border)] px-3.5 py-2.5 text-sm text-[var(--color-text-main)] focus:outline-none focus:border-[var(--color-primary)] transition-colors"
                  >
                    {SUPPORT_CATEGORY_KEYS.map((key) => (
                      <option key={key} value={key} className="bg-[var(--color-surface)] text-[var(--color-text-main)]">
                        {support.form.categories[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="support-email"
                    className="block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--color-text-muted)] mb-2"
                  >
                    {support.form.emailLabel}
                  </label>
                  <input
                    id="support-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={support.form.emailPlaceholder}
                    className="w-full rounded-lg bg-transparent border border-[var(--color-card-border)] px-3.5 py-2.5 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]/60 focus:outline-none focus:border-[var(--color-primary)] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="support-context"
                  className="block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--color-text-muted)] mb-2"
                >
                  {support.form.pageLabel}
                </label>
                <input
                  id="support-context"
                  type="text"
                  maxLength={300}
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  placeholder={support.form.pagePlaceholder}
                  className="w-full rounded-lg bg-transparent border border-[var(--color-card-border)] px-3.5 py-2.5 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]/60 focus:outline-none focus:border-[var(--color-primary)] transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="support-message"
                    className="block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--color-text-muted)]"
                  >
                    {support.form.messageLabel}
                  </label>
                  <span className="font-mono text-xs text-[var(--color-text-muted)] opacity-75">
                    {support.form.charCount.replace('{count}', String(message.length))}
                  </span>
                </div>
                <textarea
                  id="support-message"
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={support.form.messagePlaceholder}
                  className="w-full rounded-lg bg-transparent border border-[var(--color-card-border)] px-3.5 py-2.5 text-sm text-[var(--color-text-main)] placeholder:text-[var(--color-text-muted)]/60 focus:outline-none focus:border-[var(--color-primary)] transition-colors resize-y"
                />
              </div>

              {errorKey && (
                <p
                  role="alert"
                  className="border-l-2 border-red-500 pl-4 py-1 text-sm text-red-400"
                >
                  {support.form.errors[errorKey]}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[var(--color-primary)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                <Send className="size-4" aria-hidden="true" />
                <span>{submitting ? support.form.sending : support.form.submit}</span>
              </button>
            </form>
          )}
        </div>

        <aside className="lg:col-span-5 lg:border-l lg:border-[var(--color-card-border)] lg:pl-12 space-y-5">
          <div className="flex items-center gap-2.5 text-[var(--color-primary)]">
            <ShieldAlert className="size-5 shrink-0" aria-hidden="true" />
            <h2 className="text-xl font-bold text-[var(--color-text-main)] tracking-tight">
              {support.security.title}
            </h2>
          </div>

          <p className="text-sm text-[var(--color-text-muted)] leading-[1.8]">
            {support.security.body}
          </p>

          <ul className="space-y-3 pt-2 border-t border-[var(--color-card-border)]">
            {support.security.checklist.map((item, idx) => (
              <li
                key={item}
                className="flex items-start gap-3 text-sm text-[var(--color-text-muted)] leading-relaxed pt-2"
              >
                <span className="font-mono text-xs font-bold text-[var(--color-primary)] pt-0.5 shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </aside>
      </section>
    </div>
  );
}
