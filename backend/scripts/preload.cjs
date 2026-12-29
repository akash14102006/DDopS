'use strict'
// Load before creating any HTTP listeners. Shared or hosted environments have no private observer.
process.umask(0o077)
const preview = process.argv.includes('--preview')
const production = process.env.NODE_ENV === 'production'
if (!preview && !production) {
  try { process.loadEnvFile('.env') } catch (e) { if (e.code !== 'ENOENT') throw e }
}
const local = !preview && !production && process.env.NODE_ENV !== 'production' &&
  (!process.env.HOST || process.env.HOST === '127.0.0.1')
const fs=require('node:fs')
if(process.env.DDOPS_JURY)throw Error('Shared passwords are disabled.')
let monitor
const catalyst = production && process.env.DDOPS_CATALYST==='1' && process.env.X_ZOHO_CATALYST_LISTEN_PORT &&
  process.env.FEDEX_ENABLED==='false' && !process.env.USERS_FILE && !preview
if (local || catalyst) {
  const users = process.env.USERS_FILE
  const privateStore = !users || JSON.parse(require('node:fs').readFileSync(users, 'utf8')).every(u => u.scope === 'local')
  if (privateStore) {
    process.env.DDOPS_SERVICE = 'ddops-website'
    monitor = require('../observer/instrument.cjs')
  }
}
module.exports = monitor || null
