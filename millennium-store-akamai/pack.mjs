// Embed only this package's static graphics function, without an SDK shim.
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
const result=await build({entryPoints:['webview/preload.ts'],write:false,bundle:true,
    format:'iife',globalName:'graphics',target:'es2020',minify:true,legalComments:'none'});
const code='function(){'+result.outputFiles[0].text+'\nreturn graphics.default()}';
mkdirSync('build',{recursive:true});
writeFileSync('build/worker.ts','export default '+JSON.stringify(code)+';\n');
