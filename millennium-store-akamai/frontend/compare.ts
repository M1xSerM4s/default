// Public static fixtures, independent of the active page and the account.
const covers=[
    "2373990/018068a74847b3953278efacca07cfbe537a46c7",
    "294100/76e0613b8197327299d5dbabb0a7fd7828a689a2",
    "1808500/04baafaf64a5aa5f46ecda5d71889a4848dc0628",
    "1326470",
    "2887580/ffeee86b2364baad0261f63f612002d671dc653a"
];
export const requests=covers.length*2;
type Provider="akamai"|"fastly";
export function median(sample:number[]) {
    const a=[...sample].sort((x,y)=>x-y),n=a.length;
    return n?Math.round((a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2):undefined;
}
export function verdict(a:number[],f:number[]) {
    const none="Нет явного лидера";
    if(Math.min(a.length,f.length)<3)return "Недостаточно данных";
    const [best,other,name]=a.length>f.length || a.length===f.length && median(a)!<median(f)!
        ?[a,f,"Akamai"] as const:[f,a,"Fastly"] as const;
    const m=median(best)!;
    if(Math.max(...best)>Math.max(m*2.5,m+200))return none+" · нестабильно";


    const gap=median(other)!-m;
    return gap>=Math.max(20,m*.2)?"Рекомендация · "+name:none;
}
export function comparison(owner:()=>string|undefined,allowed:()=>boolean){
    let active:AbortController|undefined,epoch=0,account="",done=0,running=false;
    const success={akamai:0,fastly:0};
    const results={akamai:[] as number[],fastly:[] as number[]};
    function cancel(){
        if(!account && !active)return;
        epoch++;active?.abort();active=undefined;account="";done=0;running=false;
        success.akamai=success.fastly=0;
        results.akamai.length=results.fastly.length=0;
    }
    function guard(){
        if(!account)return false;
        if(owner()!==account || !allowed()){cancel();return false;}
        return true;
    }
    function view(){
        if(!guard())return undefined;
        function info(host:Provider){
            const sample=results[host];
            return (median(sample)??"—")+" мс · успешно "+success[host]+" · ошибок "+(covers.length-success[host]);
        }
        return running?{running,done}:{running,done,a:info("akamai"),f:info("fastly"),pairs:results.akamai.length,note:recommend()};
    }
    function recommend(){
        const a=results.akamai,f=results.fastly;
        const choice=verdict(a,f);
        if(choice.startsWith("Рекомендация")){
            const faster=median(a)!<median(f)!?"akamai":"fastly";
            const wins=a.filter((v,i)=>faster==="akamai"?v<f[i]:v>f[i]).length;
            if(success[faster]<Math.max(success.akamai,success.fastly) || wins<=a.length/2)
                return "Нет явного лидера · нестабильно";
        }
        return choice;
    }
    async function measure(host:Provider,id:string,token:number):Promise<{size:number;ms:number}|undefined>{
        const controller=active=new AbortController();
        const timer=window.setTimeout(()=>controller.abort(),2500);
        try{
            const url="https://shared."+host+".steamstatic.com/store_item_assets/steam/apps/"+id+"/header.jpg";
            const start=performance.now();
            const response=await fetch(url,{mode:"cors",cache:"no-store",credentials:"omit",redirect:"error",
                referrerPolicy:"no-referrer",signal:controller.signal});
            if(token!==epoch || !guard() || response.status!==200 || response.redirected ||
                response.headers.get("content-type")?.split(";")[0]!=="image/jpeg" ||
                Number(response.headers.get("content-length"))>65536 || !response.body)return undefined;
            const reader=response.body.getReader();
            let size=0,first=0,last=0;
            while(true){
                const chunk=await reader.read();
                if(token!==epoch || !guard() || controller.signal.aborted)return undefined;
                if(chunk.done)break;
                if(size+chunk.value.length>65536)return undefined;
                for(const byte of chunk.value){
                    if(size++<2)first=first*256+byte;
                    last=((last<<8)|byte)&65535;
                }
            }
            const ms=performance.now()-start;
            if(size>256 && first===0xffd8 && last===0xffd9 && ms>=0 && ms<2500)
                return {ms,size};
            return undefined;
        }catch{return undefined; /* Includes CORS/CSP, timeout and cancellation. Never retry via a proxy. */}
        finally{clearTimeout(timer);controller.abort();if(active===controller)active=undefined;}
    }
    async function start(){
        if(running)return;
        cancel();
        const id=owner();
        if(!id || !allowed())return;
        account=id;running=true;
        const token=epoch;
        let swap=Math.random()<.5;
        for(const cover of covers){
            const order:Provider[]=swap?["fastly","akamai"]:["akamai","fastly"];
            swap=!swap;
            const pair:Partial<Record<Provider,{ms:number;size:number}>>={};
            for(const host of order){
                if(token!==epoch || !guard())return;
                const sample=await measure(host,cover,token);
                if(token!==epoch || !guard())return;
                if(sample){pair[host]=sample;success[host]++;}
                done++;
            }
            if(pair.akamai && pair.fastly && pair.akamai.size===pair.fastly.size){
                results.akamai.push(pair.akamai.ms);
                results.fastly.push(pair.fastly.ms);
            }
        }
        running=false;
    }
    return {cancel,view,guard,start};
}
