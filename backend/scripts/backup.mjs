import {openDB} from './sqlite.mjs'
import {existsSync} from 'node:fs'
const source=process.env.DB_FILE||'data/ddops.db'
if(!existsSync(source)||!process.argv[2]||existsSync(process.argv[2]))throw Error('Expect an existing database and a fresh backup destination.')
process.umask(0o077)
const db=openDB(source)
try{db.backup(process.argv[2])}finally{db.close()}
