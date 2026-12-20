import { createClient } from "npm:@supabase/supabase-js@2.90.0";
const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(url, serviceKey, { auth: { persistSession: false } });
const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const out=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const hash=async(s:string)=>{const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(serviceKey),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const b=await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");};
const clean=(v:unknown,max=500)=>String(v??"").trim().slice(0,max);
const allowedPlatforms=["شاد","سروش","روبیکا","اسکای‌روم","بله","گوگل میت","ایتا","سایر","فاقد دسترسی"];
const qualities=["مطلوب","نسبتاً مطلوب","متوسط","نامطلوب"];
const yesNo=(v:unknown)=>v===true?true:v===false?false:null;
const validTrack=(v:unknown)=>v==="first"||v==="second";
const allowedGrades=(track:string)=>track==="first"?["7","8","9"]:["10","11","12"];
async function admin(req:Request){
 const bearer=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!bearer)throw new Error("ابتدا وارد پنل مدیریت شوید.");
 const {data:u,error}=await db.auth.getUser(bearer);
 if(error||!u.user?.email)throw new Error("ورود معتبر نیست.");
 const email=u.user.email.toLowerCase();
 const {data:ok}=await db.from("teacher_allowlist").select("email").eq("email",email).maybeSingle();
 if(!ok)throw new Error("این حساب اجازه ورود به پنل اطلس را ندارد.");
 return email;
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return out({error:"روش درخواست نامعتبر است."},405);
 try{
  const b=await req.json();const action=clean(b.action,60);
  if(action==="link_info"){
   const token=clean(b.token,300);
   const {data:link,error}=await db.from("atlas_manager_links").select("report_date,active,track").eq("token_hash",await hash(token)).maybeSingle();
   if(error)throw error;if(!link||!link.active)return out({error:"لینک گزارش معتبر یا فعال نیست."},404);
   return out({report_date:link.report_date,track:link.track||"second"});
  }
  if(action==="submit_report"){
   const token=clean(b.token,300);
   const {data:link,error:le}=await db.from("atlas_manager_links").select("id,report_date,active,track").eq("token_hash",await hash(token)).maybeSingle();
   if(le)throw le;if(!link||!link.active)return out({error:"لینک گزارش معتبر یا فعال نیست."},404);
   const track=link.track||"second";
   const school=clean(b.school_name,200),manager=clean(b.manager_name,150),phone=clean(b.manager_phone,40);
   if(!school||!manager||!phone)return out({error:"نام مدرسه، نام مدیر و شماره تماس مدیر را کامل کنید."},400);
   const platforms=Array.isArray(b.platforms)?b.platforms.filter((x:unknown)=>allowedPlatforms.includes(String(x))).map(String):[];
   const grades=Array.isArray(b.grades)?b.grades.filter((g:Record<string,unknown>)=>allowedGrades(track).includes(String(g.grade))).map((g:Record<string,unknown>)=>({grade:String(g.grade),total:g.total===""||g.total==null?null:Number(g.total),present:g.present===""||g.present==null?null:Number(g.present),absent:g.absent===""||g.absent==null?null:Number(g.absent),no_access:g.no_access===""||g.no_access==null?null:Number(g.no_access)})):[];
   const num=(v:unknown)=>v===""||v==null?null:Number(v);
   const phoneKey=phone.replace(/\D/g,"").replace(/^0098/,"0").replace(/^98/,"0");
   if(phoneKey.length<10)return out({error:"شماره تماس مدیر معتبر نیست."},400);
   const {error:claimError}=await db.from("atlas_submission_claims").insert({report_date:link.report_date,phone_key:phoneKey,track});
   if(claimError){if(claimError.code==="23505")return out({error:"با این شماره تماس، برای این مقطع و تاریخ قبلاً گزارش ارسال شده است."},409);throw claimError;}
   const row={
    report_date:link.report_date,track,school_name:school,manager_name:manager,manager_phone:phone,
    class_start_time:clean(b.class_start_time,10)||null,class_end_time:clean(b.class_end_time,10)||null,
    platforms,grades,teachers_total:num(b.teachers_total),teachers_present:num(b.teachers_present),teachers_absent:num(b.teachers_absent),
    teachers_on_time:yesNo(b.teachers_on_time),student_attendance_done:yesNo(b.student_attendance_done),
    student_attendance_percentage:num(b.student_attendance_percentage),quality:qualities.includes(String(b.quality))?String(b.quality):null,
    class_as_scheduled:yesNo(b.class_as_scheduled),content_delivered:yesNo(b.content_delivered),
    interaction_possible:yesNo(b.interaction_possible),technical_issues:yesNo(b.technical_issues),
    notes:clean(b.notes,3000)||null,link_id:link.id
   };
   const {data,error}=await db.from("atlas_reports").insert(row).select("id,school_name,report_date,track,submitted_at").single();
   if(error){await db.from("atlas_submission_claims").delete().eq("report_date",link.report_date).eq("phone_key",phoneKey).eq("track",track);throw error;}
   return out({ok:true,report:data});
  }
  const email=await admin(req);
  if(action==="whoami")return out({ok:true,email});
  if(action==="diagnostics"){
   const started=Date.now();
   const [reports,firstReports,secondReports,links,firstLinks,secondLinks,lastReport]=await Promise.all([
    db.from("atlas_reports").select("id",{count:"exact",head:true}),
    db.from("atlas_reports").select("id",{count:"exact",head:true}).eq("track","first"),
    db.from("atlas_reports").select("id",{count:"exact",head:true}).eq("track","second"),
    db.from("atlas_manager_links").select("id",{count:"exact",head:true}),
    db.from("atlas_manager_links").select("id",{count:"exact",head:true}).eq("track","first"),
    db.from("atlas_manager_links").select("id",{count:"exact",head:true}).eq("track","second"),
    db.from("atlas_reports").select("submitted_at,track").order("submitted_at",{ascending:false}).limit(1).maybeSingle()
   ]);
   const errors=[reports.error,firstReports.error,secondReports.error,links.error,firstLinks.error,secondLinks.error,lastReport.error].filter(Boolean).map(e=>e!.message);
   return out({
    ok:errors.length===0,service:"atlas-api",checked_at:new Date().toISOString(),
    server:{runtime:"Deno",version:Deno.version.deno,elapsed_ms:Date.now()-started},
    database:{connected:errors.length===0,reports_total:reports.count??null,reports_first:firstReports.count??null,reports_second:secondReports.count??null,links_total:links.count??null,links_first:firstLinks.count??null,links_second:secondLinks.count??null,last_report_at:lastReport.data?.submitted_at??null,last_report_track:lastReport.data?.track??null},
    errors
   });
  }
  if(action==="generate_link"){
   const date=clean(b.report_date,10),track=validTrack(b.track)?b.track:"";
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return out({error:"تاریخ گزارش معتبر نیست."},400);
   if(!track)return out({error:"مقطع تحصیلی مشخص نشده است."},400);
   const token=crypto.randomUUID()+crypto.randomUUID().replaceAll("-","");
   const {data,error}=await db.from("atlas_manager_links").insert({report_date:date,track,token_hash:await hash(token)}).select("id,report_date,track,created_at").single();
   if(error)throw error;
   return out({link:data,token});
  }
  if(action==="links"){
   const track=validTrack(b.track)?b.track:"second";
   const {data,error}=await db.from("atlas_manager_links").select("id,report_date,track,active,created_at").eq("track",track).order("created_at",{ascending:false}).limit(100);
   if(error)throw error;return out({links:data||[]});
  }
  if(action==="reports"){
   const date=clean(b.report_date,10),track=validTrack(b.track)?b.track:"second";
   let q=db.from("atlas_reports").select("*").eq("track",track).order("submitted_at",{ascending:false}).limit(1000);
   if(date)q=q.eq("report_date",date);
   const {data,error}=await q;if(error)throw error;return out({reports:data||[]});
  }
  return out({error:"درخواست ناشناخته است."},400);
 }catch(e){return out({error:e instanceof Error?e.message:"خطای سرور"},400);}
});