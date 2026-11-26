import { spawnSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { existsSync, mkdirSync, readFileSync, copyFileSync, chmodSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { X509Certificate, createPrivateKey } from 'node:crypto'

const root = fileURLToPath(new URL('../', import.meta.url))
export const certificateDirectory = join(root, '.certs')
export function certificateHosts(interfaces = networkInterfaces()) {
  return ['localhost', '127.0.0.1', '::1', ...new Set(Object.values(interfaces).flat()
    .filter(address => address && !address.internal && address.family === 'IPv4').map(address => address.address))]
}
export function mkcertExecutable() {
  if (spawnSync('mkcert', ['-version'], { stdio: 'ignore' }).status === 0) return 'mkcert'
  for (const path of ['/opt/homebrew/bin/mkcert', '/usr/local/bin/mkcert', join(root, '.local-tools', process.platform === 'win32' ? 'mkcert.exe' : 'mkcert')]) {
    if (existsSync(path)) return path
  }
  throw new Error('mkcert is required. Install mkcert, then run npm run cert:setup.')
}
export function certificateMatches(certificate, privateKey, hosts, now = Date.now()) {
  try {
    const cert = new X509Certificate(certificate)
    if (Date.parse(cert.validTo) < now + 7 * 86400000 || Date.parse(cert.validFrom) > now) return false
    if (!cert.checkPrivateKey(createPrivateKey(privateKey))) return false
    return hosts.every(host => host === 'localhost' ? !!cert.checkHost(host) : !!cert.checkIP(host))
  } catch { return false }
}
export function setupHTTPS() {
  const mkcert = mkcertExecutable(), hosts = certificateHosts()
  mkdirSync(certificateDirectory, { recursive: true, mode: 0o700 })
  const certPath = join(certificateDirectory, 'dev-cert.pem'), keyPath = join(certificateDirectory, 'dev-key.pem')
  const valid = existsSync(certPath) && existsSync(keyPath) && certificateMatches(readFileSync(certPath), readFileSync(keyPath), hosts)
  if (!valid) {
    const result = spawnSync(mkcert, ['-cert-file', certPath, '-key-file', keyPath, ...hosts], { stdio: 'inherit' })
    if (result.status !== 0) throw new Error('mkcert certificate generation failed')
    chmodSync(keyPath, 0o600)
  }
  const ca = spawnSync(mkcert, ['-CAROOT'], { encoding: 'utf8' })
  if (ca.status !== 0) throw new Error('Unable to locate the mkcert CA')
  // Copy only the public CA certificate. The CA private key never enters this project.
  copyFileSync(join(ca.stdout.trim(), 'rootCA.pem'), join(certificateDirectory, 'rootCA.pem'))
  console.log(`HTTPS certificate ready: ${hosts.join(', ')}`)
  console.log('First use: npm run cert:trust (may request your system administrator password).')
  console.log('Other PCs must trust .certs/rootCA.pem. Never share dev-key.pem or rootCA-key.pem.')
  return hosts
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--trust')) {
    const result = spawnSync(mkcertExecutable(), ['-install'], { stdio: 'inherit' })
    if (result.status !== 0) process.exitCode = result.status ?? 1
  } else setupHTTPS()
}
