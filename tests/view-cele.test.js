import assert from 'node:assert/strict';
import test from 'node:test';
import { CELES, SIGNATURE, celeOf, signatureOf, pick, meaning } from '../game/view/cele-list.js';
import { plan, solo, layPart } from '../game/view/cele.js';
import { poseOf } from '../game/view/figure.js';
import { walkoutPlan, filmAt } from '../game/walkout.js';
import { createMan } from '../game/walkout-man.js';
import { buildDB } from '../game/data.js';

const goals = (s,minute=42)=>[...s].map(side=>({side:+side,slot:2,minute}));
const ids = ()=>'KH0';
test('goal context, strength, hat trick and keeper participation',()=>{
  for (const [s,kind] of Object.entries({'0':'선제골','10':'동점골','110':'만회골','100':'역전골','00':'추가골','000':'대승','010':'다시앞선골'}))
    assert.equal(meaning(goals(s)).kind,kind);
  assert.equal(meaning(goals('100',89)).kind,'결승골');
  assert.equal(meaning(goals('0'),{et:true}).kind,'결승골');
  assert.equal(meaning(goals('000')).three,true);
  assert.equal(meaning(goals('100')).keeper,true);
  assert.equal(pick(goals('110'),ids).no,100);
  assert.equal(pick([{side:0,slot:-1}],ids),null);
  assert.ok(meaning(goals('100')).power>meaning(goals('10')).power);
  assert.equal(pick(goals('0'),ids).no,6);
  for(let i=2;i<=12;i++){
    const a=goals('0'.repeat(i));
    assert.notEqual(pick(a,ids).no,pick(a.slice(1),ids).no);
    assert.deepEqual(pick(a,ids),pick(a,ids));
  }
});
const men=Array.from({length:14},(_,i)=>({x:70+3*(i%7),y:50+(i%2)*4+28*Math.floor(i/7),vx:0,vy:0,dir:1}));
test('sixteen distinct acts, full cast, two directions, finite joints and movement',()=>{
  const all=CELES.filter(c=>c.no<=16);
  assert.equal(new Set(all.map(c=>c.id)).size,16);
  for(const c of all) for(const who of [2,9]){
    const p=plan({c,men,who,keeper:true});assert.ok(p,c.id);
    assert.ok(p.near<=2.8 && p.act+c.len<=3.71);
    for(let i=0;i<14;i++) for(let frame=0;frame<115;frame++){
      const o=p.at(i,frame/30);
      assert.ok([o.x,o.y,o.vx,o.vy,o.dir].every(Number.isFinite),c.id);
      if(o.part && o.t>=o.part.from) assert.ok(layPart(o.part,o.t,poseOf(),o.left).every(Number.isFinite),c.id);
    }
  }
  const comeback=pick(goals('100'),ids), p=plan({...comeback,...comeback.mean,who:2,men,mates:comeback.mates,crowd:comeback.crowd});
  assert.equal(p.cast.filter(Boolean).length,6);
  const calm=plan({c:celeOf(6),who:2,men,calm:true});
  assert.equal(calm.at(2,1.5).part,null);
  assert.equal(calm.at(2,1.5).x,men[2].x);
});
test('the pack and the draft use each of the 28 first-goal signatures',()=>{
  const db=buildDB();
  assert.equal(Object.keys(SIGNATURE).length,28);
  for (const person of Object.keys(SIGNATURE)){
    const card=db.cards.find(c=>c.person===person), c=celeOf(signatureOf(person));
    assert.equal(pick(goals('0'),()=>person).c,c);
    const path=solo(c,{rise:0}),end=path.at(path.len);
    assert.ok(Math.hypot(end.x,end.y)<.001);
    for(const brief of [true,false]){
      const a=walkoutPlan(card.tier,[],{person,brief}),j=a.steps.findIndex(s=>s.k==='joy');
      assert.ok(a.end-walkoutPlan(card.tier,[],{brief}).end<=800);
      const man=createMan(card);
      for(let ms=0;ms<a.steps[j].ms;ms+=65){
        const f=filmAt(a,j,ms,card.pos);
        assert.equal(f.clip,'cele:'+c.id);man.film(f.clip,f.t);
        assert.ok([...man.j.x,...man.j.y,...man.j.z].every(Number.isFinite),c.id);
      }
    }
  }
});
