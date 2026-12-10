import {basketLine,readBasket,mountBasket,BASKET_LIMIT} from './v2-basket.js';
import {mountAssistantBoard} from './v2-assistant-ui.js';
import {mountMarketingBoard} from './v2-marketing-ui.js';
import {mountFinanceDeliveryBoard} from './v2-finance-ui.js';
import {mountStockBoard} from './v2-stock-ui.js';
import {mountProductionBoard} from './v2-production-ui.js';
import {mountOrderBoard} from './v2-order-ui.js';
import {mountSalesBoard} from './v2-sales-ui.js';
import {mountOwnerEconomics} from './v2-owner-economics.js';
import {createScenarioTariffStore,mountTariffEditor} from './v2-tariff-editor.js';
import {recoveryDraft} from './v2-basket-input.js';
import {normalizeSitePlacements,retainSitePlacements,mountSitePlacementEditor} from './v2-site-geometry.js';
import {mountCanopyEditor} from './v2-canopy.js';
import {mountProfileFenceEditor} from './v2-profile-fence.js';
import {mountPicketSiteEditor} from './v2-pickets.js';
import {mountArtFenceEditor} from './v2-art-fences.js';
import {mountArtGateCatalog} from './v2-art-gates.js';
import {createArtGateQuoteProvider} from './v2-estimate-quote.js';
import {mountArtDimensionSheet} from './v2-art-dimensions.js';
import {mountFenceDimensionSheet} from './v2-fence-dimensions.js';
import {mountSwingFrameEditor,SWING_DEFAULTS} from './v2-swing-frame.js';
import {mountProductEditor,SLIDING_DEFAULTS} from './v2-product-editor.js';
// Experimental shell. Only mounted by app.js on an explicitly opted-in local
// preview with the existing real session. No data fetching or role mutation.
export function mountV2Home({role,userId,navigate,newSurvey,open3D,listQuoteTargets,saveQuote,saveBasket,listBasketClients,quoteSwing,saveSwing,quoteEstimate,quoteEstimateReference=false,openSavedQuote,salesContext,orderContext,productionContext,stockContext,financeContext,marketingContext,assistantContext}) {
  const owner=role==='owner';
  const tariffStore=owner?createScenarioTariffStore():null;
  let workspace=owner?'owner':'surveyor';
  let theme='light';
  try{theme=localStorage.getItem('kd-v2-home-theme')==='dark'?'dark':'light'}catch{}
  const root=document.documentElement;
  const main=document.querySelector('#mainView');
  const bottom=main.querySelector('.bottom-nav');
  const topBrand=main.querySelector('.topbar .eyebrow');
  const topTitle=main.querySelector('#screenTitle');
  const originalBrand=topBrand?.textContent||'';
  const oldNav=Array.from(bottom.children);
  oldNav.forEach(btn=>btn.classList.add('kd-v2-legacy-nav'));
  root.classList.add('kd-v2-local');
  // The actual fixed navigation height includes wrapping and the device safe area.
  // Reserve this space for sticky editor actions and keyboard-driven scrolling.
  function syncBottomNavHeight(){
    const height=Math.ceil(bottom.getBoundingClientRect().height);
    if(height>0)root.style.setProperty('--kd-v2-nav-height',height+'px');
  }
  const bottomNavObserver=typeof ResizeObserver==='function'?new ResizeObserver(syncBottomNavHeight):null;
  bottomNavObserver?.observe(bottom);
  window.addEventListener('resize',syncBottomNavHeight);
  syncBottomNavHeight();
  let currentScreen='v2Home';
  let catalogOpen=false,objectMode=false;
  let productOpen=false, productDraft=null, swingDraft=null, artDraft=null, artFrameDraft=null, artFenceDraft=null,picketDraft=null,profileFenceDraft=null,canopyDraft=null;
  // Per-user, per-tab, customer quote inputs only; never store names, prices or owner costs.
  const draftKey=userId?'kd-v2-sliding-draft-v1:'+String(userId):null;
  function loadProductDraft(){
    if(!draftKey)return null;
    try{
      const saved=JSON.parse(sessionStorage.getItem(draftKey)||'null');
      if(saved?.version!==1||!saved.fields||typeof saved.fields!=='object')return null;
      return Object.fromEntries(Object.entries(saved.fields).filter(([k,v])=>Object.hasOwn(SLIDING_DEFAULTS,k)&&['number','string','boolean'].includes(typeof v)));
    }catch{return null}
  }
  function saveProductDraft(value){
    productDraft=value;
    if(!draftKey)return;
    try{
      if(value===null)sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey,JSON.stringify({version:1,fields:value}));
    }catch{}
  }
  productDraft=loadProductDraft();
  const swingDraftKey=userId?'kd-v2-swing-draft-v1:'+String(userId):null;
  function saveSwingDraft(value){
    swingDraft=value;
    if(!swingDraftKey)return;
    try{
      if(value===null)sessionStorage.removeItem(swingDraftKey);
      else sessionStorage.setItem(swingDraftKey,JSON.stringify({version:1,fields:value}));
    }catch{}
  }
  if(swingDraftKey)try{
    const value=JSON.parse(sessionStorage.getItem(swingDraftKey)||'null');
    if(value?.version===1&&value.fields&&typeof value.fields==='object')
      swingDraft=Object.fromEntries(Object.entries(value.fields).filter(([k,v])=>Object.hasOwn(SWING_DEFAULTS,k)&&['number','string','boolean'].includes(typeof v)));
  }catch{}

  // Persist only input fields for a new item; an edit of a saved line remains
  // isolated until explicitly applied. Explicit logout clears all these inputs.
  const recoveryKinds=['sliding','frames','artGates','artFrames','artFences','pickets','profileFence','canopy'];
  const recoveryKey=kind=>userId?'kd-v2-editor-recovery-v1:'+String(userId)+':'+kind:null;
  let recoveryError=false;
  function readRecovery(kind,fallback=null){
    const key=recoveryKey(kind);if(!key)return fallback;
    try{
      const raw=localStorage.getItem(key);if(raw===null)return fallback;
      const saved=JSON.parse(raw);
      if(saved?.version!==1)throw Error('Версия черновика');
      const value=recoveryDraft(kind==='artFrames'?'artGates':kind,saved.fields);if(kind==='artFrames'&&!value.forgedFrame||kind==='artGates'&&value.forgedFrame)throw Error('Категория черновика');return value;
    }catch{recoveryError=true;return fallback}
  }
  function persistRecovery(kind,value){
    const key=recoveryKey(kind);
    try{
      if(!key||!recoveryKinds.includes(kind))throw Error('Нет локального хранилища');
      if(value===null)localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify({version:1,fields:recoveryDraft(kind==='artFrames'?'artGates':kind,value)}));
      recoveryError=false;
    }catch{recoveryError=true}
    const note=body.querySelector('[data-editor-recovery-status]');
    if(note){note.hidden=!recoveryError;note.textContent=recoveryError?'Не удалось сохранить введённые параметры на устройстве. Не закрывайте приложение.':'';}
  }
  productDraft=readRecovery('sliding',productDraft);
  swingDraft=readRecovery('frames',swingDraft);
  artDraft=readRecovery('artGates');artFrameDraft=readRecovery('artFrames');artFenceDraft=readRecovery('artFences');
  picketDraft=readRecovery('pickets');profileFenceDraft=readRecovery('profileFence');canopyDraft=readRecovery('canopy');

  // A single durable envelope keeps identity, lines and unapplied edits together.
  // Transitional input-only storage in isolated v2; final orders stay in IndexedDB.
  const basketKey=userId?'kd-v2-basket-v1:'+String(userId):null;
  const durableKey=userId?'kd-v2-basket-recovery-v2:'+String(userId):null;
  const basketMetaKey=basketKey?basketKey+':meta':null;
  let basket=[],basketOpen=false,editId=null,editDraft=null,pendingEdit=null,basketStorageError=false,basketId=crypto.randomUUID(),basketClientId='',basketBaseUpdatedAt=null,basketSaving=false,editorSaving=false;
  let sitePlacements=[];
  let lastRaw=null;
  const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
  function persistBasket(){
    try{
      if(!durableKey)throw Error('Нет хранилища');
      if(localStorage.getItem(durableKey)!==lastRaw)throw Error('Черновик изменён в другой вкладке');
      const raw=basket.length?JSON.stringify({version:2,id:basketId,clientId:basketClientId,baseUpdatedAt:basketBaseUpdatedAt,items:basket,edit:pendingEdit,sitePlacements}):null;
      if(raw===null)localStorage.removeItem(durableKey);
      else localStorage.setItem(durableKey,raw);
      lastRaw=raw;
      // Remove legacy session keys only after successful durable write.
      if(basketKey){sessionStorage.removeItem(basketKey);sessionStorage.removeItem(basketMetaKey)}
      basketStorageError=false;return true;
    }catch{basketStorageError=true;return false}
  }
  if(durableKey)try{
    lastRaw=localStorage.getItem(durableKey);
    const saved=lastRaw===null?null:JSON.parse(lastRaw);
    const legacy=lastRaw===null&&basketKey?JSON.parse(sessionStorage.getItem(basketKey)||'[]'):null;
    const meta=legacy?.length?JSON.parse(sessionStorage.getItem(basketMetaKey)||'null'):null;
    const rawItems=saved?.items??legacy??[];
    const rows=readBasket(rawItems);
    if((lastRaw!==null&&saved?.version!==2)||!Array.isArray(rawItems)||rows.length!==rawItems.length)throw Error('Повреждённый черновик');
    if(rows.length){
      const id=saved?.id??meta?.id;
      if(!validId(id))throw Error('Неизвестный ID черновика');
      const recoveredPlacements=normalizeSitePlacements(rows,saved?.sitePlacements===undefined?[]:saved.sitePlacements);
      basket=rows;basketId=id;sitePlacements=recoveredPlacements;
      const client=saved?.clientId??meta?.clientId;
      basketClientId=typeof client==='string'?client:'';
      const base=saved?.baseUpdatedAt??null;
      if(base!==null&&(typeof base!=='string'||!Number.isFinite(Date.parse(base))||new Date(base).toISOString()!==base))throw Error('Повреждена версия черновика');
      basketBaseUpdatedAt=base;
      if(saved?.edit){
        const row=rows.find(r=>r.id===saved.edit.id);
        if(!row)throw Error('Не найдена редактируемая позиция');
        pendingEdit={id:row.id,fields:saved.edit.fields===null?null:recoveryDraft(row.kind,saved.edit.fields)};
      }
      if(lastRaw===null)persistBasket();
    }
  }catch{basketStorageError=true}
  function clearEdit(){
    if(editId&&pendingEdit?.id===editId){pendingEdit=null;editId=null;editDraft=null;persistBasket();return}
    editId=null;editDraft=null;
  }
  function rememberEdit(){
    if(!editId)return;
    try{pendingEdit={id:editId,fields:editDraft===null?null:recoveryDraft(activeKind(),editDraft)};persistBasket()}
    catch{basketStorageError=true}
    const note=body.querySelector('[data-basket-storage-status]');
    if(note)note.hidden=!basketStorageError;
  }
  function backToCatalogue(){productOpen=false;catalogOpen=!editId;basketOpen=Boolean(editId);clearEdit();render()}
  const editorKind=()=>productOpen===true?'sliding':productOpen;
  const activeKind=()=>editorKind()==='artFrames'?'artGates':editorKind();
  function currentDraft(){return editId?editDraft:({sliding:productDraft,frames:swingDraft,artGates:artDraft,artFrames:artFrameDraft,artFences:artFenceDraft,pickets:picketDraft,profileFence:profileFenceDraft,canopy:canopyDraft})[editorKind()]}
  function draftFor(value){return editId?editDraft:value}
  function changeDraft(save,value){if(editId){editDraft=value;rememberEdit()}else{save(value);persistRecovery(editorKind(),value)}}
  function resetDraft(save){changeDraft(save,null);render()}
  function clearNewInput(kind){
    switch(kind){
      case 'sliding':saveProductDraft(null);break;
      case 'frames':saveSwingDraft(null);break;
      case 'artGates':artDraft=null;break;
      case 'artFrames':artFrameDraft=null;break;
      case 'artFences':artFenceDraft=null;break;
      case 'pickets':picketDraft=null;break;
      case 'profileFence':profileFenceDraft=null;break;
      case 'canopy':canopyDraft=null;break;
    }
    persistRecovery(kind,null);
    return !recoveryError;
  }
  function clearProduct(){
    if(!productOpen||basketSaving||editorSaving)return;
    if(!window.confirm(editId?'Сбросить параметры редактируемой позиции? Сохранённая позиция не изменится до применения.':'Очистить расчёт изделия и вернуть начальные параметры? Изделия в смете останутся.'))return;
    if(editId){editDraft=null;rememberEdit()}
    else clearNewInput(editorKind());
    render();
    body.querySelector('[data-editor-clear]')?.focus({preventScroll:true});
  }
  function clearBasket(){
    if(basketSaving||editorSaving||!basket.length)return;
    if(!window.confirm('Очистить всю текущую смету и временные параметры изделий? Ранее сохранённые замеры не удаляются.'))return;
    basket=[];sitePlacements=[];basketId=crypto.randomUUID();basketClientId='';basketBaseUpdatedAt=null;pendingEdit=null;clearEdit();
    let ok=true;
    for(const kind of recoveryKinds)if(!clearNewInput(kind))ok=false;
    recoveryError=!ok;persistBasket();
    render();
    if(recoveryError||basketStorageError){
      const status=body.querySelector('[data-basket-total]');
      if(status)status.textContent='Смета очищена на экране, но не удалось полностью очистить хранилище. Проверьте черновик после обновления.';
    }
  }
  function openBasket(){productOpen=false;catalogOpen=false;basketOpen=true;clearEdit();render()}
  function editBasketItem(id,target=null){
    if(basketSaving||editorSaving)return false;
    const row=basket.find(r=>r.id===id);if(!row)return false;
    if(target?.sideId&&row.kind==='pickets'&&!Object.hasOwn(row.draft.sides,target.sideId))return false;
    if(pendingEdit&&pendingEdit.id!==id&&!window.confirm('Отменить неприменённые изменения другой позиции?'))return false;
    editId=id;editDraft=pendingEdit?.id===id?structuredClone(pendingEdit.fields):structuredClone(row.draft);
    if(target?.sideId&&row.kind==='pickets'&&editDraft?.sides?.[target.sideId])editDraft.active=target.sideId;
    pendingEdit=null;basketOpen=false;catalogOpen=false;productOpen=row.kind==='sliding'?true:row.kind==='artGates'&&row.draft.forgedFrame?'artFrames':row.kind;rememberEdit();render();
    if(target?.selector){
      const field=body.querySelector(target.selector);
      if(field){
        for(let p=field.parentElement;p&&p!==body;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
        requestAnimationFrame(()=>{if(field.isConnected&&!field.closest('[hidden]')){field.scrollIntoView({block:'center'});field.focus({preventScroll:true})}});
      }
    }
    return true;
  }
  function addBasket(){
    const status=body.querySelector('[data-basket-add-status]');
    try{
      if(basketSaving)throw Error('Сначала завершите сохранение черновика');
      const kind=activeKind(),{draft}=basketLine(kind,currentDraft());
      let next;
      if(editId){if(!basket.some(row=>row.id===editId))throw Error('Позиция не найдена');next=basket.map(row=>row.id===editId?{id:row.id,kind,draft}:row)}
      else{if(basket.length>=BASKET_LIMIT)throw Error('Максимум '+BASKET_LIMIT+' изделий');next=[...basket,{id:crypto.randomUUID(),kind,draft}]}
      const placements=sitePlacements.length?retainSitePlacements(next,sitePlacements):[];
      basket=next;sitePlacements=placements;
      if(editId)pendingEdit=null;editId=null;editDraft=null;persistBasket();openBasket();
    }catch(error){status.textContent=error.message||'Проверьте параметры изделия'}
  }
  const host=document.createElement('section');
  host.id='v2HomeScreen';host.className='screen kd-v2-home';host.setAttribute('aria-label','Новая главная');
  const style=document.createElement('style');
  style.textContent=`
.kd-v2-home{--vbg:#111827;--vcard:#1f2937;--vtext:#f8fafc;--vmuted:#a5b4c7;--vline:#374151;--vacc:#93c5fd;--vprimary:#2563eb;background:var(--vbg);color:var(--vtext);padding:14px;border-radius:16px;max-width:1050px;margin:0 auto}
.kd-v2-home[data-theme=light]{--vbg:#f1f5f9;--vcard:#fff;--vtext:#172033;--vmuted:#526176;--vline:#d3dce8;--vacc:#1d4ed8;--vprimary:#1d4ed8}
.kd-v2-sales-dialog{width:min(100% - 20px,560px);max-height:90dvh;overflow:auto;color:var(--kd-text);background:var(--kd-card);border:1px solid var(--kd-line);border-radius:14px;padding:12px}.kd-v2-sales-dialog::backdrop{background:#0008}.kd-v2-sales{display:grid;gap:10px}.kd-v2-sales [data-sales-form]{display:grid;gap:10px}.kd-v2-sales .field{min-width:0}.kd-v2-sales :is(input,select,textarea){width:100%;max-width:100%;color:var(--kd-text);background:var(--kd-bg);border:1px solid var(--kd-line);border-radius:8px;padding:10px}.kd-v2-sales .field[hidden]{display:none}.kd-v2-sales p,.kd-v2-sales b{overflow-wrap:anywhere}.kd-v2-sales .sheet-head{position:static;display:flex;justify-content:space-between;align-items:center;gap:8px}.kd-v2-home *{box-sizing:border-box}#v2HomeScreen button{min-height:46px!important}.kd-v2-home button{font:inherit;color:inherit;cursor:pointer;min-height:44px}.kd-v2-home button:focus-visible{outline:3px solid var(--vacc);outline-offset:2px}.kd-v2-head{display:flex;align-items:center;gap:8px;margin-bottom:14px}.kd-v2-head h2{font-size:17px;margin:0;flex:1}.kd-v2-home small{color:var(--vmuted);font-size:12px;display:block}.kd-v2-iconbtn{border:1px solid var(--vline);background:var(--vcard);border-radius:10px;width:44px;flex:none}.kd-v2-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.kd-v2-grid.two{grid-template-columns:repeat(2,minmax(0,1fr))}.kd-v2-card,.kd-v2-tile{border:1px solid var(--vline);background:var(--vcard);border-radius:12px;padding:12px;min-width:0}.kd-v2-card strong{display:block;font-size:24px}.kd-v2-panel{margin:12px 0}.kd-v2-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;text-align:center;font-size:13px!important;min-height:86px!important;overflow-wrap:anywhere}.kd-v2-home svg{width:25px;height:25px;stroke:var(--vacc);stroke-width:1.8;fill:none;stroke-linecap:round;stroke-linejoin:round}.kd-v2-home h3{font-size:16px;margin:16px 0 10px}.kd-v2-action{display:flex;align-items:center;gap:12px;text-align:left;width:100%;margin-bottom:10px;border-radius:12px;padding:14px;border:1px solid var(--vline);background:var(--vcard)}.kd-v2-action.primary{background:var(--vprimary);color:white}.kd-v2-action.primary small{color:#dbeafe}.kd-v2-question{display:block;width:100%;background:transparent;border:0;border-top:1px solid var(--vline);text-align:left;padding:10px 0}.kd-v2-detail{margin:12px 0;line-height:1.4}.kd-v2-note{color:var(--vmuted);font-size:12px;margin:0 0 12px}.kd-v2-home [hidden]{display:none!important}
html.kd-v2-local{--bg:var(--kd-bg);--surface:var(--kd-card);--surface-2:var(--kd-soft);--text:var(--kd-text);--muted:var(--kd-muted);--line:var(--kd-line);--gold:var(--kd-accent);--gold-2:var(--kd-accent);--dark:var(--kd-card);--kd-bg:#111827;--kd-card:#1f2937;--kd-soft:#283548;--kd-text:#f8fafc;--kd-muted:#a5b4c7;--kd-line:#374151;--kd-accent:#93c5fd;--kd-primary:#2563eb;color-scheme:dark}
html.kd-v2-local[data-kd-theme=light]{--kd-bg:#f1f5f9;--kd-card:#fff;--kd-soft:#e2e8f0;--kd-text:#172033;--kd-muted:#526176;--kd-line:#d3dce8;--kd-accent:#1d4ed8;--kd-primary:#1d4ed8;color-scheme:light}
.kd-v2-local body,.kd-v2-local #mainView{background:var(--kd-bg)!important;color:var(--kd-text)!important}
.kd-v2-local #mainView .topbar,.kd-v2-local #mainView .bottom-nav{background:var(--kd-card)!important;border-color:var(--kd-line)!important;color:var(--kd-text)!important}
.kd-v2-local #mainView .topbar-title,.kd-v2-local #mainView .eyebrow{font-family:system-ui,sans-serif!important;color:var(--kd-text)!important}
.kd-v2-local #mainView .network-badge,.kd-v2-local #mainView .avatar-btn{background:var(--kd-soft)!important;border-color:var(--kd-line)!important;color:var(--kd-accent)!important}
.kd-v2-local #mainView .kd-v2-legacy-nav{display:none!important}
.kd-v2-local #mainView .bottom-nav{display:flex;gap:3px}
.kd-v2-local #mainView .kd-v2-nav{flex:1;min-width:0;min-height:48px;color:var(--kd-muted)!important;background:transparent!important}
.kd-v2-local #mainView .kd-v2-nav.active{color:var(--kd-accent)!important;background:var(--kd-soft)!important}
.kd-v2-local #mainView .kd-v2-nav svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen,#settingsScreen,#teamScreen) :is(.survey-card,.client-card,.settings-card,.employee-card,.v3-hero,.searchbox,.segmented,.empty-state,.survey-card-total,.survey-card-variants){background:var(--kd-card)!important;border-color:var(--kd-line)!important;color:var(--kd-text)!important;box-shadow:none}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen,#settingsScreen,#teamScreen) :is(h2,h3,.card-name,.client-name,.order-number,.empty-state h3,.searchbox input){color:var(--kd-text)!important;font-family:system-ui,sans-serif!important}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen,#settingsScreen,#teamScreen) :is(.muted,.card-address,.client-meta,.sync-row,.v3-hero p,.survey-card-total span,.survey-card-variants span){color:var(--kd-muted)!important;border-color:var(--kd-line)!important}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen) :is(.type-badge,.v3-open-survey,.client-phone,.segmented-btn.active){background:var(--kd-soft)!important;color:var(--kd-accent)!important;border-color:var(--kd-line)!important}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen) :is(#newSurveyBtn,#newClientBtn){background:var(--kd-primary)!important;color:var(--kd-on-primary)!important;border-color:var(--kd-primary)!important}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen) .searchbox input{background:transparent!important}
.kd-v2-local #mainView :is(#surveysScreen,#clientsScreen) .searchbox input::placeholder{color:var(--kd-muted)!important}
.kd-v2-local #mainView .nav-btn:focus-visible,.kd-v2-local #mainView .btn:focus-visible{outline:3px solid var(--kd-accent);outline-offset:2px}

/* Apply the shell palette to ordinary forms and survey cards, not the customer
   presentation or the drawing canvas; those retain their existing rendering. */
.kd-v2-local :is(#surveyDialog,#clientDialog,#employeeDialog,#surveyDataDialog,#calculationPickerDialog,#surveyDetailsDialog) .sheet{background:var(--kd-bg)!important;color:var(--kd-text)!important}
.kd-v2-local #surveyDetailsDialog{background:var(--kd-bg)!important;color:var(--kd-text)!important}
.kd-v2-local :is(#surveyDialog,#clientDialog,#employeeDialog,#surveyDataDialog,#calculationPickerDialog,#surveyDetailsDialog) .sheet-head{background:var(--kd-bg)!important;border-color:var(--kd-line)!important}
.kd-v2-local :is(#surveyDialog,#clientDialog,#employeeDialog,#surveyDataDialog,#calculationPickerDialog,#surveyDetailsDialog) :is(h2,h3,.field>span,.eyebrow){font-family:system-ui,sans-serif!important;color:var(--kd-text)!important}
.kd-v2-local :is(#surveyDialog,#clientDialog,#employeeDialog,#surveyDataDialog,#calculationPickerDialog,#surveyDetailsDialog) :is(.field input,.field textarea,.field select,.icon-btn,.btn-secondary){background:var(--kd-card)!important;color:var(--kd-text)!important;border:1px solid var(--kd-line)!important}
.kd-v2-local :is(#surveyDialog,#clientDialog,#employeeDialog,#surveyDataDialog,#calculationPickerDialog,#surveyDetailsDialog) .btn-primary{background:var(--kd-primary)!important;color:var(--kd-on-primary)!important;border-color:var(--kd-primary)!important;box-shadow:none!important}
.kd-v2-local #surveyDetailsDialog :is(.v3-survey-head,.v3-product-tile,.calculation-section,.calculation-card,.v3-extra,.v3-preview-bar,.calculation-empty,.v3-note){background:var(--kd-card)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important;box-shadow:none!important}
.kd-v2-local #surveyDetailsDialog :is(.v3-category-icon,.v3-edit-link,.calculation-edit-btn,.v3-add-more,.calculation-card-tags>span){background:var(--kd-soft)!important;color:var(--kd-accent)!important;border-color:var(--kd-line)!important}
.kd-v2-local #surveyDetailsDialog :is(.v3-address b,.v3-product-label b,.calculation-card-copy>b,.calculation-section .section-head h3,.v3-preview-bar b){color:var(--kd-text)!important;font-family:system-ui,sans-serif!important}
.kd-v2-local #surveyDetailsDialog :is(.v3-address span,.v3-survey-meta,.v3-product-hint,.v3-product-label small,.calculation-card-lines>span,.calculation-card-copy>small,.calculation-card-price small,.v3-preview-bar small,.estimate-help,.v3-saved-count){color:var(--kd-muted)!important}
.kd-v2-local #surveyDetailsDialog :is(.v3-product-arrow,.calculation-card-price>b,.v3-extra summary span){color:var(--kd-accent)!important}
.kd-v2-local #surveyDetailsDialog .calculation-show-btn{background:var(--kd-primary)!important;color:var(--kd-on-primary)!important;border-color:var(--kd-primary)!important}
.kd-v2-local #surveyDetailsDialog .v3-product-tile{grid-template-columns:58px minmax(0,1fr) 20px!important;min-height:86px!important;gap:10px!important;padding:10px!important;border-radius:14px!important}
.kd-v2-local #surveyDetailsDialog .v3-category-icon{width:58px!important;height:58px!important;border-radius:12px!important}
.kd-v2-local #surveyDetailsDialog .v3-category-icon svg{max-width:48px;max-height:48px}
.kd-v2-local #surveyDetailsDialog .v3-product-label b{font-size:16px!important;font-weight:700!important;overflow-wrap:anywhere}
.kd-v2-local #surveyDetailsDialog .v3-product-label small{font-size:12px!important}
.kd-v2-local #surveyDetailsDialog .v3-product-section h3{font-size:19px!important;font-weight:700!important}
.kd-v2-local #surveyDetailsDialog .v3-complete-action .btn{min-height:48px!important;font-size:15px!important}

/* Management and plan controls share the shell palette. Preserve geometry,
   preview drawings, status/warning colours and customer-facing presentation. */
.kd-v2-local :is(#ownerScreen,#ownerQuickScreen,#surveyDetailsDialog) :is(.owner-dashboard-hero,.owner-dashboard-section,.owner-kpi,.owner-order-link,.owner-report,.owner-panel-title,.owner-material-card,.owner-material-card details,.owner-expenses,.owner-finance-grid>div,.owner-material-stats>div,.owner-profile-summary,.ownerq-heading,.ownerq-panel,.ownerq-price,.ownerq-finance-grid>div,.ownerq-modes,.ownerq-check){background:var(--kd-card)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important;box-shadow:none!important}
.kd-v2-local :is(#ownerScreen,#ownerQuickScreen,#surveyDetailsDialog) :is(.owner-kpi b,.owner-order-figures b,.owner-order-main b,.ownerq-row strong,.ownerq-finance-grid strong,.ownerq-price strong,.ownerq-back,.ownerq-rate-editor summary,.ownerq-pill b){color:var(--kd-accent)!important}
.kd-v2-local :is(#ownerScreen,#ownerQuickScreen,#surveyDetailsDialog) :is(.owner-dashboard-hero p,.owner-kpi small,.owner-kpi span,.owner-finance-note,.owner-finance-grid small,.owner-material-stats small,.owner-expense-field label,.owner-profile-row label,.ownerq-heading p,.ownerq-price small,.ownerq-price span,.ownerq-field,.ownerq-note,.ownerq-finance-grid small,.ownerq-tag){color:var(--kd-muted)!important}
.kd-v2-local :is(#ownerQuickScreen,#surveyDetailsDialog) :is(.ownerq-field input,.ownerq-field select,.owner-expense-field input,.owner-profile-row input){background:var(--kd-bg)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important}
.kd-v2-local :is(#ownerQuickScreen,#surveyDetailsDialog) :is(.owner-detail-tabs,.ownerq-modes){background:var(--kd-soft)!important}
.kd-v2-local :is(#ownerQuickScreen,#surveyDetailsDialog) :is(.owner-detail-tabs button,.ownerq-modes button){color:var(--kd-muted)!important}
.kd-v2-local :is(#ownerQuickScreen,#surveyDetailsDialog) :is(.owner-detail-tabs button.active,.ownerq-modes button.active){background:var(--kd-primary)!important;color:var(--kd-on-primary)!important}
.kd-v2-local #surveyDetailsDialog .owner-table-scroll th{background:var(--kd-soft)!important;color:var(--kd-text)!important}
.kd-v2-local #surveyDetailsDialog .owner-table-scroll :is(th,td){border-color:var(--kd-line)!important}
.kd-v2-local #planDialog,.kd-v2-local #planDialog .plan-sheet{background:var(--kd-bg)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important}
.kd-v2-local #planDialog .sheet-head{background:var(--kd-bg)!important;border-color:var(--kd-line)!important}
.kd-v2-local #planDialog :is(.sheet-head h2,.plan-elements-head h3,.plan-inline-head b,.plan-quick-head b,.plan-fast-add-caption b,.plan-bottom-sheet h3){color:var(--kd-text)!important;font-family:system-ui,sans-serif!important}
.kd-v2-local #planDialog :is(.plan-mode-switch,.plan-line-tab,.plan-item-row,.plan-inline-editor,.plan-quick-post,.plan-quick-distance,.plan-bottom-sheet,.plan-fast-add-toggle,.plan-fast-add-items,.plan-fast-add-items button,.plan-line-settings){background:var(--kd-card)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important}
.kd-v2-local #planDialog :is(.plan-line-tab.active,.plan-mode-switch button.active,.plan-item-row.selected){background:var(--kd-soft)!important;color:var(--kd-accent)!important;border-color:var(--kd-accent)!important}
.kd-v2-local #planDialog :is(.plan-summary span,.plan-item-main span,.plan-elements-head p,.plan-inline-head small,.plan-quick-head small,.plan-quick-distance small,.plan-line-settings>summary,.plan-bottom-sheet .field>span){color:var(--kd-muted)!important}
.kd-v2-local #planDialog :is(.plan-summary b,.plan-fast-add-plus,.plan-fast-add-chevron){color:var(--kd-accent)!important}
.kd-v2-local #planDialog :is(.plan-inline-measure input,.plan-inline-material select,.plan-quick-distance input,.plan-line-settings-body input,.plan-bottom-sheet input,.plan-bottom-sheet select){background:var(--kd-bg)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important}
.kd-v2-local #planDialog .plan-footer{background:var(--kd-bg)!important}
.kd-v2-local #planDialog #savePlanBtn{background:var(--kd-primary)!important;border-color:var(--kd-primary)!important;color:var(--kd-on-primary)!important;box-shadow:none!important}

/* Shared shell controls; leave WebGL canvas, drawing sheets and warning
   semantics unchanged. The full calculator redesign belongs to stages 2–3. */
.kd-v2-local #mainView .kd-v2-theme-global{width:44px;height:44px;flex:0 0 44px;border:1px solid var(--kd-line);border-radius:12px;background:var(--kd-card);color:var(--kd-accent);font-size:21px}
.kd-v2-local #mainView .kd-v2-theme-global[hidden]{display:none!important}
.kd-v2-local #mainView .topbar{gap:6px}
.kd-v2-local #mainView .topbar>div:first-child{min-width:0;overflow-wrap:anywhere}
.kd-v2-local #mainView .topbar-actions{gap:5px;flex-shrink:0}
.kd-v2-local #mainView .topbar-title{font-size:clamp(16px,4.5vw,22px)}
.kd-v2-local :is(button,input,select,textarea,summary):focus-visible{outline:3px solid var(--kd-accent)!important;outline-offset:2px}
.kd-v2-local #threeDScreen{color:var(--kd-text)!important}
.kd-v2-local #threeDScreen :is(.kd3d-top,.kd3d-form,.kd3d-editor,.kd3d-editor-head,.kd3d-product-panel,.kd3d-compact,.kd3d-side-entry.selected,.kd3d-side-products .kd3d-product-card,.kd3d-side-products .kd3d-product-wicket,.kd3d-side-products .kd3d-built-in,.kd3d-stats>div,.kd3d-back){background:var(--kd-card)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important;box-shadow:none!important}
.kd-v2-local #threeDScreen :is(.kd3d-top small,.kd3d-fields label,.kd3d-select-label,.kd3d-product-head small,.kd3d-product-type,.kd3d-product-fields label,.kd3d-compact-field,.kd3d-compact-segment,.kd3d-compact-head small,.kd3d-compact-number small,.kd3d-side-quick label,.kd3d-gate-fields>label,.kd3d-builtin-fields>label,.kd3d-gate-toggle small,.kd3d-direction-note){color:var(--kd-muted)!important}
.kd-v2-local #threeDScreen :is(.kd3d-editor-head h3,.kd3d-product-head strong,.kd3d-compact-head strong,.kd3d-compact-current,.kd3d-sides-head strong,.kd3d-side-line [data-side],.kd3d-gate-toggle strong,.kd3d-stats b){color:var(--kd-text)!important}
.kd-v2-local #threeDScreen :is(.kd3d-mode,.kd3d-scope,.kd3d-compact-kind-tabs,.kd3d-compact-segment>div,.kd3d-compact-side-tabs button,.kd3d-compact-number,.kd3d-product-note,.kd3d-compact-help,.kd3d-compact-empty,.kd3d-gate-note){background:var(--kd-soft)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important}
.kd-v2-local #threeDScreen :is(.kd3d-mode button,.kd3d-scope button,.kd3d-compact-kind-tabs button,.kd3d-compact-segment button){color:var(--kd-muted)!important}
.kd-v2-local #threeDScreen :is(.kd3d-mode button.active,.kd3d-scope button[aria-pressed=true],.kd3d-compact-side-tabs button[aria-pressed=true],.kd3d-compact-kind-tabs button[aria-pressed=true],.kd3d-compact-segment button[aria-pressed=true]){background:var(--kd-primary)!important;border-color:var(--kd-primary)!important;color:var(--kd-on-primary)!important}
.kd-v2-local #threeDScreen :is(.kd3d-fields input,.kd3d-select-label select,.kd3d-product-type select,.kd3d-product-fields input,.kd3d-product-fields select,.kd3d-side-quick input,.kd3d-side-quick select,.kd3d-compact-field select,.kd3d-gate-fields input:not([type=checkbox]),.kd3d-gate-fields select,.kd3d-builtin-fields input:not([type=checkbox])){background:var(--kd-bg)!important;color:var(--kd-text)!important;border-color:var(--kd-line)!important}
.kd-v2-local #threeDScreen .kd3d-compact-field input{color:var(--kd-text)!important}
@media(prefers-reduced-motion:reduce){.kd-v2-local #mainView .screen,.kd-v2-local #mainView .btn,.kd-v2-local .kd-v2-home *{animation:none!important;transition:none!important}}

.kd-product-editor{display:grid;gap:10px;padding-bottom:4px}
.kd-product-editor h3{margin:4px 0 8px}
.kd-product-editor .kd-product-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:10px}
.kd-product-editor label{display:grid;gap:5px;min-width:0;font-size:12px;color:var(--vmuted)}
.kd-product-editor input:not([type=checkbox]),.kd-product-editor select{width:100%;min-width:0;height:46px;background:var(--vbg);color:var(--vtext);border:1px solid var(--vline);border-radius:10px;padding:8px;font-size:15px}
.kd-product-editor .kd-product-checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.kd-product-editor .kd-product-check{display:flex;align-items:center;gap:8px;min-height:44px;color:var(--vtext);overflow-wrap:anywhere}
.kd-product-editor input[type=checkbox]{accent-color:var(--vprimary);width:19px;height:19px;flex:none}
.kd-product-sketch{background:#fff;border-radius:10px;padding:6px}
.kd-product-sketch svg{width:100%;height:auto;display:block;stroke:initial}
.kd-product-editor details>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:650}
.kd-product-editor details>summary:before{content:'▸';margin-right:8px;color:var(--vacc)}
.kd-product-editor details[open]>summary:before{content:'▾'}
.kd-product-editor .kd-product-row{display:flex;justify-content:space-between;gap:6px;padding:8px 0;border-top:1px solid var(--vline);font-size:13px}
.kd-v2-sales .kd-product-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,auto);align-items:start;gap:12px;padding:7px 0;border-top:1px solid var(--kd-line);font-size:13px}.kd-v2-sales .kd-product-row>b{text-align:right;max-width:100%;overflow-wrap:anywhere}.kd-v2-sales [data-sales-field-error]:not([hidden]){display:block;color:var(--kd-danger,#b63737);font-size:13px;line-height:1.35}.kd-v2-sales [aria-invalid="true"]{outline:2px solid var(--kd-danger,#b63737);outline-offset:1px}
.kd-product-total{position:sticky;bottom:0;z-index:1;box-shadow:0 -4px 16px #0002}
.kd-product-total strong{color:var(--vacc)}
.kd-product-editor [data-product-errors]:not(:empty){color:var(--vtext);border:1px solid #d97706;border-radius:10px;padding:12px}

.kd-v2-local #v2HomeScreen{padding:8px 2px}
.kd-v2-local #v2HomeScreen .kd-v2-head{margin-bottom:8px}
.kd-v2-local #mainView .topbar{padding-block:8px}
.kd-v2-local #v2HomeScreen .kd-v2-grid+.kd-v2-action{margin-top:10px}
.kd-v2-local #v2HomeScreen .kd-v2-soon{font-size:11px;color:var(--vmuted);font-weight:normal}
.kd-v2-local #v2HomeScreen .kd-v2-back{padding:8px 12px;margin-bottom:10px}
.kd-v2-local #v2HomeScreen .kd-v2-note{margin-bottom:8px;line-height:1.35}
.kd-v2-local #v2HomeScreen .kd-v2-panel{margin:8px 0;padding:10px}
.kd-v2-local #v2HomeScreen .kd-v2-tile{min-height:76px!important;padding:8px 4px}
.kd-v2-local #v2HomeScreen .kd-v2-action svg{flex:0 0 25px}
.kd-v2-local #v2HomeScreen .kd-v2-action.primary svg{stroke:#fff}
.kd-v2-local #v2HomeScreen .kd-v2-action{overflow-wrap:anywhere}
@media(min-width:700px){.kd-v2-local #v2HomeScreen{padding:16px}.kd-v2-local #v2HomeScreen .kd-v2-tile{min-height:100px!important}}
@media(min-width:700px){.kd-v2-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.kd-v2-grid.two{grid-template-columns:repeat(4,minmax(0,1fr))}.kd-v2-tile{min-height:105px!important}}

/* Mobile-first workbench. Controls remain 44px or larger; no hidden warnings. */
html.kd-v2-local{--kd-bg:#161c25;--kd-card:#222c39;--kd-soft:#2f3c50;--kd-text:#f1f5fb;--kd-muted:#b5c3d4;--kd-line:#3d4a5b;--kd-accent:#a7c6ff;--kd-primary:#8fb8ff;--kd-on-primary:#14213a;--kd-danger:#ffafb1;--kd-success:#9de3c1}
html.kd-v2-local[data-kd-theme=light]{--kd-bg:#f3f5f8;--kd-card:#fff;--kd-soft:#eaf0f7;--kd-text:#182536;--kd-muted:#53657a;--kd-line:#dce3eb;--kd-accent:#234d96;--kd-primary:#2454ae;--kd-on-primary:#fff;--kd-danger:#a3222d;--kd-success:#176647}
#v2HomeScreen.kd-v2-home{--vbg:var(--kd-bg);--vcard:var(--kd-card);--vtext:var(--kd-text);--vmuted:var(--kd-muted);--vline:var(--kd-line);--vacc:var(--kd-accent);--vprimary:var(--kd-primary);padding:10px 12px 12px;border-radius:0;font-family:system-ui,sans-serif;font-size:14px;line-height:1.4}
#v2HomeScreen .kd-v2-head{margin:0 0 10px;gap:6px}
#v2HomeScreen .kd-v2-head h2{font-size:14px;font-weight:650;letter-spacing:.03em;color:var(--vmuted)}
#v2HomeScreen .kd-v2-iconbtn{border-radius:8px;background:transparent}
#v2HomeScreen .kd-v2-card,#v2HomeScreen .kd-v2-tile{border-radius:10px;padding:10px 12px;box-shadow:none}
#v2HomeScreen .kd-v2-action{border-radius:8px;padding:10px 12px;margin-bottom:6px;font-size:14px;font-weight:600;justify-content:flex-start}
#v2HomeScreen .kd-v2-action.primary{justify-content:center;letter-spacing:.005em}
#v2HomeScreen .kd-product-editor{gap:8px}
#v2HomeScreen .kd-product-editor h3{font-size:19px;line-height:1.22;margin:4px 0}
#v2HomeScreen .kd-product-editor .kd-v2-card h3{font-size:14px;margin:0 0 8px}
#v2HomeScreen .kd-product-editor label{font-size:12px;line-height:1.25}
#v2HomeScreen .kd-product-editor .kd-product-grid{gap:8px;margin-top:6px}
#v2HomeScreen .kd-product-editor input:not([type=checkbox]),#v2HomeScreen .kd-product-editor select{background:var(--vcard);border:1px solid var(--vline);border-radius:7px;height:44px;padding:6px 8px;font-size:16px;font-variant-numeric:tabular-nums}
#v2HomeScreen .kd-product-editor .kd-product-sketch{margin-bottom:8px;border-radius:8px}
#v2HomeScreen .kd-product-editor .kd-product-sketch svg{max-height:145px}
#v2HomeScreen .kd-product-editor .kd-product-row{padding:5px 0;font-size:12px}
#v2HomeScreen .kd-product-editor details>summary{font-size:14px;min-height:44px;gap:6px}
#v2HomeScreen .kd-product-editor details:not([open]){padding-block:0}
#v2HomeScreen .kd-v2-help{border:0;background:transparent;padding:0;color:var(--vmuted);font-size:12px}
#v2HomeScreen .kd-v2-help>summary{font-size:12px!important;font-weight:500;min-height:32px}
#v2HomeScreen .kd-v2-help p{margin:0 0 6px;font-size:12px}
#v2HomeScreen .kd-v2-clearbar{display:flex;justify-content:flex-end;margin:0 0 4px}
#v2HomeScreen .kd-v2-action.kd-v2-clear{width:auto;color:var(--kd-danger);border:1px solid var(--vline);background:var(--vcard);font-size:13px;justify-content:center;margin:0;padding:8px 12px}
#v2HomeScreen .kd-v2-backlink{background:transparent;border:0;padding:6px 0;margin:0;color:var(--vacc);width:auto;justify-self:start}
#v2HomeScreen .kd-v2-basket-link{width:auto;margin:0;padding:6px 10px;white-space:nowrap;background:var(--vcard);border-radius:8px;flex-shrink:0}
#v2HomeScreen .kd-v2-catalog-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#v2HomeScreen .kd-v2-catalog-grid .kd-v2-action{min-width:0;min-height:108px!important;margin:0;flex-direction:column;align-items:flex-start;gap:7px;padding:12px;overflow-wrap:normal}
#v2HomeScreen .kd-v2-catalog-grid svg{width:34px;height:34px;flex:none}
#v2HomeScreen .kd-v2-catalog-grid b{display:block;font-size:14px;line-height:1.25}
#v2HomeScreen .kd-v2-catalog-grid small{margin-top:3px;font-size:12px;font-weight:400}
@media(min-width:700px){#v2HomeScreen .kd-v2-catalog-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
html.kd-v2-local{scroll-padding-bottom:calc(var(--kd-v2-nav-height,calc(86px + env(safe-area-inset-bottom,0px))) + 8px)}
.kd-v2-local #mainView{padding-bottom:max(86px,var(--kd-v2-nav-height,calc(86px + env(safe-area-inset-bottom,0px))))}
#v2HomeScreen .kd-v2-editor-actions{position:sticky;bottom:var(--kd-v2-nav-height,calc(86px + env(safe-area-inset-bottom,0px)));z-index:5;background:var(--vbg);padding:8px 0 4px;border-top:1px solid var(--vline)}
#v2HomeScreen .kd-v2-editor-actions .kd-v2-action{margin:0;min-height:48px!important}
#v2HomeScreen [data-basket-lines]{display:grid;gap:8px}
#v2HomeScreen [data-basket-line] p{margin:4px 0;font-size:14px}
#v2HomeScreen [data-basket-line] small{font-size:12px}
#v2HomeScreen [data-basket-line] .kd-v2-grid{margin-top:6px}
#v2HomeScreen [data-basket-line] .kd-v2-action{margin:0;justify-content:center;background:transparent}
#v2HomeScreen [data-basket-total]{font-size:12px;color:var(--vmuted)}
#v2HomeScreen [data-basket-root]>.kd-v2-card{margin-top:10px}
.kd-v2-local #surveyDetailsContent .kd-v2-saved{display:grid;gap:10px}
.kd-v2-local #surveyDetailsContent [data-saved-basket-lines]{display:grid;gap:8px}
.kd-v2-local #surveyDetailsContent [data-saved-basket-line]{margin:0;background:var(--kd-card);border:1px solid var(--kd-line);border-radius:10px;padding:12px;display:grid;gap:4px}
.kd-v2-local #surveyDetailsContent [data-saved-basket-line] small{color:var(--kd-muted);font-size:13px}
.kd-v2-local #surveyDetailsContent .kd-v2-saved .details-section{margin:0;padding:0}
.kd-v2-local #surveyDetailsContent .kd-v2-saved h3{font-size:16px;margin:6px 0}
.kd-v2-local #surveyDetailsContent .kd-v2-saved .notice{font-size:12px;padding:8px 10px;margin:0;border-radius:8px;background:var(--kd-soft);color:var(--kd-text)}
.kd-v2-local #surveyDetailsContent [data-basket-proposal] .kd-v2-card{background:var(--kd-card);border:1px solid var(--kd-line);padding:12px;border-radius:10px;margin-top:8px}
.kd-v2-local #surveyDetailsContent [data-basket-proposal] p{font-size:13px;line-height:1.4;margin:5px 0}
.kd-v2-local #surveyDetailsContent [data-basket-proposal] h3{font-size:15px;margin:0 0 6px}
@media(max-width:430px){#v2HomeScreen .kd-v2-basket-link{font-size:12px}#v2HomeScreen .kd-v2-head h2{font-size:12px}}
/* Shared workspace design tokens and controls; v2 only. */
#v2HomeScreen.kd-v2-home{font-size:15px;line-height:1.5;padding:16px}
#v2HomeScreen .kd-v2-head h2{font-size:14px;line-height:1.25}
#v2HomeScreen .kd-v2-card,#v2HomeScreen .kd-v2-tile{border-radius:12px}
#v2HomeScreen .kd-v2-action{border-radius:9px}
#v2HomeScreen .kd-v2-action.primary{background:var(--kd-primary);color:var(--kd-on-primary);border-color:var(--kd-primary);min-height:48px!important}
#v2HomeScreen .kd-v2-action.primary small{color:inherit}
#v2HomeScreen .kd-v2-action.primary svg{stroke:currentColor}
#v2HomeScreen .kd-product-editor .kd-product-grid{gap:10px}
#v2HomeScreen .kd-product-editor label{font-size:13px}
#v2HomeScreen .kd-product-editor input:not([type=checkbox]),#v2HomeScreen .kd-product-editor select{height:48px;border-radius:8px;color:var(--vtext)}
#v2HomeScreen .kd-product-editor :is(input,select,summary):focus-visible{outline:3px solid var(--kd-primary);outline-offset:2px}
#v2HomeScreen .kd-product-editor .kd-product-sketch{border-radius:10px}
#v2HomeScreen .kd-v2-catalog-grid{gap:10px}
#v2HomeScreen .kd-v2-catalog-grid .kd-v2-action{min-height:112px!important;padding:12px;gap:8px}
#v2HomeScreen .kd-v2-catalog-grid svg{width:28px;height:28px}
#v2HomeScreen .kd-v2-catalog-grid b{font-size:15px}
#v2HomeScreen .kd-v2-catalog-grid small{font-size:13px}
#v2HomeScreen .kd-v2-workday{font-size:24px;line-height:1.2;margin:8px 0 12px;letter-spacing:-.025em}
#v2HomeScreen .kd-v2-start{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#v2HomeScreen .kd-v2-start .kd-v2-action{margin:0;min-width:0}
#v2HomeScreen .kd-v2-start .primary{grid-column:1/-1;min-height:54px!important}
#v2HomeScreen .kd-v2-start .kd-v2-action:not(.primary){flex-direction:column;align-items:flex-start;gap:4px;min-height:76px!important}
#v2HomeScreen .kd-v2-start .kd-v2-action small{font-size:12px}
@media(max-width:360px){#v2HomeScreen.kd-v2-home{padding:10px}#v2HomeScreen .kd-v2-catalog-grid .kd-v2-action{padding:10px}#v2HomeScreen .kd-v2-catalog-grid b{font-size:14px}}
`;
  host.append(style);
  const body=document.createElement('div');host.append(body);
  const globalTheme=document.createElement('button');
  globalTheme.type='button';globalTheme.className='kd-v2-theme-global';globalTheme.id='kdV2GlobalTheme';
  globalTheme.hidden=true;
  main.querySelector('.topbar-actions').prepend(globalTheme);
  function updateThemeButton(){
    globalTheme.textContent=theme==='dark'?'☀':'☾';
    globalTheme.setAttribute('aria-label',theme==='dark'?'Включить светлую тему':'Включить тёмную тему');
    globalTheme.hidden=currentScreen==='v2Home';
  }
  function toggleTheme(){
    theme=theme==='dark'?'light':'dark';
    try{localStorage.setItem('kd-v2-home-theme',theme)}catch{}
    render();
  }
  globalTheme.addEventListener('click',toggleTheme);
  const paths={home:'M3 10l9-7 9 7v10h-6v-6H9v6H3z',menu:'M4 6h16 M4 12h16 M4 18h16',tasks:'M4 3h16v18H4z M7 9l2 2 3-4 M14 10h3 M7 16l2 2 3-4 M14 17h3',clients:'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M3 20v-3a6 6 0 0 1 12 0v3 M16 5a3 3 0 0 1 0 6 M18 14a5 5 0 0 1 3 5',orders:'M5 4h14v18H5z M9 4V2h6v2 M9 10h6 M9 14h6 M9 18h6',factory:'M3 21V10l6 3V8l6 4V4h5l1 17Z M7 17h2 M12 17h2 M17 17h2',calendar:'M3 5h18v16H3z M7 2v6 M17 2v6 M3 11h18',truck:'M2 5h12v12H2z M14 10h5l3 4v3h-8 M6 17v3 M18 17v3',stock:'M3 7l9-5 9 5v10l-9 5-9-5Z M3 7l9 5 9-5 M12 12v10',wallet:'M3 5h18v15H3z M21 11h-6v5h6 M17 13.5h.1',ads:'M3 9l14-5v16L3 15z M7 16l2 5h3l-2-5 M21 9v6',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',ruler:'M3 17L17 3l4 4L7 21z M8 12l3 3 M12 8l3 3',chart:'M3 3v18h18 M7 17v-5 M12 17V8 M17 17V5',calc:'M5 2h14v20H5z M8 6h8 M8 11h1 M15 11h1 M8 15h1 M15 15h1 M8 19h1 M15 19h1',catalog:'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6',file:'M5 2h10l4 4v16H5z M15 2v5h4 M8 12h8 M8 16h8',check:'M5 2h10l4 4v16H5z M8 15l2 2 5-5'};
  Object.assign(paths,{
    quick:paths.calc,measure:paths.ruler,threeD:'M12 2 22 7.5v9L12 22 2 16.5v-9Z M2 7.5l10 5.5 10-5.5M12 13v9',
    artGates:'M2 20V5h20v15M12 5v15M4 8l6 5-6 5M20 8l-6 5 6 5',
    artFrames:'M2 5h20v15H2zM12 5v15M2 12h20',
    artFences:'M2 21V4M22 21V4M2 7h20M2 19h20M6 7v12M12 7v12M18 7v12M6 9l6 4-6 4M18 9l-6 4 6 4',
    frames:'M2 5h14v15H2zM9 5v15M2 5l7 15M16 5L9 20M18 5h4v15h-4z',
    sliding:'M2 7h14v12H2zM16 7l6 12h-6M2 13h14M7 7v12M12 7v12M2 21h20',
    pickets:'M2 8l2-3 2 3v13H2zM10 8l2-3 2 3v13h-4zM18 8l2-3 2 3v13h-4zM2 12h20M2 18h20',
    profileFence:'M2 5h20v15H2zM6 5v15M10 5v15M14 5v15M18 5v15',
    canopy:'M2 9l10-6 10 6M2 9h20M4 9v12M20 9v12M8 9l4-6 4 6'
  });
  const icon=id=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(paths[id]||paths.file)+'"/></svg>';
  const ownerItems=[['tasks','Задачи'],['clients','Клиенты'],['orders','Заказы'],['factory','Цех'],['calendar','Календарь'],['truck','Доставка'],['stock','Склад'],['wallet','Финансы'],['ads','Реклама'],['star','Отзывы'],['ruler','Замерщик'],['chart','Аналитика']];
  const surveyItems=[['catalog','Каталог'],['calc','Мои расчёты'],['clients','Клиенты'],['calendar','Календарь'],['file','Предложения'],['check','Договоры']];
  const upcoming=new Set([...(assistantContext?[]:['tasks','chart']),...(orderContext?[]:['orders']),...(productionContext?[]:['factory']),...(financeContext?[]:['calendar','truck']),...(stockContext?[]:['stock']),...(marketingContext?[]:['ads','star']),...(salesContext?[]:['file']),...(orderContext?[]:['check'])]);
  const tile=([id,label])=>'<button class="kd-v2-tile" type="button" data-v2-action="'+id+'">'+icon(id)+'<span>'+label+'</span>'+((id==='calendar'&&workspace!=='owner'?!salesContext:upcoming.has(id))?'<small class="kd-v2-soon">Скоро</small>':'')+'</button>';
  const btn=(id,label,desc,primary=false)=>'<button class="kd-v2-action'+(primary?' primary':'')+'" type="button" data-v2-action="'+id+'">'+icon(id)+'<span><b>'+label+'</b>'+(desc?'<small>'+desc+'</small>':'')+'</span></button>';
  const catalogItems=[
    ['artGates','Кованые ворота Арт.','38 моделей'],
    ['artFrames','Каркасы кованых ворот','38 дизайнов · без покраски и фурнитуры'],
    ['artFences','Кованые заборы Арт.','По секциям'],
    ['frames','Каркасы ворот и калиток','Распашные'],
    ['sliding','Откатные ворота','Каркас и заполнение'],
    ['pickets','Евроштакетник','По сторонам'],
    ['profileFence','Забор из профнастила','Пролёты и листы'],
    ['canopy','Навесы','Арочные']
  ];
  function syncHeading(){
    if(topBrand)topBrand.textContent=currentScreen==='v2Home'?'Тестовая версия · DEV':(workspace==='owner'&&owner?'КД Управление · DEV':'КД Замерщик · DEV');
    if(currentScreen==='v2Home'&&topTitle)topTitle.textContent=productOpen?(objectMode?'Параметры изделия':'Быстрый расчёт'):basketOpen?'Черновик сметы':catalogOpen?(objectMode?'Новый замер · изделия':'Каталог изделий'):'Главная';
  }
  function render(){
    syncHeading();
    host.dataset.theme=theme;
    root.dataset.kdTheme=theme;
    updateThemeButton();
    const isOwner=workspace==='owner'&&owner;
    body.innerHTML='<div class="kd-v2-head"><h2>'+(isOwner?'КД УПРАВЛЕНИЕ':'КД ЗАМЕРЩИК')+'</h2><button class="kd-v2-iconbtn" type="button" data-v2-action="theme" aria-label="Переключить тему">'+(theme==='dark'?'☀':'☾')+'</button>'+(owner?'<button class="kd-v2-iconbtn" type="button" data-v2-action="workspace" aria-label="Переключить рабочее пространство">⇄</button>':'')+'</div>'+
    (productOpen?'<div data-product-editor-root></div><div class="kd-v2-editor-actions"><button type="button" class="kd-v2-action primary" data-basket-add>'+(editId?'Сохранить изменения':objectMode?'Добавить изделие':'Добавить в смету')+'</button><div data-basket-add-status role="status"></div></div>':basketOpen?'<div data-basket-root></div>':catalogOpen?'<button class="kd-v2-action kd-v2-back" type="button" data-v2-action="catalogBack">← Назад</button>'+'<div class="kd-v2-catalog-grid">'+catalogItems.map(([id,label,desc])=>btn(id,label,desc)).join('')+'</div>':isOwner?'<div class="kd-v2-grid two">'+['Сумма заказов','К получению','Заказы в работе','Активные клиенты'].map(x=>'<div class="kd-v2-card" data-owner-kpi><small>'+x+'</small><strong aria-label="Нет подтверждённых данных">—</strong></div>').join('')+'</div><div class="kd-v2-card kd-v2-panel" data-owner-kpi-status><b>Показатели пока недоступны</b><small>Нет подтверждённых рабочих данных. Знак «—» не означает ноль.</small></div><h3>Управление предприятием</h3><div class="kd-v2-grid">'+ownerItems.map(tile).join('')+'</div><div class="kd-v2-card kd-v2-panel"><b>КД — Умный помощник</b><small>'+(assistantContext?'Подсказки по локальным черновикам':'Скоро · подсказки по управлению')+'</small><button class="kd-v2-question" data-v2-action="tasks">Что сделать сегодня?</button><button class="kd-v2-question" data-v2-action="assistantDebt">Кто должен деньги?</button><button class="kd-v2-question" data-v2-action="assistantOrders">Какие заказы требуют внимания?</button></div>':
    '<h3 class="kd-v2-workday">Сегодня</h3><div class="kd-v2-start">'+btn('measure',basket.length?'Продолжить черновик':'Новый замер объекта',basket.length?basket.length+' изд. в смете':'',true)+btn('quick','Быстрый расчёт',owner?'Откатные ворота':'Без заказа')+btn('calc','Мои замеры','Продолжить работу')+'</div><h3>Работа с клиентами</h3><div class="kd-v2-grid two">'+surveyItems.filter(([id])=>id!=='calc').map(tile).join('')+'</div>'+btn('threeD','3D-конструктор','Модель участка и изделий'))+'<div class="kd-v2-card kd-v2-detail" role="status" hidden></div>';
    if(salesContext&&!basketOpen&&!productOpen&&!catalogOpen){const b=document.createElement('button');b.type='button';b.className='kd-v2-action';b.dataset.v2Action='sales';b.textContent='Заявки · следующие контакты';body.children[0].after(b)}
    if(isOwner&&!basketOpen&&!productOpen&&!catalogOpen){const b=document.createElement('button');b.type='button';b.className='kd-v2-action primary';b.dataset.v2Action='economics';b.textContent='Экономика изделий · без заказа';body.children[0].after(b)}
    if(!basketOpen&&!editId){
      const link=document.createElement('button');link.type='button';link.className='kd-v2-action kd-v2-basket-link';link.dataset.v2Action='basket';link.textContent='Смета · '+basket.length;link.setAttribute('aria-label','Черновик сметы · '+basket.length+' изд.');if(productOpen||catalogOpen)body.children[0].append(link);else body.children[0].after(link);
    }
    {const note=document.createElement('p');note.className='kd-v2-note';note.dataset.basketStorageStatus='';note.setAttribute('role','status');note.textContent='Не удалось восстановить или сохранить смету на устройстве. Возможен конфликт вкладок. Не закрывайте приложение.';note.hidden=!basketStorageError;body.children[0].after(note)}
    if(basketOpen){
      mountBasket(body.querySelector('[data-basket-root]'),basket,{
        onBack:()=>{if(basketSaving)return;basketOpen=false;catalogOpen=true;render()},
        onClear:clearBasket,
        onEdit:id=>editBasketItem(id),
        onRemove:id=>{if(!basketSaving&&window.confirm('Удалить изделие из черновика?')){basket=basket.filter(row=>row.id!==id);sitePlacements=sitePlacements.filter(p=>p.itemId!==id);if(pendingEdit?.id===id)pendingEdit=null;if(!basket.length){basketId=crypto.randomUUID();basketClientId='';basketBaseUpdatedAt=null}persistBasket();render()}}
      });
      if(basket.length&&isOwner&&!pendingEdit){const d=document.createElement('details');d.className='kd-v2-card kd-product-editor';d.dataset.ownerEconomics='';const summary=document.createElement('summary');summary.textContent='Экономика собственника';const content=document.createElement('div');d.append(summary,content);body.querySelector('[data-basket-root]').append(d);d.addEventListener('toggle',()=>{if(d.open&&!content.childElementCount)mountOwnerEconomics(content,basket,{role,onEdit:id=>editBasketItem(id),tariffBook:tariffStore?.latest()??null})})}
      if(basket.length){
        const plan=document.createElement('details');plan.className='kd-v2-card kd-product-editor';plan.dataset.basketSitePlan='';
        const heading=document.createElement('summary');heading.textContent='План объекта';const content=document.createElement('div');plan.append(heading,content);body.querySelector('[data-basket-root]').append(plan);
        plan.addEventListener('toggle',()=>{if(plan.open&&!content.childElementCount)mountSitePlacementEditor(content,basket,sitePlacements,{disabled:Boolean(pendingEdit),onEdit:target=>editBasketItem(target.itemId,target),onChange:next=>{if(basketSaving||editorSaving||pendingEdit)return false;const previous=sitePlacements;sitePlacements=next;if(!persistBasket()){sitePlacements=previous;return false}return true}})});
      }
      if(pendingEdit){
        const notice=document.createElement('p');notice.className='kd-v2-note';notice.textContent='Есть неприменённые изменения. Откройте эту позицию или отмените изменения перед сохранением.';
        const resume=document.createElement('button');resume.type='button';resume.className='kd-v2-action';resume.dataset.basketResumeEdit='';resume.textContent='Продолжить редактирование';resume.onclick=()=>body.querySelector('[data-basket-edit="'+pendingEdit.id+'"]')?.click();
        const discard=document.createElement('button');discard.type='button';discard.className='kd-v2-action';discard.textContent='Отменить изменения позиции';discard.onclick=()=>{if(window.confirm('Отменить неприменённые изменения?')){pendingEdit=null;persistBasket();render()}};
        body.querySelector('[data-basket-root]').prepend(notice,resume,discard);
      }
      if(saveBasket&&basket.length&&!pendingEdit){
        const panel=document.createElement('div');panel.className='kd-v2-card kd-product-editor';
        panel.innerHTML='<h3>Сохранить замер</h3><label><span>Клиент (необязательно)</span><select data-basket-client disabled><option value="">Без клиента</option></select></label><button class="kd-v2-action primary" type="button" data-basket-save disabled>Сохранить замер</button><div role="status" data-basket-save-status></div>';
        body.querySelector('[data-basket-root]').append(panel);
        const select=panel.querySelector('select'),button=panel.querySelector('button'),status=panel.querySelector('[data-basket-save-status]');
        Promise.resolve().then(()=>listBasketClients?.()).then(clients=>{
          if(!panel.isConnected)return;
          for(const client of clients||[])select.add(new Option(client.label,client.id));
          if(basketClientId&&!Array.from(select.options).some(o=>o.value===basketClientId)){select.add(new Option('Ранее выбранный клиент недоступен',basketClientId));status.textContent='Выберите другую карточку или оставьте без клиента.'}
          select.value=basketClientId;select.disabled=false;button.disabled=basketSaving;
        }).catch(()=>{if(panel.isConnected)status.textContent='Не удалось загрузить список клиентов'});
        select.onchange=()=>{basketClientId=select.value;persistBasket()};
        button.onclick=async()=>{
          if(basketSaving||pendingEdit)return;
          if(!persistBasket()){status.textContent='Не удалось сохранить локальный черновик. Проверьте другую вкладку и память устройства.';return}
          basketSaving=true;button.disabled=true;select.disabled=true;
          const snapshot=structuredClone(basket),id=basketId,client=basketClientId,baseUpdatedAt=basketBaseUpdatedAt;
          try{
            const saved=await saveBasket(snapshot,id,client,structuredClone(sitePlacements),baseUpdatedAt);
            if(!panel.isConnected)return;
            // Clear only after a successful persistent write.
            basket=[];sitePlacements=[];basketId=crypto.randomUUID();basketClientId='';basketBaseUpdatedAt=null;pendingEdit=null;persistBasket();basketOpen=false;objectMode=false;render();
            try{await openSavedQuote?.(saved)}catch{navigate('surveys')}
          }catch(error){if(panel.isConnected)status.textContent=error.message||'Не удалось сохранить'}
          finally{basketSaving=false;if(panel.isConnected){button.disabled=false;select.disabled=false}}
        };
      }
    }
    if(productOpen)body.querySelector('[data-basket-add]').onclick=addBasket;
    if(productOpen==='canopy'){
      mountCanopyEditor(body.querySelector('[data-product-editor-root]'),{draft:draftFor(canopyDraft),onDraft:value=>changeDraft(value=>{canopyDraft=value},value),onReset:()=>resetDraft(value=>{canopyDraft=value}),onBack:backToCatalogue});
    }else if(productOpen==='profileFence'){
      mountProfileFenceEditor(body.querySelector('[data-product-editor-root]'),{draft:draftFor(profileFenceDraft),renderDimensions:(root,draft)=>mountFenceDimensionSheet(root,'profileFence',draft),onDraft:value=>changeDraft(value=>{profileFenceDraft=value},value),onReset:()=>resetDraft(value=>{profileFenceDraft=value}),onBack:backToCatalogue});
    }else if(productOpen==='pickets'){
      mountPicketSiteEditor(body.querySelector('[data-product-editor-root]'),{draft:draftFor(picketDraft),renderDimensions:(root,draft)=>mountFenceDimensionSheet(root,'pickets',draft),onDraft:value=>changeDraft(value=>{picketDraft=value},value),onReset:()=>resetDraft(value=>{picketDraft=value}),onBack:backToCatalogue});
    }else if(productOpen==='artFences'){
      mountArtFenceEditor(body.querySelector('[data-product-editor-root]'),{draft:draftFor(artFenceDraft),renderDimensions:(root,draft)=>mountArtDimensionSheet(root,'artFences',draft,{live:true}),onDraft:value=>changeDraft(value=>{artFenceDraft=value},value),onReset:()=>resetDraft(value=>{artFenceDraft=value}),onBack:backToCatalogue});
    }else if(productOpen==='artGates'||productOpen==='artFrames'){
      const frameMode=productOpen==='artFrames';mountArtGateCatalog(body.querySelector('[data-product-editor-root]'),{frameMode,draft:draftFor(frameMode?artFrameDraft:artDraft),renderDimensions:(root,draft)=>mountArtDimensionSheet(root,'artGates',draft,{live:true}),onDraft:value=>changeDraft(value=>{if(frameMode)artFrameDraft=value;else artDraft=value},value),onQuote:frameMode?null:createArtGateQuoteProvider(quoteEstimate,{referenceOnly:quoteEstimateReference}),referenceQuote:!frameMode&&quoteEstimateReference,onBack:backToCatalogue});
    }else if(productOpen==='frames'){
      mountSwingFrameEditor(body.querySelector('[data-product-editor-root]'),{draft:draftFor(swingDraft),onDraft:value=>changeDraft(saveSwingDraft,value),onQuote:quoteSwing,onSave:saveSwing&&!editId&&!objectMode?async input=>{editorSaving=true;try{const id=await saveSwing(input);saveSwingDraft(null);persistRecovery('frames',null);productOpen=false;catalogOpen=false;render();await openSavedQuote?.(id)}finally{editorSaving=false}}:null,onReset:()=>resetDraft(saveSwingDraft),onBack:backToCatalogue});
    }else if(productOpen){
      mountProductEditor(body.querySelector('[data-product-editor-root]'),{
        draft:draftFor(productDraft),onDraft:value=>changeDraft(saveProductDraft,value),onReset:()=>resetDraft(saveProductDraft),
        listTargets:listQuoteTargets,
        onSave:saveQuote&&!editId&&!objectMode?async(input,targetId)=>{
          editorSaving=true;
          try{
            const id=await saveQuote(input,targetId);
            saveProductDraft(null);persistRecovery('sliding',null);productOpen=false;catalogOpen=false;render();
            try{await openSavedQuote?.(id)}catch(error){console.warn('Saved quote could not open',error);navigate('surveys')}
          }finally{editorSaving=false}
        }:null,
        onBack:backToCatalogue,
        onLegacy:()=>{if(editId){backToCatalogue();return}productOpen=false;catalogOpen=false;render();navigate('surveys');newSurvey()}
      });
    }
    if(productOpen){
      const editor=body.querySelector('[data-product-editor-root]');
      const recoveryNote=document.createElement('p');recoveryNote.className='kd-v2-note';recoveryNote.dataset.editorRecoveryStatus='';recoveryNote.setAttribute('role','status');recoveryNote.hidden=!recoveryError;recoveryNote.textContent=recoveryError?'Не удалось восстановить или сохранить параметры на устройстве. Проверьте введённые значения.':'';editor.prepend(recoveryNote);
      if(objectMode){for(const el of editor.querySelectorAll('[data-product-add],[data-product-legacy],[data-swing-demo-save],[data-v2-action="measure"]')){el.hidden=true;if(el.parentElement?.getAttribute('role')==='status'&&el.dataset.v2Action==='measure')el.parentElement.hidden=true;}}
      for(const back of editor.querySelectorAll('section.kd-product-editor>button[data-product-back],section.kd-product-editor>button[data-swing-back],section.kd-product-editor>button[data-art-back],section.kd-product-editor>button[data-art-fence-back],section.kd-product-editor>button[data-picket-back],section.kd-product-editor>button[data-profile-back],section.kd-product-editor>button[data-canopy-back]')){back.classList.add('kd-v2-backlink');back.textContent=editId?'← К смете':'← Каталог'}
      const notes=[...editor.querySelectorAll('section.kd-product-editor>p.kd-v2-note')];
      if(notes.length){const help=document.createElement('details');help.className='kd-v2-help';const heading=document.createElement('summary');heading.textContent='Справка и ограничения';help.append(heading);for(const note of notes)help.append(note);editor.querySelector('section.kd-product-editor')?.append(help)}
      for(const [selector,label] of [['[data-swing-plan]','Габариты и материалы'],['[data-profile-plan]','Материалы и раскрой'],['[data-canopy-plan]','Материалы'],['[data-picket-plan]','Материалы'],['[data-art-fence-plan]','Габариты и количество']]){
        const plan=editor.querySelector(selector),card=plan?.closest('.kd-v2-card');
        if(!card||card.tagName==='DETAILS'||card.querySelector('input,select,button'))continue;
        const details=document.createElement('details');details.className=card.className;details.dataset.kdMaterialDetails='';
        const title=document.createElement('summary');title.textContent=label;details.append(title);
        for(const node of [...card.childNodes])if(node.nodeName!=='H3')details.append(node);
        card.replaceWith(details);
      }
      // All products use one visible clear action, including forged articles.
      // Picket's per-side reset remains separate from resetting the whole site.
      const toolbar=document.createElement('div');toolbar.className='kd-v2-clearbar';
      const clear=document.createElement('button');clear.type='button';clear.className='kd-v2-action kd-v2-clear';clear.dataset.editorClear='';clear.textContent='Очистить расчёт';clear.onclick=clearProduct;
      toolbar.append(clear);editor.prepend(toolbar);
      for(const reset of editor.querySelectorAll('button[data-swing-reset],button[data-profile-reset],button[data-art-fence-reset],button[data-canopy-reset],button[data-product-reset]'))reset.hidden=true;
    }
  }
  function returnToAssistant(dialog,back){if(!back)return;dialog.addEventListener('close',()=>{if(host.isConnected&&currentScreen==='v2Home'&&workspace==='owner'&&!document.querySelector('dialog[open]'))back()},{once:true})}
  function openSales(initialId=null,initialView='all',back=null,initialSurveyId=null){if(!salesContext||host.querySelector('[data-sales-dialog]'))return false;const dialog=document.createElement('dialog');dialog.dataset.salesDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountSalesBoard(dialog,{...salesContext(workspace),initialId,initialView,initialSurveyId,createOrder:orderContext?async id=>{const order=await orderContext(workspace).store.save({id,expectedRevision:0,now:new Date().toISOString()});dialog.close();openOrders(order.id,back)}:null});returnToAssistant(dialog,back);dialog.showModal();return true}
  function openAssistant(initialTab,initialFilter='all'){if(!owner||workspace!=='owner'||!assistantContext||host.querySelector('[data-assistant-dialog]'))return;const dialog=document.createElement('dialog');dialog.dataset.assistantDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountAssistantBoard(dialog,{...assistantContext(),initialTab,initialFilter,openSource:(source,id,filter)=>{const back=()=>openAssistant('agenda',filter);if(source==='sales')openSales(id,'all',back);else openOrders(id,back)},openSection:key=>{if(key==='marketing')openMarketing('sources');else if(key==='finance')openFinance('plans');else if(key==='stock')openStock()}});dialog.showModal()}
  function openOrders(id=null,back=null){if(!orderContext||host.querySelector('[data-order-dialog]'))return;const dialog=document.createElement('dialog');dialog.dataset.orderDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountOrderBoard(dialog,{...orderContext(workspace),initialId:id,openSection:owner&&workspace==='owner'&&productionContext&&stockContext&&financeContext?(section,orderId)=>{dialog.close();if(section==='production')openProduction(orderId);else if(section==='stock')openStock('demand',null,orderId);else if(section==='sheets')openStock('sheets',null,orderId);else if(section==='delivery')openFinance('delivery',orderId);else if(section==='plans')openFinance('plans',orderId)}:null});returnToAssistant(dialog,back);dialog.showModal()}
  function openProduction(orderId=null){if(!owner||workspace!=='owner'||!productionContext||host.querySelector('[data-production-dialog]'))return;const dialog=document.createElement('dialog');dialog.dataset.productionDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountProductionBoard(dialog,{...productionContext(),orderId,openOrder:id=>{dialog.close();openOrders(id)}});dialog.showModal()}
  function openStock(initialTab,onClose,orderId=null){if(!owner||workspace!=='owner'||!stockContext||host.querySelector('[data-stock-dialog]'))return;const dialog=document.createElement('dialog');dialog.dataset.stockDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountStockBoard(dialog,{...stockContext(),initialTab,orderId,openOrder:id=>{dialog.close();openOrders(id)}});if(onClose)dialog.addEventListener('close',onClose,{once:true});dialog.showModal()}
  function openMarketing(initialTab){if(!owner||workspace!=='owner'||!marketingContext||host.querySelector('[data-marketing-dialog]'))return;const dialog=document.createElement('dialog');dialog.dataset.marketingDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountMarketingBoard(dialog,{...marketingContext(),initialTab});dialog.showModal()}
  function openFinance(initialTab,orderId=null){if(!owner||workspace!=='owner'||!financeContext||host.querySelector('[data-finance-dialog]'))return;const dialog=document.createElement('dialog');dialog.dataset.financeDialog='';dialog.className='kd-v2-sales-dialog';host.append(dialog);mountFinanceDeliveryBoard(dialog,{...financeContext(),initialTab,orderId,openSheetPurchase:stockContext?onClose=>openStock('sheetTraining',onClose):null,openOrder:id=>{dialog.close();openOrders(id)}});dialog.showModal()}
  function pending(label){const detail=body.querySelector('.kd-v2-detail');detail.textContent=label;detail.hidden=false;detail.scrollIntoView({block:'nearest'});}
  body.addEventListener('click',e=>{
    const action=e.target.closest('[data-v2-action]')?.dataset.v2Action;if(!action)return;
    if(action==='theme'){toggleTheme();body.querySelector('[data-v2-action="theme"]')?.focus();return}
    if(action==='workspace'&&owner){clearEdit();basketOpen=false;productOpen=false;catalogOpen=false;workspace=workspace==='owner'?'surveyor':'owner';render();syncNav();return}
    if(action==='ruler'&&owner){clearEdit();basketOpen=false;productOpen=false;catalogOpen=false;workspace='surveyor';render();syncNav();return}
    if(action==='economics'&&owner&&workspace==='owner'){if(basket.length){openBasket();const d=body.querySelector('[data-owner-economics]');if(d)d.open=true}else{objectMode=false;clearEdit();basketOpen=false;productOpen=false;catalogOpen=true;render()}return}
    if(action==='basket'){openBasket();return}
    if(action==='catalog'){objectMode=false;clearEdit();basketOpen=false;productOpen=false;catalogOpen=true;render();return}
    if(action==='catalogBack'){catalogOpen=false;render();return}
    if(action==='artFences'){productOpen='artFences';catalogOpen=false;render();return}
    if(action==='profileFence'){productOpen='profileFence';catalogOpen=false;render();return}
    if(action==='frames'){productOpen='frames';catalogOpen=false;render();return}
    if(action==='sliding'){productOpen=true;catalogOpen=false;render();return}
    if(action==='artGates'||action==='artFrames'){productOpen=action;catalogOpen=false;render();return}
    if(action==='pickets'){productOpen='pickets';catalogOpen=false;render();return}
    if(action==='canopy'){productOpen='canopy';catalogOpen=false;render();return}

    if(action==='sales'&&salesContext){openSales();return}
    if(action==='calendar'&&workspace==='surveyor'&&salesContext){openSales(null,'calendar');return}
    if(action==='file'&&workspace==='surveyor'&&salesContext){openSales(null,'proposals');return}
    if(action==='check'&&workspace==='surveyor'&&orderContext){openOrders();return}
    if(action==='assistantOrders'&&owner&&workspace==='owner'){if(assistantContext)openAssistant('agenda','orders');else if(orderContext)openOrders();return}
    if(action==='assistantDebt'&&owner&&workspace==='owner'){if(assistantContext)openAssistant('agenda','finance');else if(financeContext)openFinance('plans');return}
    if(['tasks','chart'].includes(action)&&owner&&workspace==='owner'&&assistantContext){openAssistant(action==='chart'?'analytics':'agenda');return}
    if(action==='clients'){navigate('clients');return}
    if(action==='calc'){navigate('surveys');return}
    if(action==='stock'&&owner&&stockContext){openStock();return}
    if(action==='factory'&&owner&&productionContext){openProduction();return}
    if(action==='orders'&&owner){if(orderContext){openOrders();return}pending('Реестр заказов появится на этапе 6. Замеры доступны в пространстве замерщика.');return}
    if(['truck','calendar'].includes(action)&&owner&&workspace==='owner'&&financeContext){openFinance('delivery');return}
    if(['ads','star'].includes(action)&&owner&&workspace==='owner'&&marketingContext){openMarketing(action==='ads'?'sources':'reviews');return}
    if(action==='financeJournal'&&owner&&workspace==='owner'&&financeContext){openFinance('plans');return}
    if(action==='wallet'&&owner){
      pending(financeContext?'Планы платежей и учебный финансовый журнал. Реальные оплаты и расходы не подтверждены.':'Учёт фактических оплат и расходов появится на этапе 9. Сейчас доступна только предварительная экономика по замерам.');
      const detail=body.querySelector('.kd-v2-detail');
      if(financeContext){const journal=document.createElement('button');journal.type='button';journal.className='kd-v2-action';journal.dataset.v2Action='financeJournal';journal.textContent='Платежи и финансовый журнал';detail.append(journal)}
      const next=document.createElement('button');next.type='button';next.className='kd-v2-action';next.dataset.v2Action='estimateEconomy';next.textContent='Расчётная экономика по замерам';detail.append(next);const rates=document.createElement('button');rates.type='button';rates.className='kd-v2-action';rates.dataset.v2Action='tariffs';rates.textContent='Справочник тарифов · демо';detail.append(rates);return
    }
    if(action==='tariffs'&&owner&&workspace==='owner'){const detail=body.querySelector('.kd-v2-detail');detail.hidden=false;mountTariffEditor(detail,{role,store:tariffStore});detail.scrollIntoView({block:'nearest'});return}
    if(action==='estimateEconomy'&&owner){navigate('owner');return}
    if(action==='quick'&&owner){navigate('ownerQuick');return}
    if(action==='quick'){objectMode=false;productOpen=false;catalogOpen=true;render();return}
    if(action==='measure'){
      if(editId){backToCatalogue();return}
      if(e.target.closest('.kd-v2-start')){
        objectMode=true;
        if(basket.length){openBasket();return}
        clearEdit();basketOpen=false;productOpen=false;catalogOpen=true;render();return;
      }
      // Explicit legacy entry from the existing forged catalogue remains available.
      navigate('surveys');newSurvey();return;
    }
    if(action==='threeD'){open3D();return}
    pending('Раздел пока не подключён. Его реализация предусмотрена утверждённой дорожной картой.');
  });
  document.querySelector('#mainView .content').prepend(host);
  const navNodes=[];
  function syncNav(screen=currentScreen){
    currentScreen=screen;
    syncHeading();
    updateThemeButton();
    const focusedTarget=navNodes.includes(document.activeElement)?document.activeElement.dataset.screen:null;
    navNodes.splice(0).forEach(n=>n.remove());
    const isOwner=workspace==='owner'&&owner;
    const items=isOwner?[['home','Главная','v2Home'],['orders','Заказы','ordersPending'],['clients','Клиенты','clients'],['factory','Цех','factoryPending'],['menu','Ещё','settings']]:[['home','Главная','v2Home'],['calc','Расчёты','surveys'],['clients','Клиенты','clients'],['menu','Ещё','settings']];
    for(const [id,label,target] of items){
      const nav=document.createElement('button');nav.className='nav-btn kd-v2-nav';nav.type='button';nav.dataset.screen=target;
      nav.innerHTML=icon(id)+'<b>'+label+'</b>';
      const selected=screen===target||(target==='v2Home'&&['owner','ownerQuick'].includes(screen))||(target==='surveys'&&screen==='threeD')||(target==='settings'&&screen==='team');
      nav.classList.toggle('active',selected);if(selected)nav.setAttribute('aria-current','page');
      nav.addEventListener('click',()=>{
        if(target==='ordersPending'||target==='factoryPending'){
          navigate('v2Home');
          if(target==='ordersPending'&&orderContext){openOrders();return}
          if(target==='factoryPending'&&productionContext){openProduction();return}
          pending(target==='ordersPending'?'Полноценный реестр заказов появится на этапе 6. Существующие замеры доступны в рабочем пространстве замерщика.':'Цех будет подключён на этапе 7.');
        }else {if(target==='v2Home'&&(catalogOpen||productOpen||basketOpen)){clearEdit();basketOpen=false;catalogOpen=false;productOpen=false;render()}navigate(target);}
      });
      bottom.append(nav);navNodes.push(nav);
    }
    syncBottomNavHeight();
    if(focusedTarget)navNodes.find(n=>n.dataset.screen===focusedTarget)?.focus({preventScroll:true});
  }
  // Same-document Back handling only for this opt-in v2 workspace.
  // Keep one sentinel, not a growing stack on each click. Never intercept
  // a navigation into another document, nor change the URL or session.
  const backMarker='kdV2BackGuard';
  const entryUrl=location.href;
  function armBack(){
    if(location.href!==entryUrl||history.state?.[backMarker]===true)return;
    try{history.pushState({...history.state,[backMarker]:true},'',entryUrl)}catch{}
  }
  function localBack(){
    if(basketSaving||editorSaving)return;
    const modals=[...document.querySelectorAll('dialog[open]')];
    if(modals.length){
      const dialog=modals.at(-1);
      if(dialog.id==='planDialog'&&!document.querySelector('#planSheetBackdrop')?.hidden){
        document.querySelector('#closePlanEditorBtn')?.click();return;
      }
      // Preserve native cancel/close handlers and the customer preview return.
      if(typeof dialog.requestClose==='function')dialog.requestClose();
      else if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();
      return;
    }
    if(currentScreen!=='v2Home'){
      if(currentScreen==='team'){navigate('settings');return}
      if(currentScreen==='ownerQuick'){navigate('owner');return}
      if(currentScreen==='threeD'){navigate('surveys');return}
      productOpen=false;catalogOpen=false;basketOpen=false;clearEdit();render();navigate('v2Home');return;
    }
    if(productOpen){
      if(editId&&!window.confirm('Вернуться к смете без применения текущих изменений?'))return;
      backToCatalogue();return;
    }
    if(catalogOpen){catalogOpen=false;if(objectMode&&basket.length)basketOpen=true;render();return}
    if(basketOpen){basketOpen=false;render();return}
    if(workspace==='surveyor'&&owner){workspace='owner';render();syncNav();return}
    // Root Back stays in the app. Android Home/app switcher remains available.
    const detail=body.querySelector('.kd-v2-detail');
    if(detail){detail.textContent='Вы на главной. Для сворачивания используйте системную кнопку «Домой».';detail.hidden=false}
  }
  function onBrowserBack(event){
    if(location.href!==entryUrl||event.state?.[backMarker]===true)return;
    armBack();localBack();
  }
  // Native modal cancellation can consume Android Back before popstate.
  // Ask before closing unsaved legacy data-entry screens; ordinary detail views
  // close without confirmation. This is deliberately scoped to v2.
  const guardedDialogs=['surveyDialog','surveyDataDialog','clientDialog','employeeDialog','planDialog'].map(id=>document.getElementById(id)).filter(Boolean);
  function confirmDialogCancel(event){
    if(event.currentTarget.id==='planDialog'&&!document.querySelector('#planSheetBackdrop')?.hidden){
      event.preventDefault();document.querySelector('#closePlanEditorBtn')?.click();return;
    }
    if(!window.confirm('Закрыть форму без сохранения изменений?'))event.preventDefault();
  }
  for(const dialog of guardedDialogs)dialog.addEventListener('cancel',confirmDialogCancel);
  window.addEventListener('popstate',onBrowserBack);
  document.addEventListener('pointerdown',armBack,{passive:true});
  // Keyboard-only users also establish the sentinel on interaction.
  document.addEventListener('keydown',armBack);
  armBack();
  function removeBackGuard(){
    window.removeEventListener('popstate',onBrowserBack);
    document.removeEventListener('pointerdown',armBack);
    document.removeEventListener('keydown',armBack);
    for(const dialog of guardedDialogs)dialog.removeEventListener('cancel',confirmDialogCancel);
    if(history.state?.[backMarker]===true){try{const state={...history.state};delete state[backMarker];history.replaceState(state,'',location.href)}catch{}}
  }
  render();syncNav();
  return {onScreen:syncNav,async openSalesForSurvey(id){if(!salesContext||host.querySelector('[data-sales-dialog]'))return false;const targetWorkspace=workspace;const links=await salesContext(targetWorkspace).listLinks();if(!host.isConnected||workspace!==targetWorkspace||!links.surveys.some(s=>s.id===id&&s.proposalAvailable))throw Error('Замер недоступен');navigate('v2Home');return openSales(null,'all',null,id)},restoreBasket(items,id,clientId,target=null,placements=[],baseUpdatedAt=null){if(basketSaving||editorSaving||typeof baseUpdatedAt!=='string'||!Number.isFinite(Date.parse(baseUpdatedAt))||new Date(baseUpdatedAt).toISOString()!==baseUpdatedAt)return false;const restored=readBasket(items);if(!restored.length||restored.length!==items.length)return false;
    if(target&&!restored.some(row=>row.id===target.itemId&&row.kind===target.kind&&(!target.sideId||row.kind!=='pickets'||Object.hasOwn(row.draft.sides,target.sideId))))return false;
    if(basket.length&&!window.confirm('Заменить текущую корзину сохранённым черновиком?'))return false;
    let nextPlacements;try{nextPlacements=normalizeSitePlacements(restored,placements)}catch{return false}
    const previous={basket,basketId,basketClientId,basketBaseUpdatedAt,pendingEdit,editId,editDraft,objectMode,sitePlacements};
    basket=restored;sitePlacements=nextPlacements;basketId=id;basketClientId=clientId;basketBaseUpdatedAt=baseUpdatedAt;pendingEdit=null;editId=null;editDraft=null;objectMode=true;
    if(!persistBasket()){({basket,basketId,basketClientId,basketBaseUpdatedAt,pendingEdit,editId,editDraft,objectMode,sitePlacements}=previous);return false}
    if(target)return editBasketItem(target.itemId,target);
    openBasket();return true},destroy(){removeBackGuard();bottomNavObserver?.disconnect();window.removeEventListener('resize',syncBottomNavHeight);root.style.removeProperty('--kd-v2-nav-height');if(topBrand)topBrand.textContent=originalBrand;saveProductDraft(null);saveSwingDraft(null);for(const kind of recoveryKinds)persistRecovery(kind,null);basket=[];sitePlacements=[];pendingEdit=null;editId=null;editDraft=null;persistBasket();host.remove();globalTheme.remove();navNodes.forEach(n=>n.remove());oldNav.forEach(btn=>btn.classList.remove('kd-v2-legacy-nav'));root.classList.remove('kd-v2-local');delete root.dataset.kdTheme;}};
}
