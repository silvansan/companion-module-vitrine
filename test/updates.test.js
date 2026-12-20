const test = require('node:test')
const assert = require('node:assert')
const http = require('node:http')
const { UpdateChecker, newer, CURRENT } = require('../src/updates')

test('version comparison', () => {
	assert.ok(newer('0.2.0', '0.1.9'))
	assert.ok(newer('1.0', '0.9.9'))
	assert.ok(newer('0.1.10', '0.1.9'))
	assert.ok(!newer('0.1.1', '0.1.1'))
	assert.ok(!newer('0.1.0', '0.1.1'))
	assert.ok(!newer('', '0.1.1'))
	assert.match(CURRENT, /^\d+\.\d+\.\d+/)
})

test('checker reads the latest GitHub release', async () => {
	let tag = 'v0.3.0'
	const server = http.createServer((req, res) => {
		res.writeHead(200, { 'Content-Type': 'application/json' })
		res.end(JSON.stringify({ tag_name: tag, html_url: 'https://example.invalid/rel' }))
	})
	await new Promise((r) => server.listen(0, '127.0.0.1', r))
	try {
		const u = new UpdateChecker('0.2.1', `http://127.0.0.1:${server.address().port}/latest`)
		let events = 0
		u.on('checked', () => events++)
		await u.check()
		assert.strictEqual(u.latest, '0.3.0')
		assert.strictEqual(u.page, 'https://example.invalid/rel')
		assert.ok(u.available)
		await u.check() // same version: no new event
		assert.strictEqual(events, 1)
		tag = 'v0.2.1'
		await u.check()
		assert.ok(!u.available)
	} finally {
		server.close()
	}
})

test('checker stays quiet when GitHub is unreachable', async () => {
	const u = new UpdateChecker('0.2.1', 'http://127.0.0.1:1/latest')
	await u.check()
	assert.strictEqual(u.latest, '')
	assert.ok(!u.available)
})
