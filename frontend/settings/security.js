import {block,row,enabled,form,field,button,mailHelp} from './ui.js'

function signIn(p,policy){
 if(!p.password){
  const canAdd=p.google&&p.personalWorkspace&&p.role==='viewer'&&policy.mfa
  return row('Google account','Google manages your sign-in.')+
   (canAdd?(policy.mail?'<p>To add a DDopS password, sign in again with Google and open the email link in this browser within five minutes.</p>'+button('setup-link','Email password setup link'):mailHelp):'')
 }
 const method=p.google&&!p.mfa?'Google or email and password':'Email and password'
 return row(method,'Use a unique password with at least 15 characters.')+
   form('password',field('Current password','current','password','autocomplete="current-password"')+
   field('New password','password','password','minlength="15" autocomplete="new-password"')+
   (p.mfa?field('Authenticator code','code','text','autocomplete="one-time-code"'):''),'Update password')
}
export function security({profile:p,policy}){
 const setup=policy.mfa&&p.password?
  (p.google?'<p>After setup, use your DDopS password and authenticator instead of Google sign-in.</p>':'')+
  button('mfa','Set up authenticator','accent'):
  '<p class="st-help">'+(!policy.mfa?'Ask your administrator to configure the authenticator service.':p.personalWorkspace?'Add a password and sign in with it to continue.':'Contact your administrator about password enrollment.')+'</p>'
 return block('Sign-in method',signIn(p,policy))+
  block('Two-factor authentication',row('Authenticator app','Use a one-time code to confirm each sign-in.',enabled(p.mfa))+
  (p.mfa?'':setup)+'<div id="enrollment"></div>')
}
