import { SWAP_CONFIG } from './swap-config.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const state = {
  db:null, user:null, faculty:null, board:[], accepted:[], mine:null,
  selectedAvailability:[], activeView:'open', refreshing:false, lastError:'', rosterAligned:false,
};

const html=(value)=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const text=(value)=>String(value??'').trim();
const shortDate=(d)=> {if(!d)return '—';const [y,m,day]=String(d).slice(0,10).split('-').map(Number);
  return new Date(y,m-1,day,12).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});};
const slots=(list)=>[...new Set((list||[]).map(x=>text(x).toUpperCase()).filter(s=>'ABC'.includes(s)&&s.length===1))].sort();
const building=(value)=>value==='ANNEX'?'Annex Building':'KT Main Building';
const chip=(slotName,place)=>`<span class="swap-chip ${place==='ANNEX'?'annex':'kt'}">Slot ${html(slotName)} · ${html(building(place))}</span>`;
const statusText=(value)=>String(value||'').replaceAll('_',' ');
const isVerified=()=>Boolean(state.user&&state.faculty);
const canParticipate=()=>isVerified()&&state.rosterAligned;
const validId=(value)=>/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(String(value||''));
const configured=()=>{
  try{const url=new URL(SWAP_CONFIG.supabaseUrl);return url.protocol==='https:'&&url.hostname.endsWith('.supabase.co')&&SWAP_CONFIG.supabaseAnonKey.length>20;}catch{return false;}
};
function setStatus(message,kind='ready') {
  const node=$('#swapStatus');node.className=`data-status ${kind}`;
  node.innerHTML=`<i></i> ${html(message)}`;
}
function notify(message,error=false){
  const el=$('#swapToast');el.textContent=String(message);el.classList.toggle('error',error);el.classList.remove('hidden');
  el.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function clearNotice(){const el=$('#swapToast');el.classList.add('hidden');el.textContent='';}
function requireFaculty(){if(canParticipate())return true;notify(!state.rosterAligned?'The published roster differs from the online duty database, or verification is unavailable. Swaps are paused until the site administrator resolves this.':'Sign in with a faculty email listed in the official faculty directory.',true);return false;}
async function rpc(method,params={}){
 if(!state.db)throw new Error('The online Duty Swap database is not connected.');
 const {data,error}=await state.db.rpc(method,params);
 if(error) throw new Error(error.message||'Unable to complete this action.');
 return data;
}
async function perform(action,success){
 try {await action();closeModal();if(success)notify(success);await refreshAll();return true;}
 catch(err){console.error(err);notify(err?.message||'The action could not be completed.',true);return false;}
}
function openModal(title,content,onSubmit){
 $('#swapModalTitle').textContent=title;
 $('#swapModalBody').innerHTML=content;
 $('#swapModal').classList.remove('hidden');
 $('#swapModal').dataset.open='true';
 const form=$('#swapModalBody form');
 if(form&&onSubmit)form.addEventListener('submit',async(event)=>{event.preventDefault();
   const button=form.querySelector('[type=submit]');if(button){button.disabled=true;button.textContent='Processing...';}
   try{await onSubmit(form);}finally{if(button?.isConnected){button.disabled=false;button.textContent=button.dataset.label||'Confirm';}}
 });
 $('#swapCloseModal').focus();
}
function closeModal(){
 $('#swapModal').classList.add('hidden');$('#swapModalBody').innerHTML='';delete $('#swapModal').dataset.open;
}
function agreementCheck(label='I have spoken with the requester and we mutually agree to this duty arrangement.'){
 return `<label class="swap-accept-check"><input type="checkbox" id="swapMutualConfirm" required><span>${html(label)}</span></label>`;
}
function renderAuth(){
 const signedIn=Boolean(state.user),verified=isVerified();
 $('#swapSignedOut').classList.toggle('hidden',signedIn);
 $('#swapSignedIn').classList.toggle('hidden',!signedIn);
 $('#swapAuthTitle').textContent=verified?'Faculty account verified':signedIn?'Sign-in verified · directory match required':'Sign in to participate';
 $('#swapAuthDetail').textContent=verified
   ?'Your duty choices are securely linked to the faculty directory and published roster. Only the verified owner can offer their duties.'
   :signedIn?'This email is not in the verified faculty registry for the current roster. Ask the site administrator to review the faculty-directory match; do not use somebody else\'s identity.'
   :'Everyone can view open requests and accepted arrangements. Only verified faculty can publish, view contacts, or accept requests.';
 if(signedIn){$('#swapIdentity').textContent=verified?`${state.faculty.name} (${state.faculty.initial})`:`${state.user.email||'Signed in'} · Not allowlisted`;}
 $('#swapShowCreate').disabled=!canParticipate();
 $('#swapShowCreate').title=canParticipate()?'Create a duty-swap request':'Requires verified faculty login and matching roster';
}
function renderOpen(){
 const list=$('#swapOpenList');
 $('#swapOpenCount').textContent=state.board.reduce((n,r)=>n+(r.slots?.length||0),0);
 if(!state.board.length){list.innerHTML='<div class="swap-empty">No open duty requests. Accepted arrangements are available in the Accepted Dashboard.</div>';return;}
 list.innerHTML=state.board.map(req=>{
  const mine=state.faculty?.id===req.requester_id;
  const body=(req.slots||[]).map(item=>req.mode==='flexible'
   ?`<div class="swap-card-actions">${chip(item.slot,item.building)}
     <button type="button" class="swap-secondary" data-action="accept" data-id="${html(item.id)}" ${!canParticipate()||mine?'disabled':''}>Accept Slot ${html(item.slot)}</button></div>`
   :chip(item.slot,item.building)).join('');
  const preference=(req.availability||[]).map(x=>`<span class="swap-chip">${html(shortDate(x.date))} · Slot ${html(x.slot)}${x.priority==='preferred'?' ★':''}</span>`).join('');
  return `<article class="swap-card" data-request-id="${html(req.id)}">
   <div class="swap-card-head"><div class="swap-person"><span class="swap-avatar">${html(req.initial)}</span><span>
   <strong>${html(req.name)}</strong><small>${html(req.initial)} · ${html(shortDate(req.date))}</small></span></div>
   <span class="swap-pill ${req.mode==='locked'?'locked':''}">${req.mode==='locked'?'Locked exchange':'Flexible coverage'}</span></div>
   <div class="swap-muted"><strong style="color:var(--ink)">Duties requested · ${html(shortDate(req.date))}</strong></div>
   <div class="swap-chips">${body}</div>
   ${req.availability?.length?`<hr class="swap-divider"><span class="swap-mini-label">Preferred / available replacement slots</span><div class="swap-chips">${preference}</div>`:''}
   ${req.mode==='locked'?`<p class="swap-muted">All ${req.slots.length} selected duties move together. Offer exactly ${req.slots.length} of your duties on a compatible different day; the requester must confirm.</p>`:''}
   ${req.note?`<p class="swap-card-notes">${html(req.note)}</p>`:''}
   <div class="swap-card-actions"><button class="swap-secondary" data-action="contact" data-id="${html(req.id)}" ${!canParticipate()?'disabled':''}>Contact requester</button>
   ${req.mode==='locked'?`<button type="button" class="swap-button" data-action="offer" data-id="${html(req.id)}" ${!canParticipate()||mine?'disabled':''}>Offer equal-slot exchange</button>`:''}
   ${mine?'<small class="swap-muted">This is your request.</small>':''}
   ${!isVerified()?'<small class="swap-muted">Sign in to contact or accept.</small>':''}</div>
  </article>`;
 }).join('');
}
function renderAccepted(){
 const date=$('#swapAcceptedDate').value,slot=$('#swapAcceptedSlot').value;
 const filtered=state.accepted.filter(r=>(!date||r.date===date)&&(!slot||r.slot===slot));
 $('#swapAcceptedRows').innerHTML=filtered.length?filtered.map(r=>`<tr>
  <td><strong>${html(shortDate(r.date))}</strong><small>Slot ${html(r.slot)}</small></td>
  <td><strong>${html(r.from_name)}</strong><small>${html(r.from_initial)}</small></td>
  <td><strong>${html(r.to_name)}</strong><small>${html(r.to_initial)}</small></td>
  <td>${html(building(r.building))}</td>
  <td><strong>${r.mode==='locked'?'Reciprocal exchange':'Duty coverage'}</strong><small>${html(shortDate(r.accepted_at?.slice(0,10)))}</small></td>
 </tr>`).join(''):'<tr><td colspan="5" class="swap-empty">No accepted duties match these filters.</td></tr>';
}
function renderMine(){
 const el=$('#swapMineList');
 if(!isVerified()){el.innerHTML='<div class="swap-empty">Sign in with an allowlisted faculty email to see your activity.</div>';return;}
 const mine=state.mine||{requests:[],proposals:[],agreements:[]};
 const requests=(mine.requests||[]).map(r=>`<article class="swap-card">
   <div class="swap-card-head"><div><strong>${html(shortDate(r.date))}</strong><div class="swap-muted">${r.mode==='locked'?'Locked equal-slot exchange':'Flexible coverage'}</div></div><span class="swap-pill">${html(statusText(r.state))}</span></div>
   <div class="swap-chips">${(r.slots||[]).map(s=>`${chip(s.slot,s.building)} <small class="swap-muted">${html(s.state)}</small>`).join('')}</div>
   ${r.state==='open'?`<button type="button" class="swap-secondary" data-action="cancel" data-id="${html(r.id)}">Withdraw open request</button>`:''}
  </article>`).join('');
 const proposals=(mine.proposals||[]).map(p=>`<article class="swap-card">
  <div class="swap-card-head"><div><strong>${p.is_requester?html(p.proposer):'Your proposal to '+html(p.requester)}</strong><div class="swap-muted">${html(shortDate(p.offer_date))} · ${html((p.offer_slots||[]).map(s=>'Slot '+s).join(', '))}</div></div><span class="swap-pill locked">Pending exchange</span></div>
  <div class="swap-card-actions">${p.is_requester?`<button type="button" class="swap-button" data-action="confirm" data-id="${html(p.id)}">Confirm mutual exchange</button><button class="swap-secondary" data-action="decline" data-id="${html(p.id)}">Decline</button>`:`<button class="swap-secondary" data-action="decline" data-id="${html(p.id)}">Withdraw my proposal</button>`}</div></article>`).join('');
 const agreements=(mine.agreements||[]).map(a=>`<article class="swap-card">
  <div class="swap-card-head"><div><strong>Accepted with ${html(a.other_name)}</strong><div class="swap-muted">${a.mode==='locked'?'Locked reciprocal exchange':'Flexible coverage'} · ${html(shortDate(a.accepted_at?.slice(0,10)))}</div></div><span class="swap-pill">Accepted</span></div>
  <p class="swap-muted">Reversal requires both faculty members to agree. The Accepted Dashboard continues showing this arrangement until the second approval and conflict checks pass.</p>
  <button type="button" class="swap-secondary" data-action="reverse" data-id="${html(a.id)}" ${a.my_reversal_vote?'disabled':''}>${a.my_reversal_vote?'Reversal requested — awaiting colleague':'Request mutual reversal'}</button>
  ${a.other_reversal_vote?'<small class="swap-attention">Your colleague has already requested reversal.</small>':''}</article>`).join('');
 el.innerHTML=`<h3 class="swap-mini-title">My requests (${mine.requests?.length||0})</h3>${requests||'<div class="swap-empty">You have not created any requests.</div>'}
 <h3 class="swap-mini-title">Pending offers (${mine.proposals?.length||0})</h3>${proposals||'<div class="swap-empty">No pending offers.</div>'}
 <h3 class="swap-mini-title">My accepted arrangements (${mine.agreements?.length||0})</h3>${agreements||'<div class="swap-empty">No accepted arrangements yet.</div>'}`;
}
function showView(view){
 state.activeView=view;
 $$('.swap-tab').forEach(b=>{const active=b.dataset.view===view;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});
 $$('.swap-view').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==view));
 $('#swapCreatePanel').classList.add('hidden');
}
function myDates(){return [...new Set((state.faculty?.duties||[]).map(d=>d.date))].sort();}
function selectedOwnDate(){return $('#swapOwnDate').value;}
function renderOwnDates(){
 const select=$('#swapOwnDate'),dates=myDates();
 select.innerHTML=dates.map(d=>`<option value="${html(d)}">${html(shortDate(d))}</option>`).join('') || '<option value="">No listed duties</option>';
 renderOwnSlots();
}
function currentMode(){return $('input[name="swapMode"]:checked')?.value||'flexible';}
function renderOwnSlots(){
 const date=selectedOwnDate(),available=(state.faculty?.duties||[]).filter(d=>d.date===date);
 const whole=currentMode()==='locked'&&$('#swapWholeDay').checked;
 $('#swapOwnSlots').innerHTML=available.length?available.map(d=>`<label><input type="checkbox" value="${html(d.slot)}" ${whole?'checked disabled':''} ${!whole?'checked':''}><span>Slot ${html(d.slot)} · ${html(building(d.building))}</span></label>`).join(''):'<span class="swap-muted">No listed duties on this date.</span>';
}
function renderAvailability(){
 $('#swapAvailabilityList').innerHTML=state.selectedAvailability.map((a,i)=>`<span class="swap-available-item">${html(shortDate(a.date))} · Slot ${html(a.slot)} · ${html(a.priority)} <button type="button" aria-label="Remove availability" data-remove-availability="${i}">×</button></span>`).join('');
}
function resetCreateForm(){
 $('#swapCreateForm').reset();state.selectedAvailability=[];renderAvailability();
 $('#swapWholeDayWrap').classList.add('hidden');renderOwnDates();
}
function appendAvailability(){
 const date=$('#swapAvailableDate').value,chosen=$$('#swapAvailableSlots input:checked').map(c=>c.value);
 if(!date||!chosen.length){notify('Choose an alternate date and at least one slot.',true);return;}
 if(date===selectedOwnDate()){notify('Alternate slots must be on a different date.',true);return;}
 const own=(state.faculty?.duties||[]).filter(d=>d.date===date);
 if(chosen.some(s=>own.some(d=>d.slot===s))){notify('You have already been assigned to at least one of those alternate slots.',true);return;}
 for(const slot of chosen){
  const existing=state.selectedAvailability.find(a=>a.date===date&&a.slot===slot);
  if(existing)existing.priority=$('#swapAvailablePriority').value;
  else state.selectedAvailability.push({date,slot,priority:$('#swapAvailablePriority').value});
 }
 $$('#swapAvailableSlots input').forEach(el=>el.checked=false);
 renderAvailability();
}
async function publishRequest(event){
 event.preventDefault();if(!requireFaculty())return;
 const date=selectedOwnDate(),mode=currentMode();
 const ownSlots=mode==='locked'&&$('#swapWholeDay').checked
   ?(state.faculty.duties||[]).filter(d=>d.date===date).map(d=>d.slot)
   :$$('#swapOwnSlots input:checked').map(i=>i.value);
 if(!date||!ownSlots.length){notify('Select at least one of your assigned slots.',true);return;}
 if(mode==='locked'){
  const compatible=Object.groupBy?Object.groupBy(state.selectedAvailability,a=>a.date):state.selectedAvailability.reduce((o,a)=>((o[a.date]||=[]).push(a),o),{});
  if(!Object.values(compatible).some(arr=>arr.length>=ownSlots.length)){
    notify(`Locked exchanges need at least ${ownSlots.length} available slots on one other date.`,true);return;
  }
 }
 const button=$('#swapSubmitRequest');button.disabled=true;button.textContent='Publishing...';
 try{
  const saved=await perform(()=>rpc('swap_create_request',{
    p_date:date,p_slots:slots(ownSlots),p_mode:mode,
    p_whole_day:mode==='locked'&&$('#swapWholeDay').checked,
    p_availability:state.selectedAvailability,
    p_note:$('#swapNote').value.trim()
  }), 'Your duty request is now visible on the Available Requests board.');
  if(saved){resetCreateForm();showView('open');}
 }finally{button.disabled=false;button.textContent='Publish request';}
}
async function contactRequester(req){
 if(!requireFaculty())return;
 try{
  const c=await rpc('swap_get_contact',{p_request_id:req.id});
  const phone=String(c.phone||'').trim(),email=String(c.email||'').trim();
  const phoneLink=phone?`<a href="tel:${html(phone.replace(/[^0-9+]/g,''))}">${html(phone)}</a>`:'Contact unavailable';
  const emailLink=email?`<a href="mailto:${html(encodeURIComponent(email))}">${html(email)}</a>`:'Contact unavailable';
  openModal('Contact requesting faculty',`<p class="swap-muted">Please communicate before final acceptance or an exchange proposal.</p>
    <div class="swap-card"><strong>${html(c.name)}</strong><p>Phone: ${phoneLink}</p><p>Email: ${emailLink}</p></div>`);
 }catch(e){notify(e.message,true);}
}
function acceptFlexible(item){
 if(!requireFaculty())return;
 openModal('Accept Slot '+item.slot,`<form><p>By accepting, you agree to cover <strong>Slot ${html(item.slot)}</strong> on <strong>${html(shortDate(item.requestDate))}</strong> at ${html(building(item.building))}.</p>
   <p class="swap-muted">Contact the requesting faculty member first. This action becomes effective immediately and appears on the public Accepted Dashboard; committee approval is not required.</p>
   ${agreementCheck()}<button class="swap-button" data-label="Accept this duty" type="submit">Accept this duty</button></form>`,
  ()=>perform(()=>rpc('swap_accept_flexible',{p_item_id:item.id}),'Duty accepted. It is no longer on the Available Requests board and is now recorded in Accepted Dashboard.'));
}
function offerLocked(req){
 if(!requireFaculty())return;
 const n=req.slots?.length||0;
 const own=state.faculty.duties||[];
 const compatibleByDate={};
 for(const a of req.availability||[]){
  if(a.date===req.date)continue;
  if(!own.some(d=>d.date===a.date&&d.slot===a.slot))continue;
  (compatibleByDate[a.date] ||= []).push(a.slot);
 }
 const days=Object.keys(compatibleByDate).filter(d=>new Set(compatibleByDate[d]).size>=n).sort();
 if(!days.length){openModal('No compatible exchange available',`<p>You do not have ${n} original duties on a compatible alternate date in the requester's availability list.</p><p class="swap-muted">Contact the requester about posting additional acceptable dates/slots.</p>`);return;}
 openModal('Offer equal-slot exchange',`<form><p class="swap-muted">The requester offers ${n} slot${n===1?'':'s'} on ${html(shortDate(req.date))}. Choose exactly ${n} of your own assigned slots on another acceptable day.</p>
  <label class="swap-field">Your offered duty date<select id="swapOfferDate">${days.map(d=>`<option value="${html(d)}">${html(shortDate(d))}</option>`).join('')}</select></label>
  <div id="swapOfferSlots" class="swap-slot-checks"></div>${agreementCheck('I want to exchange the selected duties and agree that the requester must confirm this complete proposal.')}
  <button type="submit" class="swap-button" data-label="Send exchange proposal">Send exchange proposal</button></form>`,async(form)=>{
    const offerDate=$('#swapOfferDate').value,offered=$$('#swapOfferSlots input:checked').map(e=>e.value);
    if(offered.length!==n){notify(`Choose exactly ${n} offered duties.`,true);return;}
    await perform(()=>rpc('swap_propose_locked',{p_request_id:req.id,p_offer_date:offerDate,p_offer_slots:slots(offered)}),
     'Your proposal is pending. The requester must confirm before either duty changes.');
  });
 const renderOffers=()=>{
  const date=$('#swapOfferDate').value;
  const opts=[...new Set(compatibleByDate[date]||[])].sort();
  $('#swapOfferSlots').innerHTML=opts.map((s,i)=>`<label><input type="checkbox" value="${html(s)}" ${i<n?'checked':''}> Slot ${html(s)}</label>`).join('');
 };
 $('#swapOfferDate').addEventListener('change',renderOffers);renderOffers();
}
function confirmProposal(prop){
 if(!requireFaculty())return;
 openModal('Confirm mutual exchange',`<form><p>Confirm the complete exchange proposed by <strong>${html(prop.proposer)}</strong>:</p>
 <div class="swap-chips"><span class="swap-chip">${html(shortDate(prop.offer_date))} · ${html((prop.offer_slots||[]).map(s=>'Slot '+s).join(', '))}</span></div>
 <p class="swap-muted">Both sides will transfer atomically after confirmation. No partial transfer or committee approval.</p>
 ${agreementCheck('I confirm that I have mutually agreed with this faculty member on the complete exchange.')}
 <button class="swap-button" type="submit" data-label="Confirm exchange">Confirm exchange</button></form>`,
 ()=>perform(()=>rpc('swap_confirm_proposal',{p_proposal_id:prop.id}),
  'Mutual exchange confirmed. Both sets of duties are now listed on the Accepted Dashboard.'));
}
function smallConfirm(title,description,onConfirm){
 openModal(title,`<form><p>${html(description)}</p><button class="swap-button" type="submit" data-label="Confirm">Confirm</button></form>`,()=>perform(onConfirm,'Updated successfully.'));
}
async function refreshAll(){
 if(!state.db||state.refreshing)return;
 state.refreshing=true;
 try{
  const [board,accepted]=await Promise.all([rpc('swap_get_board'),rpc('swap_get_accepted')]);
  state.board=Array.isArray(board)?board:[];
  state.accepted=Array.isArray(accepted)?accepted:[];
  if(isVerified())state.mine=await rpc('swap_get_mine');else state.mine=null;
  renderOpen();renderAccepted();renderMine();setStatus('Live board');
 }catch(e){console.error(e);setStatus('Connection error','error');notify('Could not refresh live swap data: '+e.message,true);}
 finally{state.refreshing=false;}
}
async function verifyRosterAlignment(){
 try {
  const expected=await rpc('swap_get_roster_hash');
  if(!expected||!/^[a-f0-9]{64}$/.test(expected)) throw new Error('The roster seed is missing.');
  const response=await fetch('./duty-roster.pdf?swap-roster-check='+Date.now(),{cache:'no-store'});
  if(!response.ok) throw new Error('Published duty-roster.pdf is not accessible.');
  const digest=await crypto.subtle.digest('SHA-256',await response.arrayBuffer());
  const actual=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
  if(actual!==expected)throw new Error('The published duty-roster.pdf does not match the database seed.');
  state.rosterAligned=true;
 }catch(error){
  state.rosterAligned=false;
  const notice=$('#swapSetupNotice');notice.classList.remove('hidden');
  notice.innerHTML='<strong>Roster consistency warning:</strong> '+html(error.message)+
   ' Browsing remains available, but creating and accepting duties is disabled. The administrator must reconcile the official roster and database seed.';
 }
}
async function refreshIdentity(){
 if(!state.db)return;
 try{
  const {data,error}=await state.db.auth.getUser();
  if(error)throw error;
  state.user=data?.user||null;
  state.faculty=state.user?await rpc('swap_whoami'):null;
  renderAuth();await refreshAll();
 }catch(e){console.error(e);state.user=null;state.faculty=null;renderAuth();notify('Unable to verify faculty account: '+e.message,true);}
}
async function startLoginGoogle(){
 if(!state.db)return;
 const redirectTo=SWAP_CONFIG.redirectUrl||new URL('./swap.html',location.href).href;
 const {error}=await state.db.auth.signInWithOAuth({provider:'google',options:{redirectTo}});
 if(error)notify(error.message,true);
}
async function startEmailLogin(event){
 event.preventDefault();if(!state.db)return;
 const email=$('#swapEmail').value.trim().toLowerCase();
 if(!email.endsWith('@diu.edu.bd')&&!email.endsWith('@daffodilvarsity.edu.bd')){
   notify('Use your institutional faculty email address.',true);return;
 }
 const redirectTo=SWAP_CONFIG.redirectUrl||new URL('./swap.html',location.href).href;
 const {error}=await state.db.auth.signInWithOtp({email,options:{emailRedirectTo:redirectTo,shouldCreateUser:true}});
 if(error)notify(error.message,true);else notify('Check your university email for a sign-in link. Your address must also appear in the verified faculty registry.');
}
function wireActions(){
 $$('.swap-tab').forEach(tab=>tab.addEventListener('click',()=>showView(tab.dataset.view)));
 $('#swapShowCreate').addEventListener('click',()=>{
  if(!requireFaculty())return;showView('open');resetCreateForm();$('#swapCreatePanel').classList.remove('hidden');$('#swapOpenPanel').classList.add('hidden');$('#swapCreatePanel').scrollIntoView({behavior:'smooth',block:'start'});
 });
 $('#swapCloseCreate').addEventListener('click',()=>showView('open'));
 $('#swapOwnDate').addEventListener('change',renderOwnSlots);
 $$('input[name="swapMode"]').forEach(input=>input.addEventListener('change',()=>{
   $('#swapWholeDayWrap').classList.toggle('hidden',currentMode()!=='locked');
   if(currentMode()==='locked')$('#swapWholeDay').checked=true;
   renderOwnSlots();
 }));
 $('#swapWholeDay').addEventListener('change',renderOwnSlots);
 $('#swapAddAvailability').addEventListener('click',appendAvailability);
 $('#swapAvailabilityList').addEventListener('click',event=>{
  const b=event.target.closest('[data-remove-availability]');if(!b)return;
  state.selectedAvailability.splice(Number(b.dataset.removeAvailability),1);renderAvailability();
 });
 $('#swapCreateForm').addEventListener('submit',publishRequest);
 $('#swapRefresh').addEventListener('click',refreshAll);
 $('#swapAcceptedDate').addEventListener('change',renderAccepted);
 $('#swapAcceptedSlot').addEventListener('change',renderAccepted);
 $('#swapClearFilters').addEventListener('click',()=>{$('#swapAcceptedDate').value='';$('#swapAcceptedSlot').value='';renderAccepted();});
 $('#swapOpenList').addEventListener('click',event=>{
   const b=event.target.closest('[data-action]');if(!b)return;
   const req=state.board.find(r=>r.id===b.closest('[data-request-id]')?.dataset.requestId);
   if(!req)return;
   if(b.dataset.action==='contact')contactRequester(req);
   if(b.dataset.action==='offer')offerLocked(req);
   if(b.dataset.action==='accept'){
     const i=req.slots.find(s=>s.id===b.dataset.id);
     if(i)acceptFlexible({...i,requestDate:req.date});
   }
 });
 $('#swapMineList').addEventListener('click',event=>{
   const b=event.target.closest('[data-action]');if(!b||!validId(b.dataset.id))return;
   const id=b.dataset.id,action=b.dataset.action;
   if(action==='confirm'){
     const p=state.mine.proposals?.find(x=>x.id===id&&x.is_requester);if(p)confirmProposal(p);
   }else if(action==='decline'){
     smallConfirm('Withdraw / decline proposal','This pending exchange proposal will be closed without changing the duty roster.',()=>rpc('swap_decline_proposal',{p_proposal_id:id}));
   }else if(action==='cancel'){
     smallConfirm('Withdraw open request','This removes only unaccepted slots from the Available Requests board. Previously accepted duties remain unchanged.',()=>rpc('swap_cancel_request',{p_request_id:id}));
   }else if(action==='reverse'){
     smallConfirm('Request mutual reversal','Your colleague must also request the reversal. An approved reversal will not create conflicting assignments.',()=>rpc('swap_vote_reversal',{p_agreement_id:id}));
   }
 });
 $('#swapCloseModal').addEventListener('click',closeModal);
 $('#swapModal').addEventListener('click',e=>{if(e.target.id==='swapModal')closeModal();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
 $('#swapGoogle').addEventListener('click',startLoginGoogle);
 $('#swapOtpForm').addEventListener('submit',startEmailLogin);
 $('#swapSignOut').addEventListener('click',async()=>{
  try{const {error}=await state.db.auth.signOut();if(error)throw error;state.user=null;state.faculty=null;renderAuth();showView('open');await refreshAll();}
  catch(e){notify(e.message,true);}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshAll();});
 window.addEventListener('focus',()=>refreshAll());
}
async function boot(){
 wireActions();renderAuth();
 if(!configured()){
   setStatus('Setup required','error');
   const el=$('#swapSetupNotice');el.classList.remove('hidden');
   el.innerHTML='<strong>Duty Swap needs its online database connected.</strong> The site owner must create the free Supabase project, run the private schema and roster seed, then set its URL and publishable key in <code>swap-config.js</code>. No requests are stored until setup is complete. See <code>SETUP-DUTY-SWAP.md</code> in the download package.';
   $('#swapOpenList').innerHTML='<div class="swap-empty">Online request board not yet connected.</div>';
   $('#swapGoogle').disabled=true;$('#swapOtpForm button').disabled=true;$('#swapOtpForm input').disabled=true;
   return;
 }
 try{
   const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm');
   state.db=createClient(SWAP_CONFIG.supabaseUrl,SWAP_CONFIG.supabaseAnonKey,{
     auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}
   });
   state.db.auth.onAuthStateChange(()=>window.setTimeout(refreshIdentity,0));
   await verifyRosterAlignment();
   await refreshIdentity();
   window.setInterval(()=>{if(!document.hidden)refreshAll();},15000);
 }catch(e){console.error(e);setStatus('Connection error','error');notify('Could not initialize online duty-swap service: '+e.message,true);}
}
boot();
