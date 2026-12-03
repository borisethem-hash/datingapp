module.exports=[76006,e=>{"use strict";var t=e.i(91097),a=e.i(433963),i=e.i(519193),s=e.i(37870);function r(e="c",t="cs",a){let i=a?` and not coalesce(ls.status = 'requested' and ls.customer_id = ${a}::uuid, false)`:"";return`(case
    when exists (select 1 from public.call_sessions ls where ls.creator_id = ${e}.id
                 and ls.status in ('requested','ringing','accepted','connecting','active','reconnecting','ending')${i}) then 'busy'
    when ${t}.status in ('online','away','busy') and ${t}.last_heartbeat_at > now() - interval '75 seconds'
      then ${t}.status
    else 'offline' end)`}async function n(e,i){let s=await (0,t.f)(),n=await (0,a.g)(s,`select ${r("c","cs","$2")} as presence
     from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
     where c.id = $1`,[e,i??null]);return n?.presence??"offline"}async function c(e){if(0===e.length)return{};let a=await (0,t.f)();return Object.fromEntries((await a.query(`select c.id, ${r()} as presence
     from public.creator_profiles c left join public.creator_status cs on cs.creator_id = c.id
     where c.id in (select (jsonb_array_elements_text($1::jsonb))::uuid)`,[JSON.stringify(e)])).map(e=>[e.id,e.presence]))}async function o(e,r){let c=await (0,t.f)();if("offline"!==r){let t=await (0,a.g)(c,`select (c.status = 'approved' and v.status = 'verified' and p.status = 'active') as ok
       from public.creator_profiles c
       join public.profiles p on p.id = c.user_id
       left join public.verifications v on v.creator_id = c.id
       where c.id = $1`,[e]);if(!t?.ok)throw i.O.forbidden("本人確認とプロフィール審査が完了するまで受付を開始できません");let r=(0,s.d)();if(r)throw i.O.notConfigured(r);if(!await (0,s.n)(c,e))throw i.O.forbidden("報酬の受取口座の登録が完了するまで受付を開始できません")}return await c.query(`insert into public.creator_status (creator_id, status, last_heartbeat_at) values ($1, $2, now())
     on conflict (creator_id) do update set status = excluded.status, last_heartbeat_at = now()`,[e,r]),await c.query("update public.creator_profiles set last_active_at = now() where id = $1",[e]),n(e)}async function u(e){let a=await (0,t.f)();return await a.query(`update public.creator_status set last_heartbeat_at = now()
     where creator_id = $1 and status in ('online', 'away', 'busy')`,[e]),await a.query("update public.creator_profiles set last_active_at = now() where id = $1",[e]),n(e)}async function l(){let e=await (0,t.f)();return(await e.query(`update public.creator_status set status = 'offline'
     where status in ('online', 'away', 'busy')
       and (last_heartbeat_at is null or last_heartbeat_at < now() - interval '75 seconds')
     returning creator_id`)).length}e.s(["C",0,l,"c",0,n,"Z",0,c,"F",0,u,"L",0,r,"B",0,o])}];

//# sourceMappingURL=src_server_services_presence_ts_06s7jmv1o3yed._.js.map