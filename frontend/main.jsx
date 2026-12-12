import React,{useEffect,useState} from "react"
import {createRoot} from "react-dom/client"
import {Camera, Watch, Disc3, Gavel, Clock3, Heart, Search, Plus, X, Package, ChartColumn} from "lucide-react"
import "./style.css"

const money=n=>Number(n).toLocaleString("tr-TR")+" TL"
const timer=t=>[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(v=>String(v).padStart(2,"0")).join(":")
async function api(path,body,method=body?"POST":"GET"){
  const r=await fetch("/api/"+path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
  const data=await r.json()
  if(!r.ok) throw Error(typeof data.detail==="string"?data.detail:"Formdaki değerleri kontrol edin.")
  return data
}

function Lot({item,me,now,online,run,open}){
  const {id,title,category,price,step,deadline,total,history,product_id}=item
  const Icon=[null,Camera,Watch,Disc3][product_id] || Package
  const [value,setValue]=useState(price+step)
  const left=Math.ceil((deadline-now)/1000)
  const fav=me?.favorites.includes(product_id)
  const own=me?.own.includes(id)
  const won=me?.won.includes(id)
  function offer(e){
    e.preventDefault()
    if(!me)return open("Giriş yap")
    run(async()=>{
      await api("auctions/"+id+"/bids",{amount:Number(value)})
      setValue(Number(value)+step)
    },"Teklifiniz kaydedildi.")
  }
  return <article>
    <div className={"art a"+(product_id%3)}>
      <Icon size={92} strokeWidth={1.25}/>
      <button className="heart" aria-label="Favori" aria-pressed={!!fav} onClick={()=>me?
        run(()=>api("favorites/"+product_id+"?enabled="+!fav,undefined,"PUT")):open("Giriş yap")}>
        <Heart size={20} fill={fav?"#db5454":"none"}/></button>
      <span><Clock3 size={15}/>{left>0?timer(left):"Sona erdi"}</span>
    </div>
    <section>
      <small>{category} · {total} teklif {own?"· İlanım":""}</small><h2>{title}</h2>
      <strong>{money(price)}</strong>
      {left<=0?<p>{won?"Tebrikler, kazandınız!":total?"Satış tamamlandı":"Teklif gelmedi"}</p>:
      <><p>Minimum teklif {money(price+step)}</p>
      {!own&&<form onSubmit={offer} key={price}>
        <input required aria-label={title+" teklif tutarı TL"} type="number" min={price+step} max="1000000000" value={value} placeholder={price+step} onChange={e=>setValue(e.target.value)}/>
        <button disabled={!online}>Teklif ver</button>
      </form>}</>}
      <details><summary>Teklif geçmişi</summary>
        {history?.map(h=><p key={h.amount}>{h.bidder} · {money(h.amount)} · {new Date(h.placed_at).toLocaleTimeString("tr-TR")}</p>)||<p>Henüz teklif yok.</p>}
      </details>
    </section>
  </article>
}

function App(){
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
  async function refresh(){
    const [account,stats]=await Promise.all([api("me").catch(e=>{if(e.message==="Önce giriş yapın.")return null;throw e}),api("reports")])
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
  const active=rows.filter(r=>r.deadline>now)
  const visible=rows.filter(r=>({
    "Aktif":r.deadline>now,"Bitenler":r.deadline<=now,"Favoriler":me?.favorites.includes(r.product_id),
    "İlanlarım":me?.own.includes(r.id),"Kazandıklarım":me?.won.includes(r.id)
  })[tab]&&(!category||category===r.category)&&(r.title+" "+r.category).toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr")))
  const listing=dialog==="İlan oluştur"
  function reset(t){
    select(t);search("");filter("");jump(1)
  }
  function submit(e){
    e.preventDefault()
    const body=Object.fromEntries(new FormData(e.target))
    const path=listing?"auctions":dialog==="Kayıt ol"?"account/register":"account/login"
    run(async()=>{await api(path,body);reset("Aktif")},listing?"İlan yayınlandı.":"Hoş geldiniz.")
  }
  const pages=Math.max(1,Math.ceil(visible.length/9))
  const current=Math.min(page,pages)
  return <main>
    <header><b><Gavel/> Bidora</b>
      <div className="row">
        {me?<><span>{me.name}</span><button className="plain" onClick={()=>run(async()=>{await api("logout",{});reset("Aktif")})}>Çıkış</button></>:
        <button className="plain" onClick={()=>open("Giriş yap")}>Giriş yap</button>}
        <button onClick={()=>open(me?"İlan oluştur":"Kayıt ol")}><Plus size={17}/>{me?"İlan oluştur":"Kayıt ol"}</button>
      </div>
    </header>
    <nav><div><small>{online?"● CANLI  ·  "+active.length+" AKTİF İLAN":"Bağlanıyor…"}</small><h1>Açık artırmalar</h1></div>
      <div className="row"><Search size={18}/><input placeholder="Ürün ara" value={query} onChange={e=>{search(e.target.value);jump(1)}}/>
      <select aria-label="Kategori" value={category} onChange={e=>{filter(e.target.value);jump(1)}}><option value="">Tüm kategoriler</option>
        {reports.categories.map(c=><option key={c.id}>{c.name}</option>)}</select></div>
    </nav>
    <div className="tabs">{["Aktif","Bitenler",...(me?["İlanlarım","Favoriler","Kazandıklarım"]:[]),"Raporlar"].map(t=>
      <button key={t} className={tab===t?"":"plain"} onClick={()=>reset(t)}>{t==="Raporlar"&&<ChartColumn size={17}/>}{t}</button>)}</div>
    {tab==="Raporlar"?<section className="report">
      <h2>Kategori performansı</h2>
      <table><thead><tr><th>Kategori</th><th>İlan</th><th>Satış</th><th>Hacim</th></tr></thead>
      <tbody>{reports.categories.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.lots}</td><td>{c.sales}</td><td>{money(c.volume)}</td></tr>)}</tbody></table>
      <h2>Son satışlar</h2>{!reports.sales.length&&"Henüz satış yok."}
      {reports.sales.map(s=><p key={s.order_id}>{s.title} · {s.winner} · {money(s.amount)}</p>)}
    </section>:<>
    {tab==="İlanlarım"&&<p>{me?.stats?.sales||0} satış · %5 komisyon sonrası net gelir {money(me?.stats?.net||0)}</p>}
    <div className="grid">{visible.slice((current-1)*9,current*9).map(item=><Lot key={item.id+"-"+me?.id} {...{item,me,online,now,run,open}}/>)}</div>
    {online&&!visible.length&&<p>Bu seçimde ilan yok. Yeni bir açık artırma başlatabilir veya diğer sekmeleri inceleyebilirsiniz.</p>}
    {pages>1&&<div className="row"><button disabled={current===1} onClick={()=>jump(current-1)}>Önceki</button>{current} / {pages}<button disabled={current===pages} onClick={()=>jump(current+1)}>Sonraki</button></div>}</>}
    {dialog&&<div className="overlay"><form key={dialog} className="modal" onSubmit={submit}>
      <div className="row"><b>{dialog}</b><button type="button" className="plain" aria-label="Kapat" onClick={()=>open("")}><X/></button></div>
      {listing?<>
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
    {message&&<div className="toast" role="status">{message}</div>}
  </main>
}
createRoot(document.getElementById("root")).render(<App/>)

