declare const ReactDOM: typeof import("react-dom/client");
import type { Config, Inventory, Listing } from "../shared/model.js";
import { api, HttpError, message } from "./client.js";
import { Auth } from "./auth.js";
import { Collection } from "./collection.js";
import { Logo, ErrorText } from "./ui.js";

const key = new URLSearchParams(location.search).get("catalog");

function App() {
  const [config,setConfig] = React.useState<Config>();
  const [inventory,setInventory] = React.useState<Inventory>();
  const [listings,setListings] = React.useState<Listing[]>();
  const [error,setError] = React.useState("");
  const [ready,setReady] = React.useState(false);
  async function refresh() {
    try {setInventory(await api<Inventory>("inventory"));}
    catch(e) {
      if (e instanceof HttpError && e.status===401) setInventory(undefined);
      else throw e;
    }
  }
  async function start() {
    setError("");
    try {
      if (key!==null) setListings(await api<Listing[]>("catalog",undefined,{key}));
      else {
        setConfig(await api<Config>("config"));
        await refresh();
      }
      setReady(true);
    } catch (e) {setError(message(e));}
  }
  React.useEffect(()=>{void start();},[]);
  if (error) return <main className="auth"><Logo/><ErrorText error={error}/>
    <button className="secondary" onClick={start}>Try again</button></main>;
  if (!ready) return <p className="loading" role="status">Opening Scentory…</p>;
  if (config && !inventory) return <Auth local={config.local} done={refresh}/>;
  return <Collection config={config} inventory={inventory} catalog={key ?? undefined}
    listings={listings} refresh={refresh} signedOut={()=>setInventory(undefined)}/>;
}

ReactDOM.createRoot(document.getElementById("app")!).render(<App/>);
