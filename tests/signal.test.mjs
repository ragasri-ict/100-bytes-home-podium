import{deepEqual,equal,ok}from'node:assert/strict';
import test from'node:test';
import{load}from'./runtime.mjs';

test('Signal v1 UTC, seeded optima, exact replay and records',t=>{
	const{signal,sender,channel}=load(['wire','sender','channel','story','signal'],'({signal,sender,channel})');
	const receive=load(['wire','receiver'],'receiver.receive');
	equal(signal.daily(new Date('2026-12-05T19:00-05:00')),signal.daily(new Date('2026-12-06T12:00Z')));
	equal(signal.challenge('invalid'),null);
	const blocked=signal.records({getItem(){throw Error()},setItem(){throw Error()}});
	const disk=new Map(),storage={getItem:key=>disk.get(key),setItem:(key,value)=>disk.set(key,value)};
	const record=signal.records(storage);
	storage.setItem('signal-S1-0000002A',41);
	equal(record(signal.challenge('S1-0000002A')),null);
	equal(record(signal.challenge('S1-0000002A'),40),40);
	for(let seed=0;seed<256;seed++){
		const id='S1-'+seed.toString(16).padStart(8,'0'),c=signal.challenge(id);
		deepEqual(c,signal.challenge(c.id));
		const source=c.choices[0][1];
		let least=Infinity,witness;
		for(const k of c.sizes)for(let r=c.loss[0];r<=4;r++)for(const codec of['raw','rle']){
			const sent=sender.encode('bitmap',source,k,k+r,codec,c.budget);
			if(sent.ok&&sent.bytes.length<least){least=sent.bytes.length;witness=sent.bytes}
		}
		equal(c.optimum,least);
		const cross=()=>channel.damage(witness,c.seed,c.loss[0],c.mode).bytes;
		const bytes=cross(),result=receive(bytes);
		deepEqual(bytes,cross());
		deepEqual(result.pixels,source);
		equal(result.ledger.total,least);
		ok(least<=c.budget);
		equal(blocked(c),null);
		equal(blocked(c,least),least);
		equal(blocked(c,c.budget),least);
		equal(record(c,least),least);
		equal(signal.records(storage)(c),least);
	}
	t.diagnostic('256 seeds, independently serialized optima and exact replays');
});
