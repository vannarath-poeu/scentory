import { api, message } from "./client.js";
import { Logo, Icon, ErrorText } from "./ui.js";

export function Auth({local,done}:{local:boolean;done:()=>Promise<void>}) {
  const [register,setRegister] = React.useState(false);
  const [error,setError] = React.useState("");
  const [busy,setBusy] = React.useState(false);
  async function submit(form:HTMLFormElement) {
    setError(""); setBusy(true);
    try {
      await api(register ? "register" : "login",Object.fromEntries(new FormData(form)));
      await done();
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <main className="auth">
    <Logo/>
    <section className="auth-card">
      <h1>{register ? "Create an account" : "Welcome back"}</h1>
      <p>{register ? "Start your private perfume collection." : "Sign in to your perfume collection."}</p>
      <form className="stack" onSubmit={e=>{e.preventDefault(); void submit(e.currentTarget);}}>
        <label>Username<input type="text" required autoComplete="username" name="username"
          autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={register?"Choose a username":"Your username"}/>
          {register && <small>Use up to 32 characters. Start with a letter or number. Dots, underscores and hyphens are allowed.</small>}
        </label>
        <label>Password<input key={String(register)} type="password" name="password" minLength={8} maxLength={128}
          autoComplete={register?"new-password":"current-password"} required placeholder={register?"At least 8 characters":"Your password"}/></label>
        <ErrorText error={error}/>
        <button className="primary" disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}<Icon name="arrow"/></button>
      </form>
      <div className="switch">{register ? "Already have an account?" : "New to Scentory?"}
        <button type="button" disabled={busy} className="link" onClick={()=>{setRegister(!register);setError("");}}>
          {register?"Sign in":"Create account"}
        </button>
      </div>
    </section>
    {local && <small className="row"><Icon name="lock" size={15}/>Local database · Data stays on this computer</small>}
  </main>;
}
