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
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),20000);
    try {
      const res = await fetch(cfg.supabaseUrl+"/functions/v1/attendance-api",{method:"POST",headers:{"Content-Type":"application/json","apikey":cfg.publishableKey,...(session?{Authorization:"Bearer "+session.access_token}:{})},body:JSON.stringify(body),signal:controller.signal});
      const raw = await res.text();
      let data={}; try { data=raw?JSON.parse(raw):{}; } catch { throw new Error("پاسخ سرور قابل خواندن نیست."); }
      if(!res.ok) throw new Error(data.error||"خطا در ارتباط با سرور ("+res.status+")");
      return data;
    } catch (x) {
      if(x?.name==="AbortError") throw new Error("پاسخی از سرور دریافت نشد. ممکن است ثبت انجام شده باشد؛ قبل از تلاش دوباره، از معلم بخواهید گزارش جلسه را بررسی کند.");
      if(x instanceof TypeError) throw new Error("ارتباط با سرور برقرار نشد. اینترنت گوشی را بررسی کنید و از معلم بخواهید وضعیت ثبت را بررسی کند.");
      throw x;
    } finally { clearTimeout(timer); }
  };
  const token = new URLSearchParams(location.search).get("s");
  if(token){ show("studentView"); $("#studentSession").textContent="اطلاعات را برای همین جلسه وارد کنید."; }
  else show("homeView");
  $("#openLogin").onclick=()=>show("loginView");
  $("#passwordForm").onsubmit=async e=>{e.preventDefault();msg($("#loginMsg"),"در حال بررسی رمز عبور…");try{const email=$("#adminEmail").value.trim();const password=$("#adminPassword").value;const {error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;await api({action:"whoami"});show("adminView");await loadSessions();}catch(x){await sb.auth.signOut();const detail=String(x?.message||"خطای نامشخص");msg($("#loginMsg"),"ورود انجام نشد: "+detail,true);}};
  $("#logoutBtn").onclick=async()=>{await sb.auth.signOut();show("homeView");};
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{["create","sessions","report"].forEach(t=>$("#"+t+"Tab").classList.toggle("hidden",t!==b.dataset.tab));if(b.dataset.tab==="sessions")loadSessions();});
  $("#attendanceForm").onsubmit=async e=>{e.preventDefault();const form=e.target,button=form.querySelector('button[type="submit"]'),f=new FormData(form),data=Object.fromEntries(f.entries());button.disabled=true;button.textContent="در حال ثبت…";msg($("#studentMsg"),"در حال ارسال اطلاعات…");try{const r=await api({action:"submit",token,...data});msg($("#studentMsg"),r.status==="late"?"حضور شما با وضعیت تأخیر ثبت شد.":"حضور شما با موفقیت ثبت شد.");form.reset();}catch(x){msg($("#studentMsg"),x.message,true);}finally{button.disabled=false;button.textContent="ثبت حضور";}};
  function jalaliDateTimeToIso(dateText,timeText){
    const digits={"۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9","٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
    const clean=String(dateText||"").replace(/[۰-۹٠-٩]/g,c=>digits[c]).trim();
    const parts=clean.split(/[\\/-]/);
    const clock=String(timeText||"").split(":");
    if(parts.length!==3||clock.length!==2||parts.some(x=>x.trim()===""||!Number.isFinite(Number(x)))||clock.some(x=>x.trim()===""||!Number.isFinite(Number(x))))throw new Error("تاریخ شمسی یا ساعت را به‌درستی وارد کنید.");
    const jy=Number(parts[0]),jm=Number(parts[1]),jd=Number(parts[2]),hh=Number(clock[0]),mm=Number(clock[1]);
    if(jm<1||jm>12||jd<1||jd>(jm<=6?31:jm<=11?30:30)||hh>23||mm>59)throw new Error("تاریخ یا ساعت واردشده معتبر نیست.");
    const fmt=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"numeric",day:"numeric",timeZone:"UTC"});
    let found=null;
    for(let y=jy+620;y<=jy+622&&!found;y++){
      const days=new Date(Date.UTC(y+1,0,1))-new Date(Date.UTC(y,0,1));
      for(let d=0;d<days;d++){
        const date=new Date(Date.UTC(y,0,1+d,12));
        const p=Object.fromEntries(fmt.formatToParts(date).filter(x=>x.type!=="literal").map(x=>[x.type,+x.value]));
        if(p.year===jy&&p.month===jm&&p.day===jd){found=date;break;}
      }
    }
    if(!found)throw new Error("این تاریخ شمسی معتبر نیست.");
    const gy=found.getUTCFullYear(),gm=found.getUTCMonth(),gd=found.getUTCDate();
    // Convert Tehran wall time (UTC+03:30) to an absolute ISO timestamp.
    return new Date(Date.UTC(gy,gm,gd,hh-3,mm-30)).toISOString();
  }

  const jalaliFmt=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"numeric",day:"numeric",timeZone:"UTC"});
  const monthNames=["فروردین","اردیبهشت","خرداد","تیر","مرداد","شهریور","مهر","آبان","آذر","دی","بهمن","اسفند"];
  const faNum=n=>new Intl.NumberFormat("fa-IR").format(n);
  const jalaliParts=date=>Object.fromEntries(jalaliFmt.formatToParts(date).filter(x=>x.type!=="literal").map(x=>[x.type,+x.value]));
  const calendarState={};
  function findJalaliDay(jy,jm,jd){for(let gy=jy+620;gy<=jy+622;gy++){const n=(new Date(Date.UTC(gy+1,0,1))-new Date(Date.UTC(gy,0,1)))/86400000;for(let i=0;i<n;i++){const d=new Date(Date.UTC(gy,0,1+i,12)),p=jalaliParts(d);if(p.year===jy&&p.month===jm&&p.day===jd)return d;}}throw new Error("تاریخ تقویم پیدا نشد");}
  function renderCalendar(prefix,year,month){
    const box=$("#cal-"+prefix);calendarState[prefix]={year,month};const first=findJalaliDay(year,month,1),offset=(first.getUTCDay()+1)%7;
    const days=month<=6?31:month<=11?30:Math.round((findJalaliDay(year+1,1,1)-first)/86400000);
    const weekdays=["ش","ی","د","س","چ","پ","ج"];
    let out='<div class="calendar-head"><button type="button" data-cal-prev="'+prefix+'">‹</button><b>'+monthNames[month-1]+' '+faNum(year)+'</b><button type="button" data-cal-next="'+prefix+'">›</button></div><div class="calendar-grid">'+weekdays.map(x=>'<span class="weekday">'+x+'</span>').join("");
    for(let i=0;i<offset;i++)out+='<span></span>';for(let d=1;d<=days;d++)out+='<button type="button" class="day" data-cal-day="'+prefix+'" data-day="'+d+'">'+faNum(d)+'</button>';
    box.innerHTML=out+'</div>';box.classList.remove("hidden");
  }
  document.querySelectorAll("[data-calendar]").forEach(b=>b.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();const p=b.dataset.calendar,now=jalaliParts(new Date()),f=$("#sessionForm");const y=Number(f.elements[p+"_year"].value)||now.year,m=Number(f.elements[p+"_month"].value)||now.month;document.querySelectorAll(".jalali-calendar").forEach(x=>x.classList.add("hidden"));renderCalendar(p,y,m);}));
  document.addEventListener("click",e=>{const prev=e.target.closest("[data-cal-prev]"),next=e.target.closest("[data-cal-next]"),day=e.target.closest("[data-cal-day]");if(prev||next){const p=(prev||next).dataset[prev?"calPrev":"calNext"],s=calendarState[p];let y=s.year,m=s.month+(prev?-1:1);if(m<1){m=12;y--;}if(m>12){m=1;y++;}renderCalendar(p,y,m);return;}if(day){const p=day.dataset.calDay,d=Number(day.dataset.day),s=calendarState[p],f=$("#sessionForm");f.elements[p+"_year"].value=s.year;f.elements[p+"_month"].value=s.month;f.elements[p+"_day"].value=d;f.elements[p+"_display"].value=faNum(d)+" "+monthNames[s.month-1]+" "+faNum(s.year);$("#cal-"+p).classList.add("hidden");return;}if(!e.target.closest(".jalali-picker"))document.querySelectorAll(".jalali-calendar").forEach(x=>x.classList.add("hidden"));});
  $("#sessionForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target).entries());try{f.starts_at=jalaliDateTimeToIso(f.starts_year+"/"+f.starts_month+"/"+f.starts_day,f.starts_time);f.normal_until=jalaliDateTimeToIso(f.normal_year+"/"+f.normal_month+"/"+f.normal_day,f.normal_time);f.closes_at=jalaliDateTimeToIso(f.closes_year+"/"+f.closes_month+"/"+f.closes_day,f.closes_time);["starts_year","starts_month","starts_day","starts_display","starts_time","normal_year","normal_month","normal_day","normal_display","normal_time","closes_year","closes_month","closes_day","closes_display","closes_time"].forEach(k=>delete f[k]);const r=await api({action:"create",...f});const link=location.origin+location.pathname+"?s="+encodeURIComponent(r.token);$("#newLink").innerHTML="لینک جلسه آماده است:<br><a id='copyLink' href='"+link+"'>"+link+"</a><br><button type='button' id='copyBtn'>کپی لینک</button>";$("#copyBtn").onclick=()=>navigator.clipboard.writeText(link);msg($("#adminMsg"),"جلسه ساخته شد.");e.target.reset();await loadSessions();}catch(x){msg($("#adminMsg"),x.message,true);}};
  async function loadSessions(){try{const r=await api({action:"sessions"});$("#sessionsList").innerHTML="";r.sessions.forEach(s=>{const el=document.createElement("div");el.className="session";el.innerHTML="<b></b><br><span class='muted'></span><br><button>نمایش گزارش</button>";el.querySelector("b").textContent=s.title||s.class_name;el.querySelector("span").textContent=[s.school_name,s.class_name,s.subject_name,formatDateTime(s.starts_at)].filter(Boolean).join(" • ");el.querySelector("button").onclick=()=>loadReport(s.id);$("#sessionsList").append(el);});}catch(x){msg($("#adminMsg"),x.message,true);}}
  async function loadReport(id){try{const r=await api({action:"roster",session_id:id});const rows=r.records;const present=rows.filter(x=>x.status==="present").length,late=rows.filter(x=>x.status==="late").length;let html="<p>حاضر: "+present+" | تأخیر: "+late+" | غایب: در این نسخه فهرست اسمی دانش‌آموزان کلاس برای محاسبه غایبان تعریف نشده است.</p><table><thead><tr><th>نام و نام خانوادگی</th><th>شماره موبایل</th><th>کد ملی</th><th>وضعیت</th><th>زمان ثبت</th></tr></thead><tbody>";rows.forEach(x=>html+="<tr><td>"+escapeHtml(x.first_name+" "+x.last_name)+"</td><td>"+escapeHtml(x.phone||"—")+"</td><td>"+escapeHtml(x.national_id||"ثبت‌های قبلی: موجود نیست")+"</td><td>"+(x.status==="late"?"تأخیر":"حاضر")+"</td><td>"+formatDateTime(x.checked_in_at)+"</td></tr>");html+="</tbody></table><button id='pdfBtn' class='primary'>چاپ / ذخیره PDF</button>";$("#reportContent").innerHTML=html;$("#pdfBtn").onclick=()=>window.print();document.querySelectorAll("[data-tab]").forEach(b=>b.dataset.tab==="report"&&b.click());}catch(x){msg($("#adminMsg"),x.message,true);}}
  function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
})();