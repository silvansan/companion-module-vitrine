const { InstanceBase, InstanceStatus, runEntrypoint } = require('@companion-module/base')
const UpgradeScripts = require('./upgrades')
const { getConfigFields } = require('./config')
const { VitrineClient } = require('./client')
const { actionDefinitions } = require('./actions')
const { feedbackDefinitions } = require('./feedbacks')
const { variableDefinitions, variableValues } = require('./variables')
const { presetDefinitions } = require('./presets')
const { UpdateChecker } = require('./updates')
const { TakePulse } = require('./take')

class VitrineInstance extends InstanceBase {
	constructor(internal) {
		super(internal)
		this.selectedGuest = 1
		this.fileOffset = 0 // files scrolled past on the file buttons
		this.guestOffset = 0
		this.guestCount = 8
		this.slotCount = 16
		this.scrollRow = 0 // 0: scroll a whole page; N: scroll one row of N buttons
		this.captionMode = 'name'
		// The file and guest buttons that are really placed (button id → slot number), so
		// scrolling knows how many buttons show at once without having to be told.
		this.placed = { files: new Map(), guests: new Map() }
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
		// Files sent since the module started, for triggers.
		this.take = new TakePulse(() => this.checkFeedbacks('file_sent'))
		this.client.on('take', (take) => {
			this.take.sent(this.client, take)
			this.refresh() // the variables first: a trigger's actions may use them
			this.take.start()
		})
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
		this.captionMode = ['name', 'name_length', 'over', 'none'].includes(config.caption) ? config.caption : 'name'
		this.setActionDefinitions(actionDefinitions(this))
		this.setFeedbackDefinitions(feedbackDefinitions(this))
		this.setVariableDefinitions(variableDefinitions(this))
		this.setPresetDefinitions(presetDefinitions(this))
		this.subscribeActions('toggle_file', 'take_file', 'select_guest')
		this.subscribeFeedbacks('file_image', 'file_live', 'file_pending', 'guest_selected', 'guest_live')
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
		this.take.stop()
		clearTimeout(this.refreshTimer)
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
		if (this.selectedGuest !== before) this.fileOffset = 0
		// Keep the selected guest among the guest buttons shown.
		const first = this.guestOffset + 1
		if (this.selectedGuest < first || this.selectedGuest >= first + this.size('guests')) {
			this.guestOffset = Math.min(this.selectedGuest - 1, this.maxOffset('guests'))
		}
		this.refresh()
	}

	clampGuest() {
		const count = this.client.guests().length
		if (count > 0 && this.selectedGuest > count) this.selectedGuest = count
		this.fileOffset = Math.min(this.fileOffset, this.maxOffset('files'))
		this.guestOffset = Math.min(this.guestOffset, this.maxOffset('guests'))
	}

	// Scrolling: the guest and file buttons show a window of the list. Each ◀/▶ button
	// moves it by its own number of buttons, or by the connection's default (a whole
	// page, or one row).
	size(what) {
		const placed = this.placed[what]
		if (placed.size) return Math.max(...placed.values())
		return what === 'guests' ? this.guestCount : this.slotCount
	}

	// Called by the subscribe/unsubscribe of file and guest buttons on the dynamic page.
	trackButton(what, id, slot) {
		const before = this.size(what)
		if (slot > 0) this.placed[what].set(id, slot)
		else this.placed[what].delete(id)
		if (this.size(what) !== before) {
			this.clampGuest()
			this.refreshSoon()
		}
	}

	// Many buttons subscribe at once at start-up: refresh once after them.
	refreshSoon() {
		clearTimeout(this.refreshTimer)
		this.refreshTimer = setTimeout(() => this.refresh(), 50)
	}

	total(what) {
		return what === 'guests' ? this.client.guests().length : this.client.files(this.selectedGuest).length
	}

	offset(what) {
		return what === 'guests' ? this.guestOffset : this.fileOffset
	}

	defaultStep(what) {
		const size = this.size(what)
		return this.scrollRow > 0 ? Math.min(this.scrollRow, size) : size
	}

	// Furthest the window can go. Scrolling by pages stops at the last page (which can
	// be part-filled, like the tablets); scrolling by rows stops when the last item
	// reaches the last button.
	maxOffset(what) {
		const n = this.total(what)
		const size = this.size(what)
		if (n <= size) return 0
		if (this.scrollRow > 0) return n - size
		return Math.floor((n - 1) / size) * size
	}

	canPage(what, dir) {
		const o = this.offset(what)
		return dir === 'prev' ? o > 0 : o < this.maxOffset(what)
	}

	// dir: next, prev or first; by: buttons to move (0 = the default).
	turnPage(what, dir, by) {
		const step = Number(by) > 0 ? Number(by) : this.defaultStep(what)
		let o = this.offset(what)
		if (dir === 'first') o = 0
		else if (dir === 'prev') o = Math.max(0, o - step)
		else o = Math.min(this.maxOffset(what), o + step)
		if (what === 'guests') this.guestOffset = o
		else this.fileOffset = o
		this.refresh()
	}

	// File number of file button `slot` (1-based) in the window shown.
	fileOnPage(slot) {
		return this.fileOffset + slot
	}

	guestOnPage(slot) {
		return this.guestOffset + slot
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
