import {
  addDays,
  addMonths,
  buildPaidPlanDefinition,
  buildPlanCatalog,
  formatCentsToBRL,
} from './plan-catalog';

describe('plan-catalog', () => {
  it('monta o catálogo com Grátis e PRO', () => {
    const plans = buildPlanCatalog({ proPriceCents: 4990, trialDays: 7 });

    expect(plans).toHaveLength(2);
    expect(plans[0]).toEqual(
      expect.objectContaining({
        id: 'GRATIS',
        priceCents: 0,
        purchasable: false,
      }),
    );
    expect(plans[1]).toEqual(
      expect.objectContaining({
        id: 'PRO',
        priceCents: 4990,
        trialDays: 7,
        purchasable: true,
        interval: 'MONTHLY',
      }),
    );
    expect(plans[1].benefits.length).toBeGreaterThan(0);
  });

  it('formata centavos em BRL', () => {
    expect(formatCentsToBRL(4990)).toMatch(/49,90/);
  });

  it('define o produto pago com ciclo mensal', () => {
    const definition = buildPaidPlanDefinition({
      amount: 4990,
      trialDays: 7,
      productExternalId: 'rota-pro-test',
    });

    expect(definition).toEqual(
      expect.objectContaining({
        amount: 4990,
        trialDays: 7,
        interval: 'MONTHLY',
        productExternalId: 'rota-pro-test',
      }),
    );
  });

  it('soma dias preservando o horário', () => {
    const start = new Date('2026-01-10T12:00:00.000Z');
    expect(addDays(start, 7).toISOString()).toBe('2026-01-17T12:00:00.000Z');
  });

  it('soma meses com clamp para meses mais curtos', () => {
    const start = new Date('2026-01-31T12:00:00.000Z');
    expect(addMonths(start, 1).toISOString()).toBe('2026-02-28T12:00:00.000Z');
  });
});
