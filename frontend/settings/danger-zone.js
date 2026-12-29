import {block,button} from './ui.js'
export function danger({icon}){
 return '<div class="st-danger">'+block('Delete account','<p>Access ends immediately on all devices. Your profile enters a deletion review. Shared records and vendor copies may require separate review.</p><p>Download your data in <a href="/settings/privacy">Privacy</a> before continuing.</p>'+button('delete','Request deletion','destructive'))+'</div>'
}
