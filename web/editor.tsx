import type { Draft, Label, Money, Scent } from "../shared/model.js";
import { concentrations, currencies, identity } from "../shared/model.js";
import { prepare } from "./photo.js";
import { message, photoUrl } from "./client.js";
import { ErrorText, FileButton, Icon, Modal } from "./ui.js";

type PriceKey = "purchase" | "retail" | "listing";
const priceNames = {purchase:"Purchase price",retail:"Suggested retail price",listing:"Catalog price"};
function Price({field,value,update,required=false}:{
  field:PriceKey;value:Money;update:(price:Money)=>void;required?:boolean;
}) {
  return <div className="field">
    <label htmlFor={field}>{priceNames[field]}</label>
    <div className="price-field">
      <select aria-label={priceNames[field]+" currency"} value={value.currency} onChange={e=>update({...value,currency:e.target.value as Money["currency"]})}>
        {currencies.map(c=><option key={c}>{c}</option>)}
      </select>
      <input type="text" inputMode="decimal" id={field} value={value.amount} required={required}
        pattern="[0-9]{1,12}([.][0-9]{1,2})?" placeholder="0.00"
        title="Enter a price with up to two decimal places."
        onChange={e=>update({...value,amount:e.target.value.replace(",",".")})}/>
    </div>
  </div>;
}

export function Editor({item,items,close,save}:{
  item?:Scent; items:Scent[]; close:()=>void;save:(data:Draft)=>Promise<void>;
}) {
  const [label,setLabel] = React.useState<Label>(item ? {brand:item.brand,name:item.name,description:item.description,
    size:item.size,concentration:item.concentration} : {brand:"",name:"",description:"",size:null,concentration:""});
  const [quantity,setQuantity] = React.useState(String(item?.quantity ?? 1));
  const [notes,setNotes] = React.useState(item?.notes || "");
  const baseCurrency = item?.purchase?.currency || items.find(i=>i.purchase)?.purchase?.currency || "USD";
  const empty:Money = {currency:baseCurrency,amount:""};
  const [prices,setPrices] = React.useState({purchase:item?.purchase || empty, retail:item?.retail || empty, listing:item?.listing || empty});
  const [listed,setListed] = React.useState(!!item?.listing);
  const [photo,setPhoto] = React.useState<string|null>();
  const [signature,setSignature] = React.useState(item?.signature ?? null);
  const [preparing,setPreparing] = React.useState(false);
  const [saving,setSaving] = React.useState(false);
  const [error,setError] = React.useState("");
  const preview = photo ? "data:image/jpeg;base64," + photo : photo === undefined && item?.signature ? photoUrl(item.id,undefined,item.version) : "";
  const duplicate = !item && label.name && label.brand ? items.find(i=>identity(label)===identity(i)) : undefined;

  async function choose(file:File) {
    setError(""); setPreparing(true);
    try {
      const result = await prepare(file);
      setPhoto(result.photo); setSignature(result.signature);
    } catch (e) { setError(message(e)); }
    finally { setPreparing(false); }
  }
  const price = (field:PriceKey) => <Price field={field} value={prices[field]} required={field==="listing" && listed}
    update={value=>setPrices({...prices,[field]:value})}/>;
  async function submit() {
    setSaving(true); setError("");
    const value = (p:Money) => p.amount ? p : null;
    try {
      await save({...label,quantity:Number(quantity),notes,signature,photo,purchase:value(prices.purchase),
        retail:value(prices.retail), listing:listed && !duplicate ? value(prices.listing) : null});
    } catch (e) {setError(message(e)); setSaving(false);}
  }
  return <Modal title={item?"Edit perfume":"Add perfume"} close={close} wide locked={saving}>
    <form onSubmit={e=>{e.preventDefault(); void submit();}}>
      <div className="modal-body stack">
        <div className="photo-pick">
          {preview ? <img src={preview} alt="Selected perfume"/> : <div><Icon name="camera" size={30}/></div>}
          <section>
            <div className="row wrap">
              <FileButton select={choose} disabled={preparing||saving} className="secondary compact">
                {preparing?"Preparing…":preview?"Change photo":"Take or choose photo"}
              </FileButton>
              {preview && <button className="link" type="button" disabled={preparing||saving} onClick={()=>{
                setPhoto(null); setSignature(null);
              }}>Remove</button>}
            </div>
            <small>{preview ? "Enter the perfume details below." : "Optional. Center the bottle for easier photo searches."}</small>
          </section>
        </div>
        <div className="columns">
          <label>Brand<input required maxLength={100} value={label.brand} placeholder="e.g. Chanel"
            onChange={e=>setLabel({...label,brand:e.target.value})}/></label>
          <label>Perfume name<input required maxLength={100} value={label.name} placeholder="e.g. Chance"
            onChange={e=>setLabel({...label,name:e.target.value})}/></label>
        </div>
        <div className="sizes">
          <label>Concentration<input list="strengths" value={label.concentration} maxLength={60} placeholder="Eau de Parfum"
            onChange={e=>setLabel({...label,concentration:e.target.value})}/></label>
          <datalist id="strengths">{concentrations.map(c=><option key={c}>{c}</option>)}</datalist>
          <label>Size (ml)<input type="number" inputMode="decimal" step="any" min="0.01" max="100000" placeholder="50"
            value={label.size ?? ""} onChange={e=>setLabel({...label,size:e.target.value ? Number(e.target.value) : null})}/></label>
          <label>Quantity<input type="number" inputMode="numeric" required min={1} max={99999-(duplicate?.quantity||0)}
            value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
        </div>
        {duplicate && <p className="hint">You have {duplicate.quantity} already. This will bring the quantity to {duplicate.quantity+Number(quantity)}.
          Supplied prices replace the previous ones. Other saved details stay the same.</p>}
        {!duplicate && <label>Description<textarea value={label.description} rows={2} maxLength={1500}
          placeholder="Describe the fragrance" onChange={e=>setLabel({...label,description:e.target.value})}/></label>}
        <section className="group stack">
          <div><h3><Icon name="lock" size={17}/>Private details</h3><small>Prices are per bottle. Choose USD or EUR for each price.</small></div>
          <div className="columns">{price("purchase")}{price("retail")}</div>
          {!duplicate && <label>Private notes<textarea value={notes} rows={2} maxLength={1500}
            placeholder="Store, purchase date or shelf location" onChange={e=>setNotes(e.target.value)}/></label>}
        </section>
        {!duplicate && <section className="group stack">
          <label className="checkbox"><input type="checkbox" checked={listed} onChange={e=>setListed(e.target.checked)}/>
            Show in public catalog</label>
          {listed && <><small>Anyone with the link can see the photo, perfume details, description and catalog price.</small>
            {price("listing")}</>}
        </section>}
      </div>
      <div className="modal-footer">
        <ErrorText error={error}/>
        <div className="row end"><button type="button" disabled={saving} className="secondary" onClick={close}>Cancel</button>
          <button className="primary" disabled={saving || preparing}>{saving ? "Saving…" : item ? "Save changes" : duplicate ? "Update quantity" : "Save perfume"}</button>
        </div>
      </div>
    </form>
  </Modal>;
}
