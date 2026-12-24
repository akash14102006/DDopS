async function showJuryLogin(){
 const methods=await fetch('/api/session/methods',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}))
 if(!methods.jury)return false
 document.body.classList.add('juryGate')
 $('#main').innerHTML=`<div class="accessFrame">
   <section class="accessHero">
    <div class="juryBrand">${cube} DDopS AI</div>
    <div class="accessArt" aria-hidden="true">
     <div class="accessOrbit"></div>
     <div class="prism"><i></i><i></i><i></i><i></i><b></b></div>
    </div>
    <div class="accessStory"><h2>Trace the failure.<br><em>See the evidence.</em></h2>
     <a href="https://youtu.be/rXyB7QBZ_CY" rel="noreferrer" target="_blank"><span>▶</span> Watch the walkthrough</a>
    </div>
   </section>
   <section class="juryCard">
    <div class="accessLabel">JURY ACCESS</div>
    <h1>Welcome to DDopS</h1>
    <p>${methods.catalyst?'Use the jury password on GitHub or open your private invitation.':'Enter your jury password to continue.'}</p>
    <form id="juryForm">
     <label>Login ID<input autocomplete="username" name="login" maxlength="64" value="jury" required></label>
     <div class="passLabel"><label for="juryPassword">Password</label>${methods.catalyst?'<a href="https://github.com/akash14102006/DDopS/blob/main/docs/jury-access.md" rel="noopener noreferrer" target="_blank">View jury password ↗</a>':''}</div><div class="accessPass"><input type="password" id="juryPassword" placeholder="Jury password" autocomplete="current-password" name="password" maxlength="128" required><button type="button" id="passView">Show</button></div>
     <button type="submit" class="primary">Open workspace ${icon('ArrowRight',17)}</button>
     <div id="loginError" role="alert"></div>
    </form>
    <small>${icon('LockKeyhole',14)} ${methods.catalyst?'Zoho Catalyst · Temporary workspace':'Local evaluation workspace'}</small>
   </section></div>`
 if(methods.catalyst&&location.hash==='#public-jury'){
  history.replaceState(null,'',location.pathname)
  $('#juryPassword').value='Trace2027'
 }
 $('#passView').onclick=()=>{
  const input=$('#juryPassword')
  input.type=input.type==='text'?'password':'text'
  $('#passView').textContent=input.type==='text'?'Hide':'Show'
 }
 const form=$('#juryForm'),submit=form.querySelector('button[type=submit]'),msg=$('#loginError')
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
