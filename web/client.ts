export class HttpError extends Error {
  status: number;
  constructor(status:number, message:string) { super(message); this.status = status; }
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong. Please try again.";
}
export async function api<T>(action:string, body?:unknown, params:Record<string,string>={}):Promise<T> {
  const response = await fetch("/api/scentory?" + new URLSearchParams({action,...params}), {
    method:body === undefined ? "GET" : "POST",
    headers:body === undefined ? {} : {"Content-Type":"application/json"},
    body:body === undefined ? undefined : JSON.stringify(body),
    signal:AbortSignal.timeout(35000)
  }).catch(() => { throw new Error("Couldn’t reach Scentory. Check your connection and try again."); });
  const result = await response.json().catch(() => { throw new Error("Unexpected response from Scentory. Try again."); });
  if (!response.ok) throw new HttpError(response.status,result.error || "Request failed.");
  return result;
}
export function photoUrl(id:string, key?:string, version?:number) {
  return "/api/scentory?" + new URLSearchParams({action:"photo",id,...(key ? {key} : {}),...(version ? {v:String(version)} : {})});
}
