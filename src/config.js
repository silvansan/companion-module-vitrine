function getConfigFields() {
	return [
		{
			type: 'static-text',
			id: 'info',
			width: 12,
			label: 'Setup',
			value:
				'On the vMix PC, open the Vitrine settings page (tray icon → Settings), go to Integrations and create an API key. ' +
				'Use 127.0.0.1 if Companion runs on the vMix PC, otherwise the vMix PC address (the agent must listen on the LAN, e.g. "listen": "0.0.0.0:8090").',
		},
		{ type: 'textinput', id: 'host', label: 'Agent address', width: 8, default: '127.0.0.1' },
		{ type: 'number', id: 'port', label: 'Port', width: 4, min: 1, max: 65535, default: 8090 },
		{ type: 'secret-text', id: 'apiKey', label: 'API key (vik_…)', width: 12, default: '' },
		{
			type: 'number',
			id: 'guests',
			label: 'Guest variables/presets',
			tooltip: 'How many guest_N variables and guest buttons to create',
			width: 6,
			min: 1,
			max: 32,
			default: 8,
		},
		{
			type: 'number',
			id: 'slots',
			label: 'File variables/presets',
			tooltip: 'How many file buttons for the selected guest (slot_N)',
			width: 6,
			min: 1,
			max: 64,
			default: 16,
		},
		{
			type: 'dropdown',
			id: 'caption',
			label: 'Text on picture buttons',
			width: 12,
			default: 'name',
			choices: [
				{ id: 'name', label: 'Name, one line under the picture' },
				{ id: 'name_length', label: 'Length and name, two lines under the picture' },
				{ id: 'over', label: 'Name over the whole picture' },
				{ id: 'none', label: 'No text, only the picture' },
			],
		},
		{
			type: 'dropdown',
			id: 'scrollRow',
			label: 'The ◀ / ▶ buttons scroll by',
			tooltip: 'A whole page of guest or file buttons, or one row (choose how many buttons your rows have)',
			width: 12,
			default: 0,
			choices: [
				{ id: 0, label: 'A whole page' },
				{ id: 3, label: 'One row of 3 buttons' },
				{ id: 4, label: 'One row of 4 buttons' },
				{ id: 5, label: 'One row of 5 buttons (Stream Deck 15)' },
				{ id: 6, label: 'One row of 6 buttons' },
				{ id: 7, label: 'One row of 7 buttons' },
				{ id: 8, label: 'One row of 8 buttons (Stream Deck XL 32)' },
			],
		},
		{
			type: 'checkbox',
			id: 'checkUpdates',
			label: 'Tell me when a new version of this module is out',
			tooltip: 'Checks GitHub from this computer every 6 hours',
			width: 12,
			default: true,
		},
	]
}

module.exports = { getConfigFields }
