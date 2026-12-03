module.exports=[238393,a=>a.a(async(b,c)=>{try{var d=a.i(351419),e=a.i(664506),f=a.i(243173),g=a.i(507963),h=a.i(957706),i=a.i(936238),j=a.i(540767),k=a.i(110844),l=a.i(489262),m=b([l]);function n(a){return{id:a.id,slug:a.slug,displayName:a.display_name,catchphrase:a.catchphrase,pricePerMinute:a.price_per_minute,ratingAvg:Number(a.rating_avg),ratingCount:a.rating_count,callCount:a.call_count,imageUrl:a.image_url,categories:a.categories??[],presence:a.presence,verified:a.verified,reservable:a.reservable,usesAiContent:a.uses_ai_content,isDemo:a.is_demo,isFavorite:a.is_favorite,createdAt:a.created_at}}function o(a,b){return`
    select c.id, c.slug, c.display_name, c.catchphrase, c.introduction, c.topics, c.price_per_minute,
           c.rating_avg, c.rating_count, c.call_count, c.created_at, c.uses_ai_content, c.is_demo,
           (select i.url from public.creator_images i where i.creator_id = c.id order by i.sort_order, i.created_at limit 1) as image_url,
           (select json_agg(json_build_object('slug', cat.slug, 'name', cat.name) order by cat.sort_order)
              from public.creator_categories cc join public.categories cat on cat.id = cc.category_id
              where cc.creator_id = c.id and cat.is_active) as categories,
           ${(0,i.L)()} as presence,
           true as verified,
           (c.accepts_reservations and exists (select 1 from public.creator_schedules s where s.creator_id = c.id and s.is_available)) as reservable,
           (${a}::uuid is not null and exists (select 1 from public.favorites f where f.user_id = ${a}::uuid and f.creator_id = c.id)) as is_favorite
    from public.creator_profiles c
    join public.verifications v on v.creator_id = c.id and v.status = 'verified'
    join public.profiles p on p.id = c.user_id and p.status = 'active'
    left join public.creator_status cs on cs.creator_id = c.id
    where c.status = 'approved' and (${b}::boolean or c.is_demo = false)
      and (${a}::uuid is null or not exists (
        select 1 from public.blocks bl
        where (bl.blocker_id = ${a}::uuid and bl.blocked_id = c.user_id)
           or (bl.blocker_id = c.user_id and bl.blocked_id = ${a}::uuid)))`}async function p(a){let b=await (0,d.f)(),c=Math.min(Math.max(a.perPage??20,1),60),e=Math.max(a.page??1,1),g=[a.viewerId??null,(0,f.y)().demoMode],h=[];if(a.q&&a.q.trim()){g.push(a.q.trim().toLowerCase().slice(0,50));let b=`$${g.length}`;h.push(`(position(${b} in lower(b.display_name)) > 0 or position(${b} in lower(coalesce(b.catchphrase,''))) > 0
        or position(${b} in lower(coalesce(b.introduction,''))) > 0 or position(${b} in lower(coalesce(b.topics,''))) > 0)`)}a.category&&(g.push(a.category),h.push(`exists (select 1 from public.creator_categories cc join public.categories cat on cat.id = cc.category_id
                        where cc.creator_id = b.id and cat.slug = $${g.length})`)),void 0!==a.minPrice&&(g.push(a.minPrice),h.push(`b.price_per_minute >= $${g.length}`)),void 0!==a.maxPrice&&(g.push(a.maxPrice),h.push(`b.price_per_minute <= $${g.length}`)),a.onlineOnly&&h.push("b.presence = 'online'"),a.reservable&&h.push("b.reservable");let i=h.length?`where ${h.join(" and ")}`:"";g.push(c,(e-1)*c);let j=await b.query(`with b as (${o("$1","$2")})
     select b.*, count(*) over ()::int as total from b ${i}
     order by ${{recommended:"case b.presence when 'online' then 0 when 'busy' then 1 when 'away' then 2 else 3 end, b.rating_avg desc, b.call_count desc, b.created_at desc",rating:"b.rating_avg desc, b.rating_count desc, b.created_at desc",popular:"b.call_count desc, b.rating_count desc, b.created_at desc",new:"b.created_at desc",price_asc:"b.price_per_minute asc, b.rating_avg desc"}[a.sort??"recommended"]}, b.id
     limit $${g.length-1} offset $${g.length}`,g);return{items:j.map(n),total:j[0]?.total??0,page:e,perPage:c}}async function q(a,b){return(await p({onlineOnly:!0,sort:"rating",perPage:a,viewerId:b})).items}async function r(a,b){return(await p({sort:"popular",perPage:a,viewerId:b})).items}async function s(a,b){return(await p({sort:"new",perPage:a,viewerId:b})).items}async function t(a){let b=await (0,d.f)();return(await b.query(`with b as (${o("$1","$2")})
     select b.* from b join public.favorites f on f.creator_id = b.id and f.user_id = $1
     order by f.created_at desc`,[a,(0,f.y)().demoMode])).map(n)}async function u(a,b){let c=await (0,d.f)(),g=await (0,e.g)(c,`select c.*, ${(0,i.L)()} as presence,
            ($2::uuid is not null and exists (select 1 from public.blocks b where b.blocker_id = $2::uuid and b.blocked_id = c.user_id)) as blocked_by_viewer,
            ($2::uuid is not null and exists (select 1 from public.blocks b where b.blocker_id = c.user_id and b.blocked_id = $2::uuid)) as blocked_viewer, coalesce(v.status, 'unverified') as verification_status,
            v.status = 'verified' as verified, p.status as account_status,
            (c.accepts_reservations and exists (select 1 from public.creator_schedules s where s.creator_id = c.id and s.is_available)) as reservable,
            ($2::uuid is not null and exists (select 1 from public.favorites f where f.user_id = $2::uuid and f.creator_id = c.id)) as is_favorite,
            null::text as image_url,
            (select json_agg(json_build_object('slug', cat.slug, 'name', cat.name) order by cat.sort_order)
               from public.creator_categories cc join public.categories cat on cat.id = cc.category_id
               where cc.creator_id = c.id and cat.is_active) as categories
     from public.creator_profiles c
     join public.profiles p on p.id = c.user_id
     left join public.verifications v on v.creator_id = c.id
     left join public.creator_status cs on cs.creator_id = c.id
     where c.slug = $1 and ($3::boolean or c.is_demo = false)`,[a,b?.id??null,(0,f.y)().demoMode]);if(!g)return null;let h="approved"===g.status&&"verified"===g.verification_status&&"active"===g.account_status,k=b?.id===g.user_id;if(!h&&!k&&!b?.isStaff)return null;let[l,m]=await Promise.all([c.query("select id, url, width, height, is_ai_generated from public.creator_images where creator_id = $1 order by sort_order, created_at",[g.id]),c.query(`select day_of_week, start_minute, end_minute from public.creator_schedules
       where creator_id = $1 and kind = 'weekly' and is_available order by day_of_week, start_minute`,[g.id])]);return{...n({...g,image_url:l[0]?.url??null}),userId:g.user_id,introduction:g.introduction,topics:g.topics,availableHoursNote:g.available_hours_note,notes:g.notes,aiDisclosure:g.ai_disclosure,images:l.map(a=>({id:a.id,url:a.url,width:a.width,height:a.height,isAiGenerated:a.is_ai_generated})),weekly:m.map(a=>({dayOfWeek:a.day_of_week,startMinute:a.start_minute,endMinute:a.end_minute})),lastActiveAt:g.last_active_at,totalCallSeconds:Number(g.total_call_seconds),status:g.status,isPublic:h,acceptsReservations:g.accepts_reservations,callable:h&&null===(0,j.d)()&&await (0,j.n)(c,g.id),blockedByViewer:g.blocked_by_viewer,blockedViewer:g.blocked_viewer}}async function v(a){let b=await (0,d.f)();return(0,e.g)(b,`select c.id, c.user_id, c.slug, c.display_name, c.price_per_minute, c.status, c.accepts_reservations, c.is_demo,
            v.status as verification_status, p.status as account_status,
            (select i.url from public.creator_images i where i.creator_id = c.id order by i.sort_order limit 1) as image_url
     from public.creator_profiles c
     join public.profiles p on p.id = c.user_id
     left join public.verifications v on v.creator_id = c.id
     where c.id = $1 and ($2::boolean or c.is_demo = false)`,[a,(0,f.y)().demoMode])}async function w(a,b=1,c=10){let e=await (0,d.f)(),g=await e.query(`select r.id, r.rating, r.body, r.created_at, pc.nickname, r.is_demo, count(*) over ()::int as total
     from public.reviews r join public.public_profile_cards pc on pc.id = r.customer_id
     where r.creator_id = $1 and r.status = 'published' and ($4::boolean or r.is_demo = false)
     order by r.created_at desc limit $2 offset $3`,[a,c,(b-1)*c,(0,f.y)().demoMode]);return{items:g,total:g[0]?.total??0}}async function x(){return(await (0,d.f)()).query("select id, slug, name, description, icon, sort_order, is_active from public.categories where is_active order by sort_order, name")}async function y(a){let b=await (0,d.f)();return(0,e.g)(b,"select id, slug, name, description from public.categories where slug = $1 and is_active",[a])}async function z(a){let b=await (0,d.f)(),c=await (0,e.Z)(b,"select * from public.creator_profiles where id = $1",[a]),f=await b.query("select category_id from public.creator_categories where creator_id = $1",[a]),g=await b.query("select id, url, sort_order, is_ai_generated from public.creator_images where creator_id = $1 order by sort_order, created_at",[a]);return{profile:c,categoryIds:f.map(a=>a.category_id),images:g}}async function A(a,b){let c=await (0,d.f)();try{await c.tx(async c=>{let d=await (0,e.Z)(c,"select status from public.creator_profiles where id = $1 for update",[a]),f="rejected"===d.status?"pending_review":d.status;for(let d of(await c.query(`update public.creator_profiles set display_name = $2, slug = $3, catchphrase = $4, introduction = $5, topics = $6,
                available_hours_note = $7, notes = $8, accepts_reservations = $9, uses_ai_content = $10, ai_disclosure = $11,
                status = $12
         where id = $1`,[a,b.displayName,b.slug,b.catchphrase,b.introduction,b.topics,b.availableHoursNote,b.notes,b.acceptsReservations,b.usesAiContent,b.usesAiContent?b.aiDisclosure:null,f]),await c.query("delete from public.creator_categories where creator_id = $1",[a]),b.categoryIds.slice(0,5)))await c.query(`insert into public.creator_categories (creator_id, category_id)
           select $1, id from public.categories where id = $2 and is_active on conflict do nothing`,[a,d])})}catch(a){if((0,g.h)(a)===g.g)throw g.O.conflict("このURL（スラッグ）は既に使われています");throw a}}async function B(a,b){let c=await (0,k.e)(),e=(0,h.r)(b,c);if(e)throw g.O.invalid(e);let f=await (0,d.f)();await f.query("update public.creator_profiles set price_per_minute = $2 where id = $1",[a,b])}async function C(a){return(await (0,d.f)()).query(`select id, kind, day_of_week, date, start_minute, end_minute, is_available from public.creator_schedules
     where creator_id = $1 and (kind = 'weekly' or date >= (now() at time zone 'Asia/Tokyo')::date)
     order by kind desc, day_of_week, date, start_minute`,[a])}async function D(a,b){for(let a of b)if(a.endMinute<=a.startMinute)throw g.O.invalid("終了時刻は開始時刻より後にしてください");let c=await (0,d.f)();await c.tx(async c=>{for(let d of(await c.query("delete from public.creator_schedules where creator_id = $1 and kind = 'weekly'",[a]),b.slice(0,50)))await c.query(`insert into public.creator_schedules (creator_id, kind, day_of_week, start_minute, end_minute, is_available)
         values ($1, 'weekly', $2, $3, $4, true)`,[a,d.dayOfWeek,d.startMinute,d.endMinute])})}async function E(a,b){if(b.endMinute<=b.startMinute)throw g.O.invalid("終了時刻は開始時刻より後にしてください");let c=await (0,d.f)();await c.query(`insert into public.creator_schedules (creator_id, kind, date, start_minute, end_minute, is_available)
     values ($1, 'date', $2::date, $3, $4, $5)`,[a,b.date,b.startMinute,b.endMinute,b.isAvailable])}async function F(a,b){let c=await (0,d.f)();await c.query("delete from public.creator_schedules where id = $1 and creator_id = $2",[b,a])}[l]=m.then?(await m)():m,a.s(["k",0,15,"Q",0,E,"f",0,F,"e",0,y,"c",0,u,"g",0,v,"z",0,C,"x",0,z,"i",0,x,"d",0,t,"I",0,s,"R",0,q,"H",0,r,"_",0,w,"j",0,D,"N",0,p,"B",0,B,"G",0,A]),c()}catch(a){c(a)}},!1)];

//# sourceMappingURL=src_server_services_creators_ts_0_nl2j6t7mqzj._.js.map