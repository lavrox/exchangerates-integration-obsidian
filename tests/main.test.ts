import { beforeEach, describe, expect, it, vi } from 'vitest';

type Processor = (el: HTMLElement) => void;
const registered: { post: Processor[]; blocks: Record<string, (s: string, el: HTMLElement) => void>; commands: Record<string, unknown> } = {
	post: [],
	blocks: {},
	commands: {},
};
const requests: { url: string; headers: Record<string, string>; throw?: boolean }[] = [];
let reply: { status: number; json?: unknown; throws?: boolean } = { status: 200 };

vi.mock('obsidian', () => {
	class Plugin {
		app = { secretStorage: { getSecret: (id: string) => (id === 'exchangerates-dev-api-key' ? 'test-key-0123456789' : null) } };
		private data: unknown = null;
		addSettingTab() {}
		registerMarkdownPostProcessor(fn: Processor) {
			registered.post.push(fn);
		}
		registerMarkdownCodeBlockProcessor(lang: string, fn: (s: string, el: HTMLElement) => void) {
			registered.blocks[lang] = fn;
		}
		addCommand(c: { id: string }) {
			registered.commands[c.id] = c;
		}
		loadData() {
			return Promise.resolve(this.data);
		}
		saveData(d: unknown) {
			this.data = d;
			return Promise.resolve();
		}
	}
	class Noop {}
	return {
		Plugin,
		PluginSettingTab: Noop,
		Modal: Noop,
		Setting: Noop,
		SecretComponent: Noop,
		Notice: Noop,
		requestUrl: (r: { url: string; headers: Record<string, string>; throw?: boolean }) => {
			requests.push(r);
			return Promise.resolve({
				status: reply.status,
				get json() {
					if (reply.throws) throw new Error('not json');
					return reply.json;
				},
			});
		},
	};
});

const OK = { success: true, data: { base: 'USD', as_of: '2026-12-22T00:00:00Z', rates: { EUR: 0.9355 } } };
const settle = () => new Promise((r) => setTimeout(r, 0));

async function load() {
	const { default: ExchangeratesPlugin } = await import('../src/main');
	const plugin = new (ExchangeratesPlugin as unknown as new () => { onload(): Promise<void> })();
	await plugin.onload();
	return plugin;
}

beforeEach(() => {
	registered.post.length = 0;
	registered.blocks = {};
	registered.commands = {};
	requests.length = 0;
	reply = { status: 200, json: OK };
	vi.resetModules();
});

describe('plugin glue', () => {
	it('registers the processor, the code block and two commands', async () => {
		await load();
		expect(registered.post).toHaveLength(1);
		expect(Object.keys(registered.blocks)).toEqual(['exchangerates']);
		expect(Object.keys(registered.commands).sort()).toEqual(['insert-rate', 'refresh-rates']);
	});

	it('replaces matching inline code only, and sends the key in the header', async () => {
		await load();
		const root = document.createElement('div');
		root.innerHTML = '<p>Rate: <code>fx:usd:eur:100</code> and <code>git:log</code> and <code>fx:usd</code></p><pre><code>fx:usd:eur</code></pre>';
		registered.post[0]?.(root);
		await settle();
		await settle();
		expect(root.querySelector('.exchangerates-dev-inline')?.textContent).toBe('100 USD = 93.55 EUR');
		expect(Array.from(root.querySelectorAll('code')).map((c) => c.textContent)).toEqual(['git:log', 'fx:usd', 'fx:usd:eur']);
		expect(requests).toHaveLength(1);
		expect(requests[0]?.headers['X-API-Key']).toBe('test-key-0123456789');
		expect(requests[0]?.url).toBe('https://api.exchangerates.dev/v1/rates/latest/USD');
		expect(requests[0]?.throw).toBe(false);
	});

	it('renders the code block', async () => {
		await load();
		const el = document.createElement('div');
		registered.blocks.exchangerates?.('100 usd to eur', el);
		await settle();
		await settle();
		expect(el.querySelector('li')?.textContent).toBe('100 USD = 93.55 EUR');
	});

	it('shows an error in the note when the reply is not JSON', async () => {
		reply = { status: 502, throws: true };
		await load();
		const root = document.createElement('div');
		root.innerHTML = '<code>fx:usd:eur</code>';
		registered.post[0]?.(root);
		await settle();
		await settle();
		expect(root.textContent).toContain('exchangerates.dev: exchangerates.dev answered with HTTP 502');
	});
});
