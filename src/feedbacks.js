const { combineRgb } = require('@companion-module/base')
const { pageWhatOption } = require('./actions')

const RED = combineRgb(200, 0, 0)
const ORANGE = combineRgb(230, 130, 0)
const BLUE = combineRgb(0, 80, 180)
const WHITE = combineRgb(255, 255, 255)
const BLACK = combineRgb(0, 0, 0)

function feedbackDefinitions(self) {
	const c = self.client
	const guestOf = (opt) => (opt.guest > 0 ? opt.guest : self.selectedGuest)
	const guestOption = {
		type: 'number',
		id: 'guest',
		label: 'Guest number (0 = the selected guest)',
		default: 0,
		min: 0,
		max: 64,
	}
	const fileOption = { type: 'number', id: 'file', label: 'File number', default: 1, min: 1, max: 999 }
	const fileOf = (opt) => (opt.guest > 0 ? opt.file : self.fileOnPage(opt.file))
	const pageGuest = (opt) => (opt.onPage ? self.guestOnPage(opt.guest) : opt.guest)
	const onPageOption = {
		type: 'checkbox',
		id: 'onPage',
		label: 'Guest number counts from the current guest page',
		default: false,
	}
	const trackFile = {
		subscribe: (fb) => self.trackButton('files', 'f' + fb.id, fb.options.guest > 0 ? 0 : Number(fb.options.file) || 0),
		unsubscribe: (fb) => self.trackButton('files', 'f' + fb.id, 0),
	}
	const trackGuest = {
		subscribe: (fb) => self.trackButton('guests', 'f' + fb.id, fb.options.onPage ? Number(fb.options.guest) || 0 : 0),
		unsubscribe: (fb) => self.trackButton('guests', 'f' + fb.id, 0),
	}
	const assetAt = (opt) => {
		const a = c.fileAt(guestOf(opt), fileOf(opt))
		return a ? a.id : 0
	}

	return {
		file_live: {
			...trackFile,
			type: 'boolean',
			name: 'File is live',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [guestOption, fileOption],
			callback: (fb) => c.isLive(assetAt(fb.options)),
		},
		file_pending: {
			...trackFile,
			type: 'boolean',
			name: 'File is being sent to vMix',
			defaultStyle: { bgcolor: ORANGE, color: BLACK },
			options: [guestOption, fileOption],
			callback: (fb) => c.isPending(assetAt(fb.options)),
		},
		file_sent: {
			type: 'boolean',
			name: 'A file was just sent to the projector (for triggers)',
			description:
				'True for half a second after every send, from a tablet, a phone or Companion, also when the same file is sent again. In a trigger, use it as the condition with the event "On condition becoming true".',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [
				{
					type: 'dropdown',
					id: 'kind',
					label: 'Kind',
					default: 'any',
					choices: [
						{ id: 'any', label: 'Any file' },
						{ id: 'screen', label: 'Any file shown on the projector (not audio behind the default input)' },
						{ id: 'photo', label: 'Photo' },
						{ id: 'video', label: 'Video' },
						{ id: 'audio', label: 'Audio' },
					],
				},
				{ ...guestOption, label: 'Guest number (0 = any guest)' },
			],
			callback: (fb) => self.take.matches(fb.options),
		},
		file_image: {
			...trackFile,
			type: 'advanced',
			name: 'File picture',
			description: 'Shows the picture of the file (photo, video frame or audio card) on the button',
			options: [
				guestOption,
				fileOption,
				{
					type: 'dropdown',
					id: 'layout',
					label: 'Layout',
					default: 'top',
					choices: [
						// 'top' was "picture on top, text below" in v0.2.0: buttons made then follow the setting.
						{ id: 'top', label: 'As set on the connection (Text on picture buttons)' },
						{ id: 'below', label: 'Picture on top, text below' },
						{ id: 'over', label: 'Whole picture, text over it, coloured frame while live' },
						{ id: 'clean', label: 'Whole picture, no text, coloured frame while live' },
						{ id: 'full', label: 'Whole button, darkened under the text' },
					],
				},
			],
			callback: (fb) => {
				const a = c.fileAt(guestOf(fb.options), fileOf(fb.options))
				const w = (fb.image && fb.image.width) || 72
				const h = (fb.image && fb.image.height) || 72
				let layout = fb.options.layout
				if (layout === 'top' || !layout)
					layout = self.captionMode === 'none' ? 'clean' : self.captionMode === 'over' ? 'over' : 'below'
				if (layout === 'full') {
					const png64 = c.buttonImage(a, w, h, 45)
					return png64 ? { png64, pngalignment: 'center:center' } : {}
				}
				if (layout === 'over' || layout === 'clean') {
					// A few pixels smaller than the button, so the live/pending colour shows as a frame.
					const f = Math.max(2, Math.round(w / 24))
					const png64 = c.buttonImage(a, w - 2 * f, h - 2 * f, layout === 'over' ? 20 : 0)
					return png64 ? { png64, pngalignment: 'center:center' } : {}
				}
				const png64 = c.buttonImage(a, w, Math.min(h, Math.round((w * 9) / 16)), 0)
				return png64 ? { png64, pngalignment: 'center:top' } : {}
			},
		},
		guest_selected: {
			...trackGuest,
			type: 'boolean',
			name: 'Guest is selected',
			defaultStyle: { bgcolor: BLUE, color: WHITE },
			options: [{ type: 'number', id: 'guest', label: 'Guest number', default: 1, min: 1, max: 64 }, onPageOption],
			callback: (fb) => self.selectedGuest === pageGuest(fb.options),
		},
		guest_live: {
			...trackGuest,
			type: 'boolean',
			name: 'Something of this guest is live',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [{ type: 'number', id: 'guest', label: 'Guest number', default: 1, min: 1, max: 64 }, onPageOption],
			callback: (fb) => c.files(pageGuest(fb.options)).some((a) => c.isLive(a.id)),
		},
		guest_on_pulpit: {
			type: 'boolean',
			name: 'Guest is shown on the pulpit tablet',
			defaultStyle: { bgcolor: combineRgb(0, 120, 60), color: WHITE },
			options: [guestOption],
			callback: (fb) => {
				const g = guestOf(fb.options)
				return c.pulpitScreens().some((s) => c.guestNumberOfSet(s.current_set_id) === g)
			},
		},
		live_kind: {
			type: 'boolean',
			name: 'What is live',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [
				{
					type: 'dropdown',
					id: 'kind',
					label: 'Kind',
					default: 'video',
					choices: [
						{ id: 'none', label: 'Nothing (default input)' },
						{ id: 'photo', label: 'Photo' },
						{ id: 'video', label: 'Video' },
						{ id: 'audio', label: 'Audio' },
						{ id: 'any', label: 'Anything' },
					],
				},
			],
			callback: (fb) => {
				const k = c.liveKind()
				return fb.options.kind === 'any' ? k !== 'none' : k === fb.options.kind
			},
		},
		paused: {
			type: 'boolean',
			name: 'Video/audio is paused',
			defaultStyle: { bgcolor: ORANGE, color: BLACK },
			options: [],
			callback: () => {
				const p = c.playing()
				return !!(p && p.paused)
			},
		},
		playing: {
			type: 'boolean',
			name: 'Video/audio is playing',
			defaultStyle: { bgcolor: combineRgb(0, 140, 0), color: WHITE },
			options: [],
			callback: () => {
				const p = c.playing()
				return !!(p && !p.paused)
			},
		},
		time_left_below: {
			type: 'boolean',
			name: 'Time left is below',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [{ type: 'number', id: 'seconds', label: 'Seconds', default: 10, min: 1, max: 3600 }],
			callback: (fb) => {
				const p = c.playing()
				return !!(p && p.durationMs && p.durationMs - p.positionMs < fb.options.seconds * 1000)
			},
		},
		access_request: {
			type: 'boolean',
			name: 'A guest is asking for control',
			description: 'True while request N (1 = oldest) is waiting for an answer',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [
				{ type: 'number', id: 'request', label: 'Request number (1 = oldest waiting)', default: 1, min: 1, max: 8 },
			],
			callback: (fb) => !!c.requests()[fb.options.request - 1],
		},
		guest_has_control: {
			type: 'boolean',
			name: 'A guest controls the screen from their phone',
			defaultStyle: { bgcolor: combineRgb(0, 120, 60), color: WHITE },
			options: [{ ...guestOption, label: 'Guest number (0 = any guest)' }],
			callback: (fb) => {
				const set = fb.options.guest > 0 ? c.guests()[fb.options.guest - 1] : null
				return c.controls().some((ctl) => !set || ctl.set_id === set.id)
			},
		},
		can_page: {
			type: 'boolean',
			name: 'There is another page of guest or file buttons',
			description: 'For the left/right buttons: true when scrolling that way shows more',
			defaultStyle: { bgcolor: BLUE, color: WHITE },
			options: [
				pageWhatOption,
				{
					type: 'dropdown',
					id: 'dir',
					label: 'Direction',
					default: 'next',
					choices: [
						{ id: 'next', label: 'Next page (right)' },
						{ id: 'prev', label: 'Previous page (left)' },
					],
				},
			],
			callback: (fb) => self.canPage(fb.options.what, fb.options.dir),
		},
		update_available: {
			type: 'boolean',
			name: 'A new module version is out',
			description: 'True when GitHub has a newer release of the Vitrine module than the one installed',
			defaultStyle: { bgcolor: combineRgb(230, 180, 0), color: BLACK },
			options: [],
			callback: () => !!(self.updates && self.updates.available),
		},
		offline: {
			type: 'boolean',
			name: 'Agent connection lost',
			description: 'True while Companion is not connected to the agent or vMix is not reachable',
			defaultStyle: { bgcolor: combineRgb(90, 90, 90), color: combineRgb(255, 200, 0) },
			options: [],
			callback: () => !c.connected || !c.engine().vmix_ok,
		},
	}
}

module.exports = { feedbackDefinitions }
