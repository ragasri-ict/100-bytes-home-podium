import{deepEqual,equal,ifError,notEqual,ok,throws}from'node:assert/strict';
import{spawnSync}from'node:child_process';
import test from'node:test';
import{load,scripts}from'./runtime.mjs';

const{wire,sender,channel}=load(['wire','sender','channel'],'({wire,sender,channel})');
const receiver=load(['wire','receiver'],'receiver');
const bytes=values=>Uint8Array.from(values);
const hex=values=>Buffer.from(values).toString('hex');
const fromHex=data=>bytes(Buffer.from(data,'hex'));
const ascii=text=>new TextEncoder().encode(text);
const goldenA='a00008000101414581368b';
// Cross-checked with polynomial long division and Python zlib, outside the implementation.
const goldenPacked='a13006010404804100a131064227eaaaee00a13206b01faf26f400a13306d56a82de4800';

function seeded(seed){
	return limit=>{
		seed=(Math.imul(seed,1664525)+1013904223)>>>0;
		return Math.floor(seed/2**32*limit);
	};
}
function select(frame,ids){
	const stride=frame[2]+3;
	return Uint8Array.from(ids.flatMap(id=>Array.from(frame.subarray(id*stride,(id+1)*stride))));
}
function encode(...args){
	const result=sender.encode(...args);
	equal(result.ok,true,result.code);
	return result;
}
function decode(capture){
	const result=receiver.receive(capture);
	equal(result.ok,true,result.code);
	return result;
}
const unpackForFixture=values=>bytes(Array.from(values).flatMap(byte=>
	byte.toString(2).padStart(8,'0').split('').map(Number)));
function change(frame,offset,value){
	const changed=frame.slice();
	changed[offset]=value;
	return changed;
}

test('GF(256) known answers, exhaustive products, inverses and matrix pivots',t=>{
	function polynomialProduct(a,b){
		let expanded=0;
		for(let bit=0;bit<8;bit++)if((b>>bit)&1)expanded^=a<<bit;
		for(let bit=14;bit>=8;bit--){
			if(expanded&(1<<bit))expanded^=0b100011101<<(bit-8);
		}
		return expanded;
	}
	equal(wire.multiply(0x57,0x83),0x31);
	equal(wire.multiply(0x80,2),0x1D);
	for(let a=0;a<256;a++){
		for(let b=0;b<256;b++)equal(wire.multiply(a,b),polynomialProduct(a,b));
		if(a)equal(polynomialProduct(a,wire.inverse(a)),1);
	}
	throws(()=>wire.inverse(0),/no field inverse/);
	equal(hex(wire.row(2,2)),'8ef4');
	equal(hex(wire.row(2,3)),'f48e');
	const inputs=[bytes([1]),bytes([2])];
	equal(hex(wire.combine(wire.row(2,2),inputs,1)),'7b');
	equal(hex(wire.combine(wire.row(2,3),inputs,1)),'f5');
	deepEqual(Array.from(wire.invert([bytes([0,2]),bytes([1,0])]),hex),['0001','8e00']);
	equal(wire.invert([bytes([1,1]),bytes([1,1])]),null);
	t.diagnostic('65,536 independent field products and 255 inverse checks');
});

test('golden CRC-32, raw and parity-protected RLE wire captures',()=>{
	equal(wire.crc32(ascii('123456789')),0xCBF43926);
	equal(wire.crc32(bytes([])),0);
	equal(hex(encode('text','A',1,1).bytes),goldenA);
	equal(hex(encode('text','AAAB',2,4,'rle').bytes),goldenPacked);
	equal(decode(fromHex(goldenA)).text,'A');
	equal(decode(select(fromHex(goldenPacked),[3,2])).text,'AAAB');
	equal(decode(fromHex('a0000b0103040241414117f47b09')).text,'AAA');
});

test('lossless compression boundaries, bitmap packing and strict UTF-8',t=>{
	const random=seeded(0xC0DEC0DE);
	const lengths=[0,1,2,3,5,127,128,129,130,131,132,133,254,255];
	for(const length of lengths){
		for(const raw of[
			bytes(Array.from({length},(_,i)=>i)),new Uint8Array(length).fill(0x65),
			bytes(Array.from({length},()=>random(256))),
			bytes(Array.from({length},(_,i)=>(Math.floor(i/7)%4?i:0)&255))
		])deepEqual(receiver.decompress(sender.compress(raw),length),raw);
	}
	equal(hex(sender.compress(new Uint8Array(130).fill(65))),'ff41');
	equal(hex(sender.compress(new Uint8Array(131).fill(65))),'ff410041');
	equal(hex(sender.compress(ascii('ABCCCDE'))),'0141428043014445');
	equal(receiver.decompress(bytes([128]),3),null);
	equal(receiver.decompress(bytes([1,65]),2),null);
	equal(receiver.decompress(bytes([128,65]),2),null);
	equal(receiver.decompress(bytes([0,65]),2),null);
	equal(receiver.decompress(bytes([]),256),null);

	const bitmap=new Uint8Array(256);
	for(const pixel of[0,7,8,18,255])bitmap[pixel]=1;
	const drawing=decode(encode('bitmap',bitmap,2,2,'raw').bytes);
	equal(hex(drawing.raw),'818020'+'00'.repeat(28)+'01');
	deepEqual(drawing.pixels,bitmap);
	const text='\uFEFF café e\u0301 🚀\r\n ';
	equal(decode(encode('text',text,3,4,'raw').bytes).text,text);
	equal(decode(encode('text','é'.repeat(1),1,2).bytes).text,'é');
	equal(decode(encode('text','x'.repeat(255),4,6).bytes).text.length,255);
	equal(sender.encode('text','',1,1).code,'memory');
	equal(sender.encode('text','\ud800',1,1).code,'memory');
	equal(sender.encode('text','é'.repeat(128),1,1).code,'memory');
	equal(sender.encode('bitmap',new Uint8Array(255),1,1).code,'memory');
	equal(sender.encode('bitmap',new Uint8Array(256).fill(2),1,1).code,'memory');
	const expanded=Array.from({length:254},(_,i)=>String.fromCharCode(32+i%90)).join('');
	equal(sender.quote('text',expanded,1,1).choices[1].ledger.payload,256);
	equal(sender.encode('text',expanded,1,1,'rle').code,'over-budget');
	t.diagnostic(`${lengths.length*4} RLE edge-pattern round trips`);
});

test('all exactly-k survivor sets for every feasible raw wire width and profile',t=>{
	let cases=0,profiles=0,widths=0;
	for(let n=1;n<=8;n++){
		for(let k=1;k<=n;k++){
			profiles++;
			for(let width=1;n*(width+3)<=100;width++){
				const length=Math.max(1,(width-1)*k-6);
				if(length+7>width*k)continue;
				widths++;
				const text=Array.from({length},(_,i)=>String.fromCharCode(33+(i*41)%89)).join('');
				const frame=encode('text',text,k,n,'raw').bytes;
				equal(frame.length,n*(width+3));
				for(let mask=1;mask<2**n;mask++){
					const ids=Array.from({length:n},(_,i)=>n-1-i).filter(i=>mask&(1<<i));
					if(ids.length!==k)continue;
					const capture=select(frame,ids);
					equal(decode(capture).text,text,`${k}/${n} width ${width} mask ${mask}`);
					cases++;
				}
			}
		}
	}
	equal(profiles,36);
	equal(cases,4805);
	t.diagnostic(`${cases} captures across ${profiles} profiles and ${widths} profile-width pairs`);
});

test('10,000 seeded randomized recoveries with shuffled survivors and source types',t=>{
	const random=seeded(0x6140B173);
	let bitmaps=0,rle=0,erased=0,parityOnly=0;
	for(let i=0;i<10_000;i++){
		const n=1+random(8),k=1+random(n);
		const bitmap=random(4)===0;
		const repetitive=random(2)===0;
		const length=1+random(255);
		const memory=bitmap
			?bytes(Array.from({length:256},()=>repetitive?0:random(2)))
			:Array.from({length},()=>repetitive?'X':String.fromCharCode(32+random(95))).join('');
		const kind=bitmap?'bitmap':'text';
		const quoted=sender.quote(kind,memory,k,n);
		let legal=Array.from(quoted.choices,entry=>entry).filter(choice=>choice.fits);
		// Keep the profile when a large candidate cannot fit.
		const source=legal.length?memory:'X'.repeat(1+random(3));
		const sourceKind=legal.length?kind:'text';
		if(!legal.length)legal=Array.from(sender.quote(sourceKind,source,k,n).choices).filter(choice=>choice.fits);
		const sent=encode(sourceKind,source,k,n,legal[random(legal.length)].codec);
		const ids=Array.from({length:n},(_,id)=>id);
		for(let j=n-1;j>0;j--){
			const other=random(j+1);
			[ids[j],ids[other]]=[ids[other],ids[j]];
		}
		const kept=ids.slice(0,k+random(n-k+1));
		const result=decode(select(sent.bytes,kept));
		equal(result.kind,sourceKind);
		if(sourceKind==='bitmap'){
			deepEqual(result.pixels,source);
			bitmaps++;
		}else{
			equal(result.text,source);
		}
		rle+=Number(sent.codec==='rle');
		erased+=Number(kept.length<n);
		parityOnly+=Number(kept.every(id=>id>=k));
	}
	for(const count of[bitmaps,rle,erased,parityOnly])ok(count>0);
	t.diagnostic(`10,000 captures, ${bitmaps} bitmaps, ${rle} RLE, ${erased} with losses, ${parityOnly} parity only`);
});

test('malformed, duplicate, missing, inconsistent and corrupted captures',async t=>{
	const raw=fromHex(goldenA),four=fromHex(goldenPacked);
	const tooWide=bytes([0xA0,0x70,10,...new Uint8Array(10)]);
	const invalid=[
		[null,'input'],[bytes([]),'no-packets'],[new Uint8Array(101),'oversized'],
		[raw.slice(0,2),'truncated'],[raw.slice(0,-1),'truncated'],
		[bytes([...raw,0]),'truncated'],[change(raw,0,0xB0),'version'],
		[change(raw,0,0xA8),'header'],[change(raw,1,0x80),'header'],
		[change(raw,1,1),'header'],[change(raw,2,0),'header'],[tooWide,'header'],
		[select(four,[1,1]),'duplicate'],[change(four,19,7),'header'],
		[select(four,[3]),'insufficient'],[change(raw,3,5),'envelope'],
		[change(raw,4,0),'envelope'],[change(raw,5,255),'envelope'],
		[change(raw,4,2),'memory'],[change(raw,6,66),'crc'],
		[change(raw,10,raw[10]^1),'crc'],[change(four,21,four[21]^1),'inconsistent'],
		[change(select(four,[0,1]),17,1),'envelope'],
		[change(select(four,[0,1]),6,255),'compression'],
		[fromHex('a00009000202c0af72b9616b'),'utf8']
	];
	for(const[capture,code]of invalid)equal(receiver.receive(capture).code,code);
	const missing=receiver.receive(select(four,[3]));
	equal(missing.received,1);
	equal(missing.required,2);
	const editedGeometry=change(change(select(four,[0,1]),1,0x20),10,0x21);
	equal(receiver.receive(editedGeometry).code,'crc');
	let read=false;
	const large=await receiver.receiveFile({size:101,arrayBuffer(){read=true;}});
	equal(large.code,'oversized');
	equal(read,false);
	equal((await receiver.receiveFile({size:1,arrayBuffer:async()=>new ArrayBuffer(2)})).code,'read');
	equal((await receiver.receiveFile({size:1,arrayBuffer:async()=>{throw Error();}})).code,'read');
	equal((await receiver.receiveFile(new File([raw],'capture.bin'))).text,'A');
	const random=seeded(0xBADCAB1E);
	let rejected=0;
	for(let i=0;i<1024;i++){
		const frame=i&1?raw:four;
		const at=random(frame.length),mask=1<<random(8);
		const result=receiver.receive(change(frame,at,frame[at]^mask));
		if(!result.ok)rejected++;
	}
	equal(rejected,1024);
	t.diagnostic(`${invalid.length+1} explicit malformed cases, 1,024 single-bit mutations, 4 file import checks`);
});

test('channel is reproducible, deletes actual records and independently decodes parity',()=>{
	const source=encode('text','AAAB',2,4,'rle').bytes;
	const crossing=channel.damage(source,1,2);
	deepEqual(Array.from(crossing.lost),[1,2]);
	equal(hex(crossing.bytes),hex(select(source,[0,3])));
	equal(hex(channel.damage(source,1,2).bytes),hex(crossing.bytes));
	deepEqual(Array.from(channel.damage(source,1,2,'burst').lost),[0,1]);
	deepEqual(Array.from(channel.damage(source,1,1,'data').lost),[1]);
	const parity=channel.damage(source,1,2,'burst').bytes;
	equal(hex(parity),hex(select(source,[2,3])));
	notEqual(parity.buffer,source.buffer);
	source.fill(0);
	equal(load(['wire','receiver'],'[typeof sender, typeof channel, typeof document].join(",")'),
		'undefined,undefined,undefined');
	const isolated=spawnSync(process.execPath,['-e',`
		${scripts.wire}
		${scripts.receiver}
		const input = require('node:fs').readFileSync(0);
		const result = receiver.receive(input);
		if (!result.ok) process.exit(1);
		process.stdout.write(result.raw);
	`],{input:parity,timeout:5000});
	ifError(isolated.error);
	equal(isolated.status,0,isolated.stderr.toString());
	equal(isolated.stdout.toString(),'AAAB');
	const complete=fromHex(goldenPacked);
	equal(channel.damage(complete,1,9).bytes.length,0);
	equal(channel.damage(complete,1,0,'burst').bytes.length,complete.length);
	equal(channel.damage(complete,0,1).code,'channel');
	equal(channel.damage(parity,1,1).code,'incomplete-send');
});

test('exact byte ledger and five mission feasibility witnesses',t=>{
	const band=unpackForFixture([...new Uint8Array(14),255,255,255,255,...new Uint8Array(14)]);
	const map=unpackForFixture(Array.from({length:32},(_,i)=>i*73&255));
	const note='Leave the porch light on. I have my key.';
	const rows=[
		['bitmap',band,3,4,'raw',100,'raw',[12,3,32,4,0,13,64],'data',1],
		['bitmap',band,2,5,'auto',100,'rle',[15,3,6,4,1,21,50],'burst',3],
		['bitmap',map,3,4,'auto',64,'raw',[12,3,32,4,0,13,64],'spread',1],
		['text',note,6,8,'auto',100,'raw',[24,3,40,4,1,16,88],'burst',2],
		['bitmap',map,3,5,'raw',100,'raw',[15,3,32,4,0,26,80],'burst',2]
	];
	for(const[kind,memory,k,n,packing,budget,codec,expected,mode,loss]of rows){
		const sent=encode(kind,memory,k,n,packing,budget);
		const{headers,fields,payload,crc,padding,parity,total}=sent.ledger;
		deepEqual([headers,fields,payload,crc,padding,parity,total],expected);
		equal(headers+fields+payload+crc+padding+parity,total);
		equal(sent.bytes.length,total);
		equal(sent.codec,codec);
		const capture=channel.damage(sent.bytes,1,loss,mode).bytes;
		if(memory===band&&loss===3)equal(capture.length,20);
		const decoded=decode(capture);
		deepEqual(decoded.pixels??decoded.text,memory);
	}
	const unprotected=encode('bitmap',band,3,3,'raw').bytes;
	equal(unprotected.length,48);
	equal(receiver.receive(channel.damage(unprotected,1,1,'data').bytes).code,'insufficient');
	for(const[memory,k,n,codec,budget,cost]of[[band,2,5,'raw',100,115],[map,3,4,'rle',64,68],[map,4,5,'raw',64,65]]){
		const refused=sender.encode('bitmap',memory,k,n,codec,budget);
		equal(refused.code,'over-budget');
		equal(refused.ledger.total,cost);
	}
	const long='Leave the porch light on. I still have the blue key.';
	const longTotals=Array.from({length:6},(_,i)=>{
		const choices=sender.quote('text',long,i+1,i+3).choices;
		ok(choices.every(choice=>!choice.fits));
		return Math.min(...Array.from(choices,choice=>choice.ledger.total));
	});
	equal(Math.min(...longTotals),104);
	const exact=Array.from({length:90},(_,i)=>String.fromCharCode(33+i)).join('');
	equal(encode('text',exact,1,1).bytes.length,100);
	equal(sender.encode('text',exact+'x',1,1).code,'over-budget');
	equal(encode('text','AAA',4,4).codec,'raw'); // Padding ties.
	equal(sender.encode('text','A',2,1).code,'profile');
	equal(sender.quote('text','A',1,1,101).code,'budget');
	t.diagnostic('Five priced witnesses, exact 100/101-byte boundary and raw tie-break');
});
