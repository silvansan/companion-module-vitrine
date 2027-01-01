// The "file sent" signal for Companion triggers: on for a moment after every send. Triggers
// react to it going from off to on, so a send during the pulse turns it off first.
const PULSE_MS = 500
const GAP_MS = 100

class TakePulse {
	constructor(onChange) {
		this.onChange = onChange
		this.count = 0
		this.last = null // { kind, name, guest, guestName, file, background }
		this.on = false
		this.timer = null
	}

	sent(client, { assetId, entryId, background }) {
		const a = client.asset(assetId)
		const { guest, file } = client.locateTile(assetId, entryId)
		this.count++
		this.last = {
			kind: a ? a.kind : background ? 'audio' : client.engine().kind || '',
			name: a ? a.name : '',
			guest,
			guestName: guest ? client.guestName(client.guests()[guest - 1]) : '',
			file,
			background,
		}
	}

	start() {
		const again = this.on
		this.set(!again)
		this.timer = setTimeout(
			() => {
				if (again) this.start()
				else this.set(false)
			},
			again ? GAP_MS : PULSE_MS,
		)
	}

	set(on) {
		clearTimeout(this.timer)
		this.on = on
		this.onChange()
	}

	stop() {
		clearTimeout(this.timer)
		this.on = false
	}

	matches({ kind, guest }) {
		const t = this.last
		if (!this.on || !t) return false
		if (guest > 0 && t.guest !== guest) return false
		if (kind === 'screen') return !t.background
		return !kind || kind === 'any' || t.kind === kind
	}
}

module.exports = { TakePulse, PULSE_MS, GAP_MS }
