import React,{useState} from "react"
import {X,Star,Wallet,ZoomIn} from "lucide-react"
import "./market.css"

const money=n=>Number(n).toLocaleString("tr-TR")+" TL"
const date=v=>new Date(v).toLocaleString("tr-TR")
const image=k=>"/api/images/"+k
const text=(name,label,props={})=><label>{label}<input name={name} {...props}/></label>
export function Theme(){
  const [dark,toggle]=useState(localStorage.theme==="night")
  React.useEffect(()=>{document.documentElement.classList.toggle("night",dark);localStorage.theme=dark?"night":"day"},[dark])
  return <button className="plain theme" aria-label="Temayı değiştir" onClick={()=>toggle(!dark)}>{dark?"☀":"☾"}</button>
}

export async function upload(files){
  if(files.length>5)throw Error("En fazla beş fotoğraf seçin.")
  return Promise.all([...files].map(async file=>{
    if(file.size>12000000)throw Error("Fotoğraf başına en fazla 12 MB yükleyin.")
    const bitmap=await createImageBitmap(file)
    const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement("canvas")
    canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale
    canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height)
    bitmap.close()
    return canvas.toDataURL("image/jpeg",.86)
  }))
}

export function Fields(){
  const [preview,set]=useState([])
  React.useEffect(()=>()=>preview.forEach(URL.revokeObjectURL),[preview])
  return <>
    <label>Ürün fotoğrafları (en fazla 5)<input type="file" name="photos" multiple accept="image/png,image/jpeg,image/webp" onChange={e=>set([...e.target.files].slice(0,5).map(f=>URL.createObjectURL(f)))}/></label>
    <div className="thumbs">{preview.map(p=><img key={p} src={p} alt="Önizleme"/>)}</div>
    <label>Açıklama<textarea name="description" maxLength={2000}/></label>
    <div className="pair">{text("brand","Marka",{maxLength:60})}{text("model","Model",{maxLength:60})}</div>
    <label>Durum<select name="condition"><option>İkinci el</option><option>Sıfır</option></select></label>
    <div className="pair">{text("reserve","Gizli rezerv (TL)",{type:"number",min:1})}{text("buy","Hemen al (TL)",{type:"number",min:1})}</div>
    {text("start","Planlanan başlangıç (isteğe bağlı)",{type:"datetime-local"})}
    <p>İlan onaydan önce başlamaz. Son 30 saniyede gelen teklif süreyi bir dakika uzatır.</p>
  </>
}

function Chart({values}){
  if(!values.length)return <p>Henüz veri yok.</p>
  const low=Math.min(...values),high=Math.max(...values)
  const points=values.map((v,i)=>[10+i*380/Math.max(1,values.length-1),92-76*(v-low)/(high-low||1)])
  return <div className="graph"><svg viewBox="0 0 400 105" role="img" aria-label="Tutar değişimi">
    {[18,55,92].map(y=><path key={y} d={"M10 "+y+"H390"} stroke="currentColor" opacity=".12"/>)}
    <polyline points={points.join(" ")} stroke="#8956ef" strokeWidth="3" fill="none"/>
    {points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r="4" fill="#8956ef"><title>{money(values[i])}</title></circle>)}
  </svg><div className="line"><small>{money(values[0])}</small><small>{money(values.at(-1))}</small></div></div>
}
function Form({action,target=0,number=0,label,children,perform,reset=true}){
  return <form className="compact" onSubmit={e=>{
    e.preventDefault()
    const form=e.currentTarget
    perform(async send=>{
      const data={target,number,...Object.fromEntries(new FormData(form))}
      if(data.avatar)data.avatar=data.avatar.size?(await upload([data.avatar]))[0]:""
      await send(action,data)
      if(reset)form.reset()
    })
  }}>{children}<button>{label}</button></form>
}
function Message({lot,recipient,perform}){
  return <Form action="message" target={lot} number={recipient} label="Gönder" perform={perform}>
    <input name="body" required maxLength="1000" aria-label="Mesaj" placeholder="Mesaj yaz…"/>
  </Form>
}
export function Side({view,setView,rows,me,api,refresh,notify,now,Lot,open,online}){
  const [busy,lock]=useState(false)
  const [index,pick]=useState(0)
  const [zoom,enlarge]=useState(false)
  const [reply,to]=useState(null)
  const [confirm,buy]=useState(false)
  async function perform(fn,message="İşlem tamamlandı."){
    if(busy)return
    lock(true)
    try{
      await fn((action,body)=>api("member/"+action,body))
      await refresh();notify(message)
    }catch(e){notify(e.message)}
    finally{lock(false)}
  }
  const item=rows.find(r=>r.id===view)
  const title=id=>rows.find(r=>r.id===id)?.title
  const login=()=>{setView(null);open("Giriş yap")}
  const jump=id=>setView(id)
  const active=item&&item.start<=now&&now<item.deadline&&!item.closed
  const d=item?.details||{}
  const mine=me?.own.includes(view)
  const leader=me?.limits.find(l=>l.lot===view)
  const reviews=item?.reviews||[]
  const tabs=["Profil","Cüzdan","Teklifler","Siparişler","Satışlar","Mesajlar","Bildirimler","Adresler"]
  const ownOrders=me?.orders.filter(o=>o.seller_id===me.id)||[]
  const orders=view==="Satışlar"?ownOrders:me?.orders.filter(o=>o.bidder_id===me.id)||[]
  const threads=new Map()
  for(const m of me?.messages||[]){
    const other=m.sender===me.id?m.recipient:m.sender
    const key=m.lot+"-"+other
    if(!threads.has(key))threads.set(key,{lot:m.lot,other,name:m.sender===me.id?m.recipient_name:m.sender_name,items:[]})
    threads.get(key).items.unshift(m)
  }
  const thread=threads.get(reply)||[...threads.values()][0]
  return <div className="overlay market" onMouseDown={e=>{if(e.target===e.currentTarget)setView(null)}}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label={item?.title||String(view)}>
      <div className="line sheetHead"><b>{item?"İlan detayı":view}</b><button className="plain" aria-label="Kapat" onClick={()=>setView(null)}><X/></button></div>
      <fieldset disabled={busy}>
      {item?<div className="detail">
        <div>
          {d.photos?.length>0&&<>
            <button className="largeImage" onClick={()=>enlarge(true)}><img src={image(d.photos[index])} alt={item.title}/><ZoomIn/></button>
            <div className="thumbs">{d.photos.map((id,i)=><button key={id} onClick={()=>pick(i)}><img src={image(id)} alt={"Fotoğraf "+(i+1)}/></button>)}</div>
          </>}
          <Lot {...{item,me,now,online,open:login,run:perform}} expanded={!!d.photos?.length}/>
          {active&&me&&!mine&&<>
            {(!d.buy||item.price+item.step<d.buy)&&<div className="box">
              <b>Otomatik teklif</b>
              <p>İlk teklif {money(item.price+item.step)}. Rakip teklif verdikçe limitine ve bakiyene kadar artırılır. Son 30 saniyede süre bir dakika uzar.</p>
              {leader&&<p>Öndesin · Limit {money(leader.ceiling)}</p>}
              <form className="compact" onSubmit={e=>{e.preventDefault();const cap=+e.target.cap.value
                perform(()=>api("auctions/"+view+"/bids",{amount:item.price+item.step,cap}),"Otomatik teklif gönderildi.")}}>
                <input name="cap" aria-label="Maksimum teklif" required type="number" min={item.price+item.step} max={d.buy?d.buy-1:1000000000} placeholder="Üst limit (TL)"/><button>Başlat</button>
              </form>
            </div>}
            {d.buy&&<button className="wide" onClick={()=>confirm?perform(()=>api("auctions/"+view+"/bids",{amount:d.buy,instant:true}),"Satın alındı. Siparişlerimden adres seç."):buy(true)}>{confirm?"Sanal ödemeyi onayla":"Hemen satın al"} · {money(d.buy)}</button>}
          </>}
          {!item.reserve_met&&<p>Rezerv fiyat henüz karşılanmadı.</p>}
        </div>
        <div>
          <small>{d.condition||"Temsili ürün"}</small>
          <h2>{item.title}</h2>
          <b>{d.brand} {d.model}</b>
          <p className="pre">{d.description||item.category+" kategorisinde örnek ilan."}</p>
          {item.opening_price&&<p>Açılış fiyatı · {money(item.opening_price)}</p>}
          <p>Başlangıç · {date(item.start)}<br/>Bitiş · {date(item.deadline)}</p>
          <div className="box"><div className="row">{item.avatar&&<img className="avatar" src={image(item.avatar)}/>}<b>Satıcı · {item.seller}</b><Star size={16}/>{reviews.length?(reviews.reduce((a,b)=>a+b.stars,0)/reviews.length).toFixed(1):"Yeni"}</div>
            {reviews.map((r,i)=><p key={i}>{r.stars}/5 · {r.body}</p>)}
            {!mine&&me&&item.can_message&&<Message lot={view} recipient={item.seller_id} perform={perform}/>}
            {!me&&<button onClick={login}>Giriş yap</button>}
          </div>
          <h3>Canlı fiyat grafiği</h3><Chart values={[...(item.history||[])].reverse().map(h=>h.amount)}/>
          <h3>Benzer ürünler</h3>{rows.filter(r=>r.category===item.category&&r.id!==view&&!r.closed).slice(0,4).map(r=><button key={r.id} className="plain" onClick={()=>jump(r.id)}>{r.title} · {money(r.price)}</button>)}
          {me&&!mine&&<details><summary>İlanı şikâyet et</summary><Form action="complaint" target={view} perform={perform} label="Şikâyeti ilet"><input name="body" placeholder="Gerekçe" required/></Form></details>}
        </div>
        {zoom&&<button className="zoom" onClick={()=>enlarge(false)}><img alt={item.title} src={image(d.photos[index])}/><X/></button>}
      </div>:me?<>
        <div className="tabsMarket">{tabs.map(t=><button key={t} className={view===t?"":"plain"} onClick={()=>jump(t)}>{t}</button>)}</div>
        {view==="Profil"&&<div className="detail"><div className="box">
          {me.avatar&&<img className="avatar" src={image(me.avatar)}/>}<p>{me.email}</p>
          <Form perform={perform} action="profile" label="Profili kaydet" reset={false}>
            {text("body","Ad soyad",{defaultValue:me.name,required:true,minLength:2,maxLength:60})}
            {text("phone","Telefon",{defaultValue:me.phone,maxLength:25,type:"tel"})}
            {text("avatar","Profil fotoğrafı",{type:"file",accept:"image/png,image/jpeg,image/webp"})}
          </Form></div><div className="box"><b>Parola değiştir</b>
          <Form perform={perform} action="password" label="Parolayı yenile">
            {text("body","Mevcut parola",{type:"password",required:true})}
            {text("password","Yeni parola",{type:"password",required:true,minLength:8})}
          </Form>
          <h3>Satıcı değerlendirmeleri</h3>
          {ownOrders.filter(o=>o.stars).map(o=><p key={o.id}>{o.stars}/5 · {o.body}</p>)}
          {!ownOrders.some(o=>o.stars)&&<p>Henüz değerlendirme yok.</p>}</div></div>}
        {view==="Cüzdan"&&<>
          <div className="balance"><Wallet/><div>Kullanılabilir sanal bakiye</div><strong>{money(me.balance-me.held)}</strong><div>Toplam {money(me.balance)} · Bloke {money(me.held)}</div></div>
          <Form perform={perform} action="deposit" label="Sanal bakiye yükle"><input name="number" type="number" min="1" max="1000000" placeholder="Tutar (TL)" required/></Form>
          {me.limits.map(l=><p key={l.lot}>Bloke · {title(l.lot)} · {money(l.held)}</p>)}
          <h3>Hesap hareketleri</h3>{me.ledger.map(l=><div className="box line" key={l.id}><span>{l.label} · {date(l.created)}</span><b>{money(l.amount)}</b></div>)}</>}
        {view==="Adresler"&&<><Form perform={perform} action="address" label="Adres ekle"><textarea name="body" placeholder="Alıcı, açık adres, ilçe ve il" required/></Form>
          {me.addresses.map(a=><div className="box line" key={a.id}>{a.body}<button className="plain" onClick={()=>perform(send=>send("remove",{target:a.id}))}>Sil</button></div>)}</>}
        {view==="Teklifler"&&<>{!me.bids.length&&<p>Henüz teklif vermedin.</p>}{me.bids.map(b=>{
          const lot=rows.find(r=>r.id===b.auction_id)
          return <button className="box line" key={b.auction_id} onClick={()=>jump(b.auction_id)}>{lot?.title} · {money(b.amount)}<small>{me.won.includes(b.auction_id)?"Kazandın":lot?.closed?lot.sold?"Kaybettin":"Satılmadı":me.limits.some(l=>l.lot===b.auction_id)?"Öndesin":"Geçildi"}</small></button>
        })}</>}
        {view==="Bildirimler"&&<><button onClick={()=>perform(send=>send("read",{}))}>Tümünü okundu işaretle</button>
          {!me.notices.length&&<p>Henüz bildirim yok.</p>}{me.notices.map(n=><div className="box" key={n.id}>{!n.seen&&<small>Yeni</small>} {n.body}<p>{date(n.created)}</p></div>)}</>}
        {view==="Mesajlar"&&(thread?<div className="detail"><div>{[...threads].map(([key,t])=><button className="plain" key={key} onClick={()=>to(key)}>{title(t.lot)} · {t.name}</button>)}</div><div><b>{thread.name} · {title(thread.lot)}</b>
          {thread.items.map(m=><p key={m.id}>{m.sender===me.id?"Sen":m.sender_name} · {m.body} <small>{date(m.created)}</small></p>)}
          <Message key={thread.lot+"-"+thread.other} {...thread} recipient={thread.other} perform={perform}/></div></div>:<p>Ürün detaylarından satıcıya mesaj gönderebilirsin.</p>)}
        {view==="Satışlar"&&<><h3>Net kazanç · {money(me.stats?.net||0)}</h3><Chart values={[...orders].reverse().map(o=>o.amount-o.commission)}/></>}
        {["Siparişler","Satışlar"].includes(view)&&<>
          {!orders.length&&<p>Henüz kayıt yok.</p>}
          {orders.map(o=><div className="box" key={o.id}>
            <div className="line"><b>#{o.id} · {o.title} · {money(o.amount)}</b><small>{o.shipping}</small></div>
            <p>{date(o.created_at)} · {o.destination||"Adres bekleniyor"} {o.tracking&&" · Kargo: "+o.tracking}</p>
            {view==="Satışlar"?<>
              <p>Net {money(o.amount-o.commission)} · Komisyon {money(o.commission)}</p>
              {o.destination&&o.shipping==="Hazırlanıyor"&&<Form action="ship" target={o.id} perform={perform} label="Kargoya verdim"><input name="body" required placeholder="Firma ve takip kodu"/></Form>}</>:<>
              {o.shipping==="Hazırlanıyor"&&(me.addresses.length?<Form action="destination" target={o.id} perform={perform} label="Adresi satıcıyla paylaş">
                <select name="number">{me.addresses.map(a=><option key={a.id} value={a.id}>{a.body}</option>)}</select></Form>:<button onClick={()=>jump("Adresler")}>Adres ekle</button>)}
              {o.shipping==="Kargoda"&&<Form action="deliver" target={o.id} perform={perform} label="Teslim aldım"/>}
              {o.shipping==="Teslim edildi"&&!o.stars&&<Form action="review" target={o.id} perform={perform} label="Değerlendir"><select name="number">{[5,4,3,2,1].map(n=><option key={n}>{n}</option>)}</select><input name="body" required placeholder="Satıcı yorumu"/></Form>}
            </>}
            {o.stars&&<p>{o.stars}/5 · {o.body}</p>}
          </div>)}</>}
      </>:<button onClick={login}>Giriş yap</button>}
      </fieldset>
    </div>
  </div>
}
