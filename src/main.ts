import { Plugin, requestUrl } from 'obsidian';
import { RatesClient } from './client';
import { InsertRateModal } from './modal';
import { parseInline } from './parse';
import { renderBlock, renderInto } from './render';
import { DEFAULT_SETTINGS, ExchangeratesSettingTab } from './settings';
import type { HttpReply, XrSettings } from './types';

async function transport(url: string, headers: Record<string, string>): Promise<HttpReply> {
	// throw: false, so a 4xx reply is read as data and the key is never part of an error message.
	const response = await requestUrl({ url, method: 'GET', headers, throw: false });
	let json: unknown = null;
	try {
		json = response.json;
	} catch {
		json = null;
	}
	return { status: response.status, json };
}

export default class ExchangeratesPlugin extends Plugin {
	settings: XrSettings = { ...DEFAULT_SETTINGS };
	client: RatesClient = new RatesClient(transport, () => this.app.secretStorage.getSecret(this.settings.apiKeySecret));

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new ExchangeratesSettingTab(this.app, this));

		// `fx:usd:eur` written between backticks in a note becomes the rate.
		this.registerMarkdownPostProcessor((el) => {
			for (const code of Array.from(el.querySelectorAll('code'))) {
				if (code.parentElement?.tagName === 'PRE') continue;
				const expression = parseInline(code.textContent ?? '');
				if (!expression) continue;
				const span = createSpan({ cls: 'exchangerates-dev-inline', text: '…' });
				code.replaceWith(span);
				void renderInto(span, this.client, expression, this.settings.decimals);
			}
		});

		this.registerMarkdownCodeBlockProcessor('exchangerates', (source, el) => {
			renderBlock(el, this.client, source, this.settings.decimals);
		});

		this.addCommand({
			id: 'insert-rate',
			name: 'Insert exchange rate',
			editorCallback: (editor) => {
				new InsertRateModal(this.app, this.client, this.settings.decimals, (text) => editor.replaceSelection(text)).open();
			},
		});

		this.addCommand({
			id: 'refresh-rates',
			name: 'Refresh rates',
			callback: () => this.client.clear(),
		});
	}

	async loadSettings(): Promise<void> {
		const saved = (await this.loadData()) as Partial<XrSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...saved };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
