import { describe, expect, it } from 'vitest';
import { isIsoDate, parseInline, parseLine, toAmount } from '../src/parse';

describe('parseInline', () => {
	it('reads a pair, an amount and a date', () => {
		expect(parseInline('fx:usd:eur')).toEqual({ from: 'USD', to: 'EUR', amount: null, date: null });
		expect(parseInline('fx:usd:eur:100')).toEqual({ from: 'USD', to: 'EUR', amount: 100, date: null });
		expect(parseInline('fx:usd:eur:12,5')).toEqual({ from: 'USD', to: 'EUR', amount: 12.5, date: null });
		expect(parseInline('FX:usd:eur:2026-12-18')).toEqual({ from: 'USD', to: 'EUR', amount: null, date: '2026-12-18' });
		expect(parseInline('fx:aud:usd:0.5:2026-12-18')).toEqual({ from: 'AUD', to: 'USD', amount: 0.5, date: '2026-12-18' });
		expect(parseInline('fx:usd:eur:1,000')).toEqual({ from: 'USD', to: 'EUR', amount: 1000, date: null });
		expect(parseInline('fx:usd:eur:1,234,567.5')).toEqual({ from: 'USD', to: 'EUR', amount: 1234567.5, date: null });
	});

	it.each(['usd:eur', 'git:log', 'fx:usd', 'fx:usd:eur:abc', 'fx:usd:eur:0', 'fx:usd:eur:2026-02-31', 'fx:usd:eur:2026-12-18:2026-12-19', 'fx:usd:eur:100:2026-13-01', 'fx:us d:eur', 'fx:usd:eur:100:200', '', 'fx::eur', 'fx:usd:eur:1,2,3', 'fx:doge:usd', 'fx:us:eur'])(
		'leaves %j alone',
		(text) => {
			expect(parseInline(text)).toBeNull();
		},
	);
});

describe('parseLine', () => {
	it.each([
		['100 USD to EUR', { from: 'USD', to: 'EUR', amount: 100, date: null }],
		['usd eur', { from: 'USD', to: 'EUR', amount: null, date: null }],
		['250 eur in jpy on 2026-12-18', { from: 'EUR', to: 'JPY', amount: 250, date: '2026-12-18' }],
		['USD > EUR', { from: 'USD', to: 'EUR', amount: null, date: null }],
		['12.5USD->GBP', { from: 'USD', to: 'GBP', amount: 12.5, date: null }],
		['  1000 gbp to usd @ 2020-03-15 ', { from: 'GBP', to: 'USD', amount: 1000, date: '2020-03-15' }],
		['1,000 USD to EUR', { from: 'USD', to: 'EUR', amount: 1000, date: null }],
		['1,234.50 usd eur', { from: 'USD', to: 'EUR', amount: 1234.5, date: null }],
		['12,5 usd eur', { from: 'USD', to: 'EUR', amount: 12.5, date: null }],
	])('reads %j', (line, expected) => {
		expect(parseLine(line)).toEqual(expected);
	});

	it.each(['', '# a comment', 'hello', '100', '0 USD to EUR', '100 USD', '100 200', '100 USD to EUR on 2026-02-30', 'USD to'])('rejects %j', (line) => {
		expect(parseLine(line)).toBeNull();
	});
});

describe('isIsoDate', () => {
	it('accepts only real calendar days', () => {
		expect(isIsoDate('2024-02-29')).toBe(true);
		expect(isIsoDate('2026-02-29')).toBe(false);
		expect(isIsoDate('2026-1-5')).toBe(false);
		expect(isIsoDate('20261205')).toBe(false);
	});
});

describe('toAmount', () => {
	it.each([
		['100', 100],
		['12.5', 12.5],
		['12,5', 12.5],
		['1,000', 1000],
		['1,000.5', 1000.5],
		['1,234,567', 1234567],
	])('reads %j as %j', (text, value) => {
		expect(toAmount(text)).toBe(value);
	});

	it.each(['', 'abc', '0', '-5', '1,2,3', '1.000,5', '1e5', '1 000'])('refuses %j', (text) => {
		expect(toAmount(text)).toBeNull();
	});
});
