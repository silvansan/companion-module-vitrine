const test = require('node:test')
const assert = require('node:assert')
const http = require('node:http')
const { VitrineClient } = require('../src/client')

const listen = (handler) =>
	new Promise((resolve) => {
		const server = http.createServer(handler)
		server.listen(0, '127.0.0.1', () => resolve(server))
	})

function logged(client) {
	const lines = []
	client.on('log', (level, msg) => lines.push({ level, msg }))
	return lines
}

const configure = (client, port, apiKey) => client.configure({ host: '127.0.0.1', port, apiKey })

test('a missing API key is logged', async () => {
	const c = new VitrineClient()
	const lines = logged(c)
	configure(c, 1, '')
	c.start()
	c.stop()
	assert.equal(lines.length, 1)
	assert.equal(lines[0].level, 'error')
	assert.match(lines[0].msg, /API key/)
})

test('a refused API key is logged once, not at every retry', async () => {
	const server = await listen((req, res) => {
		res.statusCode = 401
		res.end('{}')
	})
	const c = new VitrineClient()
	const lines = logged(c)
	configure(c, server.address().port, 'vik_old')
	c.stopped = false
	await c.connect()
	await c.connect()
	c.stop()
	server.close()
	assert.equal(lines.length, 1)
	assert.match(lines[0].msg, /API key was refused/)
})

test('an agent that is not running is logged with its address', async () => {
	const server = await listen(() => {})
	const { port } = server.address()
	await new Promise((resolve) => server.close(resolve))
	const c = new VitrineClient()
	const lines = logged(c)
	configure(c, port, 'vik_x')
	c.stopped = false
	await c.connect()
	c.stop()
	assert.equal(lines.length, 1)
	assert.ok(lines[0].msg.includes(`Nothing answers at http://127.0.0.1:${port}`), lines[0].msg)
})

test('a try with the old settings does not report after they change', async () => {
	let answer
	const asked = new Promise((resolve) => (answer = resolve))
	const server = await listen((req, res) => answer(res))
	const c = new VitrineClient()
	const lines = logged(c)
	configure(c, server.address().port, 'vik_old')
	c.stopped = false
	const old = c.connect()
	const res = await asked
	c.stop() // what saving new settings does first
	res.statusCode = 401
	res.end('{}')
	await old
	server.close()
	assert.deepEqual(lines, [])
	assert.equal(c.error, '')
})
