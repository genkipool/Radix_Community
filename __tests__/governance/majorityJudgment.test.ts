import { describe, it, expect } from 'vitest';
import {
    computeElectionGradeMatrix,
    isCandidateElected,
    isCandidateReserve,
    resolveCandidateBand,
    resolveCandidateRankMap,
} from '@/features/governance/lib/majorityJudgment';
import type { GovernanceElectionSpec } from '@/features/governance/lib/governanceVotes';
import type { MajorityJudgmentCandidateResult, MajorityJudgmentElectionData } from '@/features/governance/types';

function makeCandidateResult(
    candidateId: number,
    overrides: Partial<MajorityJudgmentCandidateResult> = {},
): MajorityJudgmentCandidateResult {
    return {
        candidateId,
        histogram: ['10', '20', '30', '20', '20'],
        qualifyingGrade: 2,
        powerAbove: '40',
        powerBelow: '30',
        p: '0.4',
        q: '0.3',
        band: 'A',
        electable: true,
        rank: 1,
        tieGroupId: null,
        outcome: 'SEATED',
        ...overrides,
    };
}

function makeElectionData(candidateResults: MajorityJudgmentCandidateResult[]): MajorityJudgmentElectionData {
    return {
        status: 'LIVE',
        round: 'RoundOne',
        provisional: true,
        totalVotingPower: '100',
        quorumXrd: '50',
        quorumMet: true,
        minimumMedianGrade: 2,
        gradeQuantileApplied: '3/5',
        reserveListDays: 90,
        parameterSetId: 'dao-election',
        parameterSetVersion: 2,
        tcVotingStart: null,
        tcVotingEnd: null,
        roundSnapshotAt: null,
        temperatureCheckResult: null,
        candidateResults,
    };
}

describe('resolveCandidateBand', () => {
    it('preserves explicit bands and derives missing bands from p and q', () => {
        expect(resolveCandidateBand({ band: 'C', p: '0.9', q: '0.1' })).toBe('C');
        expect(resolveCandidateBand({ band: null, p: '0.58', q: '0.04' })).toBe('A');
        expect(resolveCandidateBand({ band: null, p: '0.25', q: '0.25' })).toBe('B');
        expect(resolveCandidateBand({ band: null, p: '0.10', q: '0.45' })).toBe('C');
    });
});

describe('resolveCandidateRankMap', () => {
    it('keeps official ranks and assigns Majority Judgment ranks to NOT_ELECTABLE candidates', () => {
        const results: MajorityJudgmentCandidateResult[] = [
            makeCandidateResult(13, { rank: 1, qualifyingGrade: 4, outcome: 'SEATED' }),
            makeCandidateResult(12, { rank: 2, qualifyingGrade: 4, outcome: 'SEATED' }),
            makeCandidateResult(11, { rank: 3, qualifyingGrade: 2, outcome: 'RESERVE' }),
            // Unranked NOT_ELECTABLE candidates with band: null and rank: null:
            // id 1: grade 1, p=0.5808 (2nd among grade 1 Band A)
            makeCandidateResult(1, { rank: null, band: null, electable: false, qualifyingGrade: 1, p: '0.5808', q: '0.0416', outcome: 'NOT_ELECTABLE' }),
            // id 3: grade 1, p=0.5832 (1st among grade 1 Band A)
            makeCandidateResult(3, { rank: null, band: null, electable: false, qualifyingGrade: 1, p: '0.5832', q: '0.0002', outcome: 'NOT_ELECTABLE' }),
            // id 8: grade 1, p=0.3965 (4th)
            makeCandidateResult(8, { rank: null, band: null, electable: false, qualifyingGrade: 1, p: '0.3965', q: '0.0797', outcome: 'NOT_ELECTABLE' }),
            // id 10: grade 1, p=0.5786 (3rd)
            makeCandidateResult(10, { rank: null, band: null, electable: false, qualifyingGrade: 1, p: '0.5786', q: '0.0007', outcome: 'NOT_ELECTABLE' }),
        ];

        const rankMap = resolveCandidateRankMap(results);
        expect(rankMap.get(13)).toBe(1);
        expect(rankMap.get(12)).toBe(2);
        expect(rankMap.get(11)).toBe(3);
        expect(rankMap.get(3)).toBe(4);
        expect(rankMap.get(1)).toBe(5);
        expect(rankMap.get(10)).toBe(6);
        expect(rankMap.get(8)).toBe(7);
    });

    it('uses competition ranking for tied official or unranked candidates', () => {
        const results: MajorityJudgmentCandidateResult[] = [
            makeCandidateResult(1, { rank: 1 }),
            makeCandidateResult(2, { rank: 1 }),
            makeCandidateResult(3, { rank: null, band: null, electable: false, qualifyingGrade: 1, p: '0.5', q: '0.2', outcome: 'NOT_ELECTABLE' }),
            makeCandidateResult(4, { rank: null, band: null, electable: false, qualifyingGrade: 1, p: '0.5', q: '0.2', outcome: 'NOT_ELECTABLE' }),
            makeCandidateResult(5, { rank: null, band: null, electable: false, qualifyingGrade: 0, p: '0.4', q: '0.3', outcome: 'NOT_ELECTABLE' }),
        ];

        const rankMap = resolveCandidateRankMap(results);
        expect(rankMap.get(1)).toBe(1);
        expect(rankMap.get(2)).toBe(1);
        expect(rankMap.get(3)).toBe(3);
        expect(rankMap.get(4)).toBe(3);
        expect(rankMap.get(5)).toBe(5);
    });
});

describe('computeElectionGradeMatrix', () => {
    it('populates non-null full ranks for all candidates including NOT_ELECTABLE', () => {
        const election: GovernanceElectionSpec = {
            roleId: 'permanent-rac',
            seatCount: 1,
            candidates: [
                { id: 0, reference: null, displayName: 'Alice', description: null, links: [], displayOrder: 0 },
                { id: 1, reference: null, displayName: 'Bob', description: null, links: [], displayOrder: 1 },
                { id: 2, reference: null, displayName: 'Carol', description: null, links: [], displayOrder: 2 },
            ],
        };
        const electionData = makeElectionData([
            makeCandidateResult(0, { rank: 1, outcome: 'SEATED', electable: true }),
            makeCandidateResult(1, { rank: null, band: null, qualifyingGrade: 1, p: '0.3', q: '0.2', outcome: 'NOT_ELECTABLE', electable: false }),
            makeCandidateResult(2, { rank: null, band: null, qualifyingGrade: 1, p: '0.5', q: '0.1', outcome: 'NOT_ELECTABLE', electable: false }),
        ]);

        const matrix = computeElectionGradeMatrix(election, electionData, [
            { grades: { '0': 4, '1': 1, '2': 2 }, votePower: '100' },
        ]);

        expect(matrix.map(r => ({ id: r.candidateId, rank: r.rank }))).toEqual([
            { id: 0, rank: 1 },
            { id: 1, rank: 3 },
            { id: 2, rank: 2 },
        ]);
    });
});

describe('isCandidateElected and isCandidateReserve', () => {
    it('classifies SEATED, ELECTED, RESERVE, TIED, NOT_ELECTABLE, and provisional ranks cleanly', () => {
        expect(isCandidateElected({ outcome: 'ELECTED', electable: true }, 0, 7)).toBe(true);
        expect(isCandidateElected({ outcome: 'SEATED', electable: true }, 8, 7)).toBe(true);
        expect(isCandidateElected({ outcome: 'PROVISIONAL', electable: true }, 2, 7)).toBe(true);
        expect(isCandidateElected({ outcome: 'NOT_ELECTABLE', electable: false }, 0, 7)).toBe(false);

        expect(isCandidateReserve({ outcome: 'RESERVE', electable: true }, 7, 7)).toBe(true);
        expect(isCandidateReserve({ outcome: 'PROVISIONAL', electable: true }, 8, 7)).toBe(true);
        expect(isCandidateReserve({ outcome: 'SEATED', electable: true }, 8, 7)).toBe(false);
        expect(isCandidateReserve({ outcome: 'TIED', electable: true }, 7, 7)).toBe(false);
        expect(isCandidateReserve({ outcome: 'NOT_ELECTABLE', electable: false }, 10, 7)).toBe(false);
    });
});
