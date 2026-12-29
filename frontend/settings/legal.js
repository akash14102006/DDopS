import {block,esc} from './ui.js'
function documents(p){
 return Object.entries(p.documents).map(([title,body])=>'<details><summary>'+esc(title)+'</summary><p>'+esc(body)+'</p></details>').join('')
}
export function legal({policy:p}){
 return block('Current policies','<p>Version '+esc(p.version)+' · '+esc(p.status)+'</p>'+documents(p))+
 (p.versions.length?block('Previous versions',p.versions.map(v=>'<details><summary>'+esc(v.version)+'</summary>'+documents(v)+'</details>').join('')):'')+
 (p.contact?block('Contact','<p>'+esc(p.contact)+'</p>'):'')
}
