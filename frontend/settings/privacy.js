import {row,block,button,form,label,date,enabled,empty} from './ui.js'
export function privacy({profile:p,policy}){
 return block('Product analytics',row('Share usage events','Help improve DDopS with optional product events.',enabled(p.consent))+
 (policy.analytics||p.consent?button('consent',p.consent?'Withdraw consent':'Allow analytics'):'<p>Analytics is unavailable. Ask your administrator to check the PostHog connection.</p>')+
 '<details><summary>Consent history</summary>'+p.choices.map(c=>row(c.purpose==='terms'?'Terms of service':label(c.purpose),date(c.at),enabled(c.value))).join('')+'</details>')+
 block('Personal data',row('Download your data','Includes your profile, choices and account history.',button('export','Download JSON')))+
 block('Privacy requests',form('request','<label>Request type<select name="kind"><option value="correction">Correct my data</option><option value="grievance">Raise a concern</option><option value="vendor erasure">Erase vendor data</option></select></label><label>Details<textarea name="note" rows="3" maxlength="300" required placeholder="Describe the request without passwords or keys"></textarea></label>','Submit request')+
 (p.requests.map(r=>row(label(r.kind),date(r.created),label(r.status))).join('')||empty('No previous requests.')))
}
