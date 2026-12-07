import{deepEqual,equal}from'node:assert/strict';
import test from'node:test';
import{load}from'./runtime.mjs';

const{story,sender,channel}=load(['wire','receiver','sender','channel','story'],'({story,sender,channel})');
const receive=load(['wire','receiver'],'receiver.receive');
const utf8=new TextEncoder();
test('archive rejects a valid CRC capture of the wrong chapter memory',()=>{
	const trace=(chapter,choice)=>channel.damage(
		sender.encode('bitmap',story.chapters[chapter].choices[choice][1],3,6,'rle').bytes,
		1,3,'burst').bytes;
	const wrong=trace(4,1),correct=trace(0,1);
	equal(receive(wrong).ok,true);
	const run=story.open(null,1);
	equal(run.remember(0,wrong),false);
	equal(run.remember(0,correct),true);
	const history=[Buffer.from(wrong).toString('hex'),Buffer.from(correct).toString('hex')];
	equal(story.open({getItem:()=>JSON.stringify({seed:1,history}),setItem(){}},1).size,0);
});
function raw(kind,value){
	return kind==='text'?utf8.encode(value):Uint8Array.from(
		Array.from(value).join('').match(/.{8}/g),bits=>parseInt(bits,2));
}
function packedSize(bytes){
	// V1 greedily reserves runs of 3+, with bounded literal blocks.
	let cost=0,literals=0;
	for(let i=0;i<bytes.length;){
		let run=1;
		while(run<130&&i+run<bytes.length&&bytes[i+run]===bytes[i])run++;
		if(run>=3){
			cost+=2+(literals?1+literals:0);
			literals=0;
			i+=run;
		}else{
			i++;
			if(++literals===128){cost+=129;literals=0;}
		}
	}
	return cost+(literals?1+literals:0);
}

test('independent campaign ledger enumeration and survivor-only decoding',t=>{
	let plans=0,delivered=0,failed=0;
	const defaults=[];
	for(const chapter of story.chapters){
		const kind=story.kind(chapter);
		const min=[];
		for(const[,source]of chapter.choices||[['draft',chapter.draft]]){
			const input=raw(kind,source);
			for(const k of chapter.sizes){
				for(let r=0;r<=chapter.loss[1];r++){
					for(const codec of['raw','rle']){
						const p=codec==='raw'?input.length:packedSize(input);
						const total=(k+r)*(3+Math.ceil((7+p)/ k));
						const result=sender.encode(kind,source,k,k+r,codec,chapter.budget);
						equal(result.ledger.total,total);
						equal(result.ok,total<=chapter.budget);
						plans++;
						if(!result.ok)continue;
						equal(result.bytes.length,total);
						for(const losses of new Set(chapter.loss)){
							const capture=channel.damage(result.bytes,1,losses,chapter.mode);
							const decoded=receive(capture.bytes);
							equal(decoded.ok,r>=losses);
							if(decoded.ok){
								deepEqual(decoded.raw,input);
								delivered++;
								if(r>=chapter.loss[1])min.push(total);
							}else failed++;
						}
					}
				}
			}
		}
		defaults.push(Math.min(...min));
	}
	deepEqual(defaults,[60,56,57,91,56,58]);
	for(const[value,fits]of[['茶🌙é',true],['a'.repeat(25),true],['a'.repeat(26),false],['🌙'.repeat(64),false],['',false],['\ud800',false]]){
		equal(sender.encode('text',value,2,3,'raw',58).ok,fits);
	}
	t.diagnostic(`${plans} plans, ${delivered} successful captures, ${failed} insufficient; guaranteed minima for authored inputs: ${defaults.join(', ')} B`);
});
