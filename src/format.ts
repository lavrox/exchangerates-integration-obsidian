import type { Conversion } from './types';

const clamp = (decimals: number) => Math.min(Math.max(Math.trunc(decimals), 0), 12);

/** A number with up to `decimals` decimal places; anything below 1 keeps at least 4 significant digits, so a small result is never shown as 0. */
export function formatNumber(value: number, decimals: number): string {
	const places = clamp(decimals);
	if (value !== 0 && Math.abs(value) < 1) {
		return new Intl.NumberFormat(undefined, { maximumSignificantDigits: Math.max(places, 4) }).format(value);
	}
	return new Intl.NumberFormat(undefined, { maximumFractionDigits: places, minimumFractionDigits: 0 }).format(value);
}

/** The amount the person typed, shown as typed (up to 12 decimal places), never rounded. */
export function formatAmount(value: number): string {
	return new Intl.NumberFormat(undefined, { maximumFractionDigits: 12, minimumFractionDigits: 0 }).format(value);
}

/** A rate keeps at least 4 decimal places (6 significant digits below 1), whatever the setting. */
export function formatRate(value: number, decimals: number): string {
	const places = clamp(decimals);
	if (value > 0 && value < 1) {
		return new Intl.NumberFormat(undefined, { maximumSignificantDigits: Math.max(places, 6) }).format(value);
	}
	return new Intl.NumberFormat(undefined, { maximumFractionDigits: Math.max(places, 4), minimumFractionDigits: 0 }).format(value);
}

/** `100 USD = 93.55 EUR` for a conversion, `1 USD = 0.9355 EUR` for a rate. */
export function formatText(c: Conversion, decimals: number): string {
	if (c.amount === null || c.result === null) return `1 ${c.from} = ${formatRate(c.rate, decimals)} ${c.to}`;
	return `${formatAmount(c.amount)} ${c.from} = ${formatNumber(c.result, decimals)} ${c.to}`;
}

/** The hover text and the note text beside a result: the rate and the day it is from. */
export function formatDetail(c: Conversion, decimals: number): string {
	const rate = `1 ${c.from} = ${formatRate(c.rate, decimals)} ${c.to}`;
	if (c.rateDate && c.rateDate !== c.asOf) {
		// The latest table is stamped with today, but its newest rate may be from the day before.
		return c.historical ? `${rate}, rate of ${c.rateDate} (no rate on ${c.asOf})` : `${rate}, rate of ${c.rateDate}`;
	}
	return `${rate}, ${c.asOf}`;
}
