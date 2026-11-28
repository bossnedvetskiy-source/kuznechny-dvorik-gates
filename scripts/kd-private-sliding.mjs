// Closed runtime only. No tariff defaults; no live endpoint.
import {normalizeBasketDraft} from '../surveyor-app/v2-basket-input.js';
import {slidingQuoteMm} from '../surveyor-app/v2-product-editor.js';
import {validateSlidingRates} from '../surveyor-app/sliding-gates/pricing.js';
export function privateSlidingQuote(input,bundle){
 if(bundle?.kind!=='sliding'||bundle.approved!==true||bundle.policy!=='sliding-retail-v1'||typeof bundle.revision!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(bundle.revision))throw Error('Нет утверждённого набора тарифов откатных ворот');
 const d=normalizeBasketDraft('sliding',input),rates=validateSlidingRates(bundle.rates);
 // Delivery and discount belong to a separately approved order-level calculation.
 if(Number(d.distance)!==0||Number(d.discount)!==0)throw Error('Доставка и скидка согласовываются отдельно по заказу');
 if(d.frame==='jalousie'&&d.fill)throw Error('Уточните комплектацию жалюзи: рассчитывается только каркас');
 const q=slidingQuoteMm(d,rates);
 if(q.errors.length||!q.geometry||q.total===null)throw Error(q.errors.join(' ')||'Проверьте размеры');
 const values=q.rows.map(row=>row[1]);
 if(values.length!==11||!values.every(x=>Number.isFinite(x)&&x>=0))throw Error('Некорректные составляющие цены');
 const [wicket,frame,paint,fill,rail,stand,bolts,mount,automatic]=values;
 const total=Math.round(wicket+frame+paint+fill+rail+stand+bolts+mount+automatic);
 const installation=Math.round(mount),product=total-installation;
 if(!Number.isSafeInteger(total)||total<=0||product<0||installation<0||total!==q.total)throw Error('Не сходится цена');
 return {version:1,kind:'sliding',tariffRevision:bundle.revision,configuration:d,prices:{product,posts:0,installation,link:0,total},deliveryPending:true,canIssue:false,canReleaseProduction:false};
}
