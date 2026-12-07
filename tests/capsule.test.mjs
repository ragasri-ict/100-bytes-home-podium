import{deepEqual,equal,ok}from'node:assert/strict';
import test from'node:test';
import{load}from'./runtime.mjs';

test('custom art and text travel as parity-only binary capsules',async()=>{
	const{sender,capsule}=load(['wire','sender','capsule'],'({sender,capsule})');
	const receiver=load(['wire','receiver'],'receiver');
	const art=Uint8Array.from({length:256},(_,i)=>Number(i%16===4||i>>4===11));
	for(const[kind,source,k]of[['bitmap',art,2],['text','🌙 星 <b>Home</b>',1]]){
		let bytes=sender.encode(kind,source,k,2*k,'raw').bytes;
		const expected=bytes.slice(bytes.length/2);
		for(let id=0;id<k;id++){
			const old=bytes;
			bytes=capsule.erase(old,id);
			ok(old.every(n=>n===0));
		}
		deepEqual(bytes,expected);
		equal(capsule.erase(bytes,0),bytes);
		const recovered=await receiver.receiveFile(new Blob([bytes]));
		deepEqual(recovered.pixels??recovered.text,source);
		equal(receiver.receive(bytes.slice(0,-1)).code,'truncated');
		equal(receiver.receive(capsule.erase(bytes,k)).code,k===1?'no-packets':'insufficient');
	}
});
