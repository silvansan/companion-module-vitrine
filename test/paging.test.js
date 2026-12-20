// Paging and control requests, with a stand-in for the Companion instance.
const test = require('node:test')
const assert = require('node:assert')

// Load main.js's class without starting Companion's entrypoint.
const Module = require('node:module')
const realLoad = Module._load
let Instance
Module._load = function (request, parent, isMain) {
	const mod = realLoad.call(this, request, parent, isMain)
	if (request === '@companion-module/base') {
		return {
			...mod,
			runEntrypoint: (cls) => (Instance = cls),
			InstanceBase: class {
				constructor() {
					this.values = {}
					this.statuses = []
				}
				setVariableValues(v) {
					Object.assign(this.values, v)
				}
				checkFeedbacks() {}
				updateStatus(s, m) {
					this.statuses.push([s, m])
				}
				log() {}
			},
		}
	}
	return mod
}
require('../src/main')
Module._load = realLoad

function instance() {
	const self = new Instance({})
	self.guestCount = 2
	self.slotCount = 3
	self.config = {}
	const assets = {}
	const items = []
	for (let i = 1; i <= 7; i++) {
		assets[i] = { id: i, kind: 'photo', name: `F${i}`, ready: true, markers: [] }
		items.push(i)
	}
	self.client.catalog = {
		sets: [
			{ id: 10, guest: 'Ana', items },
			{ id: 11, guest: 'Ben', items: [1] },
			{ id: 12, guest: 'Cleo', items: [2] },
		],
		assets,
	}
	self.client.status = {
		engine: {},
		requests: [
			{ set_id: 12, guest: 'Cleo', at: '2026-12-20T10:01:00Z' },
			{ set_id: 11, guest: 'Ben', at: '2026-12-20T10:00:00Z' },
		],
		controls: [{ set_id: 10, guest: 'Ana' }],
	}
	return self
}

test('file buttons scroll through the files of the selected guest', () => {
	const self = instance()
	self.refresh()
	assert.strictEqual(self.values.slot_1_name, 'F1')
	assert.strictEqual(self.values.file_pages, 3)
	assert.ok(!self.canPage('files', 'prev'))
	self.turnPage('files', 'next')
	self.turnPage('files', 'next')
	assert.strictEqual(self.values.slot_1_name, 'F7')
	assert.strictEqual(self.values.slot_2_name, '')
	assert.ok(!self.canPage('files', 'next'))
	self.turnPage('files', 'next') // stays on the last page
	assert.strictEqual(self.values.file_page, 3)

	const { actionDefinitions } = require('../src/actions')
	const taken = []
	self.client.take = (g, f) => taken.push([g, f])
	actionDefinitions(self).take_file.callback({ options: { guest: 0, file: 1, from: 'start' } })
	actionDefinitions(self).take_file.callback({ options: { guest: 1, file: 1, from: 'start' } })
	assert.deepStrictEqual(taken, [
		[1, 7],
		[1, 1],
	])
	self.selectGuest(2) // another guest starts on the first page
	assert.strictEqual(self.values.file_page, 1)
})

test('guest buttons scroll too', () => {
	const self = instance()
	self.refresh()
	assert.strictEqual(self.values.guest_1, 'Ana')
	self.turnPage('guests', 'next')
	assert.strictEqual(self.values.guest_1, 'Cleo')
	assert.strictEqual(self.values.guest_2, '')
	const { actionDefinitions } = require('../src/actions')
	actionDefinitions(self).select_guest.callback({ options: { mode: 'page', guest: 1 } })
	assert.strictEqual(self.selectedGuest, 3)
	actionDefinitions(self).select_guest.callback({ options: { mode: 'page', guest: 2 } }) // empty button
	assert.strictEqual(self.selectedGuest, 3)
	const { feedbackDefinitions } = require('../src/feedbacks')
	assert.ok(feedbackDefinitions(self).guest_selected.callback({ options: { guest: 1, onPage: true } }))
	assert.ok(!feedbackDefinitions(self).guest_selected.callback({ options: { guest: 1 } }))
})

test('control requests: oldest first, press gives, hold declines', async () => {
	const self = instance()
	self.refresh()
	assert.strictEqual(self.values.request_count, 2)
	assert.strictEqual(self.values.request_1_name, 'Ben')
	assert.strictEqual(self.values.request_1_label, 'Ben\nasks for control')
	assert.strictEqual(self.values.control_names, 'Ana')
	const posted = []
	self.client.post = async (path, body) => posted.push([path, body])
	const { actionDefinitions } = require('../src/actions')
	const a = actionDefinitions(self)
	await a.answer_request.callback({ options: { request: 1, answer: 'give' } })
	await a.answer_request.callback({ options: { request: 2, answer: 'decline' } })
	await a.answer_request.callback({ options: { request: 3, answer: 'give' } }) // none: nothing sent
	await a.take_control_back.callback({ options: { guest: 0 } })
	assert.deepStrictEqual(posted, [
		['/api/control', { set_id: 11, on: true }],
		['/api/control', { set_id: 12, on: false }],
		['/api/control', { set_id: 10, on: false }],
	])
	const { feedbackDefinitions } = require('../src/feedbacks')
	const f = feedbackDefinitions(self)
	assert.ok(f.access_request.callback({ options: { request: 2 } }))
	assert.ok(!f.access_request.callback({ options: { request: 3 } }))

	const { presetDefinitions } = require('../src/presets')
	const p = presetDefinitions({ ...self, label: 'vitrine' }).request_1
	assert.strictEqual(p.steps[0].up[0].options.answer, 'give')
	assert.strictEqual(p.steps[0][1000].actions[0].options.answer, 'decline')
})

test('scrolling by one row', () => {
	const self = instance()
	self.slotCount = 4 // two rows of 2
	self.scrollRow = 2
	self.refresh()
	assert.strictEqual(self.values.file_range, '1-4/7')
	self.turnPage('files', 'next')
	assert.strictEqual(self.values.slot_1_name, 'F3')
	assert.strictEqual(self.values.slot_4_name, 'F6')
	self.turnPage('files', 'next')
	assert.strictEqual(self.values.slot_1_name, 'F4') // the last file reaches the last button
	assert.strictEqual(self.values.slot_4_name, 'F7')
	assert.ok(!self.canPage('files', 'next'))
	self.turnPage('files', 'prev')
	assert.strictEqual(self.values.slot_1_name, 'F2')
})

test('each arrow can scroll its own number of buttons', () => {
	const self = instance()
	self.slotCount = 4
	self.refresh()
	assert.strictEqual(self.values.file_range, '1-4/7')
	self.turnPage('files', 'next', 1)
	assert.strictEqual(self.values.slot_1_name, 'F2')
	assert.strictEqual(self.values.file_range, '2-5/7')
	self.turnPage('files', 'next', 5) // stops at the last page
	assert.strictEqual(self.values.slot_1_name, 'F5')
	self.turnPage('files', 'prev', 3)
	assert.strictEqual(self.values.slot_1_name, 'F2')
	self.turnPage('files', 'first')
	assert.strictEqual(self.values.file_first, 1)
})

test('text on picture buttons follows the connection setting', () => {
	const self = instance()
	self.client.catalog.assets[2].duration_ms = 90000
	self.client.catalog.assets[2].kind = 'video'
	const asked = []
	self.client.buttonImage = (a, w, h, dim) => (asked.push([w, h, dim]), 'PNG')
	const { feedbackDefinitions } = require('../src/feedbacks')
	const fb = () =>
		feedbackDefinitions(self).file_image.callback({
			options: { guest: 0, file: 2, layout: 'top' },
			image: { width: 72, height: 72 },
		})

	self.refresh()
	assert.strictEqual(self.values.slot_2_caption, 'F2')
	assert.deepStrictEqual(fb(), { png64: 'PNG', pngalignment: 'center:top' })

	self.captionMode = 'name_length'
	self.refresh()
	assert.strictEqual(self.values.slot_2_caption, '1:30\nF2')

	self.captionMode = 'over'
	self.refresh()
	assert.strictEqual(self.values.slot_2_caption, 'F2')
	assert.deepStrictEqual(fb(), { png64: 'PNG', pngalignment: 'center:center' })

	self.captionMode = 'none'
	self.refresh()
	assert.strictEqual(self.values.slot_2_caption, '')
	fb()
	assert.deepStrictEqual(asked, [
		[72, 41, 0],
		[66, 66, 20],
		[66, 66, 0],
	])
})

test('scrolling uses the number of file buttons really placed', async () => {
	const self = instance()
	self.slotCount = 16 // the setting is larger than the deck
	self.refresh()
	assert.ok(!self.canPage('files', 'next')) // 7 files fit on 16 buttons
	const { actionDefinitions } = require('../src/actions')
	const a = actionDefinitions(self).toggle_file
	for (let f = 1; f <= 4; f++) a.subscribe({ id: 'b' + f, options: { guest: 0, file: f } })
	a.subscribe({ id: 'other', options: { guest: 2, file: 9 } }) // a fixed file button doesn't count
	assert.strictEqual(self.size('files'), 4)
	assert.ok(self.canPage('files', 'next'))
	self.turnPage('files', 'next')
	assert.strictEqual(self.values.slot_1_name, 'F5')
	for (let f = 1; f <= 4; f++) a.unsubscribe({ id: 'b' + f, options: {} })
	assert.strictEqual(self.size('files'), 16)
	await new Promise((r) => setTimeout(r, 80))
	assert.strictEqual(self.values.slot_1_name, 'F1') // back to the start: everything fits again
})
