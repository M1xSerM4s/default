// Optional real 3.10.0 SDK with a local, in-memory transport double.
// Neither this file nor the SDK shim is part of the STAR.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {id} from './package.mjs';
export function protocol(send){
    if(!process.env.SDK310)return class {
        constructor(name){assert.equal(name,id)}
        send(...args){return send(...args)}
    };
    const source=readFileSync(join(process.env.SDK310,'src/typescript/sdk/src/millennium-api.ts'),'utf8');
    const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
    const ctx={exports:{},location:{hostname:'steamloopback.host'},addEventListener(){},console};
    ctx.window=ctx;
    ctx.__millennium_cdp_proxy__=raw=>{
        const x=JSON.parse(raw);
        assert.equal(x.pluginName,id);assert.equal(x.action,'cdp_call');
        send(x.method,x.params,x.sessionId).then(v=>ctx.__millennium_cdp_resolve__(x.callbackId,v),
            ()=>ctx.__millennium_cdp_reject__(x.callbackId,'test'));
    };
    vm.runInNewContext(js,ctx);
    return ctx.exports.MillenniumChromeDevToolsProtocol;
}
