import { beforeEach, expect, it, vi } from 'vitest';
import { createDeck, dealToJSON } from './dealing';
import type { Deal } from '@/types/bridge';
const mock=vi.hoisted(()=>({from:vi.fn(),filters:[] as unknown[][],fail:false,empty:false,cardsBlocked:false}));
vi.mock('@/lib/supabase',()=>({supabase:{from:mock.from}}));
import { loadPreviousHand } from './previousHand';
const deck=createDeck();
const cards=dealToJSON(Object.fromEntries(['N','E','S','W'].map((seat,i)=>[seat,deck.slice(i*13,i*13+13)])) as unknown as Deal);
beforeEach(()=>{
  mock.filters=[];mock.fail=false;mock.empty=false;mock.cardsBlocked=false;
  mock.from.mockImplementation((table:string)=>{
    let single=false;
    const query={select(){return this;},eq(key:string,value:unknown){mock.filters.push([key,value]);return this;},
      lt(key:string,value:unknown){mock.filters.push(['lt',key,value]);return this;},in(){return this;},order(){return this;},limit(){return this;},maybeSingle(){single=true;return this;},
      then(resolve:(value:unknown)=>unknown){
        const data=table==='hand_cards'?Object.entries(cards).map(([seat,cards])=>({seat,cards}))
          :single?mock.empty?null:{id:'hand-28',hand_number:28,hand_role:'replay',board_number:18,contract:null,score:null,vulnerability:'none',imp_result:{imps:4,netPoints:160}}
          :[{hand_number:24,hand_role:'original'},{hand_number:28,hand_role:'replay'}];
        return Promise.resolve({data,error:mock.fail || (table==='hand_cards'&&mock.cardsBlocked)?{message:'Unavailable'}:null}).then(resolve);
      }};return query;
  });
});
it('loads the previous completed hand in this game, with original and replay numbers and starting cards',async()=>{
  const result=await loadPreviousHand('game',29);
  expect(mock.filters).toContainEqual(['game_id','game']);expect(mock.filters).toContainEqual(['lt','hand_number',29]);
  expect(mock.filters).toContainEqual(['hand_id','hand-28']);
  expect(result).toMatchObject({id:'hand-28',boardNumber:18,originalHandNumber:24,replayHandNumber:28,imps:4,netPoints:160});
  expect(Object.values(result!.deal!).flat()).toHaveLength(52);
});
it('supports a first hand and unavailable cards without inventing results or exposing partial hands',async()=>{
  mock.empty=true;expect(await loadPreviousHand('game',1)).toBeNull();
  mock.empty=false;mock.cardsBlocked=true;expect((await loadPreviousHand('game',29))?.deal).toBeNull();
  mock.fail=true;await expect(loadPreviousHand('game',29)).rejects.toMatchObject({message:'Unavailable'});
});
