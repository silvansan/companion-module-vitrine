const { mmss, KINDS } = require('./client')

function shortName(name, max) {
	if (!name) return ''
	return name.length > max ? name.slice(0, max - 1) + '…' : name
}

function variableDefinitions(self) {
	const defs = [
		{ variableId: 'connected', name: 'Connected to the agent (true/false)' },
		{ variableId: 'vmix_ok', name: 'vMix reachable (true/false)' },
		{ variableId: 'service_name', name: 'Current service' },
		{ variableId: 'guest_count', name: 'Number of guests' },
		{ variableId: 'selected_guest', name: 'Selected guest number' },
		{ variableId: 'selected_guest_name', name: 'Selected guest name' },
		{ variableId: 'selected_file_count', name: 'Number of files of the selected guest' },
		{ variableId: 'live_kind', name: 'What is live: none, photo, video or audio' },
		{ variableId: 'live_name', name: 'Name of the live file' },
		{ variableId: 'live_guest', name: 'Guest number of the live file' },
		{ variableId: 'live_guest_name', name: 'Guest name of the live file' },
		{ variableId: 'live_file', name: 'File number of the live file' },
		{ variableId: 'sent_count', name: 'Files sent to the projector since the module started' },
		{ variableId: 'sent_kind', name: 'Last file sent: photo, video or audio' },
		{ variableId: 'sent_name', name: 'Last file sent: name' },
		{ variableId: 'sent_guest', name: 'Last file sent: guest number' },
		{ variableId: 'sent_guest_name', name: 'Last file sent: guest name' },
		{ variableId: 'sent_file', name: 'Last file sent: file number' },
		{ variableId: 'on_screen_kind', name: 'What is on the projector mix: none, photo, video or audio' },
		{ variableId: 'audio_playing', name: 'An audio file plays behind the default input (true/false)' },
		{ variableId: 'playing', name: 'A video or audio is playing and not paused (true/false)' },
		{ variableId: 'paused', name: 'The video/audio is paused (true/false)' },
		{ variableId: 'position', name: 'Position (m:ss)' },
		{ variableId: 'duration', name: 'Duration (m:ss)' },
		{ variableId: 'time_left', name: 'Time left (m:ss)' },
		{ variableId: 'time_left_s', name: 'Time left in seconds' },
		{ variableId: 'marker_count', name: 'Markers of the playing file' },
		{ variableId: 'pulpit_guest', name: 'Guest number shown on the pulpit tablet' },
		{ variableId: 'pulpit_guest_name', name: 'Guest name shown on the pulpit tablet' },
		{ variableId: 'request_count', name: 'Guests waiting for an answer to their control request' },
		{ variableId: 'control_count', name: 'Guests who control the screen from their phone' },
		{ variableId: 'control_names', name: 'Names of the guests who have control' },
		{ variableId: 'file_page', name: 'Page of the file buttons (1-based)' },
		{ variableId: 'file_pages', name: 'Pages of file buttons for the selected guest' },
		{ variableId: 'file_first', name: 'File number on the first file button' },
		{ variableId: 'file_last', name: 'File number on the last used file button' },
		{ variableId: 'file_total', name: 'Files of the selected guest' },
		{ variableId: 'file_range', name: 'Files shown, e.g. 5-8/12' },
		{ variableId: 'guest_page', name: 'Page of the guest buttons (1-based)' },
		{ variableId: 'guest_pages', name: 'Pages of guest buttons' },
		{ variableId: 'guest_first', name: 'Guest number on the first guest button' },
		{ variableId: 'guest_last', name: 'Guest number on the last used guest button' },
		{ variableId: 'guest_total', name: 'Number of guests' },
		{ variableId: 'guest_range', name: 'Guests shown, e.g. 1-4/9' },
		{ variableId: 'module_version', name: 'Version of this module' },
		{ variableId: 'module_latest', name: 'Newest version of this module on GitHub' },
		{ variableId: 'module_update_available', name: 'A newer module version is out (true/false)' },
	]
	for (let i = 1; i <= self.guestCount; i++) {
		defs.push({ variableId: `guest_${i}`, name: `Guest button ${i} on the current guest page: name` })
	}
	for (let i = 1; i <= self.slotCount; i++) {
		defs.push({ variableId: `slot_${i}_name`, name: `Selected guest, file ${i}: name` })
		defs.push({ variableId: `slot_${i}_kind`, name: `Selected guest, file ${i}: photo/video/audio` })
		defs.push({ variableId: `slot_${i}_label`, name: `Selected guest, file ${i}: button text` })
		defs.push({ variableId: `slot_${i}_duration`, name: `Selected guest, file ${i}: duration (m:ss)` })
		defs.push({
			variableId: `slot_${i}_caption`,
			name: `Selected guest, file ${i}: text on the picture button (see Text on picture buttons)`,
		})
	}
	for (let i = 1; i <= 4; i++) {
		defs.push({ variableId: `request_${i}_name`, name: `Control request ${i}: guest name` })
		defs.push({ variableId: `request_${i}_label`, name: `Control request ${i}: button text` })
	}
	for (let i = 1; i <= 8; i++) {
		defs.push({ variableId: `marker_${i}`, name: `Playing file, marker ${i} label` })
	}
	return defs
}

function variableValues(self) {
	const c = self.client
	const v = {}
	const guests = c.guests()
	const e = c.engine()
	const sel = self.selectedGuest
	const files = c.files(sel)

	v.connected = c.connected ? 'true' : 'false'
	v.vmix_ok = e.vmix_ok ? 'true' : 'false'
	v.service_name = (c.catalog && c.catalog.service && c.catalog.service.name) || ''
	v.guest_count = guests.length
	v.selected_guest = sel
	v.selected_guest_name = c.guestName(guests[sel - 1])
	v.selected_file_count = files.length

	for (let i = 1; i <= self.guestCount; i++) {
		v[`guest_${i}`] = c.guestName(guests[self.guestOnPage(i) - 1])
	}
	for (const what of ['file', 'guest']) {
		const key = what === 'file' ? 'files' : 'guests'
		const n = self.total(key)
		const o = self.offset(key)
		const size = self.size(key)
		v[`${what}_first`] = n ? o + 1 : 0
		v[`${what}_last`] = Math.min(n, o + size)
		v[`${what}_total`] = n
		v[`${what}_range`] = n ? `${o + 1}-${Math.min(n, o + size)}/${n}` : '0'
		v[`${what}_pages`] = Math.max(1, Math.ceil(n / size))
		v[`${what}_page`] = o >= self.maxOffset(key) ? v[`${what}_pages`] : Math.floor(o / size) + 1
	}
	for (let i = 1; i <= self.slotCount; i++) {
		const a = files[self.fileOnPage(i) - 1]
		v[`slot_${i}_name`] = a ? a.name : ''
		v[`slot_${i}_kind`] = a ? a.kind : ''
		v[`slot_${i}_duration`] = a && a.duration_ms ? mmss(a.duration_ms) : ''
		let label = ''
		if (a) {
			label = (KINDS[a.kind] || '') + (a.duration_ms ? ' ' + mmss(a.duration_ms) : '') + '\n' + shortName(a.name, 24)
			if (!a.ready) label += '\n(syncing)'
		}
		v[`slot_${i}_label`] = label
		let caption = ''
		if (a && self.captionMode !== 'none') {
			caption = a.ready ? shortName(a.name, 14) : '(syncing)'
			if (a.duration_ms && self.captionMode === 'name_length') caption = mmss(a.duration_ms) + '\n' + caption
		}
		v[`slot_${i}_caption`] = caption
	}

	const kind = c.liveKind()
	v.live_kind = kind
	v.on_screen_kind = e.asset_id ? e.kind || 'none' : 'none'
	v.audio_playing = e.audio && e.audio.asset_id ? 'true' : 'false'
	const liveId = e.asset_id || (e.audio && e.audio.asset_id) || 0
	const liveAsset = c.asset(liveId)
	v.live_name = liveAsset ? liveAsset.name : ''
	const where = liveId ? c.locate(liveId) : { guest: 0, file: 0 }
	v.live_guest = where.guest || ''
	v.live_guest_name = where.guest ? c.guestName(guests[where.guest - 1]) : ''
	v.live_file = where.file || ''

	const sent = (self.take && self.take.last) || {}
	v.sent_count = self.take ? self.take.count : 0
	v.sent_kind = sent.kind || ''
	v.sent_name = sent.name || ''
	v.sent_guest = sent.guest || ''
	v.sent_guest_name = sent.guestName || ''
	v.sent_file = sent.file || ''

	const p = c.playing()
	v.playing = p && !p.paused ? 'true' : 'false'
	v.paused = p && p.paused ? 'true' : 'false'
	v.position = p ? mmss(p.positionMs) : ''
	v.duration = p ? mmss(p.durationMs) : ''
	const left = p ? Math.max(0, (p.durationMs || 0) - (p.positionMs || 0)) : 0
	v.time_left = p ? mmss(left) : ''
	v.time_left_s = p ? Math.ceil(left / 1000) : ''
	const markers = p ? c.markers(p.assetId) : []
	v.marker_count = markers.length
	for (let i = 1; i <= 8; i++) {
		v[`marker_${i}`] = markers[i - 1] ? markers[i - 1].label : ''
	}

	const pulpit = c.pulpitScreens()[0]
	const pg = pulpit ? c.guestNumberOfSet(pulpit.current_set_id) : 0
	v.pulpit_guest = pg || ''
	v.pulpit_guest_name = pg ? c.guestName(guests[pg - 1]) : ''

	const reqs = c.requests()
	v.request_count = reqs.length
	for (let i = 1; i <= 4; i++) {
		const r = reqs[i - 1]
		const name = r ? r.guest || r.by || 'Guest' : ''
		v[`request_${i}_name`] = name
		v[`request_${i}_label`] = r ? `${shortName(name, 16)}\nasks for control` : ''
	}
	const ctls = c.controls()
	v.control_count = ctls.length
	v.control_names = ctls.map((x) => x.guest).join(', ')

	const u = self.updates
	v.module_version = u ? u.current : ''
	v.module_latest = u ? u.latest : ''
	v.module_update_available = u && u.available ? 'true' : 'false'
	return v
}

module.exports = { variableDefinitions, variableValues }
