import {
  getDefaultTournamentPoints,
  PLAYABLE_MINIGAMES,
  type ParticipantProfile,
  type PlayableMiniGameId,
  type RoundRankingEntry,
  type RoundResult,
  type TournamentResult,
} from '../../../../packages/shared/src/index';
import type { ScoreResultEntry } from '../../../../packages/game-core/src/index';

export class TournamentManager {
  public currentRound = 1;
  public tieBreakerActive = false;
  public lastRoundResult: RoundResult | null = null;
  public tournamentResult: TournamentResult | null = null;
  private playedGames: PlayableMiniGameId[] = [];

  public reset(): void {
    this.currentRound = 1;
    this.tieBreakerActive = false;
    this.lastRoundResult = null;
    this.tournamentResult = null;
    this.playedGames = [];
  }

  public pickNextPartyGame(preferred?: PlayableMiniGameId): PlayableMiniGameId {
    if (preferred && !this.playedGames.includes(preferred)) {
      this.playedGames.push(preferred);
      return preferred;
    }
    const pool = PLAYABLE_MINIGAMES.map((g) => g.id as PlayableMiniGameId);
    const unplayed = pool.filter((id) => !this.playedGames.includes(id));
    const list = unplayed.length > 0 ? unplayed : pool;
    const chosen = list[Math.floor(Math.random() * list.length)];
    this.playedGames.push(chosen);
    return chosen;
  }

  public applyRoundResult(
    gameId: PlayableMiniGameId,
    scores: ScoreResultEntry[],
    participants: ParticipantProfile[],
    awardPointsFn: (playerId: string, pts: number, wonRound: boolean) => number
  ): RoundResult {
    const desc = PLAYABLE_MINIGAMES.find((g) => g.id === gameId);
    const totalCount = participants.length;

    const rankings: RoundRankingEntry[] = scores.map((s) => {
      const p = participants.find((item) => item.id === s.playerId)!;
      const pts = getDefaultTournamentPoints(totalCount, s.rank);
      const totalPoints = awardPointsFn(s.playerId, pts, s.rank === 1);
      return {
        playerId: s.playerId,
        slot: p.slot,
        name: p.name,
        isAI: p.isAI,
        rank: s.rank,
        rawScore: s.rawScore,
        metricLabel: s.metricLabel,
        pointsAwarded: pts,
        totalPoints,
      };
    });

    const result: RoundResult = {
      roundNumber: this.currentRound,
      gameId,
      gameName: desc?.name || gameId,
      rankings,
      isTieBreaker: this.tieBreakerActive,
    };
    this.lastRoundResult = result;
    return result;
  }

  public evaluateTournamentCompletion(
    totalRounds: number,
    participants: ParticipantProfile[]
  ): { done: boolean; needsTieBreaker: boolean; result: TournamentResult | null } {
    if (this.currentRound < totalRounds && !this.tieBreakerActive) {
      return { done: false, needsTieBreaker: false, result: null };
    }

    const sorted = [...participants].sort((a, b) => {
      if (b.tournamentPoints !== a.tournamentPoints) return b.tournamentPoints - a.tournamentPoints;
      return b.roundWins - a.roundWins;
    });

    // Semak jika tempat pertama seri (dan belum jalankan pemecah seri)
    if (
      sorted.length >= 2 &&
      sorted[0].tournamentPoints === sorted[1].tournamentPoints &&
      !this.tieBreakerActive
    ) {
      this.tieBreakerActive = true;
      return { done: false, needsTieBreaker: true, result: null };
    }

    const standings: RoundRankingEntry[] = sorted.map((p, idx) => ({
      playerId: p.id,
      slot: p.slot,
      name: p.name,
      isAI: p.isAI,
      rank: idx + 1,
      rawScore: p.tournamentPoints,
      metricLabel: `${p.roundWins} menang • ${p.tournamentPoints} mata`,
      pointsAwarded: 0,
      totalPoints: p.tournamentPoints,
    }));

    this.tournamentResult = {
      champion: standings[0],
      standings,
      totalRoundsPlayed: this.currentRound,
    };

    return { done: true, needsTieBreaker: false, result: this.tournamentResult };
  }
}
