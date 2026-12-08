export interface StreakResult {
  /** Dias consecutivos atuais (ofensiva em curso). 0 se não há atividade hoje nem ontem. */
  currentStreak: number;
  /** Maior sequência de dias consecutivos já registrada. */
  longestStreak: number;
  /** Data (YYYY-MM-DD) da última atividade, ou null se nunca houve. */
  lastActivityDate: string | null;
  /** Se já houve atividade hoje. */
  todayActive: boolean;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Diferença em dias inteiros entre duas datas YYYY-MM-DD (b - a). */
export function diffDays(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00.000Z`);
  const db = Date.parse(`${b}T00:00:00.000Z`);
  return Math.round((db - da) / MS_PER_DAY);
}

/**
 * Calcula ofensiva (streak) de dias consecutivos a partir de uma lista
 * de dias com atividade (YYYY-MM-DD, ordenada crescente e sem duplicatas).
 *
 * A ofensiva atual conta os dias consecutivos terminando hoje ou ontem;
 * se o último dia com atividade for anterior a ontem, a ofensiva é 0.
 */
export function computeStreak(sortedUniqueDays: string[], today: string): StreakResult {
  if (sortedUniqueDays.length === 0) {
    return { currentStreak: 0, longestStreak: 0, lastActivityDate: null, todayActive: false };
  }

  // Maior sequência histórica
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sortedUniqueDays.length; i++) {
    if (diffDays(sortedUniqueDays[i - 1], sortedUniqueDays[i]) === 1) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const lastActivityDate = sortedUniqueDays[sortedUniqueDays.length - 1];
  const todayActive = lastActivityDate === today;

  // Ofensiva atual: conta só se o último dia é hoje ou ontem
  let currentStreak = 0;
  if (diffDays(lastActivityDate, today) <= 1) {
    currentStreak = 1;
    for (let i = sortedUniqueDays.length - 1; i > 0; i--) {
      if (diffDays(sortedUniqueDays[i - 1], sortedUniqueDays[i]) === 1) {
        currentStreak += 1;
      } else {
        break;
      }
    }
  }

  if (currentStreak > longestStreak) longestStreak = currentStreak;

  return { currentStreak, longestStreak, lastActivityDate, todayActive };
}
