import {policies} from './policies.mjs'

const pages = new Map([
 ['/about',['About DDopS',[]]],
 ['/privacy',['Privacy policy',['Privacy policy','Cookies and tracking','Retention and deletion','Service providers','Contact and grievances']]],
 ['/terms',['Terms of service',['Terms of service','Acceptable use','Contact and grievances']]]
])
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

export function publicPage(path,contact){
 const page=pages.get(path)
 if(!page)return null
 const [title,sections]=page
 const support=contact&&/^[\w.+-]+@[\w.-]+$/.test(contact)?'<p>Support · <a href="mailto:'+contact+'">'+contact+'</a></p>':''
 const intro='<p>DDopS helps delivery teams investigate software failures. Authorized reviewers can follow a request through logs, metrics and traces, check the evidence behind an AI assessment and decide what to do next.</p>'
 const google='<h2>Google sign-in</h2><p>DDopS uses your verified Google email and account identifier to create or recognize your account. It does not request access to Gmail, Drive or contacts. We do not send these identifiers to AI models or product analytics for sign-in.</p><p>You start with a private Viewer account. Shared evidence requires an invitation and an authorized role. You can request deletion in Account. Removing Google access alone does not delete your DDopS account.</p>'
 const body=sections.map((key,i)=>(i?'<h2>'+escape(key)+'</h2>':'')+'<p>'+escape(policies.documents[key])+'</p>').join('')
 return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>${title} · DDopS</title><style>
 *{box-sizing:border-box}body{font:17px/1.65 system-ui,sans-serif;margin:auto;padding:28px 6%;max-width:950px;color:#1c1a39;background:#f8f8ff}
 nav,footer{display:flex;flex-wrap:wrap;align-items:center;gap:12px 22px}strong{font-size:23px;margin-right:auto}a{color:#5229bd;text-underline-offset:4px}
 main{background:white;margin:30px 0;padding:clamp(20px,5vw,54px);border:1px solid #dedfed;border-radius:24px}
 h1,h2{line-height:1.2;letter-spacing:-.035em}h1{margin-top:0;font-size:clamp(32px,5vw,48px)}h2{font-size:23px;margin-top:32px}
 p{overflow-wrap:anywhere}small{color:#514f68}nav a:last-child{background:#5a38d1;color:white;padding:8px 16px;border-radius:10px;text-decoration:none}
 </style><nav><strong>DDopS</strong><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/">Sign in</a></nav>
 <main><h1>${title}</h1>${path==='/about'?intro:body}${path==='/terms'?'':google}${support}
 <small>Development workspace · Storage may reset on restart. Use only authorized test data.</small></main>
 <footer>Team DDopS · R.M.K Engineering College <small>${escape(policies.status)} · ${escape(policies.version)}</small></footer></html>`
}
