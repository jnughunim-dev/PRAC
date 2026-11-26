import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { X509Certificate } from 'node:crypto'
import { createSecureContext } from 'node:tls'
import { resolveConfig } from 'vite'
import { certificateHosts, certificateMatches, certificateDirectory } from '../scripts/setup-https.mjs'

test('HTTPS names include loopback and deduplicated external IPv4 interfaces', () => {
  assert.deepEqual(certificateHosts({ lo: [{ internal: true, family: 'IPv4', address: '127.0.0.1' }], en0: [
    { internal: false, family: 'IPv4', address: '192.168.1.30' },
    { internal: false, family: 'IPv6', address: 'fe80::1' },
  ], vpn: [{ internal: false, family: 'IPv4', address: '192.168.1.30' }] }), ['localhost', '127.0.0.1', '::1', '192.168.1.30'])
})

test('local mkcert certificate, CA, SANs and Vite TLS config agree without starting a server', async t => {
  if (!existsSync(`${certificateDirectory}/dev-cert.pem`)) return t.skip('Run npm run cert:setup for machine-specific certificate checks')
  const cert = readFileSync(`${certificateDirectory}/dev-cert.pem`), key = readFileSync(`${certificateDirectory}/dev-key.pem`)
  const ca = new X509Certificate(readFileSync(`${certificateDirectory}/rootCA.pem`))
  const leaf = new X509Certificate(cert), hosts = certificateHosts()
  assert.equal(leaf.verify(ca.publicKey), true)
  assert.equal(certificateMatches(cert, key, hosts), true)
  assert.equal(certificateMatches(cert, key, ['192.0.2.123']), false, 'an IP change must require regeneration')
  assert.equal(certificateMatches(cert, key, hosts, Date.parse(leaf.validTo) - 86400000), false, 'renew before expiry')
  assert.equal(certificateMatches(cert, 'invalid key', hosts), false)
  assert.doesNotThrow(() => createSecureContext({ cert, key }))
  if (process.platform !== 'win32') assert.equal(statSync(`${certificateDirectory}/dev-key.pem`).mode & 0o777, 0o600)
  const config = await resolveConfig({}, 'serve')
  assert.equal(config.server.host, '0.0.0.0')
  assert.deepEqual(config.server.https.cert, cert)
  assert.deepEqual(config.server.https.key, key)
  assert.ok(config.server.fs.deny.includes('**/.certs/**'))
  const production = await resolveConfig({}, 'build')
  assert.equal(production.server.https, undefined)
  const preview = await resolveConfig({}, 'serve', 'development', 'development', true)
  assert.equal(preview.preview.https, undefined, 'existing preview stays HTTP')
})
