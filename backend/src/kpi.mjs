const DAY=86400000, MIN=60000;
export function timestamp(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/.test(v)) return NaN;
 const base=v.slice(0,19), check=new Date(base+'Z');
 if(!Number.isFinite(+check)||check.toISOString().slice(0,19)!==base)return NaN;
 return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(v)?v:v+'Z');
}
const groups=(rows,key)=>{const m=new Map();for(const r of rows){const k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
export function validateChronology({tickets,events}){
 const errors=[], err=(file,row,reason)=>errors.push({file,row,reason});
 const indexed=events.map((e,i)=>({...e,row:e._row??i+2}));
 const by=groups(indexed,e=>e.ticket_id);
 for(const [i,t] of tickets.entries()){
  const row=t._row??i+2,c=timestamp(t.created_at), es=by.get(t.ticket_id)??[];
  if(!Number.isFinite(c))err('tickets.csv',row,'Некорректное время создания');
  const seen=new Set();
  for(const e of es){const n=timestamp(e.ts),k=JSON.stringify([e.event,n]);if(!Number.isFinite(n))err('events.csv',e.row,'Некорректное ISO-время');else if(n<c)err('events.csv',e.row,'Событие раньше создания');if(seen.has(k))err('events.csv',e.row,'Дубликат события');seen.add(k);}
  const r=es.filter(e=>e.event==='first_response'),z=es.filter(e=>e.event==='resolved');
  for(const list of [r,z])for(const e of list.slice(1))err('events.csv',e.row,`Повтор ${e.event}`);
  if(z.length&&r.length!==1)err('tickets.csv',row,'Для решённой заявки нужен один first_response');
  if(z.length&&r.length&&timestamp(z[0].ts)<timestamp(r[0].ts))err('events.csv',z[0].row,'Решение раньше первого ответа');
  if(t.closed_at){const close=timestamp(t.closed_at);if(!Number.isFinite(close)||close<c||z.length!==1||timestamp(z[0].ts)!==close)err('tickets.csv',row,'closed_at не совпадает с единственным resolved');}
  else if(z.length)err('tickets.csv',row,'Есть resolved, но closed_at пуст');
  for(const e of es.filter(e=>e.event==='assigned'))if(z.length&&timestamp(e.ts)>timestamp(z[0].ts))err('events.csv',e.row,'Назначение после решения');
 }
 return errors;
}
const avg=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
const med=a=>{if(!a.length)return null;const b=[...a].sort((x,y)=>x-y),i=Math.floor(b.length/2);return b.length%2?b[i]:(b[i-1]+b[i])/2;};
const dateDay=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('Дата: YYYY-MM-DD');const n=timestamp(d+'T00:00:00');if(!Number.isFinite(n))throw Error('Некорректная дата');return n;};
export function calculateReport(data,filters={}){
 const {tickets,events,sla_targets}=data;
 const errors=validateChronology(data);if(errors.length)throw Object.assign(Error('Ошибки хронологии'),{errors});
 const ts=tickets.map(t=>timestamp(t.created_at));
 const start=filters.from?dateDay(filters.from):ts.length?Math.floor(Math.min(...ts)/DAY)*DAY:0;
 const end=filters.to?dateDay(filters.to)+DAY:ts.length?Math.floor(Math.max(...ts)/DAY)*DAY+DAY:start+DAY;
 if(end<=start)throw Error('Начало периода позже окончания');
 const days=(end-start)/DAY, by=groups(events,e=>e.ticket_id), targets=new Map(sla_targets.map(t=>[t.priority,t]));
 const details=tickets.filter(t=>timestamp(t.created_at)>=start&&timestamp(t.created_at)<end&&['queue','assignee','priority'].every(k=>!filters[k]||t[k]===filters[k])).map(t=>{
  const es=by.get(t.ticket_id)??[], c=timestamp(t.created_at), r=es.find(e=>e.event==='first_response'),z=es.find(e=>e.event==='resolved'), a=es.filter(e=>e.event==='assigned').map(e=>timestamp(e.ts)), target=targets.get(t.priority);
  if(!target)throw Error('Нет норматива '+t.priority);
  const rt=Number(target.resp_minutes_target),zt=Number(target.resolve_minutes_target);if(!Number.isFinite(rt)||!Number.isFinite(zt)||rt<0||zt<0||target.resp_minutes_target===''||target.resolve_minutes_target==='')throw Error('Некорректный норматив');
  const response=r?(timestamp(r.ts)-c)/MIN:null,resolve=z?(timestamp(z.ts)-c)/MIN:null;
  const eligible=!!(r&&z), rb=eligible&&response>rt,zb=eligible&&resolve>zt;
  const lo=a.length?Math.max(start,Math.min(...a)):null,hi=z?Math.min(end,timestamp(z.ts)):end;
  // Calendar days intersecting [assignment, resolution); open tickets through period end.
  const active_days=lo!==null&&hi>lo?Math.ceil(hi/DAY)-Math.floor(lo/DAY):0;
  return {...t,response_minutes:response,resolve_minutes:resolve,resp_minutes_target:rt,resolve_minutes_target:zt,sla_eligible:eligible,breach:eligible?rb||zb:null,breach_type:rb&&zb?'Оба срока':rb?'Реакция':zb?'Решение':null,active_days,events:es};
 });
 function summarize(a){const r=a.map(t=>t.response_minutes).filter(x=>x!==null),z=a.map(t=>t.resolve_minutes).filter(x=>x!==null),eligible=a.filter(t=>t.sla_eligible).length,breaches=a.filter(t=>t.breach).length;return {count:a.length,resolved:z.length,active:a.length-z.length,resp_avg:avg(r),resp_median:med(r),resolve_avg:avg(z),resolve_median:med(z),sla_eligible:eligible,breaches,breach_rate:eligible?100*breaches/eligible:null,load_avg:a.reduce((s,t)=>s+t.active_days,0)/days};}
 const group=k=>Array.from(groups(details,t=>t[k]),([name,a])=>({[k]:name,...summarize(a)}));
 const table=Array.from(groups(details,t=>JSON.stringify([t.queue,t.priority])),([key,a])=>{const [queue,priority]=JSON.parse(key);return {queue,priority,...summarize(a)};});
 return {period:{from:new Date(start).toISOString().slice(0,10),to:new Date(end-DAY).toISOString().slice(0,10),days},summary:summarize(details),by_priority:group('priority'),by_queue:group('queue'),by_assignee:group('assignee'),table,details,violations:details.filter(t=>t.breach),empty:!details.length};
}
