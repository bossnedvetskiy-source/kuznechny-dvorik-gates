// Single customer-price calculation used by surveyor and owner quick preview.
// Customer-facing retail tariffs only. Never put private costs or employee wages here.
const round100=v=>Math.ceil((v-1e-9)/100)*100;
// Shared workshop geometry for customer price, owner cost and diagram.
// Outer 60×40 frame, inner 20×20 perimeter, verticals <=1 m and middle rail.
export function getSlidingFrameMaterials(state,wicket=null){
  const w=Number(state.width),h=Number(state.height),hf=h-.06,beam=w>=4.5?7:6;
  const tail=Math.min(w/2,beam-w),full=w+tail,cv=Math.max(0,hf-.08);
  const centerPost=state.centerPost==null?state.frame==='jalousie':state.centerPost===true;
  const station=Math.ceil(w),clearLeft=.04,clearRight=w-.04,innerSegments=[],mid=w/2;
  const tailTop=state.tail==='square'?tail:Math.min(.3,tail);
  let tube60=full+w+cv*2;
  if(state.tail==='square')tube60+=tail+cv+2*Math.hypot(tail,hf);
  else {const top=tailTop;tube60+=top+Math.hypot(tail-top,hf)+Math.hypot((tail+top)/2,hf/2);}
  if(centerPost)tube60+=cv;
  let removedPosts=0;
  const blocked=wicket?.valid?[[wicket.left,wicket.left+wicket.width]]:[];
  if(centerPost)blocked.push([mid-.03,mid+.03]);
  if(state.frame!=='jalousie'){
    const panels=centerPost?[[clearLeft,mid-.04],[mid+.04,clearRight]]:[[clearLeft,clearRight]];
    for(const [a,b] of panels){
      if(b<=a)continue;
      const bays=centerPost?Math.ceil(w/2):station;
      for(let i=0;i<=bays;i++){
        const x=a+(b-a)*i/bays;
        if(wicket?.valid&&x>=wicket.left-.02&&x<=wicket.left+wicket.width+.02){removedPosts++;continue;}
        innerSegments.push({x1:x,y1:.04,x2:x,y2:hf-.04});
      }
    }
    let spans=[[clearLeft,clearRight]];
    for(const [a,b] of blocked)spans=spans.flatMap(([l,r])=>b<=l||a>=r?[[l,r]]:[[l,Math.max(l,a)],[Math.min(r,b),r]].filter(([x,y])=>y>x));
    for(const [l,r] of spans)for(const y of [.04,hf/2,hf-.04])innerSegments.push({x1:l,y1:y,x2:r,y2:y});
  }
  const tube20=innerSegments.reduce((sum,s)=>sum+Math.hypot(s.x2-s.x1,s.y2-s.y1),0);
  return {beam,tail,tailTop,full,hf,cv,station,post:state.frame==='jalousie'?(centerPost?1:0):station-1,centerPost,tube60,tube20,innerSegments,removedPosts};
}
// Existing published retail values, retained for legacy/reference calculators only.
// A private provider must pass every tariff explicitly, never merge with these.
export const SLIDING_REFERENCE_RATES=Object.freeze({
 frame60Stock:2560.2,frame20Stock:816,frameWork:7650,frameFixed:510,paintPerSqM:850,
 sheetPerSqM:720,sheetWork:3000,picketSinglePerM:132,picketDoublePerM:156,
 picketVerticalSingleWork:1300,picketVerticalDoubleWork:1800,picketHorizontalWork:2000,picketScrewEach:2,
 rail6:16000,rail7:17000,stand:12000,bolts:500,installation:7000,automatic:30000,deliveryPerKm:90,
 wicketTube60PerM:330,wicketTube20PerM:120,wicketHingeEach:150,wicketLockSet:1950,wicketStopAndFasteners:450,wicketWork:3400,wicketPaintPerSqM:850,wicketStandardRetail:13000
});
export function validateSlidingRates(input){
 const rates={};
 for(const k of Object.keys(SLIDING_REFERENCE_RATES)){
  const v=input?.[k];
  if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>10000000)throw Error('Нет утверждённого тарифа: '+k);
  rates[k]=v;
 }
 if(rates.wicketStandardRetail<=0)throw Error('Проверьте базовую цену калитки');
 return rates;
}
export function calculateSlidingQuote(state,explicitRates){
const rates=explicitRates===undefined?SLIDING_REFERENCE_RATES:validateSlidingRates(explicitRates);
function wicketPlan(w){
 if(!state.builtInWicket)return null;
 const width=Number(state.builtInWidth),offset=Number(state.builtInOffset);
 const left=state.builtInMode==="left"?offset:state.builtInMode==="right"?w-width-offset:(w-width)/2;
 const right=w-width-left;
 return {width,left,right,valid:Number.isFinite(width)&&width>=.7&&width<=1.2&&Number.isFinite(left)&&left>=.08&&right>=.08};
}
// Customer retail tariff estimates for a 60×40 wicket. These are not cost or wage records.
const WICKET_RETAIL={tube60PerMetre:rates.wicketTube60PerM,tube20PerMetre:rates.wicketTube20PerM,hingeEach:rates.wicketHingeEach,lockSet:rates.wicketLockSet,stopAndFasteners:rates.wicketStopAndFasteners,welding:rates.wicketWork,paintPerSqM:rates.wicketPaintPerSqM};
function wicketEstimate(wicket,hf,paintEnabled,frameType){
 if(!wicket)return null;
 // Continuous bottom rail is retained as the step-over threshold.
 // Add two fixed 60×40 side posts plus the 60×40 door frame.
 const clearHeight=Math.max(0,hf-.12);
 const fixedPosts60=2,hinges=2,locks=1;
 const door60Length=2*(clearHeight+wicket.width);
 const fixed60Length=fixedPosts60*clearHeight;
 const innerPosts20=frameType==="jalousie"?0:2;
 // Inside the wicket door: one middle crossbar for profiled sheet and
 // vertical pickets; a full inner 20×20 frame for horizontal pickets.
 const innerDoor20Length=frameType==="prof"||frameType==="vertical"?Math.max(0,wicket.width-.08):frameType==="horizontal"?2*(Math.max(0,wicket.width-.08)+Math.max(0,clearHeight-.08)):0;
 const inner20Length=innerPosts20*clearHeight+innerDoor20Length;
 const tube60Length=door60Length+fixed60Length;
 const metal60=round100(tube60Length*WICKET_RETAIL.tube60PerMetre);
 const metal20=round100(inner20Length*WICKET_RETAIL.tube20PerMetre);
 const hardware=hinges*WICKET_RETAIL.hingeEach+locks*WICKET_RETAIL.lockSet+WICKET_RETAIL.stopAndFasteners;
 const welding=WICKET_RETAIL.welding;
 const paintArea=tube60Length*.2+inner20Length*.08;
 const paint=paintEnabled?round100(paintArea*WICKET_RETAIL.paintPerSqM):0;
 return {clearHeight,fixedPosts60,innerPosts20,innerDoor20Length,hinges,locks,door60Length,fixed60Length,inner20Length,tube60Length,tubeLength:tube60Length+inner20Length,paintArea,metal60,metal20,hardware,welding,paint,total:metal60+metal20+hardware+welding+paint};
}
function calculate(){
 const w=Number(state.width),h=Number(state.height);const errors=[];
 if(!(w>=.5&&w<=5))errors.push("Ширина проёма: от 0,5 до 5 м.");
 if(!(h>=.5&&h<=3.5))errors.push("Высота: от 0,5 до 3,5 м.");
 const wicket=wicketPlan(w);
 if(wicket&&!wicket.valid)errors.push("Калитка не помещается: оставьте минимум 8 см от каждого края полотна и проверьте ширину/отступ.");
 if(wicket?.valid&&state.centerPost===true&&w/2>=wicket.left-.03&&w/2<=wicket.left+wicket.width+.03)errors.push("Центральная стойка пересекает калитку: отключите стойку или сместите калитку.");
 if(wicket&&state.frame==="jalousie")errors.push("Каркас под жалюзи со встроенной калиткой пока требует согласования.");
 if(wicket&&state.auto)errors.push("Для автоматики необходим датчик закрытия калитки и блокировка движения. Комплектация требует согласования.");
 if(errors.length)return {errors,total:null,geometry:null,wicket};

 const geometry=getSlidingFrameMaterials(state,wicket);
 const {hf,beam,tail,full,post,station,tube60:a,tube20:b}=geometry;
 // All values below are CUSTOMER RETAIL TARIFFS; no supplier costs, employee wages,
 // margin coefficients, profit, or internal accounting data are shipped to surveyors.
 const frame=round100(Math.ceil(a/6)*rates.frame60Stock+Math.ceil(b/6)*rates.frame20Stock+rates.frameWork*Math.max(1,w/4)+rates.frameFixed);
 const paintArea=Math.round((a*.2+b*.08)*100)/100;
 const paint=state.paint?round100(paintArea*rates.paintPerSqM):0;
 let fill=0,fillDescription="";
 if(state.fill&&state.frame!=="jalousie"){
   if(state.frame==="prof"){
     const sheets=Math.ceil(w/1.1);fill=round100(sheets*1.2*hf*rates.sheetPerSqM+rates.sheetWork);fillDescription=sheets+" листов профнастила";
   }else{
     const horizontal=state.frame==="horizontal",dbl=horizontal||state.picket==="double",gap=dbl?.06:.05,cover=horizontal?hf:w;
     const count=Math.ceil((cover+gap)/(.12+gap));const pieces=count+(dbl?Math.max(0,count-1):0),len=horizontal?w:hf;
     const retail=horizontal||dbl?rates.picketDoublePerM:rates.picketSinglePerM,labour=horizontal?rates.picketHorizontalWork:dbl?rates.picketVerticalDoubleWork:rates.picketVerticalSingleWork;
     fill=round100((pieces+2)*len*retail+pieces*(horizontal?6:4)*rates.picketScrewEach+w*labour);
     fillDescription=pieces+" шт. евроштакетника";
   }
 }
 const rail=beam===7?rates.rail7:rates.rail6,stand=state.stand?rates.stand:0,bolts=state.bolts?rates.bolts:0,install=state.install?rates.installation:0,automatic=state.auto?rates.automatic:0,delivery=Math.max(0,Number(state.distance)||0)*rates.deliveryPerKm,discount=Math.max(0,Number(state.discount)||0);
 const wicketQuote=wicketEstimate(wicket,hf,state.paint,state.frame);
 // Calibrate once against a 1.00 m wicket in 1.80 m high gates, with painting.
 // The same fixed supplement is retained when width/height or paint option changes.
 // Standard retail price is 13 000 ₽; size-dependent material/paint changes are dynamic.
 const STANDARD_WICKET_PRICE=rates.wicketStandardRetail;
 const standardWicket={width:1};
 const standardQuote=wicketEstimate(standardWicket,1.8-.06,true,state.frame);
 const fixedSupplement=STANDARD_WICKET_PRICE-standardQuote.total;
 const wicketPrice=wicketQuote?round100(wicketQuote.total+fixedSupplement):0;
 const rows=[["Встроенная калитка (по размерам)",wicketPrice],["Каркас",frame],["Покраска",paint],["Заполнение",fill],["Балка и ролики",rail],["Станина",stand],["Болты",bolts],["Монтаж",install],["Автоматика",automatic],["Доставка",delivery],["Скидка",-discount]];
 const total=errors.length?null:Math.max(0,Math.round(rows.reduce((s,r)=>s+r[1],0)));
 return {errors,total,rows,geometry,wicket,wicketQuote,fillDescription};
}

return calculate();
}
