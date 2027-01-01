const test = require('node:test')
const assert = require('node:assert')
const { VitrineClient } = require('../src/client')
const { TakePulse, PULSE_MS, GAP_MS } = require('../src/take')

function setup() {
	const c = new VitrineClient()
	c.ws = {}
	c.catalog = {
		sets: [
			{ id: 10, guest: 'Daniel', items: [5], entries: [{ id: 100, asset_id: 5 }] },
			{
				id: 11,
				guest: 'Maria',
				items: [5, 6, 6],
				entries: [
					{ id: 110, asset_id: 5 },
					{ id: 111, asset_id: 6 },
					{ id: 112, asset_id: 6 },
				],
			},
		],
		assets: { 5: { id: 5, kind: 'photo', name: 'Welcome' }, 6: { id: 6, kind: 'video', name: 'Trip' } },
	}
	const takes = []
	c.on('take', (t) => takes.push(t))
	const state = (engine) => c.onMessage(JSON.stringify({ type: 'state', engine: { audio: {}, ...engine } }))
	return { c, takes, state }
}

test('every send counts once, also the same file again', () => {
	const { takes, state } = setup()
	state({ asset_id: 5, entry_id: 100 }) // already live on connecting
	state({ asset_id: 5, entry_id: 100 })
	assert.equal(takes.length, 0)
	state({ asset_id: 5, entry_id: 100, pending_id: 5, pending_entry: 100 })
	assert.equal(takes.length, 0)
	state({ asset_id: 5, entry_id: 100 })
	state({ asset_id: 5, entry_id: 100 })
	assert.equal(takes.length, 1)
	state({ asset_id: 5, entry_id: 100, pending_id: 6 })
	state({ asset_id: 6, entry_id: 111, position_ms: 0 })
	state({ asset_id: 6, entry_id: 111, position_ms: 300, paused: true })
	state({ asset_id: 6, entry_id: 111, position_ms: 9000, jumping: true })
	assert.equal(takes.length, 2)
	assert.deepEqual(takes[1], { assetId: 6, entryId: 111, background: false })
	state({ asset_id: 0 })
	assert.equal(takes.length, 2)
})

test('a failed send does not count', () => {
	const { takes, state } = setup()
	state({ asset_id: 5 })
	state({ asset_id: 5, pending_id: 5 })
	state({ asset_id: 5, error: 'vMix is not reachable' })
	state({ asset_id: 5 })
	state({ asset_id: 5, pending_id: 6 })
	state({ asset_id: 5, error: 'vMix is not reachable' })
	assert.equal(takes.length, 0)
})

test('audio behind the default input counts, a reconnect does not', () => {
	const { c, takes, state } = setup()
	state({})
	state({ audio: { pending_id: 7 } })
	state({ audio: { asset_id: 7 } })
	assert.deepEqual(takes, [{ assetId: 7, entryId: 0, background: true }])
	c.ws = {}
	state({ asset_id: 5 })
	assert.equal(takes.length, 1)
})

test('the tile says which guest and clip it was', () => {
	const { c } = setup()
	assert.deepEqual(c.locateTile(5, 110), { guest: 2, file: 1 })
	assert.deepEqual(c.locateTile(6, 112), { guest: 2, file: 3 })
	assert.deepEqual(c.locateTile(5, 0), { guest: 1, file: 1 })
})

test('the signal goes off and on again for a send during the pulse', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] })
	const { c } = setup()
	const seen = []
	const pulse = new TakePulse(() => seen.push(pulse.on))
	pulse.sent(c, { assetId: 6, entryId: 112, background: false })
	pulse.start()
	assert.ok(pulse.matches({ kind: 'any', guest: 0 }))
	assert.ok(pulse.matches({ kind: 'screen', guest: 2 }))
	assert.ok(pulse.matches({ kind: 'video', guest: 2 }))
	assert.ok(!pulse.matches({ kind: 'photo', guest: 0 }))
	assert.ok(!pulse.matches({ kind: 'any', guest: 1 }))
	t.mock.timers.tick(200)
	pulse.start()
	assert.deepEqual(seen, [true, false])
	t.mock.timers.tick(GAP_MS)
	assert.deepEqual(seen, [true, false, true])
	t.mock.timers.tick(PULSE_MS)
	assert.deepEqual(seen, [true, false, true, false])
})
