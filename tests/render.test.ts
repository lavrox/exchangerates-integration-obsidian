import { describe, expect, it } from 'vitest';
import { RatesClient } from '../src/client';
import { formatDetail, formatNumber, formatRate, formatText } from '../src/format';
import { renderBlock, renderInto } from '../src/render';
import type { Conversion, Transport } from '../src/types';

const data = { base: 'USD', as_of: '2026-12-22T00:00:00Z', rates: { EUR: 0.9355, JPY: 161.6838, BTC: 0.0000112 } };

function client(reply: unknown = { status: 200, json: { success: true, data } }) {
	let calls = 0;
	const transport: Transport = () => {
		calls++;
		return Promise.resolve(reply as never);
	};
	return { client: new RatesClient(transport, () => 'test-key-0123456789'), calls: () => calls };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('renderInto', () => {
	it('shows a conversion with the rate in the hover text', async () => {
		const el = document.createElement('span');
		await renderInto(el, client().client, { from: 'USD', to: 'EUR', amount: 100, date: null }, 4);
		expect(el.textContent).toBe('100 USD = 93.55 EUR');
		expect(el.getAttribute('title')).toBe('1 USD = 0.9355 EUR, 2026-12-22');
		expect(el.classList.contains('exchangerates-dev-result')).toBe(true);
	});

	it('shows a rate of one unit when there is no amount', async () => {
		const el = document.createElement('span');
		await renderInto(el, client().client, { from: 'USD', to: 'JPY', amount: null, date: null }, 2);
		expect(el.textContent).toBe('1 USD = 161.6838 JPY');
	});

	it('puts an error in the note instead of throwing', async () => {
		const el = document.createElement('span');
		const bad = client({ status: 401, json: { success: false, error: { code: 'invalid_api_key', message: 'x' } } });
		await renderInto(el, bad.client, { from: 'USD', to: 'EUR', amount: null, date: null }, 4);
		expect(el.textContent).toBe('exchangerates.dev did not accept the API key. Check it in the plugin settings.');
		expect(el.classList.contains('exchangerates-dev-error')).toBe(true);
	});
});

describe('renderBlock', () => {
	it('renders each line and asks the API once for one base', async () => {
		const c = client();
		const el = document.createElement('div');
		renderBlock(el, c.client, '# rates\n100 USD to EUR\n\nusd jpy\nnonsense line here', 4);
		await settle();
		await settle();
		const items = Array.from(el.querySelectorAll('li')).map((li) => li.textContent);
		expect(items[0]).toBe('100 USD = 93.55 EUR');
		expect(items[1]).toBe('1 USD = 161.6838 JPY');
		expect(items[2]).toContain('Cannot read "nonsense line here"');
		expect(c.calls()).toBe(1);
	});

	it('explains an empty block', () => {
		const el = document.createElement('div');
		renderBlock(el, client().client, '   \n# only a comment', 4);
		expect(el.textContent).toContain('write one conversion per line');
	});
});

describe('format', () => {
	const base: Conversion = { from: 'USD', to: 'EUR', amount: 1234567.891, rate: 0.9355, result: 1155000.123, asOf: '2026-12-22', rateDate: null, historical: false };

	it('never shows a small result as 0, and shows the typed amount as typed', () => {
		expect(formatNumber(0.00003, 2)).toBe('0.00003');
		expect(formatText({ ...base, amount: 0.1, rate: 0.0003, result: 0.00003, from: 'USD', to: 'KWD' }, 2)).toBe('0.1 USD = 0.00003 KWD');
		expect(formatText({ ...base, amount: 0.00001, rate: 1.2, result: 0.000012 }, 2)).toBe('0.00001 USD = 0.000012 EUR');
		expect(formatText({ ...base, amount: null, result: null, rate: 1.07 }, 0)).toBe('1 USD = 1.07 EUR');
	});

	it('limits decimals and clamps the setting', () => {
		expect(formatNumber(1.23456789, 2)).toBe('1.23');
		expect(formatNumber(1.5, -5)).toBe('2');
		expect(formatNumber(1.123456789012345, 99)).toBe('1.123456789012');
	});

	it('shows small rates with at least six digits', () => {
		expect(formatRate(0.0000112, 2)).toBe('0.0000112');
		expect(formatRate(161.6838, 2)).toBe('161.6838');
	});

	it('names the earlier day when a rate comes from one', () => {
		expect(formatDetail({ ...base, asOf: '2026-12-20', rateDate: '2026-12-18', historical: true }, 4)).toBe(
			'1 USD = 0.9355 EUR, rate of 2026-12-18 (no rate on 2026-12-20)',
		);
		expect(formatDetail({ ...base, asOf: '2026-12-23', rateDate: '2026-12-22' }, 4)).toBe('1 USD = 0.9355 EUR, rate of 2026-12-22');
		expect(formatText({ ...base, amount: null, result: null }, 4)).toBe('1 USD = 0.9355 EUR');
	});
});
