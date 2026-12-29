import {block,events} from './ui.js'
export function activity({profile}){return block('Recent account events',events(profile.events))}
