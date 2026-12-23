import type { Conversion } from './types';

export function formatNumber(value: number, decimals: number): string {
	const places = Math.min(Math.max(Math.trunc(decimals), 0), 12);
	return new Intl.NumberFormat(undefined, { maximumFractionDigits: places, minimumFractionDigits: 0 }).format(value);
}

/** A rate needs more digits than an amount: 0.0000123 must not show as 0. */
export function formatRate(value: number, decimals: number): string {
	const places = Math.min(Math.max(Math.trunc(decimals), 0), 12);
	if (value > 0 && value < 1) {
		// Significant digits, so 0.0000112 does not turn into 0.
		return new Intl.NumberFormat(undefined, { maximumSignificantDigits: Math.max(places, 6) }).format(value);
	}
	return new Intl.NumberFormat(undefined, { maximumFractionDigits: places, minimumFractionDigits: 0 }).format(value);
}

/** `100 USD = 93.55 EUR` for a conversion, `1 USD = 0.9355 EUR` for a rate. */
export function formatText(c: Conversion, decimals: number): string {
	if (c.amount === null || c.result === null) return `1 ${c.from} = ${formatRate(c.rate, decimals)} ${c.to}`;
	return `${formatNumber(c.amount, decimals)} ${c.from} = ${formatNumber(c.result, decimals)} ${c.to}`;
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
