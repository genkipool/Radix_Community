export type LegalPageKey = 'support' | 'privacy' | 'terms';

export type SupportCategoryKey =
  | 'general'
  | 'bug'
  | 'wallet'
  | 'seal'
  | 'privacy'
  | 'security';

export type FaqCategoryKey =
  | 'wallet'
  | 'staking'
  | 'seal'
  | 'developers'
  | 'general';

export interface LegalCommonCopy {
  brand: string;
  lastUpdatedLabel: string;
  lastUpdatedDate: string;
  effectiveLabel: string;
  tocTitle: string;
  navLabel: string;
  tabs: Record<LegalPageKey, string>;
  verifiedBadge: string;
  operatorNote: string;
  backToTop: string;
  questionsTitle: string;
  questionsBody: string;
  questionsCta: string;
  sourceCodeCta: string;
}

export interface LegalSummaryCard {
  title: string;
  body: string;
}

export interface LegalTable {
  headers: string[];
  rows: string[][];
}

export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  table?: LegalTable;
}

export interface LegalDocumentCopy {
  badge: string;
  heroBrand: string;
  heroTitle: string;
  heroSubtitle: string;
  summaryCards: LegalSummaryCard[];
  sections: LegalSection[];
}

export interface SupportChannel {
  id: string;
  badge: string;
  title: string;
  description: string;
  actionLabel: string;
  href: string;
  external: boolean;
}

export interface SupportFaq {
  category: FaqCategoryKey;
  question: string;
  answer: string;
}

export interface SupportFormCopy {
  title: string;
  subtitle: string;
  categoryLabel: string;
  categories: Record<SupportCategoryKey, string>;
  emailLabel: string;
  emailPlaceholder: string;
  pageLabel: string;
  pagePlaceholder: string;
  messageLabel: string;
  messagePlaceholder: string;
  charCount: string;
  submit: string;
  sending: string;
  successTitle: string;
  successBody: string;
  sendAnother: string;
  errors: {
    errorInvalidInput: string;
    errorRateLimited: string;
    errorApi: string;
    errorGeneric: string;
  };
  emailSubjectPrefix: string;
  emailMetaCategory: string;
  emailMetaSender: string;
  emailMetaContext: string;
  emailMetaLocale: string;
}

export interface SupportPageCopy {
  badge: string;
  heroBrand: string;
  heroTitle: string;
  heroSubtitle: string;
  scamAlert: {
    title: string;
    body: string;
  };
  quickStats: Array<{ label: string; value: string }>;
  channelsTitle: string;
  channelsSubtitle: string;
  channels: SupportChannel[];
  faqTitle: string;
  faqSubtitle: string;
  faqAllCategory: string;
  faqCategories: Record<FaqCategoryKey, string>;
  faqs: SupportFaq[];
  security: {
    title: string;
    body: string;
    checklist: string[];
  };
  form: SupportFormCopy;
}
