import type { ReactNode } from "react";
import type { Listing, Scent } from "../shared/model.js";
import { photoUrl } from "./client.js";

const paths = {
  bottle:"M9 6V2h6v4z M10 6v3h4V6 M7 9h10a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a3 3 0 0 1 3-3Z M9 14h6v4H9Z",
  plus:"M12 5v14M5 12h14", minus:"M5 12h14", close:"M6 6l12 12M18 6 6 18",
  search:"M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z M16 16l5 5",
  camera:"M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  share:"M8 11l8-5M8 13l8 5M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  arrow:"M5 12h14M13 6l6 6-6 6", external:"M14 4h6v6M20 4 10 14M10 5H4v15h15v-6",
  check:"M4 12l5 5L20 6", edit:"M4 16 16 4l4 4L8 20l-5 1zM13 7l4 4",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  list:"M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11",
  copy:"M8 8h12v13H8zM4 16V3h12",
  globe:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z",
  lock:"M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3",
  down:"M6 9l6 6 6-6", sort:"M3 7h17M3 12h12M3 17h7",
  trash:"M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7",
  exit:"M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"
};

export function Icon({name,size=20}:{name:keyof typeof paths; size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}

export function Logo() {
  return <span className="wordmark"><Icon name="bottle" size={29}/>Scentory</span>;
}
export type Entry = Scent | Listing;
export function subtitle(item:Entry) {
  return [item.concentration, item.size && item.size + " ml"].filter(Boolean).join(" · ");
}
export function Picture({item,catalog}:{item:Entry;catalog?:string}) {
  const [failed,setFailed] = React.useState(false);
  const hasPhoto = "signature" in item ? item.signature : item.hasPhoto;
  if (!hasPhoto || failed) return <div className="placeholder" aria-label="No photo">{item.brand[0]}{item.name[0]}</div>;
  return <img alt={item.name} src={photoUrl(item.id,catalog,"version" in item ? item.version : undefined)}
    loading="lazy" onError={()=>setFailed(true)}/>;
}
export function Modal({title,close,children,wide=false,locked=false}:{
  title:string;close:()=>void;children:ReactNode;wide?:boolean;locked?:boolean;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const id = React.useId();
  React.useEffect(()=>{
    const dialog = ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog ref={ref} aria-labelledby={id} className={wide ? "wide" : ""}
      onCancel={e=>{e.preventDefault(); if (!locked) close();}}>
    <div className="modal-header"><h2 id={id}>{title}</h2>
      <button className="icon" type="button" aria-label="Close" disabled={locked} onClick={close}><Icon name="close"/></button>
    </div>
    {children}
  </dialog>;
}
export function ErrorText({error}:{error:string}) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

export function FileButton({children,select,className="secondary",disabled=false}:{
  children:ReactNode; select:(file:File)=>void; className?:string;disabled?:boolean;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  return <>
    <input type="file" tabIndex={-1} hidden accept="image/*" ref={input}
      onChange={e=>{const file=e.target.files?.[0]; e.target.value=""; if (file) select(file);}}/>
    <button type="button" className={className} onClick={()=>input.current?.click()} disabled={disabled}>
      <Icon name="camera"/>{children}
    </button>
  </>;
}
