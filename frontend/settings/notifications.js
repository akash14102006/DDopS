import {row,block,button,enabled,mailHelp,badge} from './ui.js'
export function notifications({profile:p,policy}){
 return block('Email delivery',row('Account email','Alerts go to your verified email address.',badge(policy.mail?'Connected':'Paused',policy.mail?'on':'warn'))+(policy.mail?'':policy.mailState==='ip_blocked'?'<p class="st-help">Brevo blocked the mail server. Ask your administrator to verify its outbound IP before enabling delivery.</p>':mailHelp))+
 block('Security alerts',row('New sign-ins','Receive an email when you sign in. Alerts are limited to one per minute.',enabled(p.loginEmail))+
 (policy.mail||p.loginEmail?button('notifications',p.loginEmail?'Disable alerts':'Enable alerts','accent'):'')+
 row('Security changes','Password and account deletion notices cannot be disabled.',badge('Required')))
}
