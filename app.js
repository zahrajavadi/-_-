(() => {
  const cfg = window.HOZOR_CONFIG || {};
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.publishableKey);
  const $ = (s) => document.querySelector(s);
  const show = (id) => { ["studentView","loginView","adminView","homeView"].forEach(x=>$("#"+x).classList.add("hidden")); if(id) $("#"+id).classList.remove("hidden"); };
  const msg = (el, text, bad=false) => { el.textContent=text; el.style.color=bad?"#b42318":"#176b58"; };
  const formatDateTime = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      timeZone: "Asia/Tehran"
    }).format(date);
  };
  const api = async (body) => {
    const {data:{session}} = await sb.auth.getSession();
    const res = await fetch(cfg.supabaseUrl+"/functions/v1/attendance-api",{method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.publishableKey,...(session?{Authorization:"Bearer "+session.access_token}:{})},body:JSON.stringify(body)});
    const data = await res.json(); if(!res.ok) throw new Error(data.error||"خطا در ارتباط با سرور"); return data;
  };
  const token = new URLSearchParams(location.search).get("s");
  if(token){ show("studentView"); $("#studentSession").textContent="اطلاعات را برای همین جلسه وارد کنید."; }
  else show("homeView");
  $("#openLogin").onclick=()=>show("loginView");
  $("#passwordForm").onsubmit=async e=>{e.preventDefault();msg($("#loginMsg"),"در حال بررسی رمز عبور…");try{const email=$("#adminEmail").value.trim();const password=$("#adminPassword").value;const {error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;await api({action:"whoami"});show("adminView");await loadSessions();}catch(x){await sb.auth.signOut();msg($("#loginMsg"),"ورود انجام نشد؛ ایمیل یا رمز عبور درست نیست، یا حساب مدیر هنوز تأیید نشده است.",true);}};
  $("#logoutBtn").onclick=async()=>{await sb.auth.signOut();show("homeView");};
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{["create","sessions","report"].forEach(t=>$("#"+t+"Tab").classList.toggle("hidden",t!==b.dataset.tab));if(b.dataset.tab==="sessions")loadSessions();});
  $("#attendanceForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const data=Object.fromEntries(f.entries());msg($("#studentMsg"),"در حال ثبت حضور…");try{const r=await api({action:"submit",token,...data});msg($("#studentMsg"),r.status==="late"?"حضور شما با وضعیت تأخیر ثبت شد.":"حضور شما با موفقیت ثبت شد.");e.target.reset();}catch(x){msg($("#studentMsg"),x.message,true);}};
  $("#sessionForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target).entries());for(const k of ["starts_at","normal_until","closes_at"])f[k]=new Date(f[k]).toISOString();try{const r=await api({action:"create",...f});const link=location.origin+location.pathname+"?s="+encodeURIComponent(r.token);$("#newLink").innerHTML="لینک جلسه آماده است:<br><a id='copyLink' href='"+link+"'>"+link+"</a><br><button type='button' id='copyBtn'>کپی لینک</button>";$("#copyBtn").onclick=()=>navigator.clipboard.writeText(link);msg($("#adminMsg"),"جلسه ساخته شد.");e.target.reset();await loadSessions();}catch(x){msg($("#adminMsg"),x.message,true);}};
  async function loadSessions(){try{const r=await api({action:"sessions"});$("#sessionsList").innerHTML="";r.sessions.forEach(s=>{const el=document.createElement("div");el.className="session";el.innerHTML="<b></b><br><span class='muted'></span><br><button>نمایش گزارش</button>";el.querySelector("b").textContent=s.title||s.class_name;el.querySelector("span").textContent=[s.school_name,s.class_name,s.subject_name,formatDateTime(s.starts_at)].filter(Boolean).join(" • ");el.querySelector("button").onclick=()=>loadReport(s.id);$("#sessionsList").append(el);});}catch(x){msg($("#adminMsg"),x.message,true);}}
  async function loadReport(id){try{const r=await api({action:"roster",session_id:id});const rows=r.records;const present=rows.filter(x=>x.status==="present").length,late=rows.filter(x=>x.status==="late").length;let html="<p>حاضر: "+present+" | تأخیر: "+late+" | غایب: در این نسخه فهرست اسمی دانش‌آموزان کلاس برای محاسبه غایبان تعریف نشده است.</p><table><thead><tr><th>نام و نام خانوادگی</th><th>وضعیت</th><th>زمان ثبت</th></tr></thead><tbody>";rows.forEach(x=>html+="<tr><td>"+escapeHtml(x.first_name+" "+x.last_name)+"</td><td>"+(x.status==="late"?"تأخیر":"حاضر")+"</td><td>"+formatDateTime(x.checked_in_at)+"</td></tr>");html+="</tbody></table><button id='pdfBtn' class='primary'>چاپ / ذخیره PDF</button>";$("#reportContent").innerHTML=html;$("#pdfBtn").onclick=()=>window.print();document.querySelectorAll("[data-tab]").forEach(b=>b.dataset.tab==="report"&&b.click());}catch(x){msg($("#adminMsg"),x.message,true);}}
  function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
})();