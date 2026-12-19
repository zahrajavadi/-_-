import { createClient } from "npm:@supabase/supabase-js@2.90.0";
const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(url, serviceKey, { auth: { persistSession: false } });
const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const out=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const hash=async(s:string)=>{const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(serviceKey),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const b=await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");};
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const encryptionKey=async()=>{
 const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(serviceKey));
 return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
};
const encryptNationalId=async(value:string)=>{
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await encryptionKey();
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(value));
 const packed=new Uint8Array(iv.length+encrypted.byteLength);packed.set(iv);packed.set(new Uint8Array(encrypted),iv.length);
 return b64(packed);
};
const decryptNationalId=async(value:string)=>{
 if(!value)return "";
 const packed=unb64(value),iv=packed.slice(0,12),cipher=packed.slice(12);
 const key=await encryptionKey();
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,cipher);
 return new TextDecoder().decode(plain);
};
const iranId=(s:string)=>{if(!/^\d{10}$/.test(s)||/^([0-9])\1{9}$/.test(s))return false;const n=s.slice(0,9).split("").reduce((a,v,i)=>a+Number(v)*(10-i),0)%11;return Number(s[9])===(n<2?n:11-n);};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return out({error:"روش درخواست نامعتبر است."},405);
 try{
  const b=await req.json();const action=String(b.action||"");
  if(action==="submit"){
   const {data:s}=await db.from("attendance_sessions").select("*").eq("link_token_hash",await hash(String(b.token||""))).maybeSingle();
   if(!s)return out({error:"لینک حضور معتبر نیست."},404);
   const now=new Date();if(now<new Date(s.starts_at))return out({error:"زمان ثبت حضور هنوز شروع نشده است."},403);if(now>=new Date(s.closes_at))return out({error:"شما با تأخیر وارد شدید و مهلت ثبت حضور به پایان رسیده است؛ امکان ثبت حضور وجود ندارد."},403);
   const first=String(b.first_name||"").trim(),last=String(b.last_name||"").trim(),phone=String(b.phone||"").replace(/\D/g,""),nid=String(b.national_id||"").replace(/\D/g,"");
   if(first.length<2||last.length<2||!/^09\d{9}$/.test(phone)||!iranId(nid))return out({error:"اطلاعات واردشده معتبر نیست."},400);
   const status=now<=new Date(s.normal_until)?"present":"late";
   const {error}=await db.from("attendance_records").insert({session_id:s.id,first_name:first,last_name:last,phone,national_id_hash:await hash(nid),national_id_last4:nid.slice(-4),national_id_encrypted:await encryptNationalId(nid),status,checked_in_at:now.toISOString()});
   if(error?.code==="23505")return out({error:"حضور شما قبلاً ثبت شده است."},409);if(error)throw error;
   return out({ok:true,status,checked_in_at:now.toISOString()});
  }
  const auth=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");if(!auth)return out({error:"ابتدا وارد شوید."},401);
  const {data:u,error:ue}=await db.auth.getUser(auth);if(ue||!u.user?.email)return out({error:"ورود معتبر نیست."},401);
  const email=u.user.email.toLowerCase();const {data:allowed}=await db.from("teacher_allowlist").select("email").eq("email",email).maybeSingle();
  if(!allowed)return out({error:"این ایمیل اجازه ورود به پنل معلم را ندارد."},403);
  if(action==="whoami")return out({ok:true,email});
  if(action==="create"){
   const start=new Date(b.starts_at),normal=new Date(b.normal_until),close=new Date(b.closes_at);
   if(![start,normal,close].every(x=>Number.isFinite(x.getTime()))||!(start<normal&&normal<close))return out({error:"زمان‌های جلسه درست نیست."},400);
   const token=crypto.randomUUID()+crypto.randomUUID().replaceAll("-","");
   const {data,error}=await db.from("attendance_sessions").insert({owner_email:email,title:String(b.title||""),school_name:String(b.school_name||""),class_name:String(b.class_name||""),subject_name:String(b.subject_name||""),starts_at:start.toISOString(),normal_until:normal.toISOString(),closes_at:close.toISOString(),link_token_hash:await hash(token)}).select("id,title,school_name,class_name,subject_name,starts_at,normal_until,closes_at,created_at").single();
   if(error)throw error;return out({session:data,token});
  }
  if(action==="sessions"){
   const {data,error}=await db.from("attendance_sessions").select("id,title,school_name,class_name,subject_name,starts_at,normal_until,closes_at,created_at").eq("owner_email",email).order("created_at",{ascending:false});if(error)throw error;return out({sessions:data});
  }
  if(action==="roster"){
   const {data:s}=await db.from("attendance_sessions").select("id,title,school_name,class_name,subject_name,starts_at,normal_until,closes_at").eq("id",b.session_id).eq("owner_email",email).maybeSingle();if(!s)return out({error:"جلسه پیدا نشد."},404);
   const {data,error}=await db.from("attendance_records").select("first_name,last_name,phone,national_id_encrypted,status,checked_in_at").eq("session_id",s.id).order("checked_in_at");if(error)throw error;const records=await Promise.all((data||[]).map(async row=>({first_name:row.first_name,last_name:row.last_name,phone:row.phone,national_id:await decryptNationalId(row.national_id_encrypted),status:row.status,checked_in_at:row.checked_in_at})));return out({session:s,records});
  }
  return out({error:"درخواست ناشناخته است."},400);
 }catch(e){return out({error:e instanceof Error?e.message:"خطای سرور"},400);}
});