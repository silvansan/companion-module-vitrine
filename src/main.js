const { InstanceBase, InstanceStatus, runEntrypoint } = require('@companion-module/base')
const UpgradeScripts = require('./upgrades')
const { getConfigFields } = require('./config')
const { VitrineClient } = require('./client')
const { actionDefinitions } = require('./actions')
const { feedbackDefinitions } = require('./feedbacks')
const { variableDefinitions, variableValues } = require('./variables')
const { presetDefinitions } = require('./presets')
const { UpdateChecker } = require('./updates')

class VitrineInstance extends InstanceBase {
	constructor(internal) {
		super(internal)
		this.selectedGuest = 1
		this.client = new VitrineClient()
		this.client.on('connection', () => {
			this.showStatus()
			this.refresh()
		})
		this.client.on('catalog', () => {
			this.clampGuest()
			this.refresh()
		})
		this.client.on('state', () => this.refresh())
		this.updates = new UpdateChecker()
		this.updates.on('checked', () => {
			if (this.updates.available) {
				this.log(
					'warn',
					`Vitrine module v${this.updates.latest} is available (this is v${this.updates.current}). ` +
						`Download it from ${this.updates.page} and import it under Modules → Import module package.`,
				)
			}
			this.showStatus()
			this.refresh()
		})
		this.client.on('images', () => this.checkFeedbacks('file_image'))
		this.client.on('log', (level, msg) => this.log(level, msg))
	}

	async init(config, _isFirstInit, secrets) {
		await this.configUpdated(config, secrets)
	}

	// The API key is a secret field: Companion 4+ passes it in `secrets`, not in `config`
	// (older versions put it in config, so both are read).
	async configUpdated(config, secrets) {
		this.config = config
		const apiKey = (secrets && secrets.apiKey) || config.apiKey || ''
		this.guestCount = Math.max(1, Math.min(32, Number(config.guests) || 8))
		this.slotCount = Math.max(1, Math.min(64, Number(config.slots) || 16))
		this.setActionDefinitions(actionDefinitions(this))
		this.setFeedbackDefinitions(feedbackDefinitions(this))
		this.setVariableDefinitions(variableDefinitions(this))
		this.setPresetDefinitions(presetDefinitions(this))
		this.updateStatus(InstanceStatus.Connecting)
		this.client.configure({ host: config.host, port: config.port, apiKey })
		this.client.start()
		if (config.checkUpdates === false) this.updates.stop()
		else if (!this.updates.timer) this.updates.start()
		this.refresh()
	}

	async destroy() {
		this.client.stop()
		this.updates.stop()
	}

	// The connection status, with a note when a newer module version is out (shown in
	// Companion's Connections list next to the status).
	showStatus() {
		const c = this.client
		const update =
			this.config && this.config.checkUpdates !== false && this.updates.available
				? `Update available: v${this.updates.latest}`
				: ''
		if (c.connected) this.updateStatus(InstanceStatus.Ok, update || null)
		else if (c.error && c.error.includes('API key')) this.updateStatus(InstanceStatus.BadConfig, c.error)
		else if (this.config) this.updateStatus(InstanceStatus.ConnectionFailure, c.error || 'Not connected')
	}

	getConfigFields() {
		return getConfigFields()
	}

	selectGuest(n) {
		this.selectedGuest = Math.max(1, Number(n) || 1)
		this.clampGuest()
		this.refresh()
	}

	clampGuest() {
		const count = this.client.guests().length
		if (count > 0 && this.selectedGuest > count) this.selectedGuest = count
	}

	// Variables and feedbacks follow every state message (several per second
	// while a video plays), so only changed values are sent.
	refresh() {
		const values = variableValues(this)
		const changed = {}
		this.lastValues = this.lastValues || {}
		for (const [k, val] of Object.entries(values)) {
			if (this.lastValues[k] !== val) changed[k] = val
		}
		this.lastValues = values
		if (Object.keys(changed).length) this.setVariableValues(changed)
		this.checkFeedbacks()
	}
}

runEntrypoint(VitrineInstance, UpgradeScripts)
