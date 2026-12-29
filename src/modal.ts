import { type App, Modal, Notice, Setting } from 'obsidian';
import type { RatesClient } from './client';
import { formatDetail, formatText } from './format';
import { describeError } from './render';
import { isIsoDate, toAmount } from './parse';

/** Asks for a pair, an amount and an optional day, then hands the finished text to `insert`. */
export class InsertRateModal extends Modal {
	private from = 'USD';
	private to = 'EUR';
	private amount = '';
	private date = '';
	private busy = false;
	private closed = false;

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
		this.setTitle('Insert exchange rate');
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
		this.closed = true;
		this.contentEl.empty();
	}

	private async submit(): Promise<void> {
		if (this.busy) return;
		const amount = this.amount === '' ? null : toAmount(this.amount);
		if (this.amount !== '' && amount === null) {
			new Notice('The amount must be a positive number, for example 100 or 1,000.50.');
			return;
		}
		if (this.date !== '' && !isIsoDate(this.date)) {
			new Notice('The date must be written as YYYY-MM-DD.');
			return;
		}
		this.busy = true;
		try {
			const conversion = await this.client.convert({ from: this.from, to: this.to, amount, date: this.date || null });
			// Closing the window while the answer was on its way cancels the insert.
			if (this.closed) return;
			this.insert(`${formatText(conversion, this.decimals)} (${formatDetail(conversion, this.decimals)})`);
			this.close();
		} catch (error) {
			if (!this.closed) new Notice(describeError(error));
		} finally {
			this.busy = false;
		}
	}
}
