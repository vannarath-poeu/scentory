import { formatPrice, matches } from "../shared/model.js";
import type { Inventory, Config, Listing, Scent, Draft } from "../shared/model.js";
import { api, message } from "./client.js";
import { Editor } from "./editor.js";
import { prepare, photoMatches, type Picture as PhotoSearch } from "./photo.js";
import { Icon, Logo, Modal, ErrorText, Picture, subtitle, FileButton, type Entry } from "./ui.js";

type Dialog = {type:"share"|"account"|"add"} | {type:"detail";item:Entry} | {type:"edit";item:Scent};
type Props = {
  inventory?:Inventory; config?:Config; catalog?:string; listings?:Listing[];
  refresh:()=>Promise<void>; signedOut:()=>void;
};
const count = (n:number,label:string) => n.toLocaleString("en")+" "+label+(n===1?"":"s");

function Share({inventory,close}:{inventory:Inventory;close:()=>void}) {
  const [status,setStatus] = React.useState("");
  const link = location.origin + "/?catalog=" + inventory.catalog;
  const published = inventory.items.filter(i=>i.listing).length;
  async function copy() {
    try { await navigator.clipboard.writeText(link); setStatus("Link copied"); }
    catch { setStatus("Select the link above and copy it manually."); }
  }
  return <Modal title="Share catalog" close={close}>
    <div className="modal-body stack">
      <div className="hint"><h3><Icon name="globe" size={18}/>{count(published,"perfume")} listed</h3>
        <p>Anyone with the link can view listed perfumes without signing in. Purchase prices, retail prices, quantities and private notes stay hidden.</p>
      </div>
      <p>To list a perfume, edit it, check “Show in public catalog” and set a catalog price.</p>
      <label>Catalog link<input readOnly value={link} onFocus={e=>e.target.select()}/></label>
      {["localhost","127.0.0.1"].includes(location.hostname) &&
        <small>This link only works on this computer. Deploy Scentory to share it with others.</small>}
      <div className="row wrap">
        <button className="primary" onClick={copy}><Icon name="copy"/>Copy link</button>
        <a className="button secondary" href={link} target="_blank" rel="noreferrer">Preview<Icon name="external" size={17}/></a>
      </div>
      {status && <small role="status">{status}</small>}
    </div>
  </Modal>;
}

function Detail({item,catalog,edit,remove,close}:{
  item:Entry; catalog?:string;edit:(item:Scent)=>void;remove:(item:Scent)=>Promise<void>;close:()=>void;
}) {
  const [confirm,setConfirm] = React.useState(false);
  const [busy,setBusy] = React.useState(false);
  const [error,setError] = React.useState("");
  const owner = "quantity" in item ? item : undefined;
  return <Modal title={confirm?"Delete perfume?":"Perfume details"} close={close} locked={busy}>
    {confirm && owner ? <div className="modal-body stack">
      <p>This will permanently remove {count(owner.quantity,"bottle")} of <strong>{item.brand} {item.name}</strong> and the saved photo from your inventory and catalog.</p>
      <ErrorText error={error}/>
      <div className="row end"><button className="secondary" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>
        <button className="danger" disabled={busy} onClick={async()=>{
          setBusy(true);
          try {await remove(owner);} catch(e) {setError(message(e));setBusy(false);}
        }}>{busy?"Deleting…":"Delete"}</button>
      </div>
    </div> : <>
      <div className="modal-body stack">
        <div className="detail-photo"><Picture item={item} catalog={catalog}/></div>
        <div><div className="eyebrow">{item.brand}</div><h2>{item.name}</h2><p>{subtitle(item)}</p></div>
        {item.description && <p className="multiline">{item.description}</p>}
        <dl>
          {owner && <>
            <div><dt>Quantity</dt><dd>{count(owner.quantity,"bottle")}</dd></div>
            <div><dt>Purchase price</dt><dd>{formatPrice(owner.purchase)}</dd></div>
            <div><dt>Suggested retail price</dt><dd>{formatPrice(owner.retail)}</dd></div>
          </>}
          <div><dt>{owner ? "Catalog price" : "Price"}</dt><dd>{item.listing ? formatPrice(item.listing) : "Private"}</dd></div>
        </dl>
        {owner?.notes && <div className="hint"><h3><Icon name="lock" size={16}/>Private notes</h3><p className="multiline">{owner.notes}</p></div>}
      </div>
      {owner && <div className="modal-footer row between">
        <button className="link red" onClick={()=>setConfirm(true)}><Icon name="trash" size={17}/>Delete</button>
        <button className="primary" onClick={()=>edit(owner)}><Icon name="edit" size={18}/>Edit perfume</button>
      </div>}
    </>}
  </Modal>;
}

function Card({item,catalog,open}:{item:Entry;catalog?:string;open:()=>void}) {
  const owner = "quantity" in item ? item : undefined;
  return <button className="entry" onClick={open}>
    <div className="thumb">
      <Picture item={item} catalog={catalog}/>
      {owner && <span className="quantity">× {owner.quantity}</span>}
    </div>
    <div className="info">
      <div className="eyebrow">{item.brand}</div>
      <h3>{item.name}</h3>
      <small>{subtitle(item)}</small>
    </div>
    <div className="prices">
      {owner && <div className="cash"><small>Paid</small><strong>{formatPrice(owner.purchase)}</strong></div>}
      {(!owner || item.listing) && <div className="cash published">{owner && <small>Listed</small>}<strong>{formatPrice(item.listing)}</strong></div>}
    </div>
  </button>;
}

type Filter = "All"|"Listed"|"Private";
export function Collection({inventory,config,catalog,listings,refresh,signedOut}:Props) {
  const [dialog,setDialog] = React.useState<Dialog>();
  const [query,setQuery] = React.useState("");
  const [filter,setFilter] = React.useState<Filter>("All");
  const [sort,setSort] = React.useState("Recent");
  const [layout,setLayout] = React.useState("grid");
  const [error,setError] = React.useState("");
  const [notice,setNotice] = React.useState("");
  const [busy,setBusy] = React.useState(false);
  const [scan,setScan] = React.useState<PhotoSearch>();
  const [preparing,setPreparing] = React.useState(false);
  const request = React.useRef(0);
  const items:Entry[] = inventory?.items ?? listings ?? [];
  const total = inventory?.items.reduce((sum,item)=>sum+item.quantity,0) || 0;
  const results:Entry[] = React.useMemo(()=>scan && inventory
    ? photoMatches(inventory.items,scan.signature) : items,[scan,inventory,items]);
  const shown = results.filter(i=>matches(i,query) && (filter==="All" || !!i.listing===(filter==="Listed")));
  if (!scan && sort !== "Recent") {
    shown.sort((a,b)=>sort==="Brand" ? a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name)
      : sort==="Name" ? a.name.localeCompare(b.name) : ("quantity" in b ? b.quantity : 0)-("quantity" in a ? a.quantity : 0));
  }
  React.useEffect(()=>{
    if (!notice) return;
    const t = setTimeout(()=>setNotice(""),4500);
    return ()=>clearTimeout(t);
  },[notice]);
  function close() {setDialog(undefined);}
  function clear() {
    ++request.current;
    setQuery(""); setFilter("All"); setScan(undefined); setPreparing(false);
  }
  async function update(action:"add"|"edit"|"delete",item?:Scent,draft?:Draft) {
    const result = await api<{id?:string}>(action,{...draft,id:item?.id,version:item?.version});
    close(); setError("");
    if (action==="add") { clear(); setSort("Recent"); }
    const duplicate = inventory?.items.some(i=>i.id===result.id);
    setNotice(action==="delete" ? "Perfume deleted" : duplicate ? "Bottle count updated" : action==="add" ? "Perfume added" : "Changes saved");
    // Once the write succeeds, never invite a second increment if the read fails.
    try { await refresh(); }
    catch { setError("Change saved. Refresh to see your updated inventory."); }
  }
  async function logout() {
    setBusy(true);
    try {await api("logout",{}); signedOut();}
    catch (e) {close();setError(message(e));setBusy(false);}
  }
  async function byPhoto(file:File) {
    clear(); setPreparing(true); setError("");
    const id = ++request.current;
    try {
      const result = await prepare(file);
      if (request.current===id) setScan(result);
    } catch (e) {if (request.current===id) setError(message(e));}
    finally {if (request.current===id) setPreparing(false);}
  }
  const add = <button className="primary" onClick={()=>setDialog({type:"add"})}><Icon name="plus"/>Add perfume</button>;
  const searching = !!(query || scan || filter!=="All");
  return <>
    <header><div className="shell topbar">
      <Logo/>
      {inventory ? <div className="row">
        <button className="flat share" onClick={()=>setDialog({type:"share"})}><Icon name="share" size={18}/>Share catalog</button>
        <button className="avatar" aria-label="Account" onClick={()=>setDialog({type:"account"})}>{Array.from(inventory.username)[0].toUpperCase()}</button>
      </div> : <span className="row muted"><Icon name="globe" size={17}/>Public catalog</span>}
    </div></header>
    <main className="shell">
      <section className="heading">
        <div>
          <h1>{inventory ? "My collection" : "Perfume catalog"}</h1>
          <p>{count(items.length,"perfume")}{inventory && <> · {count(total,"bottle")} · {items.filter(i=>i.listing).length} listed</>}</p>
        </div>
        {inventory && items.length>0 && <div className="row actions">
          <FileButton select={byPhoto} disabled={preparing}>{preparing?"Preparing…":"Find by photo"}</FileButton>
          {add}
        </div>}
      </section>
      {error && <div className="row wrap"><ErrorText error={error}/><button className="link" onClick={()=>location.reload()}>Refresh</button></div>}
      {items.length>0 && <>
        <section className="toolbar">
          <div className="search">
            <Icon name="search"/><input type="search" aria-label="Search perfumes" placeholder={inventory?"Search by name, brand, notes or price":"Search perfumes"}
              value={query} onChange={e=>setQuery(e.target.value)}/>
          </div>
          {inventory && <div className="segments filters">
            {(["All","Listed","Private"] as const).map(name=>
              <button key={name} aria-pressed={filter===name} onClick={()=>setFilter(name)}>{name}</button>)}
          </div>}
          {!scan && <label className="sort"><Icon name="sort" size={18}/>
            <select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort perfumes">
              <option value="Recent">Newest</option><option>Name</option><option>Brand</option>
              {inventory && <option>Quantity</option>}
            </select>
          </label>}
          <div className="segments views">{(["grid","list"] as const).map(view=>
            <button key={view} aria-label={view+" view"} aria-pressed={layout===view} onClick={()=>setLayout(view)}><Icon name={view} size={18}/></button>)}
          </div>
        </section>
        {scan && <section className="scan row">
          <img src={"data:image/jpeg;base64,"+scan.photo} alt="Search photo"/>
          <div className="grow">
            <h3>Similar photos</h3><small role="status">Ranked by color and layout</small>
          </div>
          <button className="icon" aria-label="Clear photo search" onClick={clear}><Icon name="close"/></button>
        </section>}
      </>}
      {shown.length>0 ? <section className={"entries "+layout}>
        {shown.map(item=><Card key={item.id+("version" in item ? "-"+item.version : "")} item={item} catalog={catalog}
          open={()=>setDialog({type:"detail",item})}/>)}
      </section> : <section className="empty">
        <div className="seal"><Icon name={searching?"search":"bottle"} size={33}/></div>
        {searching ? <>
          <h2>No matches found</h2>
          <p>{scan ? "Try a similar angle and background, or clear the photo and search by name." : "Try a different search or clear your filters."}</p>
          <button className="secondary" onClick={clear}>Clear search</button>
        </> : inventory ? <>
          <h2>Add your first perfume</h2>
          <p>Take a photo of the bottle, record what you paid and find it again by photo or name.</p>
          {add}
        </> : <><h2>No perfumes listed yet</h2><p>Check back when new perfumes are available.</p></>}
      </section>}
    </main>
    {notice && <div className="toast" role="status"><Icon name="check" size={18}/>{notice}</div>}
    {dialog?.type==="account" && inventory && <Modal title="Account" close={close} locked={busy}>
      <div className="modal-body stack">
        <div><h3>{inventory.username}</h3><p>{config?.local?"Local database":"Supabase"}</p></div>
        <button className="secondary" onClick={logout} disabled={busy}><Icon name="exit"/>Sign out</button>
      </div>
    </Modal>}
    {dialog?.type==="share" && inventory && <Share inventory={inventory} close={close}/>}
    {dialog?.type==="detail" && <Detail item={dialog.item} catalog={catalog} close={close}
      edit={item=>setDialog({type:"edit",item})} remove={item=>update("delete",item)}/>}
    {(dialog?.type==="add"||dialog?.type==="edit") && inventory && <Editor
      items={inventory.items} item={dialog.type==="edit"?dialog.item:undefined} close={close}
      save={draft=>dialog.type==="edit"?update("edit",dialog.item,draft):update("add",undefined,draft)}/>}
  </>;
}
