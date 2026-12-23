import { describe, expect, it } from 'vitest';
import { BASE_URL, RatesClient, cleanKey } from '../src/client';
import type { HttpReply, Transport } from '../src/types';

const KEY = 'test-key-0123456789abcdef';

function ok(data: Record<string, unknown>): HttpReply {
	return { status: 200, json: { success: true, data } };
}

function fail(status: number, code: string, message: string): HttpReply {
	return { status, json: { success: false, error: { code, message } } };
}

function setup(replies: HttpReply[] | ((url: string) => HttpReply), key: string | null = KEY) {
	const calls: { url: string; headers: Record<string, string> }[] = [];
	let clock = Date.parse('2026-12-23T01:00:00Z');
	const transport: Transport = (url, headers) => {
		calls.push({ url, headers });
		const reply = typeof replies === 'function' ? replies(url) : (replies[calls.length - 1] ?? replies[replies.length - 1]);
		return Promise.resolve(reply as HttpReply);
	};
	const client = new RatesClient(transport, () => key, () => clock);
	return { client, calls, tick: (ms: number) => (clock += ms) };
}

const LATEST = ok({ base: 'USD', as_of: '2026-12-22T00:00:00Z', rates: { EUR: 0.9355, JPY: 161.68 } });

describe('RatesClient', () => {
	it('sends the key in a header only, to the fixed host', async () => {
		const { client, calls } = setup([LATEST]);
		await client.convert({ from: 'usd'.toUpperCase(), to: 'EUR', amount: null, date: null });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(`${BASE_URL}/v1/rates/latest/USD?decimal_places=12`);
		expect(calls[0]?.headers['X-API-Key']).toBe(KEY);
		expect(calls[0]?.url).not.toContain(KEY);
	});

	it('converts with the base table and keeps one request per base', async () => {
		const { client, calls } = setup([LATEST]);
		const a = await client.convert({ from: 'USD', to: 'EUR', amount: 100, date: null });
		const b = await client.convert({ from: 'USD', to: 'JPY', amount: 2, date: null });
		expect(a.result).toBeCloseTo(93.55);
		expect(a.asOf).toBe('2026-12-22');
		expect(b.result).toBeCloseTo(323.36);
		expect(calls).toHaveLength(1);
	});

	it('asks once when many notes ask at the same moment', async () => {
		const { client, calls } = setup([LATEST]);
		await Promise.all([1, 2, 3, 4, 5].map(() => client.convert({ from: 'USD', to: 'EUR', amount: null, date: null })));
		expect(calls).toHaveLength(1);
	});

	it('asks again after an hour for the latest table, never for a settled past day', async () => {
		const past = ok({ base: 'USD', requested_date: '2026-12-18', as_of: '2026-12-18T00:00:00Z', rates: { EUR: 0.93 } });
		const { client, calls, tick } = setup((url) => (url.includes('historical') ? past : LATEST));
		await client.convert({ from: 'USD', to: 'EUR', amount: null, date: null });
		await client.convert({ from: 'USD', to: 'EUR', amount: null, date: '2026-12-18' });
		tick(59 * 60 * 1000);
		await client.convert({ from: 'USD', to: 'EUR', amount: null, date: null });
		await client.convert({ from: 'USD', to: 'EUR', amount: null, date: '2026-12-18' });
		expect(calls).toHaveLength(2);
		tick(2 * 60 * 1000);
		await client.convert({ from: 'USD', to: 'EUR', amount: null, date: null });
		await client.convert({ from: 'USD', to: 'EUR', amount: null, date: '2026-12-18' });
		// The latest table is fetched again after an hour. 18 Dec is five days old, so it is settled and kept.
		expect(calls).toHaveLength(3);
		expect(calls[1]?.url).toBe(`${BASE_URL}/v1/rates/historical/USD/2026-12-18?decimal_places=12`);
	});

	it('reports the earlier day a weekend rate comes from', async () => {
		const sunday = ok({
			base: 'USD',
			requested_date: '2026-12-20',
			as_of: '2026-12-20T00:00:00Z',
			rates: { EUR: 0.9342 },
			fallback_dates: { EUR: '2026-12-18' },
		});
		const { client } = setup([sunday]);
		const c = await client.convert({ from: 'USD', to: 'EUR', amount: 10, date: '2026-12-20' });
		expect(c.asOf).toBe('2026-12-20');
		expect(c.rateDate).toBe('2026-12-18');
		expect(c.historical).toBe(true);
	});

	it('treats the same currency as rate 1 without needing it in the table', async () => {
		const { client } = setup([LATEST]);
		const c = await client.convert({ from: 'USD', to: 'USD', amount: 5, date: null });
		expect(c.result).toBe(5);
	});

	it('names a missing currency', async () => {
		const { client } = setup([LATEST]);
		await expect(client.convert({ from: 'USD', to: 'XYZ', amount: null, date: null })).rejects.toThrow('No USD to XYZ rate');
	});

	it('shows a plain message for a bad key and does not repeat the call for a minute', async () => {
		const { client, calls, tick } = setup([fail(401, 'invalid_api_key', 'API key is invalid or revoked')]);
		await expect(client.table('USD', null)).rejects.toThrow('did not accept the API key');
		await expect(client.table('USD', null)).rejects.toThrow('did not accept the API key');
		expect(calls).toHaveLength(1);
		tick(61 * 1000);
		await expect(client.table('USD', null)).rejects.toThrow('did not accept');
		expect(calls).toHaveLength(2);
	});

	it('tells a burst limit from a spent daily quota', async () => {
		const burst = setup([fail(429, 'rate_limit_exceeded', 'Burst rate limit exceeded')]);
		await expect(burst.client.table('USD', null)).rejects.toThrow('Try again in a minute');
		const daily = setup([fail(429, 'rate_limit_exceeded', 'Daily request quota exceeded')]);
		await expect(daily.client.table('USD', null)).rejects.toThrow('daily request quota');
	});

	it('passes on the API message for a bad currency', async () => {
		const { client } = setup([fail(400, 'invalid_asset', 'The requested currency asset ZZZ is not supported.')]);
		await expect(client.table('ZZZ', null)).rejects.toThrow('ZZZ is not supported');
	});

	it('does not call the API without a key, and retries at once when the key appears', async () => {
		let key: string | null = null;
		const calls: string[] = [];
		const client = new RatesClient(
			(url) => {
				calls.push(url);
				return Promise.resolve(LATEST);
			},
			() => key,
		);
		await expect(client.table('USD', null)).rejects.toThrow('Add your API key');
		expect(calls).toHaveLength(0);
		key = KEY;
		await expect(client.table('USD', null)).resolves.toBeDefined();
		expect(calls).toHaveLength(1);
	});

	it('survives a network failure with a message that has no key in it', async () => {
		const client = new RatesClient(
			() => Promise.reject(new Error(`connect ECONNREFUSED key=${KEY}`)),
			() => KEY,
		);
		const error = await client.table('USD', null).catch((e: Error) => e);
		expect(String((error as Error).message)).toContain('Could not reach exchangerates.dev');
		expect(String((error as Error).message)).not.toContain(KEY);
	});

	it('rejects values that could change the path', async () => {
		const { client, calls } = setup([LATEST]);
		await expect(client.table('../x', null)).rejects.toThrow('not a three-letter currency code');
		await expect(client.table('USD', '2026-12-18/../..')).rejects.toThrow('not a date');
		await expect(client.table('USD', '1979-12-31')).rejects.toThrow('no rates before 1980-01-01');
		expect(calls).toHaveLength(0);
	});

	it('refuses an unreadable reply', async () => {
		const { client } = setup([{ status: 200, json: null }]);
		await expect(client.table('USD', null)).rejects.toThrow('HTTP 200');
	});
});

describe('cleanKey', () => {
	it('trims and refuses stray characters without echoing the key', () => {
		expect(cleanKey('  abc123  ')).toBe('abc123');
		expect(() => cleanKey('abc 123')).toThrow('stray characters');
		try {
			cleanKey('secret\nkey');
		} catch (e) {
			expect(String((e as Error).message)).not.toContain('secret');
		}
		expect(() => cleanKey('')).toThrow('Add your API key');
		expect(() => cleanKey(null)).toThrow('Add your API key');
	});
});


describe('RatesClient: freshness, failures and key changes', () => {
	const day = (date: string) =>
		ok({ base: 'USD', requested_date: date, as_of: `${date}T00:00:00Z`, rates: { EUR: 0.93 } });

	it('keeps a day that can still change (the last two days) for an hour only', async () => {
		const { client, calls, tick } = setup((url) => day(url.includes('2026-12-22') ? '2026-12-22' : '2026-12-20'));
		await client.table('USD', '2026-12-22');
		await client.table('USD', '2026-12-20');
		tick(61 * 60 * 1000);
		await client.table('USD', '2026-12-22');
		await client.table('USD', '2026-12-20');
		// 22 Dec is recent (fetched twice); 20 Dec is three days old at 23 Dec 01:00 plus an hour (settled, fetched once).
		expect(calls.filter((c) => c.url.includes('2026-12-22'))).toHaveLength(2);
		expect(calls.filter((c) => c.url.includes('2026-12-20'))).toHaveLength(1);
	});

	it('uses the older of the base and the quote date as the rate date', async () => {
		const table = ok({ base: 'GBP', as_of: '2026-12-23T00:00:00Z', rates: { EUR: 1.17 }, fallback_dates: { GBP: '2026-12-22', EUR: '2026-12-22' } });
		const { client } = setup([table]);
		const c = await client.convert({ from: 'GBP', to: 'EUR', amount: 1, date: null });
		expect(c.rateDate).toBe('2026-12-22');
		const onlyBase = ok({ base: 'GBP', as_of: '2026-12-23T00:00:00Z', rates: { EUR: 1.17 }, fallback_dates: { GBP: '2026-12-21' } });
		expect((await setup([onlyBase]).client.convert({ from: 'GBP', to: 'EUR', amount: null, date: null })).rateDate).toBe('2026-12-21');
	});

	it('does not repeat a call that came back without rates, or a network failure, for a minute', async () => {
		const noRates = setup([ok({ base: 'USD' })]);
		await expect(noRates.client.table('USD', null)).rejects.toThrow('without rates');
		await expect(noRates.client.table('USD', null)).rejects.toThrow('without rates');
		expect(noRates.calls).toHaveLength(1);
		let n = 0;
		const down = new RatesClient(() => (n++, Promise.reject(new Error('offline'))), () => KEY);
		await expect(down.table('USD', null)).rejects.toThrow('Could not reach');
		await expect(down.table('USD', null)).rejects.toThrow('Could not reach');
		expect(n).toBe(1);
	});

	it('stops sending after a 401 or a 429, for every currency and day, for a minute', async () => {
		const { client, calls, tick } = setup([fail(429, 'rate_limit_exceeded', 'Burst rate limit exceeded')]);
		await expect(client.table('USD', null)).rejects.toThrow('Try again in a minute');
		await expect(client.table('EUR', null)).rejects.toThrow('Try again in a minute');
		await expect(client.table('GBP', '2020-03-13')).rejects.toThrow('Try again in a minute');
		expect(calls).toHaveLength(1);
		tick(61 * 1000);
		await expect(client.table('EUR', null)).rejects.toThrow('Try again in a minute');
		expect(calls).toHaveLength(2);
	});

	it('does not let an answer to a request sent before clear() be stored or reach a later caller', async () => {
		let release: (r: HttpReply) => void = () => undefined;
		const calls: string[] = [];
		const client = new RatesClient(
			(url) => {
				calls.push(url);
				if (calls.length === 1) return new Promise<HttpReply>((resolve) => (release = resolve));
				return Promise.resolve(LATEST);
			},
			() => KEY,
		);
		const stale = client.table('USD', null);
		client.clear();
		const fresh = await client.table('USD', null);
		release(fail(401, 'invalid_api_key', 'old key'));
		await expect(stale).rejects.toThrow('did not accept');
		expect(fresh.rates.EUR).toBe(0.9355);
		expect(calls).toHaveLength(2);
		// The late 401 was not stored: the next call is answered from the fresh table.
		await expect(client.table('USD', null)).resolves.toBe(fresh);
	});

	it('says so when the secret storage throws', async () => {
		const client = new RatesClient(() => Promise.resolve(LATEST), () => {
			throw new Error('storage broke');
		});
		await expect(client.table('USD', null)).rejects.toThrow('Could not read the API key from Obsidian secret storage');
	});

	it('sends the rate request with 12 decimal places', async () => {
		const { client, calls } = setup([LATEST]);
		await client.table('USD', null);
		expect(calls[0]?.url).toContain('decimal_places=12');
	});
});
