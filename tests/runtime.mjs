import{readFileSync}from'node:fs';
import vm from'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
export const scripts=Object.fromEntries([...html.matchAll(/<script id="([^"]+)">([\s\S]*?)<\/script>/g)].map(match=>match.slice(1)));
export function load(names,expression){
	const ctx=vm.createContext({Uint8Array,ArrayBuffer,TextEncoder,TextDecoder},
		{name:names.join('+'),codeGeneration:{strings:false,wasm:false}});
	for(const name of names)vm.runInContext(scripts[name],ctx,{filename:name});
	return vm.runInContext(expression,ctx);
}
