// Talks to the Vitrine agent on the vMix PC: one HTTP bootstrap for the
// catalog, then a WebSocket for live state. Works without Companion, so it
// can be tested on its own (see test/).
const { EventEmitter } = require('node:events')

const KINDS = { photo: 'PHOTO', video: 'VIDEO', audio: 'AUDIO' }

function mmss(ms) {
	if (!ms || ms < 0) ms = 0
	const total = Math.floor(ms / 1000)
	const h = Math.floor(total / 3600)
	const m = Math.floor((total % 3600) / 60)
	const s = String(total % 60).padStart(2, '0')
	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

// What went wrong, in words for the connection status and the log. fetch() only says
// "fetch failed"; the reason is in its cause.
function explain(e, base) {
	const code = (e.cause && e.cause.code) || ''
	if (code === 'ECONNREFUSED') {
		return `Nothing answers at ${base}. Check the port, and that the Vitrine agent is running and listens on this address.`
	}
	if (e.name === 'TimeoutError' || code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT') {
		return `No answer from ${base}. Check the address, the network and the firewall on the vMix PC.`
	}
	if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `Unknown address: ${base}. Check the agent address.`
	if (e.cause) return `Can't reach ${base}: ${code || e.cause.message || e.message}`
	return e.message
}

class VitrineClient extends EventEmitter {
	constructor() {
		super()
		this.catalog = null // what /api/bootstrap returns
		this.status = null // the latest "state" message
		this.connected = false
		this.ws = null
		this.timer = null
		this.stopped = true
		this.attempt = 0 // changes on every start/stop, so an older try can't report any more
		this.loggedError = ''
		this.lastPosAt = 0
		this.images = new Map() // url → { png64 } once loaded, { png64: null } while loading or unavailable
		this.imagesUnsupported = false
	}

	configure({ host, port, apiKey }) {
		// Accept "http://1.2.3.4:8090/" too: keep only the host name.
		const clean = String(host || '127.0.0.1')
			.trim()
			.replace(/^https?:\/\//i, '')
			.replace(/\/.*$/, '')
			.replace(/:\d+$/, '')
		this.base = `http://${clean || '127.0.0.1'}:${port || 8090}`
		this.apiKey = (apiKey || '').trim()
		this.images.clear()
		this.imagesUnsupported = false
	}

	start() {
		this.stop()
		this.stopped = false
		this.connect()
	}

	stop() {
		this.stopped = true
		this.attempt++
		this.loggedError = ''
		clearTimeout(this.timer)
		if (this.ws) {
			try {
				this.ws.close()
			} catch {
				// already closed
			}
			this.ws = null
		}
		this.setConnected(false, '')
	}

	setConnected(ok, error) {
		const changed = ok !== this.connected || error !== this.error
		this.connected = ok
		this.error = error
		// Each problem goes in the log once, not at every retry.
		if (ok) {
			this.loggedError = ''
			if (changed) this.emit('log', 'info', `Connected to the Vitrine agent at ${this.base}`)
		} else if (error && error !== this.loggedError) {
			this.loggedError = error
			this.emit('log', 'error', error)
		}
		if (changed) this.emit('connection', ok, error)
	}

	retry(delay) {
		if (this.stopped) return
		clearTimeout(this.timer)
		this.timer = setTimeout(() => this.connect(), delay)
	}

	async connect() {
		if (this.stopped) return
		const attempt = this.attempt
		if (!this.apiKey) {
			this.setConnected(false, 'No API key. Create one on the agent settings page (Integrations).')
			return
		}
		try {
			await this.loadCatalog()
		} catch (e) {
			if (attempt !== this.attempt) return
			this.setConnected(false, explain(e, this.base))
			this.retry(5000)
			return
		}
		if (attempt !== this.attempt) return
		const url = this.base.replace(/^http/, 'ws') + '/ws?key=' + encodeURIComponent(this.apiKey)
		let ws
		try {
			ws = new WebSocket(url)
		} catch (e) {
			this.setConnected(false, e.message)
			this.retry(5000)
			return
		}
		this.ws = ws
		ws.onopen = () => {
			if (this.ws === ws) this.setConnected(true, '')
		}
		ws.onmessage = (ev) => this.onMessage(ev.data)
		ws.onclose = () => {
			if (this.ws !== ws) return
			this.ws = null
			this.setConnected(false, 'Connection to the agent closed')
			this.retry(2000)
		}
		ws.onerror = () => {
			// onclose follows
		}
	}

	async request(method, path, body) {
		const res = await fetch(this.base + path, {
			method,
			headers: { Authorization: 'Bearer ' + this.apiKey, 'Content-Type': 'application/json' },
			body: body ? JSON.stringify(body) : undefined,
			signal: AbortSignal.timeout(5000),
		})
		let data = {}
		try {
			data = await res.json()
		} catch {
			// empty body
		}
		if (res.status === 401) throw new Error('The API key was refused. Create a new one on the agent settings page.')
		if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
		return data
	}

	// ---------- button pictures ----------

	// The file's picture as base64 PNG of w×h pixels (scaled to cover and cropped by the
	// agent, dim = percent darker), or null while it loads or if there is none. When it
	// arrives, 'images' is emitted so the feedbacks can be checked again.
	buttonImage(asset, w, h, dim) {
		if (!asset || !asset.ready || !asset.thumb || this.imagesUnsupported || !this.apiKey) return null
		w = Math.max(1, Math.min(512, Math.round(w)))
		h = Math.max(1, Math.min(512, Math.round(h)))
		const url = `${asset.thumb}${asset.thumb.includes('?') ? '&' : '?'}w=${w}&h=${h}&dim=${dim || 0}`
		const hit = this.images.get(url)
		if (hit) return hit.png64
		if (this.images.size > 500) this.images.clear()
		const entry = { png64: null }
		this.images.set(url, entry)
		this.fetchImage(url)
			.then((png64) => {
				entry.png64 = png64
				if (png64) this.emit('images')
			})
			.catch(() => {
				// Not on the agent (any more): try again later.
				setTimeout(() => {
					if (this.images.get(url) === entry) this.images.delete(url)
				}, 30000)
			})
		return null
	}

	async fetchImage(url) {
		const res = await fetch(this.base + url, {
			headers: { Authorization: 'Bearer ' + this.apiKey },
			signal: AbortSignal.timeout(5000),
		})
		if (!res.ok) throw new Error(`HTTP ${res.status}`)
		if (!(res.headers.get('content-type') || '').startsWith('image/png')) {
			// An older agent ignores the size and sends the tablet's JPEG.
			if (!this.imagesUnsupported) {
				this.imagesUnsupported = true
				this.emit('log', 'warn', 'Update the Vitrine agent on the vMix PC to see pictures on the file buttons.')
			}
			return null
		}
		return Buffer.from(await res.arrayBuffer()).toString('base64')
	}

	post(path, body) {
		return this.request('POST', path, body || {})
	}

	async loadCatalog() {
		this.catalog = await this.request('GET', '/api/bootstrap')
		if (this.catalog.status) this.status = this.catalog.status
		this.emit('catalog')
		this.emit('state')
	}

	onMessage(raw) {
		let msg
		try {
			msg = JSON.parse(raw)
		} catch {
			return
		}
		if (msg.type === 'state') {
			this.status = msg
			const take = this.detectTake(msg.engine || {})
			if (take) this.emit('take', take)
			this.emit('state')
		} else if (msg.type === 'catalog') {
			this.loadCatalog().catch(() => {})
		} else if (msg.type === 'screens' && this.catalog) {
			this.catalog.screens = msg.screens
			this.emit('catalog')
		} else if (msg.type === 'settings' && this.catalog) {
			this.catalog.settings = msg.settings
		}
	}

	// ---------- a tile was sent ----------

	// Compares each live state with the one before: returns the file that has just gone live
	// ({ assetId, entryId, background }), or null. The agent reports a file as pending while
	// it is being sent, so sending the file that is already live counts too. What is live
	// when the connection opens is not a new send.
	detectTake(e) {
		const before = this.takeSocket === this.ws ? this.engineBefore : null
		this.takeSocket = this.ws
		this.engineBefore = e
		if (!before) return null
		const sent = (was, now, error) => {
			if (!now.asset_id || now.pending_id) return now.asset_id && now.asset_id !== was.asset_id
			if (was.pending_id) return was.pending_id === now.asset_id && !error
			return now.asset_id !== was.asset_id || (now.entry_id || 0) !== (was.entry_id || 0)
		}
		if (sent(before, e, e.error)) return { assetId: e.asset_id, entryId: e.entry_id || 0, background: false }
		const au = e.audio || {}
		if (sent(before.audio || {}, au, e.error)) {
			return { assetId: au.asset_id, entryId: au.entry_id || 0, background: true }
		}
		return null
	}

	// ---------- reading the catalog ----------

	engine() {
		return (this.status && this.status.engine) || {}
	}

	guests() {
		return (this.catalog && this.catalog.sets) || []
	}

	guestName(set) {
		return set ? set.guest || set.title || 'Guest' : ''
	}

	asset(id) {
		return this.catalog && this.catalog.assets ? this.catalog.assets[String(id)] : null
	}

	// Files of guest n (1-based) in tablet order, only those on this PC.
	files(n) {
		const set = this.guests()[n - 1]
		if (!set) return []
		return set.items.map((id) => this.asset(id)).filter(Boolean)
	}

	fileAt(guest, file) {
		return this.files(guest)[file - 1] || null
	}

	guestNumberOfSet(setId) {
		const i = this.guests().findIndex((s) => s.id === setId)
		return i < 0 ? 0 : i + 1
	}

	// Where an asset sits as guest/file numbers (first match).
	locate(assetId) {
		const sets = this.guests()
		for (let g = 0; g < sets.length; g++) {
			const f = this.files(g + 1).findIndex((a) => a.id === assetId)
			if (f >= 0) return { guest: g + 1, file: f + 1 }
		}
		return { guest: 0, file: 0 }
	}

	// The same for a tile: the entry says which guest's tile it was when several guests have
	// the file, and which of a guest's clips of one video.
	locateTile(assetId, entryId) {
		const sets = this.guests()
		for (let g = 0; entryId && g < sets.length; g++) {
			const f = (sets[g].entries || []).filter((x) => this.asset(x.asset_id)).findIndex((x) => x.id === entryId)
			if (f >= 0) return { guest: g + 1, file: f + 1 }
		}
		return this.locate(assetId)
	}

	pulpitScreens() {
		return ((this.catalog && this.catalog.screens) || []).filter((s) => s.role === 'pulpit')
	}

	// What the transport (play/pause/seek) acts on: the live video or audio card,
	// otherwise an audio file playing behind the default input.
	playing() {
		const e = this.engine()
		if (e.asset_id && (e.kind === 'video' || e.kind === 'audio')) {
			return { assetId: e.asset_id, positionMs: e.position_ms, durationMs: e.duration_ms, paused: e.paused }
		}
		const au = e.audio || {}
		if (au.asset_id) {
			return { assetId: au.asset_id, positionMs: au.position_ms, durationMs: au.duration_ms, paused: au.paused }
		}
		return null
	}

	isLive(assetId) {
		const e = this.engine()
		return !!assetId && (e.asset_id === assetId || (e.audio && e.audio.asset_id === assetId))
	}

	isPending(assetId) {
		const e = this.engine()
		return !!assetId && (e.pending_id === assetId || (e.audio && e.audio.pending_id === assetId))
	}

	// "none", "photo", "video" or "audio": what is on screen or playing now.
	liveKind() {
		const e = this.engine()
		if (e.asset_id) return e.kind || 'none'
		if (e.audio && e.audio.asset_id) return 'audio'
		return 'none'
	}

	// ---------- commands ----------

	take(guest, file, from) {
		return this.post('/api/take', { guest, file, from: from === 'resume' ? 'resume' : 'start' })
	}

	// Tap behaviour of the tablets: live → back to the default input, otherwise take it.
	async toggle(guest, file, from) {
		const a = this.fileAt(guest, file)
		if (!a) throw new Error(`Guest ${guest} has no file ${file}`)
		const e = this.engine()
		if (e.asset_id === a.id) return this.post('/api/clear')
		if (e.audio && e.audio.asset_id === a.id) return this.post('/api/audio/stop')
		return this.take(guest, file, from)
	}

	clear() {
		return this.post('/api/clear')
	}

	stopAudio() {
		return this.post('/api/audio/stop')
	}

	play() {
		return this.post('/api/play')
	}

	pause() {
		return this.post('/api/pause')
	}

	playPause() {
		const p = this.playing()
		if (!p) return Promise.resolve()
		return p.paused ? this.play() : this.pause()
	}

	seekTo(ms) {
		const p = this.playing()
		if (!p) return Promise.resolve()
		const max = p.durationMs ? Math.max(0, p.durationMs - 500) : ms
		return this.post('/api/seek', { position_ms: Math.max(0, Math.min(Math.round(ms), max)) })
	}

	seekBy(seconds) {
		const p = this.playing()
		if (!p) return Promise.resolve()
		return this.seekTo(p.positionMs + seconds * 1000)
	}

	markers(assetId) {
		const a = this.asset(assetId)
		return a && a.markers ? [...a.markers].sort((x, y) => x.t_ms - y.t_ms) : []
	}

	jumpToMarker(n) {
		const p = this.playing()
		if (!p) return Promise.resolve()
		const m = this.markers(p.assetId)[n - 1]
		if (!m) throw new Error(`This file has no marker ${n}`)
		return this.seekTo(m.t_ms)
	}

	addMarker(label) {
		const p = this.playing()
		if (!p) throw new Error('Nothing is playing')
		return this.post('/api/markers', { asset_id: p.assetId, t_ms: p.positionMs, label: label || '' })
	}

	// ---------- guests asking to control the screen from their phone ----------

	// Open requests, oldest first: { set_id, guest, by, at, elsewhere }.
	requests() {
		const list = (this.status && this.status.requests) || []
		return [...list].sort((a, b) => String(a.at).localeCompare(String(b.at)))
	}

	// Guests who have control now: { set_id, guest, until }.
	controls() {
		return (this.status && this.status.controls) || []
	}

	// Give (on) or decline/take back (off) control, like the back tablet's buttons.
	setControl(setId, on) {
		return this.post('/api/control', { set_id: setId, on: !!on })
	}

	async answerRequest(n, give) {
		const r = this.requests()[n - 1]
		if (!r) return
		return this.setControl(r.set_id, give)
	}

	sendToPulpit(guest) {
		return this.post('/api/pulpit', { guest })
	}

	async pulpitPage(page) {
		for (const sc of this.pulpitScreens()) {
			await this.post(`/api/screens/${sc.id}/command`, { action: 'goto_page', page: page - 1 })
		}
	}
}

module.exports = { VitrineClient, mmss, KINDS }
