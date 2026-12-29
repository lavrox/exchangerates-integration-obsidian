import type { Expression } from './types';

// A currency code is exactly three letters, like the API's own currency endpoints; "100" is an amount, never a currency.
const CODE = '[A-Za-z]{3}';
const DATE = '\\d{4}-\\d{2}-\\d{2}';
const WORDS = new Set(['TO', 'IN', 'INTO', 'ON', 'AT']);
const AMOUNT = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?';

/** True for a real calendar day written as YYYY-MM-DD. */
export function isIsoDate(text: string): boolean {
	if (!new RegExp(`^${DATE}$`).test(text)) return false;
	const date = new Date(`${text}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/**
 * An amount as people write it: 100, 12.5, 12,5 (a decimal comma) and 1,000 or 1,234,567.89 (thousands commas).
 * "1,000" is one thousand, never one. Anything else with a comma is refused rather than guessed.
 */
export function toAmount(text: string): number | null {
	const t = text.trim();
	let normal: string;
	if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) normal = t.replace(/,/g, '');
	else if (/^\d+,\d+$/.test(t)) normal = t.replace(',', '.');
	else if (/^\d+(\.\d+)?$/.test(t)) normal = t;
	else return null;
	const value = Number(normal);
	return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Inline syntax, written between backticks in a note:
 * `fx:usd:eur`, `fx:usd:eur:100`, `fx:usd:eur:2026-12-18`, `fx:usd:eur:100:2026-12-18`.
 * Returns null for anything else, so ordinary inline code is never touched.
 */
export function parseInline(text: string): Expression | null {
	const match = new RegExp(`^fx:(${CODE}):(${CODE})(?::(${AMOUNT}|${DATE}))?(?::(${DATE}))?$`, 'i').exec(text.trim());
	if (!match) return null;
	const [, from, to, third, fourth] = match;
	if (!from || !to) return null;
	let amount: number | null = null;
	let date: string | null = null;
	if (third && isIsoDate(third)) {
		if (fourth) return null;
		date = third;
	} else if (third) {
		amount = toAmount(third);
		if (amount === null) return null;
		date = fourth ?? null;
	}
	if (date !== null && !isIsoDate(date)) return null;
	return { from: from.toUpperCase(), to: to.toUpperCase(), amount, date };
}

/**
 * One line of an `exchangerates` code block:
 * `100 USD to EUR`, `usd eur`, `250 eur in jpy on 2026-12-18`, `USD > EUR`.
 */
export function parseLine(line: string): Expression | null {
	const text = line.trim();
	if (!text || text.startsWith('#')) return null;
	const match = new RegExp(
		`^(?:(${AMOUNT})\\s*)?(${CODE})(?:\\s+(?:to|in|into)\\s+|\\s*(?:->|=>|>|:)\\s*|\\s+)(${CODE})(?:\\s+(?:on|at|@)\\s+(${DATE}))?$`,
		'i',
	).exec(text);
	if (!match) return null;
	const [, amountText, from, to, date] = match;
	if (!from || !to) return null;
	// "USD to" must not read as USD into a currency called TO.
	if (WORDS.has(from.toUpperCase()) || WORDS.has(to.toUpperCase())) return null;
	const amount = amountText ? toAmount(amountText) : null;
	if (amountText && amount === null) return null;
	if (date && !isIsoDate(date)) return null;
	return { from: from.toUpperCase(), to: to.toUpperCase(), amount, date: date ?? null };
}
