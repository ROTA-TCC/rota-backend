import { computeStreak, diffDays } from './streak.util';

describe('diffDays', () => {
  it('calcula diferença em dias inteiros', () => {
    expect(diffDays('2026-12-01', '2026-12-04')).toBe(3);
    expect(diffDays('2026-12-04', '2026-12-01')).toBe(-3);
    expect(diffDays('2026-11-30', '2026-12-01')).toBe(1); // virada de mês
    expect(diffDays('2026-12-31', '2027-01-01')).toBe(1); // virada de ano
  });
});

describe('computeStreak', () => {
  const today = '2026-12-04';

  it('sem atividades retorna zeros', () => {
    expect(computeStreak([], today)).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      lastActivityDate: null,
      todayActive: false,
    });
  });

  it('uma única atividade hoje => ofensiva 1', () => {
    const r = computeStreak(['2026-12-04'], today);
    expect(r.currentStreak).toBe(1);
    expect(r.longestStreak).toBe(1);
    expect(r.todayActive).toBe(true);
    expect(r.lastActivityDate).toBe('2026-12-04');
  });

  it('última atividade ontem mantém ofensiva ativa', () => {
    const r = computeStreak(['2026-12-01', '2026-12-02', '2026-12-03'], today);
    expect(r.currentStreak).toBe(3);
    expect(r.longestStreak).toBe(3);
    expect(r.todayActive).toBe(false);
  });

  it('conta hoje + dias anteriores consecutivos', () => {
    const r = computeStreak(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], today);
    expect(r.currentStreak).toBe(4);
    expect(r.todayActive).toBe(true);
  });

  it('ofensiva zera se o último dia é anterior a ontem', () => {
    const r = computeStreak(['2026-12-01', '2026-12-02'], today);
    expect(r.currentStreak).toBe(0);
    expect(r.longestStreak).toBe(2); // histórico preservado
  });

  it('maior sequência histórica independente da atual', () => {
    const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-12-03', '2026-12-04'];
    const r = computeStreak(days, today);
    expect(r.currentStreak).toBe(2);
    expect(r.longestStreak).toBe(4);
  });

  it('gaps quebram a sequência', () => {
    const r = computeStreak(['2026-12-02', '2026-12-04'], today);
    expect(r.currentStreak).toBe(1);
    expect(r.longestStreak).toBe(1);
  });

  it('dias repetidos não contam em dobro (lista já é única)', () => {
    const r = computeStreak(['2026-12-03', '2026-12-04'], today);
    expect(r.currentStreak).toBe(2);
  });
});
