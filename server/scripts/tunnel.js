// npm run tunnel — a public https address for the local API, so Razorpay's test webhooks can reach it.
// Cloudflare quick tunnel: free, no account. The address is new at every start.
// While it runs, anyone who knows the address can reach the local API: stop it (Ctrl+C) after testing.
import { spawn } from 'node:child_process'

const PORT = process.env.PORT || 4100
const WEBHOOK = '/api/payments/razorpay/webhook'

const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'ignore', 'pipe'] })

let log = ''
let ready = false
tunnel.stderr.on('data', (chunk) => {
  log = (log + chunk).slice(-20_000)
  if (ready) return
  // api.trycloudflare.com is Cloudflare's own address; it shows up in error messages.
  const url = log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0]
  if (!url || !log.includes('Registered tunnel connection')) return
  ready = true
  console.log(`
Tunnel is open  → http://localhost:${PORT}
Public URL      ${url}
Webhook URL     ${url}${WEBHOOK}

Keep this running, and the API too (npm run dev). Stop with Ctrl+C.
The URL changes at the next start: then update it in the Razorpay dashboard.
`)
})

tunnel.on('error', (err) => {
  console.error(err.code === 'ENOENT' ? 'cloudflared is not installed. On a Mac: brew install cloudflared' : err.message)
  process.exitCode = 1
})
tunnel.on('exit', (code) => {
  if (code) console.error(`${log.split('\n').slice(-6).join('\n')}\nThe tunnel stopped (code ${code}).`)
  process.exitCode ||= code ?? 0
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => tunnel.kill(signal))
