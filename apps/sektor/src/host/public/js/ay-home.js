// Home (/). Classic script (CSP: no inline JS).
// Desktop (pointer: fine, >760px): GSAP + ScrollTrigger + single-clock Lenis for the pinned show.
// Phones / touch: zero Lenis (native 60/120Hz momentum), 1 tight CSS sticky Hero beat, and compositor-only Free-Flow scrubs.
// Everything is visible from the HTML/CSS alone, so the screen is never blank while anything loads.
(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const pad=n=>String(n).padStart(2,'0');
const root=document.documentElement;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouch=matchMedia('(pointer: coarse)').matches||innerWidth<=760;
const DESK=!isTouch&&!reduce;
const supportsViewTL=!!(window.CSS&&CSS.supports('animation-timeline: view()'));
/* wrap #hero children inside a sticky stage container so mobile gets 1 tight 140svh sticky beat without layout shifts */
const heroEl=$('#hero');
if(heroEl&&!heroEl.querySelector(':scope > .hero-stage')){
  const stg=document.createElement('div');
  stg.className='hero-stage';
  while(heroEl.firstChild)stg.appendChild(heroEl.firstChild);
  heroEl.appendChild(stg);
}
/* the ignite intro (CSS) plays once per visit */
try{if(sessionStorage.getItem('ay-ig'))root.classList.add('seen');sessionStorage.setItem('ay-ig','1')}catch(e){}

/* countdowns: event 19 Dec 2026 16:00 WIB, next Sunday 10:00 WIB (03:00 UTC) */
let PD={};try{PD=JSON.parse(document.getElementById('page-data').textContent||'{}')}catch(e){}
const EVENT=Number(PD.eventAt)||Date.UTC(2026,11,19,9,0,0);
const nextSun=()=>{const n=new Date();const t=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate(),3,0,0));let add=(7-t.getUTCDay())%7;if(add===0&&t<=n)add=7;t.setUTCDate(t.getUTCDate()+add);return t};
let SUN=nextSun();
const sd=$('#sunDate');
const setSunLabel=()=>{const j=new Date(SUN.getTime()+7*3600e3);sd.textContent=`sun ${pad(j.getUTCDate())}.${pad(j.getUTCMonth()+1)} · 10:00 am`};
setSunLabel();
const fill=(el,ms)=>{ms=Math.max(0,ms);const s=Math.floor(ms/1e3);const v={d:Math.floor(s/86400),h:Math.floor(s/3600)%24,m:Math.floor(s/60)%60,s:s%60};for(const b of $$('b[data-u]',el))b.textContent=b.dataset.u==='d'?pad(v.d):pad(v[b.dataset.u])};
const tickAll=()=>{const now=Date.now();if(now>=SUN.getTime()){SUN=nextSun();setSunLabel()}fill($('#cdE'),EVENT-now);fill($('#cdS'),SUN.getTime()-now)};
tickAll();setInterval(tickAll,1000);

/* mini countdown in the nav: appears once the hero has scrolled away, gone after the event */
const mcd=$('#mcd'),mcdB=$('[data-mcd]');
const mcdTick=()=>{const ms=EVENT-Date.now();if(ms<=0){mcd.hidden=true;return}const s=Math.floor(ms/1e3);mcdB.textContent=`${Math.floor(s/86400)}d ${pad(Math.floor(s/3600)%24)}:${pad(Math.floor(s/60)%60)}:${pad(s%60)}`};
if(mcd){mcdTick();setInterval(mcdTick,1000);
  new IntersectionObserver(([e])=>{const on=!e.isIntersecting&&e.boundingClientRect.top<0;mcd.classList.toggle('on',on);$('#chap')?.classList.toggle('off',on)},{threshold:0}).observe($('#hero'))}

/* serve teams (copy from the live site) */
const TEAMS=[
 {t:'prophetic',n:'worship · sound',d:'sing, play an instrument, or run digital sound for worship.',c:'commitment: bring locked-in focus and an attitude that glorifies God',img:'s1',alt:'Two worship leaders in jerseys singing on stage'},
 {t:'GEM',n:'guest experience',d:'usher and welcome, the first faces people meet at the door.',c:'',img:'s2',alt:'Friends lifting each other up in the crowd'},
 {t:'production',n:'camera · recording',d:'film and record services and events (Dokum).',c:'',img:'s3',alt:'Volunteer running a laptop and mixer on stage'},
 {t:'creative & design',n:'social · merch · posters',d:'make the social posts, merch and posters.',c:'',img:'s4',alt:'Volunteers filming the band beside the Christmas tree'}];
$('#teams').innerHTML=TEAMS.map((x,i)=>`<li data-i="${i}"><button type="button" aria-controls="shots"><span class="t">${x.t}</span><span class="n">${x.n}</span></button></li>`).join('');
$('#shots').innerHTML=TEAMS.map(x=>`<img loading="lazy" decoding="async" src="/assets/home/${x.img}.webp" srcset="/assets/home/${x.img}-m.webp 800w, /assets/home/${x.img}.webp 1280w" sizes="(max-width:760px) 100vw, 45vw" alt="${x.alt}">`).join('');
let cur=-1;
const setTeam=i=>{if(i===cur)return;cur=i;$$('#teams li').forEach((li,k)=>li.classList.toggle('on',k===i));$$('#shots img').forEach((im,k)=>{im.classList.toggle('on',k===i)});if(window.gsap&&DESK){gsap.fromTo($$('#shots img')[i],{clipPath:'inset(100% 0 0 0)'},{clipPath:'inset(0% 0 0 0)',duration:.8,ease:'expo.out'});gsap.fromTo(['#tD','#tC'],{y:14,opacity:0},{y:0,opacity:1,duration:.5,stagger:.05,ease:'expo.out'})}$('#tD').textContent=TEAMS[i].d;$('#tC').textContent=TEAMS[i].c};
setTeam(0);

/* the drop (aboveall · to god be the glory): six pieces; the black and white tees are one tee with three prints */
const TG=(n,w)=>`/assets/tgbtg/${n}-${w}.webp`;
const DROP=[['tgbtg tee',150,'tee','black-jesus-at-the-center-tee-male-back-closeup'],['raglan tee',224,'raglan-tee','white-and-blue-horse-raglan-tee-female-front-full-body'],['jorts',229,'jorts','navy-2808-layered-longsleeve-tee-female-front-full-body','50% 84%',1.9],['longsleeve',249,'longsleeve','brown-9017-layered-longsleeve-tee-male-front-full-body'],['button up',229,'button-up','blue-pinstripe-button-up-shirt-female-front-full-body'],['cap',99,'cap','navy-tgbtg-cap-male-front-closeup-flash']].map(([n,k,slug,ph,pos,z])=>({n,slug,ph,pos,z,pr:'Rp '+k+'.000'}));
const ITEMS=DROP.map(x=>x.n);
$('#track').innerHTML=DROP.map((x,i)=>`<a class="card${i?'':' on'}" href="/aboveall/tgbtg/${x.slug}" aria-label="aboveall, to god be the glory: ${x.n}, ${x.pr}, piece ${i+1} of ${DROP.length}"><div class="frame"><img src="${TG(x.ph,640)}" srcset="${TG(x.ph,640)} 640w, ${TG(x.ph,1200)} 1200w" sizes="(max-width:760px) 64vw, 27vw" alt="" loading="lazy" decoding="async"${x.z?` style="object-position:${x.pos};transform:scale(${x.z});transform-origin:${x.pos}"`:''}><span class="no">${pad(i+1)}</span></div><p>${x.n}<span>${x.pr}</span></p></a>`).join('')+`<a class="card end" href="/aboveall"><div class="frame"><span class="go">enter<br>aboveall →</span></div><p>&nbsp;</p></a>`;

/* follow the fire strips (each set twice so the loop never shows an edge) */
const FA=['f1','f2','f3','f4','f5','f6'],FB=['f7','f8','f9','f10','f11','f12'];
const strip=a=>[...a,...a].map(k=>`<img src="/assets/home/${k}.webp" alt="" loading="lazy" decoding="async">`).join('');
$('#stA').innerHTML=strip(FA);$('#stB').innerHTML=strip(FB);$('#stC').innerHTML=strip(['f13','f14','f15','f16','f17','f18']);

/* chapter marker in the nav (laptop/desktop only) */
const CH=[['hero','dwell in the light'],['who','who we are'],['room','the room'],['sun','sundays'],['serve','serve'],['tg','aboveall'],['drop','the drop'],['fire','follow the fire'],['fin','visit']];
const setChap=i=>{$('#chap').innerHTML=`<b>${pad(i+1)}</b> / ${pad(CH.length)} · ${CH[i][1]}`};

/* room photos: [x vw, y vh, width vw, rotate] desktop (d) / phone (m). Positions live in CSS vars so they sit in place with no script. */
const ROOM=[
 {i:'r1',ar:'3/2',d:[-33,-27,21,-5],m:[-24,-30,42,-4]},
 {i:'r2',ar:'2/3',d:[35,-22,12,4],m:[25,-27,30,5]},
 {i:'r3',ar:'3/2',d:[-36,23,20,4],m:[-24,28,42,3]},
 {i:'r4',ar:'3/2',d:[31,25,21,-3],m:[24,31,42,-5]},
 {i:'r5',ar:'3/2',d:[1,-34,16,2],dt:1},
 {i:'r6',ar:'3/2',d:[-8,35,16,-2],dt:1},
 {i:'r7',ar:'2/3',d:[-40,-1,9,-6],dt:1},
 {i:'r8',ar:'2/3',d:[40,1,9,6],dt:1},
 {i:'r9',ar:'3/2',d:[15,34,14,3],dt:1}];
$('#pile').innerHTML=ROOM.map(r=>{const m=r.m||r.d;return `<figure class="${r.dt?'dt-only':''}" style="--ar:${r.ar};--x:${r.d[0]};--y:${r.d[1]};--w:${r.d[2]};--r:${r.d[3]}deg;--mx:${m[0]};--my:${m[1]};--mw:${m[2]};--mr:${m[3]}deg"><img loading="lazy" decoding="async" src="/assets/home/${r.i}-s.webp" srcset="/assets/home/${r.i}-s.webp 560w, /assets/home/${r.i}.webp 1200w" sizes="(max-width:760px) 42vw, 21vw" alt=""></figure>`}).join('');
/* same formula as ay.css: offsets scale to the room left under the nav */
const fitY=y=>y*(innerHeight-(innerWidth<=760?52:64)-Math.min(140,innerHeight*.16))/innerHeight;

/* cart badge: shows only when the shop bag has items (localStorage 'ditl.bag', see shop-common.js) */
const cartSync=()=>{let n=0;try{n=(JSON.parse(localStorage.getItem('ditl.bag'))||[]).reduce((a,x)=>a+(+x.qty||0),0)}catch(e){}
  $$('.cart').forEach(c=>{c.hidden=!n;c.querySelector('.cartN').textContent=n;c.setAttribute('aria-label','bag, '+n+' items')})};
addEventListener('storage',e=>{if(e.key==='ditl.bag')cartSync()});addEventListener('ay-cart',cartSync);addEventListener('pageshow',cartSync);cartSync();

/* progress line fallback where CSS scroll timelines aren't supported */
if(!(window.CSS&&CSS.supports('animation-timeline: scroll()'))){const bar=$('.bar');let q=0;addEventListener('scroll',()=>{if(q)return;q=requestAnimationFrame(()=>{q=0;const m=root.scrollHeight-innerHeight;bar.style.transform=`scaleX(${m>0?scrollY/m:0})`})},{passive:true})}

/* wire touch-friendly team buttons & horizontal drop rail immediately (no script wait) */
const rail=$('#drop .rail'),dropCards=$$('#track .card:not(.end)'),dBar=$('#dBar');
let railDi=0,railRq=0;
const swapTxt=(el,txt)=>{el.classList.add('out');el.textContent=txt;requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.remove('out')))};
if(rail&&dropCards.length){
  rail.addEventListener('scroll',()=>{
    if(innerWidth>760&&matchMedia('(pointer: fine)').matches)return;
    if(railRq)return;
    railRq=requestAnimationFrame(()=>{
      railRq=0;
      const max=rail.scrollWidth-rail.clientWidth;
      if(dBar)dBar.style.transform=`scaleX(${max>0?rail.scrollLeft/max:0})`;
      const x=rail.scrollLeft+rail.clientWidth*.3;
      let i=0;
      dropCards.forEach((c,k)=>{if(c.offsetLeft-dropCards[0].offsetLeft<=x)i=k});
      if(i!==railDi){railDi=i;dropCards.forEach((c,k)=>c.classList.toggle('on',k===i));swapTxt($('#dN'),pad(i+1));swapTxt($('#dName'),ITEMS[i])}
    });
  },{passive:true});
}
$$('#teams button').forEach((b,i)=>b.addEventListener('click',()=>{if(!root.classList.contains('gs'))setTeam(i)}));

if(reduce){
  for(const a of $$('a[href^="#"]'))a.addEventListener('click',e=>{const t=$(a.getAttribute('href'));if(!t)return;e.preventDefault();t.scrollIntoView({behavior:'auto'})});
  if(innerWidth>760)['#serve','#drop','#sun'].forEach(id=>{const s=$(id);if(s){s.style.height='auto';s.style.minHeight='100vh'}});
  return;
}

const load=src=>new Promise((ok,no)=>{const sc=document.createElement('script');sc.src=src;sc.onload=ok;sc.onerror=no;document.head.appendChild(sc)});

/* Touch devices with native CSS animation-timeline: view() need ZERO JS scroll engines */
if(isTouch&&supportsViewTL){
  for(const a of $$('a[href^="#"]'))a.addEventListener('click',e=>{const t=$(a.getAttribute('href'));if(!t)return;e.preventDefault();t.scrollIntoView({behavior:'smooth'})});
  return;
}

/* Load GSAP + ScrollTrigger (and Lenis ONLY on desktop fine pointer, never on touch) */
const chain=load('/vendor/gsap.min.js').then(()=>load('/vendor/ScrollTrigger.min.js'));
(isTouch?chain:chain.then(()=>load('/vendor/lenis.min.js').catch(()=>null))).then(show).catch(()=>{});

function show(){
gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ignoreMobileResize:true});
const fine=matchMedia('(pointer: fine)').matches;
const lenis=!isTouch&&window.Lenis?new Lenis({lerp:.1,smoothWheel:true,syncTouch:false,autoRaf:false}):null;
if(lenis){window.__ayLenis=lenis;lenis.on('scroll',ScrollTrigger.update);gsap.ticker.add(t=>lenis.raf(t*1000));gsap.ticker.lagSmoothing(0)}
for(const a of $$('a[href^="#"]'))a.addEventListener('click',e=>{const t=$(a.getAttribute('href'));if(!t)return;e.preventDefault();lenis?lenis.scrollTo(t,{duration:1.4}):t.scrollIntoView({behavior:'smooth'})});

const mm=gsap.matchMedia();

/* -------- Mobile / Touch fallback (only when CSS animation-timeline: view() is unavailable): 1:1 scrub, transform+opacity only -------- */
mm.add('(max-width: 760px), (pointer: coarse)',()=>{
  root.classList.remove('gs');
  if(supportsViewTL)return;
  const heroChars=$$('#hero .ht .c');
  gsap.timeline({scrollTrigger:{trigger:'#hero',start:'top top',end:'bottom top',scrub:true}})
    .to(['#hero .kick','#hero .row','#hero .hint'],{y:-36,opacity:0,ease:'none'},0)
    .to(heroChars,{x:(_,el)=>el.style.getPropertyValue('--dx')||'0px',y:(_,el)=>el.style.getPropertyValue('--dy')||'0px',rotation:(_,el)=>parseFloat(el.style.getPropertyValue('--dr'))||0,scale:(_,el)=>parseFloat(el.style.getPropertyValue('--ds'))||1,opacity:0,ease:'none'},.08)
    .to('#hero .ph',{scale:1.18,ease:'none'},0)
    .to('#hero .glow',{scale:1.75,opacity:1,ease:'none'},0);
  gsap.fromTo('#who h2 .wd',{y:24,opacity:.18},{y:0,opacity:1,stagger:.06,ease:'none',scrollTrigger:{trigger:'#who',start:'top 85%',end:'top 30%',scrub:true}});
  gsap.fromTo('#who .ph img',{yPercent:-6},{yPercent:0,ease:'none',scrollTrigger:{trigger:'#who',start:'top bottom',end:'bottom top',scrub:true}});
  gsap.fromTo('#room .say h2',{scale:.72,opacity:0},{scale:1,opacity:1,ease:'none',scrollTrigger:{trigger:'#room',start:'top 80%',end:'top 25%',scrub:true}});
  ['#sun h2','#serve h2','#drop h2','#fire .say h2','#fin .wm'].forEach(sel=>{
    const el=$(sel);
    if(el)gsap.fromTo(el,{y:24,opacity:.2},{y:0,opacity:1,ease:'none',scrollTrigger:{trigger:el,start:'top 90%',end:'top 45%',scrub:true}});
  });
  gsap.fromTo('#stA',{xPercent:-4},{xPercent:-34,ease:'none',scrollTrigger:{trigger:'#fire',start:'top bottom',end:'bottom top',scrub:true}});
  gsap.fromTo('#stB',{xPercent:-34},{xPercent:-4,ease:'none',scrollTrigger:{trigger:'#fire',start:'top bottom',end:'bottom top',scrub:true}});
  gsap.fromTo('#stC',{xPercent:-10},{xPercent:-30,ease:'none',scrollTrigger:{trigger:'#fire',start:'top bottom',end:'bottom top',scrub:true}});
});

/* -------- Desktop (>760px & fine pointer): full pinned show untouched -------- */
mm.add('(min-width: 761px) and (pointer: fine)',()=>{
root.classList.add('gs');
const chars=$$('#hero .ht .c');

/* hero scroll: the title explodes outward, fire flash */
const hs=gsap.timeline({scrollTrigger:{trigger:'#hero',start:'top top',end:'+=110%',pin:true,scrub:.6}});
hs.to(['#hero .kick','#hero .row','#hero .hint'],{y:-40,opacity:0,duration:.25,stagger:.03},0)
  .to(chars,{x:()=>gsap.utils.random(-70,70)+'vw',y:()=>gsap.utils.random(-60,60)+'vh',rotation:()=>gsap.utils.random(-120,120),scale:()=>gsap.utils.random(.4,2.6),opacity:0,duration:1,ease:'power2.in',stagger:{each:.01,from:'center'}},.05)
  .to('#hero .ph',{scale:1.35,duration:1.1,ease:'none'},0)
  .fromTo('#hero .shade',{opacity:.5},{opacity:0,duration:.8,ease:'none',immediateRender:false},0)
  .to('#hero .glow',{scale:2.2,opacity:1,duration:1},0)
  .to('#hero .flash',{opacity:.9,duration:.12},.95).to('#hero .flash',{opacity:0,duration:.15},1.07);

/* who: the slit opens, words ignite one by one */
const wt=gsap.timeline({scrollTrigger:{trigger:'#who',start:'top top',end:'+=140%',pin:true,scrub:.6}});
wt.to('#who .lid.t',{yPercent:-101,duration:.5,ease:'power2.inOut'},0)
  .to('#who .lid.b',{yPercent:101,duration:.5,ease:'power2.inOut'},0)
  .fromTo('#who .ph img',{yPercent:-6},{yPercent:0,duration:1.3,ease:'none'},0)
  .fromTo('#who h2',{'--w':62},{'--w':125,duration:.9,ease:'power2.out'},.15)
  .to('#who h2 .wd',{color:(i,el)=>el.classList.contains('hot')?'#FF4D00':'#F4EDE1',duration:.12,stagger:.12},.2)
  .from('#who .sub > *',{y:30,opacity:0,duration:.2,stagger:.08},.85);

/* room: the pile of photos bursts out */
const figs=$$('#room figure').filter(f=>getComputedStyle(f).display!=='none');
figs.forEach(f=>{gsap.set(f,{xPercent:-50,yPercent:-50,x:0,y:0,rotation:gsap.utils.random(-14,14),scale:.55})});
const rt=gsap.timeline({scrollTrigger:{trigger:'#room',start:'top top',end:'+=150%',pin:true,scrub:.7}});
rt.from('#room .say h2',{'--w':62,scale:.6,opacity:0,duration:.5,ease:'power3.out'},.32)
  .from('#room .say p',{opacity:0,y:20,duration:.2},.7);
figs.forEach((f,k)=>{const p=ROOM[k].d;rt.to(f,{x:()=>p[0]*innerWidth/100,y:()=>fitY(p[1])*innerHeight/100,rotation:p[3],scale:1,duration:.55,ease:'expo.out'},.05+k*.03)});

/* sundays: a fire wipe, then the photo drifts */
gsap.timeline({scrollTrigger:{trigger:'#sun',start:'top 85%',end:'top top',scrub:.4}})
  .to('#sun .wipe',{scaleX:1,duration:.5,ease:'power2.in'})
  .set('#sun .wipe',{transformOrigin:'0% 50%'})
  .to('#sun .wipe',{scaleX:0,duration:.5,ease:'power2.out'});
gsap.from('#sun h2',{'--w':62,ease:'none',scrollTrigger:{trigger:'#sun',start:'top 70%',end:'top 10%',scrub:.5}});
gsap.fromTo('#sun .r img',{yPercent:-8},{yPercent:8,ease:'none',scrollTrigger:{trigger:'#sun',start:'top bottom',end:'bottom top',scrub:true}});
/* sundays beat two: the info panel steps aside, the room takes the screen, "just come." lands */
const sunT=gsap.timeline({scrollTrigger:{trigger:'#sun',start:'top top',end:'+=190%',pin:true,scrub:.6,anticipatePin:1}})
  .to('#sun .r .cap',{opacity:0,duration:.12},.05)
  .to('#sun .l',{xPercent:-100,duration:.5,ease:'power2.inOut'},.1)
  .fromTo('#sun .r .dim',{opacity:0},{opacity:1,duration:.35},.3)
  .to('#sun .big',{opacity:1,duration:.01},.45)
  .from('#sun .big .ln',{yPercent:110,'--w':62,duration:.35,stagger:.08,ease:'expo.out'},.45)
  .from(['#sun .big .lbl','#sun .big .wh'],{y:30,opacity:0,duration:.2,stagger:.1},.62);
/* then four more Sundays roll through behind the words */
$$('#sun .mt img').forEach((im,k)=>sunT.fromTo(im,{opacity:0,scale:1.12},{opacity:1,scale:1,duration:.28,ease:'none'},.95+k*.3));
sunT.to({},{duration:.2});

/* serve: pinned, scroll steps through the four teams */
const sv=ScrollTrigger.create({trigger:'#serve',start:'top top',end:'+=240%',pin:true,scrub:true,
  onUpdate:s=>setTeam(Math.min(TEAMS.length-1,Math.floor(s.progress*TEAMS.length)))});
gsap.from('#serve h2',{'--w':62,ease:'none',scrollTrigger:{trigger:'#serve',start:'top 70%',end:'top top',scrub:.5}});
$$('#teams button').forEach((b,i)=>b.onclick=()=>{const y=sv.start+(sv.end-sv.start)*((i+.5)/TEAMS.length);lenis?lenis.scrollTo(y,{duration:1}):scrollTo({top:y,behavior:'smooth'})});

/* to god be the glory: the three lines slam in from both sides and blast wide */
const tl=$$('#tg h2 .ln');
gsap.timeline({scrollTrigger:{trigger:'#tg',start:'top top',end:'+=100%',pin:true,scrub:.6}})
  .to('#tg .glow',{scale:1.15,duration:1,ease:'none'},0)
  .from(tl,{x:(i)=>(i%2?1:-1)*innerWidth*.7,'--w':62,duration:.34,stagger:.07,ease:'expo.out'},0)
  .to(tl,{y:(i)=>(i-1)*-18,opacity:0,duration:.16,stagger:.03,ease:'power2.in'},.86);

/* the drop: vertical scroll drives the rail sideways, the centre piece lights up */
const track=$('#track'),cards=$$('#track .card:not(.end)');
const dist=()=>cards[cards.length-1].offsetLeft-cards[0].offsetLeft;
let di=0;
const setPiece=i=>{if(i===di)return;const dir=i>di?1:-1;di=i;cards.forEach((c,k)=>c.classList.toggle('on',k===i));
  $('#dN').textContent=pad(i+1);$('#dName').textContent=ITEMS[i];
  gsap.fromTo(['#dN','#dName'],{yPercent:60*dir,opacity:0},{yPercent:0,opacity:1,duration:.45,ease:'expo.out',overwrite:true})};
gsap.timeline({scrollTrigger:{trigger:'#drop',start:'top top',end:()=>'+='+Math.round(dist()*1.15),pin:true,scrub:.7,invalidateOnRefresh:true,anticipatePin:1,
    onUpdate:st=>setPiece(Math.min(ITEMS.length-1,Math.round(st.progress*(ITEMS.length-1))))}})
  .to(track,{x:()=>-dist(),ease:'none',duration:1},0)
  .fromTo('#dBar',{scaleX:0},{scaleX:1,ease:'none',duration:1},0);
gsap.from('#drop h2',{'--w':62,ease:'none',scrollTrigger:{trigger:'#drop',start:'top 75%',end:'top top',scrub:.5}});

/* follow the fire: strips run opposite ways and lean into the scroll speed */
gsap.fromTo('#stA',{xPercent:-4},{xPercent:-34,ease:'none',scrollTrigger:{trigger:'#fire',start:'top bottom',end:'bottom top',scrub:.6}});
gsap.fromTo('#stB',{xPercent:-34},{xPercent:-4,ease:'none',scrollTrigger:{trigger:'#fire',start:'top bottom',end:'bottom top',scrub:.6}});
gsap.fromTo('#stC',{xPercent:-10},{xPercent:-30,ease:'none',scrollTrigger:{trigger:'#fire',start:'top bottom',end:'bottom top',scrub:.6}});
const sk=[gsap.quickTo(['#stA','#stC'],'skewX',{duration:.5,ease:'power3'}),gsap.quickTo('#stB','skewX',{duration:.5,ease:'power3'})];
ScrollTrigger.create({trigger:'#fire',start:'top bottom',end:'bottom top',onUpdate:st=>{const v=gsap.utils.clamp(-14,14,st.getVelocity()/-180);sk[0](v);sk[1](-v)},onLeave:()=>sk.forEach(f=>f(0)),onLeaveBack:()=>sk.forEach(f=>f(0))});
gsap.from('#fire .say h2',{scale:.7,opacity:0,ease:'power2.out',scrollTrigger:{trigger:'#fire',start:'top 70%',end:'top 15%',scrub:.5}});

/* finale: the wordmark scales up out of the dark */
gsap.timeline({scrollTrigger:{trigger:'#fin',start:'top 90%',end:'bottom bottom',scrub:.6}})
  .from('#fin .wm',{scale:.55,'--w':62,opacity:.2,ease:'power2.out'})
  .from('#fin .cols > *',{y:30,opacity:0,stagger:.06},.4);

/* chapter marker follows the section in view, both directions */
let chTops=[],chNow=0;
const chMeasure=()=>{chTops=CH.map(([id])=>{let el=$('#'+id);if(el.parentElement.classList.contains('pin-spacer'))el=el.parentElement;return el.getBoundingClientRect().top+scrollY})};
const chUpdate=y=>{const m=y+innerHeight*.45;let i=0;while(i<chTops.length-1&&chTops[i+1]<=m)i++;if(i!==chNow){chNow=i;setChap(i)}};
const onRefresh=()=>{chMeasure();chUpdate(scrollY)};
ScrollTrigger.addEventListener('refresh',onRefresh);
ScrollTrigger.create({start:0,end:'max',onUpdate:st=>chUpdate(st.scroll())});
chMeasure();

/* magnetic buttons, mouse only */
if(fine)$$('.btn').forEach(b=>{const xT=gsap.quickTo(b,'x',{duration:.5,ease:'power3'}),yT=gsap.quickTo(b,'y',{duration:.5,ease:'power3'});
  b.addEventListener('pointermove',e=>{const r=b.getBoundingClientRect();xT((e.clientX-r.left-r.width/2)*.28);yT((e.clientY-r.top-r.height/2)*.4)});
  b.addEventListener('pointerleave',()=>{xT(0);yT(0)})});

return ()=>{
  root.classList.remove('gs');
  ScrollTrigger.removeEventListener('refresh',onRefresh);
  $$('#teams button').forEach(b=>{b.onclick=null});
};
});

ScrollTrigger.refresh();
if(document.readyState!=='complete')addEventListener('load',()=>ScrollTrigger.refresh());
}
})();
