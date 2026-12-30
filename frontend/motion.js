import player from 'lottie-web/build/player/lottie_light'

// DDopS Motion. Only use the bundled, reviewed assets. Decorative, no network data.
(() => {
  if (customElements.get('ddops-motion')) return;
  const base = new URL('/ddops-motion/assets/',location.origin);
  // Lottie mutates the input. Cache only immutable strings for this tab.
  const cache = new Map();
  async function read(name,ext,signal){
    if(cache.has(name))return cache.get(name);
    const res=await fetch(new URL(name+ext,base),{signal,credentials:'omit'});
    if(!res.ok)throw Error('Artwork unavailable');
    const value=ext==='.json'?await res.text():URL.createObjectURL(await res.blob());
    if(signal.aborted)return;
    cache.set(name,value);
    return value;
  }
  const files = new Set(['case-search','street-map','report-saved','tracking','investigate','connections','importing','saved','sign-in','code-review','thinking','verified']);
  const images = new Set(['courier','handoff']);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const css = `
  :host {display:inline-block;vertical-align:middle;width:min(100%,220px);aspect-ratio:1;position:relative;pointer-events:none}
  :host([name=courier]),:host([name=handoff]) {aspect-ratio:400/262}
  :host([hidden]) {display:none}
  .stage,.layer {position:absolute;inset:0;overflow:hidden}
  .stage>svg,.stage img {display:block;position:absolute;width:100%;height:100%;inset:0;object-fit:contain}
  .courier img {transform:translate(-4.8%,-2.2%) scale(1.38)}
  .route {fill:none;stroke:#9573e8;stroke-width:2.4;stroke-linecap:round;stroke-dasharray:3 7}
  .travel {fill:none;stroke:#6841d9;stroke-width:3;stroke-linecap:round;stroke-dasharray:14 86;animation:travel 3.8s ease-in-out both}
  .pin {transform-box:fill-box;transform-origin:50% 100%;animation:pop 3.8s ease-out both}
  .badge {transform-box:fill-box;transform-origin:center;animation:pop 2.8s ease-out both}
  .tick {stroke-dasharray:40;animation:draw 2.8s ease-out both}
  .stars {animation:shine 3.8s ease-in-out both}
  @keyframes travel {0%{stroke-dashoffset:14;opacity:0}15%,75%{opacity:1}100%{stroke-dashoffset:-86;opacity:0}}
  @keyframes pop {0%,12%{transform:scale(.65);opacity:0}24%{transform:scale(1.09);opacity:1}31%,100%{transform:scale(1)}}
  @keyframes draw {0%,23%{stroke-dashoffset:40}40%,100%{stroke-dashoffset:0}}
  @keyframes shine {0%,100%{opacity:.4}50%{opacity:1}}
  .repeat * {animation-iteration-count:infinite}
  .paused * {animation-play-state:paused}
  @media(prefers-reduced-motion:reduce){.stage *{animation:none}.travel{display:none}}
  `;
  const courier = `<svg viewBox="0 0 400 262" aria-hidden="true">
    <path class="route" d="M45 198C-12 161 64 111 115 96S230 6 314 29Q350 37 361 71"/>
    <path class="travel" pathLength="100" d="M45 198C-12 161 64 111 115 96S230 6 314 29Q350 37 361 71"/>
    <circle cx="45" cy="198" r="6" fill="white" stroke="#7145e1" stroke-width="3"/>
    <g class="pin"><path fill="#6334d7" d="M361 76C359 73 347 61 347 54A14 14 0 1 1 375 54C375 61 363 73 361 76Z"/><circle cx="361" cy="54" r="5" fill="white"/></g>
    <path class="stars" d="M69 47v13m-6-6h12m276 104v13m-6-6h12" stroke="#fd9f43" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  const handoff = `<svg viewBox="0 0 400 262" aria-hidden="true">
    <g class="badge"><circle cx="326" cy="58" r="23" fill="#0b996f" stroke="#fff" stroke-width="5"/>
    <path class="tick" d="M316 58l7 7 13-14" fill="none" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>
    <path class="stars" d="M359 40v12m-6-6h12m-105-9v12m-6-6h12" stroke="#ffac38" stroke-width="3" stroke-linecap="round"/></svg>`;
  class Motion extends HTMLElement {
    static get observedAttributes(){return ['name','paused','loop']}
    constructor(){
      super();
      this.attachShadow({mode:'open'}).innerHTML='<style>'+css+'</style><div class="stage"></div>';
      this.stage=this.shadowRoot.querySelector('.stage');
      this.refresh=()=>this.sync();
    }
    connectedCallback(){
      this.setAttribute('aria-hidden','true');
      document.addEventListener('visibilitychange',this.refresh);
      reduced.addEventListener('change',this.refresh);
      if(!('IntersectionObserver' in window)){
        this.visible=true;
        this.load();
        return;
      }
      this.observer=new IntersectionObserver(([entry])=>{
        if(!this.isConnected)return;
        this.visible=entry.isIntersecting;
        if(this.visible && !this.started) this.load();
        this.sync();
      });
      this.observer.observe(this);
    }
    disconnectedCallback(){
      this.observer?.disconnect();
      document.removeEventListener('visibilitychange',this.refresh);
      reduced.removeEventListener('change',this.refresh);
      this.visible=false;
      this.clear();
    }
    attributeChangedCallback(key,prev,val){
      if(prev===val||!this.isConnected) return;
      if(key==='name'){
        this.clear();
        if(this.visible) this.load();
      }else this.sync();
    }
    clear(){
      this.request?.abort();
      this.anim?.destroy();
      this.anim=null;
      this.stage.replaceChildren();
      this.started=false;
      this.done=false;
      this.removeAttribute('data-state');
    }
    replay(){
      this.done=false;
      this.anim?.goToAndStop(0,true);
      this.stage.getAnimations({subtree:true}).forEach(a=>{a.currentTime=0});
      this.sync();
    }
    sync(){
      const stop=!this.visible||document.hidden||this.hasAttribute('paused')||reduced.matches;
      const repeat=this.hasAttribute('loop');
      this.stage.classList.toggle('paused',stop);
      this.stage.classList.toggle('repeat',repeat);
      const a=this.anim;
      if(!a) return;
      a.loop=repeat;
      if(reduced.matches) a.goToAndStop(Math.floor(a.totalFrames*.58),true);
      else if(stop||this.done) a.pause();
      else a.play();
    }
    async load(){
      this.started=true;
      const name=this.getAttribute('name');
      const controller=this.request=new AbortController();
      this.stage.className='stage paused';
      this.dataset.state='loading';
      const fail=()=>{
        if(controller.signal.aborted) return;
        this.anim?.destroy();
        this.anim=null;
        this.stage.replaceChildren();
        this.dataset.state='unavailable';
        this.dispatchEvent(new CustomEvent('motion-error',{detail:name,bubbles:true}));
      };
      try{
        if(images.has(name)){
          this.stage.classList.add(name);
          this.stage.insertAdjacentHTML('beforeend',name==='courier'?courier:handoff);
          const img=new Image();
          img.alt='';
          const url=await read(name,'.webp',controller.signal);
          if(controller.signal.aborted)return;
          img.src=url;
          await img.decode();
          if(controller.signal.aborted) return;
          if(name==='courier') this.stage.append(img);
          else this.stage.prepend(img);
        }else{
          if(!files.has(name)||!player) return fail();
          const raw=await read(name,'.json',controller.signal);
          if(controller.signal.aborted) return;
          const data=JSON.parse(raw);
          const a=this.anim=player.loadAnimation({container:this.stage,renderer:'svg',animationData:data,loop:false,autoplay:false,rendererSettings:{preserveAspectRatio:'xMidYMid meet'}});
          a.setSubframe(false);
          a.setSpeed(Math.max(1,a.getDuration()/4.8));
          a.addEventListener('complete',()=>{this.done=true; a.goToAndStop(Math.floor(a.totalFrames*.58),true)});
          a.addEventListener('error',fail);
          a.addEventListener('DOMLoaded',this.refresh);
        }
        this.dataset.state='ready';
        this.sync();
      }catch{cache.delete(name);fail()}
    }
  }
  customElements.define('ddops-motion',Motion);
})();
