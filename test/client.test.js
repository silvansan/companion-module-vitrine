// Unit tests with a made-up catalog. For a live test against a running agent:
//   VITRINE_HOST=127.0.0.1 VITRINE_KEY=vik_... node --test test/
const test = require('node:test')
const assert = require('node:assert')
const { VitrineClient, mmss } = require('../src/client')

function fakeClient() {
	const c = new VitrineClient()
	c.catalog = {
		sets: [
			{ id: 10, guest: 'Daniel', items: [5, 6] },
			{ id: 11, guest: 'Maria', items: [3, 99, 2] }, // 99 is not on this PC
		],
		assets: {
			5: { id: 5, kind: 'photo', name: 'Welcome', markers: [] },
			6: {
				id: 6,
				kind: 'video',
				name: 'Trip',
				duration_ms: 90000,
				markers: [
					{ id: 1, label: 'B', t_ms: 50000 },
					{ id: 2, label: 'A', t_ms: 20000 },
				],
			},
			3: { id: 3, kind: 'audio', name: 'Song', duration_ms: 200000, markers: [] },
			2: { id: 2, kind: 'photo', name: 'Group', markers: [] },
		},
		screens: [{ id: 'p1', role: 'pulpit', current_set_id: 11 }],
	}
	c.status = {
		engine: { asset_id: 6, kind: 'video', position_ms: 30000, duration_ms: 90000, paused: false, audio: {} },
	}
	return c
}

test('files skip assets that are not on this PC', () => {
	const c = fakeClient()
	assert.deepStrictEqual(
		c.files(2).map((a) => a.id),
		[3, 2],
	)
	assert.strictEqual(c.fileAt(2, 2).id, 2)
	assert.strictEqual(c.fileAt(3, 1), null)
})

test('live kind, location and markers', () => {
	const c = fakeClient()
	assert.strictEqual(c.liveKind(), 'video')
	assert.deepStrictEqual(c.locate(6), { guest: 1, file: 2 })
	assert.deepStrictEqual(
		c.markers(6).map((m) => m.label),
		['A', 'B'],
	)
	assert.strictEqual(c.guestNumberOfSet(c.pulpitScreens()[0].current_set_id), 2)
	c.status.engine = { asset_id: 0, audio: { asset_id: 3, position_ms: 1000, duration_ms: 200000 } }
	assert.strictEqual(c.liveKind(), 'audio')
	assert.strictEqual(c.playing().assetId, 3)
	c.status.engine = { asset_id: 0, audio: {} }
	assert.strictEqual(c.liveKind(), 'none')
	assert.strictEqual(c.playing(), null)
})

test('toggle clears when the file is live, else takes it', async () => {
	const c = fakeClient()
	const calls = []
	c.post = async (path, body) => calls.push([path, body])
	await c.toggle(1, 2, 'start')
	await c.toggle(1, 1, 'resume')
	await c.seekBy(-60)
	await c.jumpToMarker(2)
	assert.deepStrictEqual(calls, [
		['/api/clear', undefined],
		['/api/take', { guest: 1, file: 1, from: 'resume' }],
		['/api/seek', { position_ms: 0 }],
		['/api/seek', { position_ms: 50000 }],
	])
})

test('mmss', () => {
	assert.strictEqual(mmss(65000), '1:05')
	assert.strictEqual(mmss(3725000), '1:02:05')
})

test('live agent', { skip: !process.env.VITRINE_KEY }, async () => {
	const c = new VitrineClient()
	c.configure({ host: process.env.VITRINE_HOST || '127.0.0.1', port: 8090, apiKey: process.env.VITRINE_KEY })
	const connected = new Promise((resolve) => c.on('connection', (ok) => ok && resolve()))
	c.start()
	await connected
	assert.ok(c.guests().length > 0)
	await c.take(1, 1, 'start')
	await new Promise((r) => setTimeout(r, 1500))
	assert.strictEqual(c.engine().asset_id, c.fileAt(1, 1).id)
	await c.toggle(1, 1)
	await new Promise((r) => setTimeout(r, 1500))
	assert.strictEqual(c.liveKind(), 'none')
	c.stop()
})

test('agent address may include http:// and a port', () => {
	const { VitrineClient } = require('../src/client')
	const c = new VitrineClient()
	c.configure({ host: ' http://192.168.1.105:8090/ ', port: 8090, apiKey: 'vik_x' })
	assert.equal(c.base, 'http://192.168.1.105:8090')
})

test('button pictures are fetched as PNG once and cached', async () => {
	const http = require('node:http')
	const png = Buffer.from('89504e470d0a1a0a', 'hex')
	const seen = []
	const server = http.createServer((req, res) => {
		seen.push({ url: req.url, auth: req.headers.authorization })
		if (req.url.startsWith('/m/thumb/7')) {
			res.writeHead(200, { 'Content-Type': 'image/jpeg' }) // like an older agent
			return res.end('jpeg')
		}
		res.writeHead(200, { 'Content-Type': 'image/png' })
		res.end(png)
	})
	await new Promise((r) => server.listen(0, '127.0.0.1', r))
	try {
		const c = new VitrineClient()
		c.configure({ host: '127.0.0.1', port: server.address().port, apiKey: 'vik_test' })
		const asset = { id: 5, ready: true, thumb: '/m/thumb/5?v=abc-1' }
		assert.strictEqual(c.buttonImage({ ...asset, ready: false }, 72, 41), null)
		const loaded = new Promise((r) => c.once('images', r))
		assert.strictEqual(c.buttonImage(asset, 72, 41, 0), null) // loading
		await loaded
		assert.strictEqual(c.buttonImage(asset, 72, 41, 0), png.toString('base64'))
		assert.strictEqual(seen.length, 1)
		assert.strictEqual(seen[0].url, '/m/thumb/5?v=abc-1&w=72&h=41&dim=0')
		assert.strictEqual(seen[0].auth, 'Bearer vik_test')

		const warned = new Promise((r) => c.once('log', (level, msg) => r(msg)))
		c.buttonImage({ id: 7, ready: true, thumb: '/m/thumb/7?v=x' }, 72, 41, 0)
		assert.match(await warned, /Update the Vitrine agent/)
		assert.strictEqual(c.buttonImage(asset, 72, 72, 45), null) // no more requests
		assert.strictEqual(seen.length, 2)
	} finally {
		server.close()
	}
})

test('file feedback and presets use the picture', () => {
	const self = {
		client: fakeClient(),
		selectedGuest: 1,
		guestCount: 2,
		slotCount: 2,
		label: 'vitrine',
		fileOffset: 0,
		guestOffset: 0,
		fileOnPage: (n) => n,
		guestOnPage: (n) => n,
		total: () => 0,
		offset: () => 0,
		size: () => 2,
		maxOffset: () => 0,
	}
	self.client.apiKey = 'vik_x'
	self.client.base = 'http://127.0.0.1:1'
	const asked = []
	self.client.buttonImage = (a, w, h, dim) => (asked.push([a.id, w, h, dim]), 'PNG')
	self.client.catalog.assets[5].ready = true
	const { feedbackDefinitions } = require('../src/feedbacks')
	const fb = feedbackDefinitions(self).file_image
	assert.deepStrictEqual(
		fb.callback({ options: { guest: 0, file: 1, layout: 'top' }, image: { width: 72, height: 58 } }),
		{
			png64: 'PNG',
			pngalignment: 'center:top',
		},
	)
	assert.deepStrictEqual(
		fb.callback({ options: { guest: 0, file: 1, layout: 'full' }, image: { width: 72, height: 58 } }),
		{
			png64: 'PNG',
			pngalignment: 'center:center',
		},
	)
	assert.deepStrictEqual(asked, [
		[5, 72, 41, 0],
		[5, 72, 58, 45],
	])
	const { presetDefinitions } = require('../src/presets')
	const p = presetDefinitions(self).file_1
	assert.strictEqual(p.feedbacks[0].feedbackId, 'file_image')
	assert.strictEqual(p.style.text, '$(vitrine:slot_1_caption)')
	const { variableValues } = require('../src/variables')
	const v = variableValues(self)
	assert.strictEqual(v.slot_1_caption, 'Welcome')
	assert.strictEqual(v.slot_2_caption, '1:30\n(syncing)')
})
