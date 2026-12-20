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
		this.filePage = 0 // pages of the file buttons, 0-based
		this.guestPage = 0
		this.guestCount = 8
		this.slotCount = 16
		this.scrollRow = 0 // 0: scroll a whole page; N: scroll one row of N buttons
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
		this.scrollRow = Math.max(0, Math.min(16, Number(config.scrollRow) || 0))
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
		const before = this.selectedGuest
		this.selectedGuest = Math.max(1, Number(n) || 1)
		this.clampGuest()
		if (this.selectedGuest !== before) this.filePage = 0
		// Keep the selected guest among the guest buttons shown.
		const first = this.guestOnPage(1)
		if (this.selectedGuest < first || this.selectedGuest >= first + this.guestCount) {
			this.guestPage = Math.min(
				Math.floor((this.selectedGuest - 1) / this.step('guests')),
				this.pageCount('guests') - 1,
			)
		}
		this.refresh()
	}

	clampGuest() {
		const count = this.client.guests().length
		if (count > 0 && this.selectedGuest > count) this.selectedGuest = count
		this.filePage = Math.min(this.filePage, this.pageCount('files') - 1)
		this.guestPage = Math.min(this.guestPage, this.pageCount('guests') - 1)
	}

	// Scrolling: the buttons show a window of guests or files. ◀/▶ move it by a whole
	// page or, with "Scroll by one row", by one row of buttons.
	size(what) {
		return what === 'guests' ? this.guestCount : this.slotCount
	}

	step(what) {
		const size = this.size(what)
		return this.scrollRow > 0 ? Math.min(this.scrollRow, size) : size
	}

	// Number of scroll positions (the last one shows the last guest or file).
	pageCount(what) {
		const n = what === 'guests' ? this.client.guests().length : this.client.files(this.selectedGuest).length
		const size = this.size(what)
		const step = this.step(what)
		if (n <= size) return 1
		return 1 + Math.ceil((n - size) / step)
	}

	page(what) {
		return what === 'guests' ? this.guestPage : this.filePage
	}

	canPage(what, dir) {
		const p = this.page(what)
		return dir === 'prev' ? p > 0 : p < this.pageCount(what) - 1
	}

	turnPage(what, dir) {
		const count = this.pageCount(what)
		let p = this.page(what)
		if (dir === 'first') p = 0
		else if (dir === 'prev') p = Math.max(0, p - 1)
		else p = Math.min(count - 1, p + 1)
		if (what === 'guests') this.guestPage = p
		else this.filePage = p
		this.refresh()
	}

	// File number of the file button `slot` on the current page.
	fileOnPage(slot) {
		return this.filePage * this.step('files') + slot
	}

	guestOnPage(slot) {
		return this.guestPage * this.step('guests') + slot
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
