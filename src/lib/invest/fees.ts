/** Value after investing `monthly` each month for `years`, growing at `annualRate` compounded monthly. */
export function futureValue(start: number, monthly: number, years: number, annualRate: number): number {
  const months = Math.round(years * 12);
  const rate = annualRate / 12;
  let value = start;
  for (let month = 0; month < months; month += 1) {
    value = value * (1 + rate) + monthly;
  }
  return value;
}

export interface FeeDrag {
  cheap: number;
  expensive: number;
  cost: number;
}

/** What a higher yearly fee costs you over the years, compared with a lower one. */
export function feeDrag(
  start: number,
  monthly: number,
  years: number,
  grossReturn: number,
  cheapFee: number,
  expensiveFee: number,
): FeeDrag {
  const cheap = futureValue(start, monthly, years, grossReturn - cheapFee);
  const expensive = futureValue(start, monthly, years, grossReturn - expensiveFee);
  return { cheap, expensive, cost: cheap - expensive };
}
