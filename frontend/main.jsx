import {Side,Theme,Fields,upload} from "./Market"
import {Bell,SlidersHorizontal} from "lucide-react"
import Admin from "./Admin"
import React,{useEffect,useState} from "react"
import {createRoot} from "react-dom/client"
import {Camera, Watch, Disc3, Gavel, Clock3, Heart, Search, Plus, X, Package, ChartColumn, ArrowDown, CircleHelp, ChevronDown, LayoutGrid, UserRound, ArrowDownWideNarrow} from "lucide-react"
import "./style.css"

const money=n=>Number(n).toLocaleString("tr-TR")+" TL"
const timer=t=>[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(v=>String(v).padStart(2,"0")).join(":")
async function api(path,body,method=body?"POST":"GET"){
  const r=await fetch("/api/"+path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
  const data=await r.json()
  if(!r.ok) throw Object.assign(Error(typeof data.detail==="string"?data.detail:"Formdaki değerleri kontrol edin."),{status:r.status})
  return data
}

const categories={Teknoloji:Camera,Koleksiyon:Watch,Müzik:Disc3}
const collection=[
  "Kablosuz Kulak Üstü Kulaklık","Klasik Spor Otomobil Maketi","Sunburst Elektro Gitar",
  "Mini Kameralı Drone","Roma Rakamlı Cep Saati","Retro Bluetooth Hoparlör",
  "Taşınabilir Oyun Konsolu","Pirinç Ayaklı Dünya Küresi","25 Tuşlu MIDI Klavye"
]
function Lot({item,me,now,online,run,open,inspect,expanded}){
  const {id,title,category,price,step,deadline,total,history,product_id}=item
  const photo=item.seller_id===3?collection.indexOf(title):-1
  const [zoom,enlarge]=useState(false)
  const Icon=categories[category]||Package
  const [value,setValue]=useState("")
  const left=Math.ceil((deadline-now)/1000)
  const fav=me?.favorites.includes(product_id)
  const own=me?.own.includes(id)
  const won=me?.won.includes(id)
  const minimum=price+step
  const upcoming=item.start>now
  function offer(e){
    e.preventDefault()
    if(!me)return open("Giriş yap")
    run(async()=>{
      await api("auctions/"+id+"/bids",{amount:Number(value||minimum)})
      setValue("")
    },"Teklifiniz kaydedildi.")
  }
  return <article>
    {!expanded&&<div className="art" onClick={()=>inspect?inspect(id):enlarge(true)}>
      {item.details.photos?.length?<img className="cover" src={"/api/images/"+item.details.photos[0]} alt={title}/>:<>
      {product_id<=3?<div className={"photo product"+product_id} role="img" aria-label={title+" temsili görsel"}/>:photo>=0?<div className="photo collection" style={{backgroundPosition:(photo%3)*50+"% "+Math.floor(photo/3)*50+"%"}} role="img" aria-label={title+" temsili görsel"}/>:<Icon size={76} strokeWidth={1.2}/>}</>}
      <button className="heart" aria-label={fav?"Favorilerden çıkar":"Favorilere ekle"} aria-pressed={!!fav} onClick={e=>{e.stopPropagation();return me?
        run(()=>api("favorites/"+product_id+"?enabled="+!fav,undefined,"PUT")):open("Giriş yap")}}>
        <Heart size={19} fill={fav?"currentColor":"none"}/></button>
      <span className={left>0&&left<3600?"timer urgent":"timer"}><Clock3 size={15}/>{upcoming?"Başlıyor · "+timer(Math.ceil((item.start-now)/1000)):left>0?timer(left):"Sona erdi"}</span>
    </div>}
    {zoom&&<button className="zoom" aria-label="Görseli kapat" onClick={()=>enlarge(false)}><div className={photo>=0?"photo collection":"photo product"+product_id} style={photo>=0?{backgroundPosition:(photo%3)*50+"% "+Math.floor(photo/3)*50+"%"}:{}}/><X/></button>}
    <section>
      <div className="line"><small>{category}{own?" · İlanım":""}</small><span className="count"><Gavel size={15}/>{total} teklif</span></div>
      <h2>{inspect?<button className="titleLink" onClick={()=>inspect(id)}>{title} ↗</button>:title}</h2>
      {expanded&&<p>{upcoming?"Planlandı":left>0?timer(left):"Bitti"} · <button type="button" className="plain" onClick={()=>me?run(()=>api("favorites/"+product_id+"?enabled="+!fav,undefined,"PUT")):open("Giriş yap")}>{fav?"Favoriden çıkar":"Favorilere ekle"}</button></p>}
      <div className="line"><div><div className="hint">{left<=0?"Son fiyat":total?"Güncel teklif":"Başlangıç fiyatı"}</div><strong>{money(price)}</strong></div>
      {!upcoming&&left>0&&!own&&!me&&<button onClick={()=>open("Giriş yap")}><Gavel size={17}/>Teklif ver</button>}</div>
      {upcoming?<p>{new Date(item.start).toLocaleString("tr-TR")}</p>:left<=0?<p>{won?"Tebrikler, kazandınız!":item.sold?"Satış tamamlandı":total?"Satış gerçekleşmedi":"Teklif gelmedi"}</p>:
      me&&!own&&(minimum>=item.details.buy?inspect&&<button onClick={()=>inspect(id)}>Hemen al · {money(item.details.buy)}</button>:<><p>Minimum teklif {money(minimum)}</p>
      <form onSubmit={offer}>
        <input required aria-label={title+" teklif tutarı TL"} type="number" min={minimum} max={item.details.buy?item.details.buy-1:1000000000} value={value===""?minimum:value} onChange={e=>setValue(e.target.value)}/>
        <button disabled={!online}><Gavel size={16}/>Teklif ver</button>
      </form></>)}
      <details><summary>Teklif geçmişi<ChevronDown size={16}/></summary>
        {history?.map(h=><p key={h.amount}>{h.bidder} · {money(h.amount)} · {new Date(h.placed_at).toLocaleTimeString("tr-TR")}</p>)||<p>Henüz teklif yok.</p>}
      </details>
    </section>
  </article>
}
function App(){
  const [view,setView]=useState(null)
  const [filters,change]=useState({})
  const [rows,setRows]=useState([])
  const [me,user]=useState(null)
  const [reports,report]=useState({categories:[],sales:[]})
  const [online,status]=useState(false)
  const [now,tick]=useState(Date.now())
  const [query,search]=useState("")
  const [tab,select]=useState("Aktif")
  const [dialog,open]=useState("")
  const [message,notify]=useState("")
  const [category,filter]=useState("")
  const [page,jump]=useState(1)
  const turn=n=>{jump(n);document.getElementById("lots")?.scrollIntoView({behavior:"smooth",block:"start"})}
  const latestNotice=React.useRef(null)
  const sequence=React.useRef(0)
  async function refresh(){
    const request=++sequence.current
    const [account,stats]=await Promise.all([api("me").catch(e=>{if(e.message==="Önce giriş yapın.")return null;throw e}),api("reports")])
    if(request!==sequence.current)return
    const notice=account?.notices[0]
    if(notice&&!notice.seen&&latestNotice.current?.owner===account.id&&notice.id>latestNotice.current.id)notify(notice.body)
    latestNotice.current=account?{owner:account.id,id:notice?.id||0}:null
    user(account)
    report(stats)
  }
  async function run(action,text=""){
    try{
      await action()
      await refresh()
      open("")
      notify(text)
    }catch(e){notify(e.message)}
  }
  useEffect(()=>{
    if(!message)return
    const id=setTimeout(()=>notify(""),4500)
    return ()=>clearTimeout(id)
  },[message])
  useEffect(()=>{
    const clock=setInterval(()=>tick(Date.now()),1000)
    let socket,retry
    function connect(){
      socket=new WebSocket("/live")
      socket.onmessage=e=>{
        setRows(JSON.parse(e.data))
        status(true)
        refresh().catch(e=>notify(e.message))
      }
      socket.onclose=()=>{status(false);retry=setTimeout(connect,2000)}
    }
    connect()
    return ()=>{clearInterval(clock);clearTimeout(retry);socket.onclose=null;socket.close()}
  },[])
  useEffect(()=>{
    const update=()=>{if(!document.hidden)refresh().catch(e=>notify(e.message))}
    const id=setInterval(update,me?2500:30000)
    window.addEventListener("focus",update)
    return ()=>{clearInterval(id);window.removeEventListener("focus",update)}
  },[me?.id])
  const active=rows.filter(r=>r.start<=now&&r.deadline>now)
  const interests=rows.filter(r=>me?.favorites.includes(r.product_id)).map(r=>r.category)
  const featured=[...active].sort((a,b)=>b.total-a.total||b.price-a.price).slice(0,3)
  const latest=[...active].sort((a,b)=>b.id-a.id).slice(0,6)
  const liveIds=new Set(active.map(r=>r.id))
  const visible=rows.filter(r=>({
    "Aktif":liveIds.has(r.id),"Yakında":r.start>now,"Son 24 saat":liveIds.has(r.id)&&r.deadline-now<=86400000,
    "Popüler":liveIds.has(r.id)&&r.total>0,"Yeni":latest.includes(r),"Öne çıkanlar":featured.includes(r),
    "Sana özel":liveIds.has(r.id)&&interests.includes(r.category)&&!me?.favorites.includes(r.product_id),"Bitenler":r.deadline<=now,"Favoriler":me?.favorites.includes(r.product_id),
    "İlanlarım":me?.own.includes(r.id),"Kazandıklarım":me?.won.includes(r.id)
  })[tab]&&(!filters.min||r.price>=+filters.min)&&(!filters.max||r.price<=+filters.max)&&(!filters.condition||r.details.condition===filters.condition)&&(!filters.hours||r.deadline-now<=filters.hours*3600000)&&(!category||category===r.category)&&(r.title+" "+r.category).toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr")))
  const listing=dialog==="İlan oluştur"
  function reset(t){
    change({});order(t==="Popüler"?"popular":t==="Yeni"?"newest":"soon");select(t);search("");filter("");jump(1)
  }
  function submit(e){
    e.preventDefault()
    const form=e.target
    const body=Object.fromEntries(new FormData(form))
    const path=listing?"auctions":dialog==="Kayıt ol"?"account/register":"account/login"
    run(async()=>{
      if(listing){
        body.details={photos:await upload(form.photos.files)}
        for(const key of ["description","brand","model","condition","start","buy","reserve"]){
          if(body[key])body.details[key]=key==="start"?new Date(body[key]).toISOString():body[key]
          delete body[key]
        }
        delete body.photos
      }
      await api(path,body);reset(listing?"İlanlarım":"Aktif")},listing?"İlan onaya gönderildi.":"Hoş geldiniz.")
  }
  const pages=Math.max(1,Math.ceil(visible.length/9))
  const current=Math.min(page,pages)
  const [sort,order]=useState("soon")
  const sorts={newest:(a,b)=>b.id-a.id,soon:(a,b)=>a.deadline-b.deadline,popular:(a,b)=>b.total-a.total,low:(a,b)=>a.price-b.price,high:(a,b)=>b.price-a.price}
  visible.sort(sorts[sort])
  useEffect(()=>{
    const esc=e=>{if(e.key==="Escape"){open("");setView(null)}}
    window.addEventListener("keydown",esc)
    return ()=>window.removeEventListener("keydown",esc)
  },[])
  return <main>
    <header><div className="wrap line">
      <button className="brand" onClick={()=>reset("Aktif")}><span><Gavel size={24} strokeWidth={2.4}/></span>Bidora</button>
      <label className="search"><Search size={19}/><input type="search" aria-label="Ürün ara" placeholder="Ürün veya kategori ara..." value={query} onChange={e=>{if(tab==="Raporlar")select("Aktif");search(e.target.value);jump(1)}}/></label>
      <div className="row actions"><Theme/>
        {me&&<button className="plain" aria-label="Bildirimler" onClick={()=>setView("Bildirimler")}><Bell size={19}/>{me.notices.filter(n=>!n.seen).length||""}</button>}
        {me?.is_admin&&<a href="/admin" className="adminLink">Yönetim</a>}
        <button className="plain icon" aria-label="Favoriler" onClick={()=>me?reset("Favoriler"):open("Giriş yap")}><Heart size={21}/></button>
        {me?<><button className="plain" onClick={()=>setView("Profil")}><UserRound size={18}/>Profil</button><button className="plain" onClick={()=>setView("Cüzdan")}>{money(me.balance-me.held)}</button><button className="plain" onClick={()=>run(async()=>{await api("logout",{});reset("Aktif")})}>Çıkış</button></>:
        <button className="plain" onClick={()=>open("Giriş yap")}><UserRound size={18}/>Giriş yap</button>}
        <button onClick={()=>open(me?"İlan oluştur":"Kayıt ol")}>{me&&<Plus size={17}/>}{me?"İlan oluştur":"Kayıt ol"}</button>
      </div>
    </div></header>
    <div className="wrap">
    {tab==="Aktif"&&!query&&<div className="hero">
      <div className="visual"><div className="photo"/></div>
      <div className="copy">
        <div className="live"><i className={online?"":"offline"}/>{online?active.length+" canlı açık artırma":"Bağlanıyor…"}</div>
        <h1>Keşfet, teklif ver, <em>kazan.</em></h1>
        <p>Teknolojiden koleksiyon parçalarına, favorini canlı açık artırmada yakala.</p>
        <div className="row"><button onClick={()=>document.getElementById("lots").scrollIntoView({behavior:"smooth"})}>İlanları keşfet <ArrowDown size={17}/></button>
        <button className="help" onClick={()=>open("Nasıl çalışır?")}><CircleHelp size={17}/>Nasıl çalışır?</button></div>
      </div>
    </div>}
    <nav id="lots">
      {["Aktif",...(me?["İlanlarım","Favoriler","Sana özel"]:[]),"Son 24 saat","Popüler","Yeni","Yakında","Öne çıkanlar","Bitenler",...(me?["Kazandıklarım"]:[]),"Raporlar"].map(t=>
      <button key={t} aria-pressed={tab===t} onClick={()=>reset(t)}>{t==="Raporlar"&&<ChartColumn size={17}/>}{t==="Aktif"?"Açık artırmalar":t}{t==="Aktif"&&<small>{active.length}</small>}</button>)}
    </nav>
    {tab!=="Raporlar"&&<div className="line filters">
      <div className="row">{["",...reports.categories.map(c=>c.name)].map(c=>{
        const Icon=c?categories[c]||Package:LayoutGrid
        return <button key={c} aria-pressed={category===c} onClick={()=>{filter(c);jump(1)}}><Icon size={16}/>{c||"Tümü"}</button>
      })}</div>
      <label className="order"><ArrowDownWideNarrow size={17}/><select aria-label="Sıralama" value={sort} onChange={e=>{order(e.target.value);jump(1)}}>
        <option value="newest">En yeni</option><option value="soon">Önce bitenler</option><option value="popular">En çok teklif</option><option value="low">En düşük fiyat</option><option value="high">En yüksek fiyat</option>
      </select></label>
    </div>}
    {tab!=="Raporlar"&&<details className="extra"><summary><SlidersHorizontal size={16}/> Ayrıntılı filtreler</summary>
      <div className="row">{[["min","En az TL"],["max","En fazla TL"],["hours","Kalan saat (en fazla)"]].map(([k,label])=><input key={k} type="number" min="0" aria-label={label} placeholder={label} value={filters[k]||""} onChange={e=>{change({...filters,[k]:e.target.value});jump(1)}}/>)}
      <select aria-label="Ürün durumu" value={filters.condition||""} onChange={e=>{change({...filters,condition:e.target.value});jump(1)}}><option value="">Tüm durumlar</option><option>Sıfır</option><option>İkinci el</option></select>
      <button onClick={()=>reset(tab)}>Temizle</button></div></details>}
    {tab==="Raporlar"?<section className="report">
      <h2>Kategori performansı</h2>
      <table><thead><tr><th>Kategori</th><th>İlan</th><th>Satış</th><th>Hacim</th></tr></thead>
      <tbody>{reports.categories.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.lots}</td><td>{c.sales}</td><td>{money(c.volume)}</td></tr>)}</tbody></table>
      <h2>Son satışlar</h2>{!reports.sales.length&&"Henüz satış yok."}
      {reports.sales.map(s=><p key={s.order_id}>{s.title} · {s.winner} · {money(s.amount)}</p>)}
    </section>:<>
    {tab==="İlanlarım"&&me?.submissions?.map(s=><div className="submission" key={s.id}><b>{s.title}</b> · {s.status==="pending"?"Onay bekliyor":"Reddedildi — "+s.reason}</div>)}
    {tab==="İlanlarım"&&<p>{me?.stats?.sales||0} satış · %5 komisyon sonrası net gelir {money(me?.stats?.net||0)}</p>}
    <div className="grid">{visible.slice((current-1)*9,current*9).map(item=><Lot inspect={setView} key={item.id+"-"+me?.id} {...{item,me,online,now,run,open}}/>)}</div>
    {online&&!visible.length&&!(tab==="İlanlarım"&&me?.submissions?.length)&&<p>Bu seçimde ilan yok. Yeni bir açık artırma başlatabilir veya diğer sekmeleri inceleyebilirsiniz.</p>}
    {pages>1&&<div className="row"><button disabled={current===1} onClick={()=>turn(current-1)}>Önceki</button>{current} / {pages}<button disabled={current===pages} onClick={()=>turn(current+1)}>Sonraki</button></div>}</>}
    </div>
    {dialog==="Nasıl çalışır?"?<div className="overlay"><section className="modal" role="dialog"><div className="line"><b>Nasıl çalışır?</b><button className="plain" aria-label="Kapat" onClick={()=>open("")}><X/></button></div>
      <p>1. Kayıt ol veya hesabına giriş yap.</p><p>2. Bir ilan seç ve minimum teklif tutarını kontrol et. Tutarı girip Teklif ver düğmesine bas.</p><p>3. Süre dolduğunda rezerv karşılanmışsa en yüksek geçerli teklif kazanır. Sonucu Kazandıklarım sekmesinde görebilirsin.</p>
      <button onClick={()=>open("")}>Anladım</button></section></div>:dialog&&<div className="overlay"><form key={dialog} className="modal" onSubmit={submit}>
      <div className="row"><b>{dialog}</b><button type="button" className="plain" aria-label="Kapat" onClick={()=>open("")}><X/></button></div>
      {listing?<>
        <Fields/>
        <label>Ürün adı<input required name="title" minLength="3" maxLength="90"/></label>
        <label>Kategori<select name="category" required>{reports.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Başlangıç fiyatı (TL)<input required type="number" name="price" min="1"/></label>
        <label>Minimum artış (TL)<input required type="number" name="step" min="1"/></label>
        <label>Süre (dakika)<input required type="number" name="minutes" min="1" max="43200" defaultValue="60"/></label>
      </>:<>
        {dialog==="Kayıt ol"&&<label>Adınız<input required name="name" minLength="2" maxLength="60"/></label>}
        <label>E-posta<input required type="email" name="email"/></label>
        <label>Parola (en az 8 karakter)<input required name="password" type="password" minLength="8" maxLength="128"/></label>
      </>}
      <button>{dialog}</button>
    </form></div>}
    {view&&<Side key={view} {...{view,setView,rows,me,api,refresh,notify,now,Lot,open,online}}/>}
    {message&&<div className="toast" role="status">{message}</div>}
  </main>
}
createRoot(document.getElementById("root")).render(location.pathname==="/admin"?<Admin api={api}/>:<App/>)
