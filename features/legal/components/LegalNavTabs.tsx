import Link from 'next/link';
import { LifeBuoy, ShieldCheck, FileText } from 'lucide-react';
import type { LegalCommonCopy, LegalPageKey } from '../types';

interface LegalNavTabsProps {
  locale: string;
  active: LegalPageKey;
  common: LegalCommonCopy;
}

const TAB_CONFIG: Array<{
  key: LegalPageKey;
  href: string;
  icon: typeof LifeBuoy;
}> = [
  { key: 'support', href: '/support', icon: LifeBuoy },
  { key: 'privacy', href: '/privacy', icon: ShieldCheck },
  { key: 'terms', href: '/terms', icon: FileText },
];

export function LegalNavTabs({ locale, active, common }: LegalNavTabsProps) {
  return (
    <nav
      aria-label={common.navLabel}
      className="inline-flex flex-wrap items-center justify-center gap-6 sm:gap-8 border-b border-[var(--color-card-border)] px-2"
    >
      {TAB_CONFIG.map(({ key, href, icon: Icon }) => {
        const isActive = key === active;
        return (
          <Link
            key={key}
            href={`/${locale}${href}`}
            aria-current={isActive ? 'page' : undefined}
            className={`relative inline-flex items-center gap-2 pb-3.5 text-sm font-semibold transition-colors ${
              isActive
                ? 'text-[var(--color-primary)] after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-[var(--color-primary)] after:rounded-full'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'
            }`}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{common.tabs[key]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
