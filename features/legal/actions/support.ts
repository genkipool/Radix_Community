'use server';

import { z } from 'zod';
import { headers } from 'next/headers';
import { sendEmail } from '@/services/mail/resend';
import { getFeatureDictionary, type Locale } from '@/i18n/dictionaries';
import { getSessionFromCookies } from '@/lib/auth/session';
import { RATE_LIMITS, clientIp, rateLimit } from '@/lib/rateLimit';
import type { SupportCategoryKey } from '../types';

const SUPPORT_CATEGORIES: readonly [SupportCategoryKey, ...SupportCategoryKey[]] = [
  'general',
  'bug',
  'wallet',
  'seal',
  'privacy',
  'security',
];

const supportSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES),
  email: z.string().trim().email(),
  context: z.string().trim().max(300).optional().default(''),
  message: z.string().trim().min(10).max(2000),
});

export interface SupportFormInput {
  category: SupportCategoryKey;
  email: string;
  context?: string;
  message: string;
  lang: Locale;
}

export type SupportActionError =
  | 'errorInvalidInput'
  | 'errorRateLimited'
  | 'errorApi'
  | 'errorGeneric';

export type SupportActionResult =
  | { success: true }
  | { success: false; error: SupportActionError };

/**
 * Delivers a support or privacy request to radixgenkipool@gmail.com via Resend.
 * Rate-limited with RATE_LIMITS.contact (5 requests/hour per IP).
 */
export async function sendSupportMessage(
  formData: SupportFormInput,
): Promise<SupportActionResult> {
  await getSessionFromCookies();

  const rate = await rateLimit(RATE_LIMITS.contact, clientIp(await headers()));
  if (!rate.allowed) {
    return { success: false, error: 'errorRateLimited' };
  }

  try {
    const { lang, ...raw } = formData;
    const validated = supportSchema.safeParse(raw);
    if (!validated.success) {
      return { success: false, error: 'errorInvalidInput' };
    }

    const { category, email, context, message } = validated.data;
    const dict = await getFeatureDictionary(lang, ['legal']);
    const formCopy = dict.legal.support.form;
    const categoryLabel = formCopy.categories[category];

    const lines = [
      message,
      '',
      '---',
      `${formCopy.emailMetaCategory}: ${categoryLabel}`,
      `${formCopy.emailMetaSender}: ${email}`,
      ...(context ? [`${formCopy.emailMetaContext}: ${context}`] : []),
      `${formCopy.emailMetaLocale}: ${lang}`,
    ];

    const result = await sendEmail({
      to: 'radixgenkipool@gmail.com',
      replyTo: email,
      subject: `${formCopy.emailSubjectPrefix} [${categoryLabel}] ${email}`,
      text: lines.join('\n'),
    });

    if (!result.success) {
      return { success: false, error: result.error ?? 'errorGeneric' };
    }

    return { success: true };
  } catch {
    return { success: false, error: 'errorGeneric' };
  }
}
