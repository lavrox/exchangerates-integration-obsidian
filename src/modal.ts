import { type App, Modal, Notice, Setting } from 'obsidian';
import type { RatesClient } from './client';
import { formatDetail, formatText } from './format';
import { isIsoDate } from './parse';

/** Asks for a pair, an amount and an optional day, then hands the finished text to `insert`. */
export class InsertRateModal extends Modal {
	private from = 'USD';
	private to = 'EUR';
	private amount = '';
	private date = '';

	constructor(
		app: App,
		private readonly client: RatesClient,
		private readonly decimals: number,
		private readonly insert: (text: string) => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		new Setting(contentEl).setName('Insert exchange rate').setHeading();
		new Setting(contentEl).setName('From').addText((t) => t.setValue(this.from).onChange((v) => (this.from = v.trim().toUpperCase())));
		new Setting(contentEl).setName('To').addText((t) => t.setValue(this.to).onChange((v) => (this.to = v.trim().toUpperCase())));
		new Setting(contentEl)
			.setName('Amount')
			.setDesc('Leave empty to insert the rate of one unit.')
			.addText((t) => t.setPlaceholder('100').onChange((v) => (this.amount = v.trim())));
		new Setting(contentEl)
			.setName('Date')
			.setDesc('Leave empty for the latest rate, or write a past day as YYYY-MM-DD.')
			.addText((t) => t.setPlaceholder('2026-12-18').onChange((v) => (this.date = v.trim())));
		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText('Insert')
				.setCta()
				.onClick(() => void this.submit()),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async submit(): Promise<void> {
		const amount = this.amount === '' ? null : Number(this.amount.replace(',', '.'));
		if (amount !== null && !(Number.isFinite(amount) && amount > 0)) {
			new Notice('The amount must be a positive number.');
			return;
		}
		if (this.date !== '' && !isIsoDate(this.date)) {
			new Notice('The date must be written as YYYY-MM-DD.');
			return;
		}
		try {
			const conversion = await this.client.convert({ from: this.from, to: this.to, amount, date: this.date || null });
			this.insert(`${formatText(conversion, this.decimals)} (${formatDetail(conversion, this.decimals)})`);
			this.close();
		} catch (error) {
			new Notice(`exchangerates.dev: ${error instanceof Error ? error.message : 'Something went wrong.'}`);
		}
	}
}
