async function showJuryLogin(){
 const methods=await fetch('/api/session/methods',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}))
 if(!methods.jury)return false
 document.body.classList.add('juryGate')
 $('#main').innerHTML=`<section class="juryCard">
    <div class="juryBrand">${cube} DDopS AI</div>
    <h1>Jury sign in</h1>
    <p>Use the credentials supplied with your invitation.</p>
    <form id="juryForm">
     <label>Login ID<input autocomplete="username" name="login" maxlength="64" required autofocus></label>
     <label>Password<input type="password" autocomplete="current-password" name="password" maxlength="128" required></label>
     <button type="submit" class="primary">Sign in ${icon('ArrowRight',17)}</button>
     <div id="loginError" role="alert"></div>
    </form>
    <small>${icon('LockKeyhole',14)} ${methods.catalyst?'Zoho Catalyst · Temporary workspace':'Local evaluation workspace'}</small>
   </section>`
 const form=$('#juryForm'),submit=form.querySelector('button'),msg=$('#loginError')
 form.onsubmit=async e=>{
  e.preventDefault()
  if(submit.disabled)return
  submit.disabled=true
  msg.textContent=''
  try{
   const res=await fetch('/api/session',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form)))})
   if(res.status===204||methods.catalyst&&res.status===200&&(await res.json()).signedIn===true){form.reset();location.reload();return}
   msg.textContent=res.status===429?'Try again in '+(res.headers.get('Retry-After')||60)+' seconds.':'Check your login ID and password.'
  }catch{msg.textContent='Connection lost. Check the server.'}
  finally{submit.disabled=false}
 }
 return true
}
