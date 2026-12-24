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
const jury=process.env.DDOPS_JURY==='1'
if(jury&&!fs.existsSync('data/.jury')){
  if(!local||process.env.USERS_FILE||process.env.DB_FILE||process.env.DDOPS_HOME||process.env.DDOPS_STORE||
     ['data/ddops.db','observer/.local','agents/.runtime','data/graph3d'].some(f=>fs.existsSync(f))){
    throw Error('Use a fresh checkout for jury mode.')
  }
  fs.mkdirSync('data',{recursive:true})
  fs.writeFileSync('data/.jury','Local jury workspace',{flag:'wx',mode:0o600})
}
if(!jury&&!preview&&fs.existsSync('data/.jury'))throw Error('Keep operator and jury workspaces in separate checkouts.')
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
