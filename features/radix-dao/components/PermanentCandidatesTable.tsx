import Link from 'next/link';
import { ArrowUpRight, Crown, ExternalLink, Shield } from 'lucide-react';
import { FadeIn } from '@/components/ui/FadeIn';
import { DAO_PERMANENT_CANDIDATES } from '../data/radixDaoData';
import type { DaoCopy, DaoElectionGrade, DaoElectionOutcome, DaoPermanentCandidate } from '../types/radixDao.types';
import { DaoStatusBadge } from './DaoStatusBadge';

interface PermanentCandidatesTableProps {
  people: DaoCopy['people'];
  locale: string;
}

const OUTCOME_GROUPS: readonly DaoElectionOutcome[] = ['elected', 'reserve', 'not_elected'];

const RANK_TEXT_TONE: Record<DaoElectionOutcome, string> = {
  elected: 'text-[var(--color-primary)]',
  reserve: 'text-[var(--color-secondary)]',
  not_elected: 'text-[var(--color-text-muted)]',
};

const GRADE_DOT_COLOR: Record<DaoElectionGrade, string> = {
  excellent: 'bg-emerald-500',
  very_good: 'bg-teal-400',
  good: 'bg-[var(--color-primary)]',
  acceptable: 'bg-amber-400',
  poor: 'bg-rose-500',
};

const GROUP_HEADER_TONE: Record<DaoElectionOutcome, string> = {
  elected: 'text-[var(--color-accent)]',
  reserve: 'text-[var(--color-secondary)]',
  not_elected: 'text-[var(--color-text-muted)]',
};

function GroupHeaderContent({ outcome, people }: { outcome: DaoElectionOutcome; people: DaoCopy['people'] }) {
  return (
    <div className={`inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest ${GROUP_HEADER_TONE[outcome]}`}>
      {outcome === 'elected' && <Crown className="size-3.5 shrink-0" aria-hidden="true" />}
      {outcome === 'reserve' && <Shield className="size-3.5 shrink-0" aria-hidden="true" />}
      <span>{people.candidateGroups[outcome]}</span>
    </div>
  );
}

function OutcomePill({ candidate, people }: { candidate: DaoPermanentCandidate; people: DaoCopy['people'] }) {
  if (candidate.outcome === 'elected') {
    return (
      <DaoStatusBadge variant="accent" size="sm" className="gap-1 whitespace-nowrap" title={people.candidateOutcomes.electedTip}>
        <Crown className="size-3 shrink-0" aria-hidden="true" />
        <span>{people.candidateOutcomes.elected}</span>
      </DaoStatusBadge>
    );
  }
  if (candidate.outcome === 'reserve') {
    return (
      <DaoStatusBadge variant="secondary" size="sm" className="gap-1 whitespace-nowrap" title={people.candidateOutcomes.reserveTip}>
        <Shield className="size-3 shrink-0" aria-hidden="true" />
        <span>{people.candidateOutcomes.reserve}</span>
      </DaoStatusBadge>
    );
  }
  return (
    <DaoStatusBadge variant="neutral" size="sm" className="whitespace-nowrap" title={people.candidateOutcomes.not_electedTip}>
      <span>{people.candidateOutcomes.not_elected}</span>
    </DaoStatusBadge>
  );
}

function GradeBadge({ grade, people }: { grade: DaoElectionGrade; people: DaoCopy['people'] }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-main)] whitespace-nowrap">
      <span className={`size-2 rounded-full shrink-0 ${GRADE_DOT_COLOR[grade]}`} aria-hidden="true" />
      <span>{people.candidateGrades[grade]}</span>
    </span>
  );
}

function CandidateHandle({ handle }: { handle: string }) {
  const cls = 'font-mono text-[11px] text-[var(--color-text-muted)]';
  if (!handle.startsWith('@')) {
    return <span className={cls}>{handle}</span>;
  }
  return (
    <a
      href={`https://t.me/${handle.slice(1)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`${cls} hover:text-[var(--color-secondary)] hover:underline transition-colors`}
    >
      {handle}
    </a>
  );
}

export function PermanentCandidatesTable({ people, locale }: PermanentCandidatesTableProps) {
  const groups = OUTCOME_GROUPS.map((outcome) => ({
    outcome,
    items: DAO_PERMANENT_CANDIDATES.filter((c) => c.outcome === outcome),
  })).filter((g) => g.items.length > 0);

  return (
    <div>
      <FadeIn className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
        <div className="space-y-2 max-w-3xl">
          <h3 className="text-2xl font-bold text-[var(--color-text-main)]">
            {people.candidatesTitle}
          </h3>
          <p className="text-sm sm:text-base text-[var(--color-text-muted)] leading-relaxed">
            {people.candidatesDesc}
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-col lg:items-end gap-2 shrink-0">
          <DaoStatusBadge variant="primary" size="sm">
            {people.candidatesBadge}
          </DaoStatusBadge>
          <Link
            href={`/${locale}/governance/radix-dao/election/1?tab=results`}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--color-secondary)] hover:underline"
          >
            <span>{people.tc4Cta}</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </FadeIn>

      {/* Mobile stacked layout (< md) */}
      <div className="md:hidden space-y-5">
        {groups.map(({ outcome, items }) => (
          <div key={outcome} className="space-y-2">
            <div className="px-1">
              <GroupHeaderContent outcome={outcome} people={people} />
            </div>
            <ul className="rounded-2xl border border-[var(--color-card-border)] bg-[var(--color-card-bg)] divide-y divide-[var(--color-card-border)] overflow-hidden">
              {items.map((candidate) => {
                const profile = people.candidates[candidate.id as keyof typeof people.candidates] ?? '';
                return (
                  <li key={candidate.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className={`font-mono text-xs font-bold tabular-nums shrink-0 ${RANK_TEXT_TONE[candidate.outcome]}`}>
                          #{candidate.rank}
                        </span>
                        <span
                          title={candidate.isCurrentTrac ? people.candidateTracTitle : undefined}
                          className={`text-sm font-bold text-[var(--color-text-main)] leading-snug ${candidate.isCurrentTrac ? 'cursor-help' : ''}`}
                        >
                          {candidate.name}
                        </span>
                      </div>
                      <div className="shrink-0">
                        <OutcomePill candidate={candidate} people={people} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                      <GradeBadge grade={candidate.grade} people={people} />
                      {candidate.handle && <CandidateHandle handle={candidate.handle} />}
                    </div>

                    <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                      {profile}
                    </p>

                    <div className="flex justify-end pt-0.5">
                      <a
                        href={candidate.threadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-secondary)] hover:underline"
                      >
                        <span>{people.candidateViewThread}</span>
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {/* Desktop table (md+) */}
      <div className="hidden md:block rounded-2xl border border-[var(--color-card-border)] bg-[var(--color-card-bg)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[var(--color-card-border)] bg-[var(--color-surface)] text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)]">
                <th scope="col" className="py-3 px-4 text-center w-14">
                  {people.candidatesHeaders.number}
                </th>
                <th scope="col" className="py-3 px-4 w-56">
                  {people.candidatesHeaders.candidate}
                </th>
                <th scope="col" className="py-3 px-4 w-32">
                  {people.candidatesHeaders.grade}
                </th>
                <th scope="col" className="py-3 px-4 w-36">
                  {people.candidatesHeaders.status}
                </th>
                <th scope="col" className="py-3 px-4">
                  {people.candidatesHeaders.background}
                </th>
                <th scope="col" className="py-3 px-4 text-right w-36">
                  {people.candidatesHeaders.thread}
                </th>
              </tr>
            </thead>
            {groups.map(({ outcome, items }) => (
              <tbody key={outcome} className="divide-y divide-[var(--color-card-border)]">
                <tr className="bg-[var(--color-surface)]/80 border-y border-[var(--color-card-border)]">
                  <td colSpan={6} className="px-4 py-2">
                    <GroupHeaderContent outcome={outcome} people={people} />
                  </td>
                </tr>
                {items.map((candidate) => {
                  const profile = people.candidates[candidate.id as keyof typeof people.candidates] ?? '';
                  return (
                    <tr
                      key={candidate.id}
                      className={`hover:bg-[var(--color-surface)]/60 transition-colors ${
                        candidate.outcome === 'elected' ? 'bg-[var(--color-accent)]/[0.025]' : ''
                      }`}
                    >
                      <td className={`py-3.5 px-4 align-middle text-center font-mono text-xs font-bold tabular-nums whitespace-nowrap ${RANK_TEXT_TONE[candidate.outcome]}`}>
                        #{candidate.rank}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div
                          title={candidate.isCurrentTrac ? people.candidateTracTitle : undefined}
                          className={`text-sm font-bold text-[var(--color-text-main)] leading-snug ${candidate.isCurrentTrac ? 'cursor-help' : ''}`}
                        >
                          {candidate.name}
                        </div>
                        {candidate.handle && (
                          <div className="mt-0.5">
                            <CandidateHandle handle={candidate.handle} />
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <GradeBadge grade={candidate.grade} people={people} />
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <OutcomePill candidate={candidate} people={people} />
                      </td>
                      <td className="py-3.5 px-4 align-middle text-xs sm:text-sm text-[var(--color-text-muted)] leading-relaxed">
                        {profile}
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                        <a
                          href={candidate.threadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-secondary)] hover:underline"
                        >
                          <span>{people.candidateViewThread}</span>
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      </div>
    </div>
  );
}
