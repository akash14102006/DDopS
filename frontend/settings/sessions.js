import {block,row,date,button,empty,badge} from './ui.js'
export function sessions({profile:p}){
 return block('Active sessions',p.sessions.map(s=>row(s.current?'Current device':'Other device','Signed in '+date(s.created)+' · Expires '+date(s.expires),s.current?badge('Active','on'):'')).join('')||empty('No active sessions.'))+
 block('Sign out',row('This device','End your current session.',button('logout','Sign out'))+row('All devices','You’ll need to sign in again on every device.',button('logout-all','Sign out everywhere')))
}
