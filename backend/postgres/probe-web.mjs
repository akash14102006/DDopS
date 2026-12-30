import assert from 'node:assert/strict'
import {openPostgres} from '../scripts/postgres.mjs'

const [, , phase, marker] = process.argv
assert.match(marker, /^dev-check-[a-f0-9]{32}$/)
assert.equal(new URL(process.env.DDOPS_WEB_POSTGRES).hostname,
  'ep-quiet-bonus-bs0jiumr.c-7.ap-southeast-1.aws.neon.tech')
const db = openPostgres(process.env)
try {
  const status = db.prepare(`SELECT current_user AS role,
    has_schema_privilege('ddops_worker','usage') AS cross_access`).bind().first()
  assert.equal(status.role, 'ddops_web_app')
  assert.equal(status.cross_access, false)
  const read = () => db.prepare('SELECT t FROM admission_events WHERE k=?').bind(marker).all().results
  if (phase === 'write') {
    assert.deepEqual(read(), [])
    db.prepare('INSERT INTO admission_events(k,t) VALUES(?,?)').bind(marker, 17).run()
  } else if (phase === 'cleanup') {
    db.prepare('DELETE FROM admission_events WHERE k=? AND t=?').bind(marker, 17).run()
    assert.deepEqual(read(), [])
  } else {
    assert.equal(phase, 'restart')
    assert.deepEqual(read(), [{t: 17}])
  }
} finally {
  db.close()
}
console.log('ok')
