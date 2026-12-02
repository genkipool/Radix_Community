import { describe, expect, it } from 'vitest';
import { CONSOLE_TOOL_SLUGS } from '@/features/console/types/console.types';
import {
  GROUP_SEARCH_KEYWORDS,
  isWithinOneEdit,
  matchesConsoleGroup,
  matchesConsoleTool,
  normalizeSearchText,
  TOOL_SEARCH_KEYWORDS,
} from '@/features/console/lib/tool-search';

describe('console tool smart search', () => {
  it('covers every ConsoleToolSlug in TOOL_SEARCH_KEYWORDS', () => {
    for (const slug of CONSOLE_TOOL_SLUGS) {
      expect(TOOL_SEARCH_KEYWORDS[slug]?.trim().length).toBeGreaterThan(0);
    }
    expect(Object.keys(GROUP_SEARCH_KEYWORDS).length).toBeGreaterThanOrEqual(8);
  });

  it('normalizes accents and punctuation and detects 1-edit typos', () => {
    expect(normalizeSearchText('Envío Masivo / Airdrop')).toBe('envio masivo airdrop');
    expect(isWithinOneEdit('hoders', 'holders')).toBe(true);
    expect(isWithinOneEdit('hodlers', 'holders')).toBe(true);
    expect(isWithinOneEdit('houders', 'holders')).toBe(true);
    expect(isWithinOneEdit('abcdef', 'holders')).toBe(false);
  });

  it('finds English queries when UI labels are Spanish and vice versa', () => {
    const spanishLabels = { title: 'Poseedores', description: 'Lista de cuentas con un token' };
    expect(matchesConsoleTool('resource-holders', 'holders', spanishLabels)).toBe(true);
    expect(matchesConsoleTool('resource-holders', 'hoders', spanishLabels)).toBe(true);
    expect(matchesConsoleTool('resource-holders', 'ballenas', spanishLabels)).toBe(true);
    expect(matchesConsoleTool('resource-holders', 'bundles', spanishLabels)).toBe(true);

    const englishLabels = { title: 'Holders', description: 'Every holder of a token' };
    expect(matchesConsoleTool('resource-holders', 'poseedores', englishLabels)).toBe(true);
    expect(matchesConsoleTool('resource-holders', 'conexiones', englishLabels)).toBe(true);
  });

  it('supports accent-insensitive and multi-word bilingual queries', () => {
    expect(matchesConsoleTool('bulk-send', 'envio masivo', { title: 'Bulk send' })).toBe(true);
    expect(matchesConsoleTool('send-transaction', 'enviar transaccion')).toBe(true);
    expect(matchesConsoleTool('account-cleanup', 'limpiar spam')).toBe(true);
    expect(matchesConsoleTool('sign-document', 'firmar pdf')).toBe(true);
    expect(matchesConsoleTool('create-token', 'crear token')).toBe(true);
    expect(matchesConsoleTool('staking', 'unrrelated', { title: 'Staking' })).toBe(false);
    expect(matchesConsoleGroup('assets', 'Activos', 'assets')).toBe(true);
    expect(matchesConsoleGroup('utilities', 'Utilities', 'utilidades')).toBe(true);
  });
});
