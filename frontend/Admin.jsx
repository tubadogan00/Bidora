import React,{useState,useEffect} from "react"
import {Gavel,LayoutDashboard,Users,ClipboardCheck,Tags,Wallet,History,ArrowLeft,LogOut,ShieldCheck,Clock,RefreshCw,Plus,X,Coins} from "lucide-react"
import "./admin.css"

const pages=["Genel bakış","İlan onayları","Kullanıcılar","Kategoriler","Finans","İşlem geçmişi","Şikâyetler"]
const icons=[LayoutDashboard,ClipboardCheck,Users,Tags,Wallet,History,ShieldCheck]
const date=v=>new Date(v).toLocaleString("tr-TR",{dateStyle:"short",timeStyle:"short"})
const tl=v=>Number(v).toLocaleString("tr-TR",{maximumFractionDigits:2})+" TL"
const titles={approve:"İlanı onayla",reject:"İlanı reddet",block:"Hesabı engelle",unblock:"Engeli kaldır",add:"Kategori ekle",rename:"Kategoriyi düzenle"}

function Table({cols,children,empty="Kayıt bulunmuyor."}){
  return <div className="scroll"><table><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead>
    <tbody>{children.length?children:<tr><td colSpan={cols.length}>{empty}</td></tr>}</tbody></table></div>
}

export default function Admin({api}){
  const [data,set]=useState(null)
  const [page,choose]=useState(0)
  const [query,search]=useState("")
  const [modal,show]=useState(null)
  const [error,warn]=useState("")
  const [busy,lock]=useState(false)
  const [denied,deny]=useState(false)
  function failure(e){
    if([401,403].includes(e.status)){set(null);show(null);deny(e.status===403)}
    warn(e.message)
  }
  async function refresh(){
    try{set(await api("admin"));deny(false)}
    catch(e){failure(e)}
  }
  useEffect(()=>{
    refresh()
    const id=setInterval(refresh,15000)
    return ()=>clearInterval(id)
  },[])
  async function send(path,body){
    lock(true);warn("")
    try{
      await api(path,body)
      show(null)
      await refresh()
    }catch(e){failure(e)}
    finally{lock(false)}
  }
  async function logout(){
    try{await api("logout",{});location.href="/"}catch(e){failure(e)}
  }
  function go(i){choose(i);search("");warn("")}
  function ask(op,item={}){warn("");show({op,item})}
  const logo=<a href="/" className="brand"><span><Gavel/></span>Bidora</a>
  if(!data)return <div className="gate">{logo}
    <form className="modal" onSubmit={e=>{e.preventDefault();send("account/login",Object.fromEntries(new FormData(e.target)))}}>
      <ShieldCheck size={34}/><b>Yönetici girişi</b>
      {denied?<><p>Bu hesap yönetici yetkisine sahip değil.</p><button type="button" onClick={logout}>Çıkış yap</button></>:<>
      <label>E-posta<input required type="email" name="email" autoComplete="username"/></label>
      <label>Parola<input required type="password" name="password" autoComplete="current-password"/></label>
      <button disabled={busy}>Giriş yap</button>{error&&<p role="alert">{error}</p>}</>}
      <a href="/">Ana sayfaya dön</a>
    </form></div>
  const {actor,users,pending,categories,logs,sales,active}=data
  const total=sales.reduce((v,s)=>v+s.amount,0)
  const fee=sales.reduce((v,s)=>v+Math.round(s.commission*100),0)/100
  const registered=users.filter(u=>!u.demo)
  const filtered=users.filter(u=>(u.name+" "+(u.contact||"")).toLocaleLowerCase("tr").includes(query.toLocaleLowerCase("tr")))
  const max=Math.max(1,...categories.map(c=>c.lots))
  const op=modal?.op
  const item=modal?.item
  const metrics=page===4?
    [["Satış hacmi",tl(total),Wallet],["Komisyon (%5)",tl(fee),Coins],["Satıcı geliri",tl(total-fee),Users],["Satış sayısı",sales.length,Gavel]]:
    [["Kayıtlı kullanıcı",registered.length,Users],["Aktif ilan",active,Gavel],["Onay bekleyen",pending.length,Clock],["Satış hacmi",tl(total),Wallet]]
  function queue(rows){
    return <Table cols={["İlan / Satıcı","Başlangıç / Artış","Süre","İşlem"]} empty="Onay bekleyen ilan yok.">{rows.map(r=>
      <tr key={r.id}><td><b>{r.title}</b><sub>{r.seller} · {r.category} · {date(r.submitted_at)}</sub><p>{r.details.brand} {r.details.model} · {r.details.condition} {r.details.description}</p><div className="thumbs">{r.details.photos?.map(id=><a key={id} target="_blank" href={"/api/images/"+id}><img alt="İlan" src={"/api/images/"+id}/></a>)}</div></td>
      <td>{tl(r.price)}<sub>+{tl(r.step)}</sub></td><td>{r.minutes} dk</td>
      <td><div className="row"><button disabled={r.blocked} onClick={()=>ask("approve",r)}>{r.blocked?"Engelli":"Onayla"}</button>
      <button className="danger" onClick={()=>ask("reject",r)}>Reddet</button></div></td></tr>)}</Table>
  }
  return <div className="admin">
    <aside>{logo}<div className="eyebrow">YÖNETİM PANELİ</div>
      <div className="menu">{pages.map((name,i)=>{
        const Icon=icons[i]
        return <button key={name} aria-pressed={i===page} onClick={()=>go(i)}><Icon size={18}/>{name}{i===1&&pending.length>0&&<small>{pending.length}</small>}</button>
      })}</div>
      <a href="/"><ArrowLeft size={17}/>Siteye dön</a>
      <button onClick={logout}><LogOut size={17}/>Çıkış yap</button>
    </aside>
    <main>
      <div className="line"><div><small>Bidora / Yönetim</small><h1>{pages[page]}</h1></div>
        <div className="row"><button className="plain" aria-label="Yenile" onClick={()=>{warn("");refresh()}}><RefreshCw size={17}/></button><ShieldCheck size={18}/>{actor.name}</div>
      </div>
      {error&&!modal&&<p role="alert">{error}</p>}
      {[0,4].includes(page)&&<div className="metrics">{metrics.map(([name,n,Icon])=>
        <section key={name}><Icon size={21}/><p>{name}</p><strong>{n}</strong></section>)}</div>}
      {page===0&&<div className="overview"><section><h2>Kategorilere göre ilanlar</h2>
        {categories.map(c=><div className="bar" key={c.id}><div className="line">{c.name}<b>{c.lots}</b></div>
          <div><div style={{width:100*c.lots/max+"%"}}/></div></div>)}</section>
        <section><div className="line"><h2>Son işlemler</h2><button className="plain" onClick={()=>go(5)}>Tümü →</button></div>
          {!logs.length&&<p>İlk yönetim işlemin burada görünecek.</p>}
          {logs.slice(0,4).map(l=><div className="event" key={l.id}>{l.action} · {l.description}<sub>{l.name} · {date(l.created_at)}</sub></div>)}</section></div>}
      {page<=1&&<section><div className="line"><h2>Onay bekleyen ilanlar ({pending.length})</h2>
        {!page&&<button className="plain" onClick={()=>go(1)}>Tümü →</button>}</div>{queue(page?pending:pending.slice(0,4))}</section>}
      {page===2&&<section><input type="search" placeholder="Kullanıcı ara" value={query} onChange={e=>search(e.target.value)}/>
        <Table cols={["Kullanıcı","Rol","Durum","İşlem"]}>{filtered.map(u=><tr key={u.id}>
          <td>{u.name}<sub>{u.contact}</sub></td><td>{u.is_admin?"Yönetici":u.demo?"Demo":"Üye"}</td>
          <td>{u.blocked?"Engelli":u.demo?"Giriş kapalı":"Aktif"}</td><td>{!u.demo&&!u.is_admin&&<button className={u.blocked?"":"danger"} onClick={()=>ask(u.blocked?"unblock":"block",u)}>{u.blocked?"Engeli kaldır":"Engelle"}</button>}</td>
        </tr>)}</Table></section>}
      {page===3&&<section><button onClick={()=>ask("add")}><Plus size={17}/>Kategori ekle</button>
        <Table cols={["Kategori","İlan","Satış","Hacim","İşlem"]}>{categories.map(c=><tr key={c.id}>
          <td>{c.name}</td><td>{c.lots}</td><td>{c.sales}</td><td>{tl(c.volume)}</td><td><button className="plain" onClick={()=>ask("rename",c)}>Düzenle</button></td>
        </tr>)}</Table></section>}
      {page===4&&<section><h2>Tamamlanan satışlar</h2><div className="row"><a href="/api/admin/export/pdf">PDF indir</a><a href="/api/admin/export/xlsx">Excel indir</a></div><Table cols={["Tarih","Ürün","Kazanan","Tutar","Komisyon","Net"]}>{sales.map(s=>
        <tr key={s.order_id}><td>{date(s.created_at)}</td><td>{s.title}</td><td>{s.winner}</td><td>{tl(s.amount)}</td><td>{tl(s.commission)}</td><td>{tl(s.amount-s.commission)}</td></tr>)}</Table></section>}
      {page===5&&<section><h2>Son 100 işlem</h2><Table cols={["Tarih","Yönetici","İşlem","Detay"]}>{logs.map(l=>
        <tr key={l.id}><td>{date(l.created_at)}</td><td>{l.name}</td><td>{l.action}</td><td>#{l.target_id} · {l.description}</td></tr>)}</Table></section>}
      {page===6&&<section><h2>İlan şikâyetleri</h2>{!data.complaints.length&&<p>Şikâyet yok.</p>}{data.complaints.map(c=><div key={c.id} className="box"><b>{c.title}</b><p>{c.body}</p>{c.resolved?"İncelendi":<button onClick={()=>send("member/resolve",{target:c.id})}>İncelendi işaretle</button>}</div>)}</section>}
    </main>
    {modal&&<div className="overlay"><form className="modal" role="dialog" onSubmit={e=>{
      e.preventDefault();send("admin/"+op,{target:item.id||0,detail:new FormData(e.target).get("detail")||""})
    }}>
      <div className="line"><b>{titles[op]}</b><button type="button" className="plain" aria-label="Kapat" onClick={()=>{show(null);warn("")}}><X/></button></div>
      {op!=="add"&&<div>{item.title||item.name}</div>}
      {op==="approve"&&<p>İlan yayınlanacak ve {item.minutes} dakikalık süre başlayacak.</p>}
      {op==="block"&&<p>Kullanıcının oturumları kapanacak. Önceki teklif ve ilanları korunacak.</p>}
      {op==="reject"&&<label>Satıcıya gösterilecek ret gerekçesi<input name="detail" required minLength="3" maxLength="300"/></label>}
      {["add","rename"].includes(op)&&<label>Kategori adı<input required name="detail" minLength="2" maxLength="40" defaultValue={item.name}/></label>}
      {error&&<p role="alert">{error}</p>}
      <button disabled={busy}>{titles[op]}</button>
    </form></div>}
  </div>
}

