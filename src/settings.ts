import { type App, PluginSettingTab, SecretComponent, Setting } from 'obsidian';
import type ExchangeratesPlugin from './main';
import type { XrSettings } from './types';

export const DEFAULT_SETTINGS: XrSettings = {
	apiKeySecret: 'exchangerates-dev-api-key',
	decimals: 4,
};

export class ExchangeratesSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: ExchangeratesPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('API key')
			.setDesc('Your exchangerates.dev API key. A free key is available at exchangerates.dev. It is kept in Obsidian secret storage, not in the plugin data file.')
			.addComponent((el) =>
				new SecretComponent(this.app, el).setValue(this.plugin.settings.apiKeySecret).onChange(async (name) => {
					this.plugin.settings.apiKeySecret = name ?? '';
					this.plugin.client.clear();
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName('Decimal places')
			.setDesc('How many decimal places to show in amounts. Rates below 1 always show at least six.')
			.addSlider((slider) =>
				slider
					.setLimits(0, 8, 1)
					.setValue(this.plugin.settings.decimals)
					.onChange(async (value) => {
						this.plugin.settings.decimals = value;
						await this.plugin.saveSettings();
					}),
			);
	}
}
