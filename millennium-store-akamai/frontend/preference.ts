import {pluginConfig} from "millennium";
import {validCDN,type CDN} from "../cdn";
export function preference(change:()=>void){
    let mode:CDN="steam",ready=false,saving=false,failed=false,closed=false;
    async function load(){
        try{
            const value=await pluginConfig.get("cdn");
            if(closed)return;
            if(value!=null && !validCDN(value))throw Error();
            mode=value??"akamai";
        }catch{failed=true;}
        ready=true;
    }
    void load();
    async function choose(next:unknown){
        if(!ready || closed || saving || !validCDN(next))return;
        saving=true;
        if(mode!==next){mode=next;change();}
        try{await pluginConfig.set("cdn",next);failed=false;}
        catch{failed=true;}
        finally{saving=false;}
    }
    return {choose,get:()=>mode,state:()=>({ready,saving,failed}),close(){closed=true;}};
}
