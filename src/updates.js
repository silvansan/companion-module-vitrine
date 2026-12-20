// Tells the user when a newer module release is on GitHub. Companion can't update a
// module that was imported as a package, so the module checks itself: at start and
// every 6 hours, from the Companion machine (no notice if it has no internet).
const { EventEmitter } = require('node:events')
const { version: CURRENT } = require('../package.json')

const RELEASES = 'https://api.github.com/repos/silvansan/companion-module-vitrine/releases/latest'
const DOWNLOAD = 'https://github.com/silvansan/companion-module-vitrine/releases/latest'
const EVERY_MS = 6 * 3600 * 1000

function parts(v) {
	return (String(v || '').match(/\d+/g) || []).slice(0, 3).map(Number)
}

// True when version a is newer than b (missing parts count as 0).
function newer(a, b) {
	const x = parts(a)
	const y = parts(b)
	if (!x.length) return false
	for (let i = 0; i < 3; i++) {
		if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
	}
	return false
}

class UpdateChecker extends EventEmitter {
	constructor(current, url) {
		super()
		this.current = current || CURRENT
		this.url = url || RELEASES
		this.latest = ''
		this.page = DOWNLOAD
		this.timer = null
	}

	get available() {
		return newer(this.latest, this.current)
	}

	start() {
		this.stop()
		this.check()
		this.timer = setInterval(() => this.check(), EVERY_MS)
	}

	stop() {
		clearInterval(this.timer)
		this.timer = null
	}

	async check() {
		try {
			const res = await fetch(this.url, {
				headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'companion-module-vitrine' },
				signal: AbortSignal.timeout(10000),
			})
			if (!res.ok) return
			const rel = await res.json()
			const latest = String(rel.tag_name || '').replace(/^v/, '')
			if (!latest || latest === this.latest) return
			this.latest = latest
			if (rel.html_url) this.page = rel.html_url
			this.emit('checked')
		} catch {
			// offline or rate-limited: try again at the next check
		}
	}
}

module.exports = { UpdateChecker, newer, CURRENT, DOWNLOAD }
