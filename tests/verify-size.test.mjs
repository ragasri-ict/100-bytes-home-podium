import{equal,ifError,ok}from'node:assert/strict';
import{spawnSync}from'node:child_process';
import{mkdir,mkdtemp,readFile,rm,writeFile}from'node:fs/promises';
import{tmpdir}from'node:os';
import{join}from'node:path';
import test from'node:test';

test('counts the full tree and enforces exact byte boundaries',async t=>{
	const root=await mkdtemp(join(tmpdir(),'100bytes-size-'));
	t.after(()=>rm(root,{recursive:true,force:true}));
	for(const dir of['tools','.git','nested/.git']){
		await mkdir(join(root,dir),{recursive:true});
	}
	const checker=await readFile(new URL('../tools/verify-size.mjs',import.meta.url));
	const script=join(root,'tools','verify-size.mjs');
	await writeFile(script,checker);
	const files={'.gitignore':'extra.bin\n','.hidden':'abc','nested/.git/data':'d'};
	let fixedBytes=checker.length;
	for(const[name,data]of Object.entries(files)){
		await writeFile(join(root,name),data);
		fixedBytes+=Buffer.byteLength(data);
	}
	await writeFile(join(root,'.git/data'),Buffer.alloc(110_000));

	function run(flags,status,output){
		const result=spawnSync(process.execPath,[script,...flags],{encoding:'utf8'});
		ifError(result.error);
		equal(result.status,status,result.stdout+result.stderr);
		ok((result.stdout+result.stderr).includes(output),output);
	}
	for(const[size,flags,status]of[
		[89_999,['--strict-targets'],0],[90_000,['--strict-targets'],1],
		[102_400,[],0],[102_401,[],1]
	]){
		await writeFile(join(root,'extra.bin'),Buffer.alloc(size-fixedBytes));
		run(flags,status,`Project: ${size} bytes`);
	}
	await writeFile(join(root,'extra.bin'),'');
	run(['--release'],1,'requires a nonempty');
	const html=join(root,'index.html');
	await writeFile(html,Buffer.alloc(31_999));
	run(['--strict-targets','--release'],0,'index.html SHA-256');
	await writeFile(html,Buffer.alloc(32_000));
	run(['--strict-targets'],1,'Planning target');
	run(['--release'],0,'Planning target');
});
