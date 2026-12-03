module.exports=[957706,a=>{"use strict";function b(a,c="amount"){if(!Number.isSafeInteger(a)||a<0)throw RangeError(`${c} must be a non-negative integer yen value (got ${a})`)}function c(a,c){if(b(a,"pricePerMinute"),!Number.isSafeInteger(c)||c<1)throw RangeError("maxMinutes must be >= 1");return a*c}a.s(["T",0,b,"l",0,c,"D",0,function(a,d,e){b(d,"pricePerMinute");let f=function(a,b){if(!Number.isFinite(a)||a<0)throw RangeError("connectedSeconds must be >= 0");let c=Math.floor(a);return 0===c?0:Math.min(Math.ceil(c/60),b)}(a,e),g=f*d;return{connectedSeconds:Math.floor(a),billedMinutes:f,amount:Math.min(g,c(d,e))}},"Q",0,function(a){return 60*a},"A",0,function(a,c){return b(a),Math.floor(a*c/(1e4+c))},"G",0,function(a,b){let c=Math.max(0,Math.min(a,b??a)),d=[5,10,15,20,30,45,60,90,120,180].filter(a=>a<=c);return c>0&&!d.includes(c)&&d.push(c),d.sort((a,b)=>a-b)},"r",0,function(a,b){return Number.isSafeInteger(a)?a<b.minPricePerMinute?`料金は${b.minPricePerMinute}円以上で設定してください`:a>b.maxPricePerMinute?`料金は${b.maxPricePerMinute}円以下で設定してください`:a%b.priceStep!=0?`料金は${b.priceStep}円単位で設定してください`:null:"料金は整数で入力してください"}])},936238,a=>{"use strict";var b=a.i(351419),c=a.i(664506);function d(a="c",b="cs",c){let e=c?` and not coalesce(ls.status = 'requested' and ls.customer_id = ${c}::uuid, false)`:"";return`(case
    when exists (select 1 from public.call_sessions ls where ls.creator_id = ${a}.id
                 and ls.status in ('requested','ringing','accepted','connecting','active','reconnecting','ending')${e}) then 'busy'
    when ${b}.status in ('online','away','busy') and ${b}.last_heartbeat_at > now() - interval '75 seconds'
      then ${b}.status
    else 'offline' end)`}async function e(a,e){let f=await (0,b.f)(),g=await (0,c.g)(f,`select ${d("c","cs","$2")} as presence
     from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
     where c.id = $1`,[a,e??null]);return g?.presence??"offline"}async function f(){let a=await (0,b.f)();return(await a.query(`update public.creator_status set status = 'offline'
     where status in ('online', 'away', 'busy')
       and (last_heartbeat_at is null or last_heartbeat_at < now() - interval '75 seconds')
     returning creator_id`)).length}a.i(540767),a.s(["C",0,f,"c",0,e,"L",0,d])}];

//# sourceMappingURL=src_18veh3r9c1__b._.js.map