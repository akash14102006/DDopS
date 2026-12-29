import {block,row,enabled,form,field,button} from './ui.js'
export function security({profile:p,policy}){
 return block('Sign-in method',row(p.google?'Google account':'Email and password',p.google?'Manage your sign-in through Google.':'Use a unique password with at least 15 characters.')+
 (p.password?form('password',field('Current password','current','password','autocomplete="current-password"')+field('New password','password','password','minlength="15" autocomplete="new-password"')+(p.mfa?field('Authenticator code','code','text','autocomplete="one-time-code"'):''),'Update password'):''))
 +block('Two-factor authentication',row('Authenticator app','Use a one-time code to confirm each sign-in.',enabled(p.mfa))+
 (!p.mfa?(policy.mfa&&p.password?button('mfa','Set up authenticator','accent'):'<p class="st-help">'+(!p.password?'This account uses Google sign-in. Enable 2-Step Verification in your Google Account. DDopS authenticator enrollment requires a password account.':'Ask your administrator to configure the authenticator service.')+'</p>'):'')+'<div id="enrollment"></div>')
}
