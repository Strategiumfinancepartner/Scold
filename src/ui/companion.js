const root=document.querySelector('#companion');
const label=document.querySelector('#status');
const artwork=document.querySelector('#companion-image');
const still=document.querySelector('#companion-still');
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
const defaultArtwork='../../assets/fluffy-cloud.gif';
let appearance={motion:true,label:true,image:null};
function updateMotion(){
  const animate=appearance.motion && !reducedMotion.matches;
  root.dataset.motion=animate?'on':'off';
  if(!animate && artwork.complete && artwork.naturalWidth && artwork.naturalHeight){
    const scale=Math.min(1,768/Math.max(artwork.naturalWidth,artwork.naturalHeight));
    still.width=Math.max(1,Math.round(artwork.naturalWidth*scale));
    still.height=Math.max(1,Math.round(artwork.naturalHeight*scale));
    still.getContext('2d').drawImage(artwork,0,0,still.width,still.height);
    still.hidden=false; artwork.hidden=true;
  } else {
    still.hidden=true; artwork.hidden=false;
  }
}
function applyAppearance(value){
  appearance=value || appearance;
  label.hidden=appearance.label===false;
  root.dataset.label=appearance.label===false?'off':'on';
  const source=appearance.image || defaultArtwork;
  if(artwork.getAttribute('src')!==source) artwork.src=source;
  updateMotion();
}
artwork.addEventListener('load',updateMotion);
artwork.addEventListener('error',()=>{
  if(artwork.getAttribute('src')!==defaultArtwork) artwork.src=defaultArtwork;
});
reducedMotion.addEventListener('change',updateMotion);
window.fluffy.onCompanionAppearance(applyAppearance);
window.fluffy.getCompanionAppearance().then(applyAppearance).catch(()=>{});
// Press and move to drag the cloud; press without moving to open the chat.
const cloud=document.querySelector('#open'); let grip=null, dragged=false;
cloud.addEventListener('pointerdown',event=>{
  if(event.button!==0) return;
  grip={x:event.screenX,y:event.screenY}; dragged=false; cloud.setPointerCapture(event.pointerId);
});
cloud.addEventListener('pointermove',event=>{
  if(!grip) return;
  if(!dragged){
    if(Math.hypot(event.screenX-grip.x,event.screenY-grip.y)<5) return;
    dragged=true; root.classList.add('is-dragging'); window.fluffy.dragMascot('start'); return;
  }
  window.fluffy.dragMascot('move');
});
const drop=()=>{ if(grip && dragged) window.fluffy.dragMascot('end'); grip=null; root.classList.remove('is-dragging'); };
cloud.addEventListener('pointerup',drop);
cloud.addEventListener('pointercancel',drop);
cloud.addEventListener('lostpointercapture',drop);
cloud.addEventListener('click',()=>{ if(dragged){ dragged=false; return; } window.fluffy.openFromMascot(); });
document.querySelector('#hide').addEventListener('click',()=>window.fluffy.hideMascot());
window.fluffy.onMascotState(({mood,label:nextLabel}={})=>{
  const allowed=['idle','thinking','working','analyzing','planning','researching','reading','writing','waiting','paused','happy','sad','listening'];
  root.className='mood-'+(allowed.includes(mood)?mood:'idle')+(root.classList.contains('is-dragging')?' is-dragging':'');
  label.textContent=String(nextLabel||'Here when you need me').slice(0,60);
});
