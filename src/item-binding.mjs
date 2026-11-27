import {api,label,state} from './logic.mjs';

const epoch=()=>Math.floor(Date.now()/1000);

export function normalizeItemBinding(item,id) {
  if(item?.id!==id)throw Error('Crafted item identity did not match');
  if(item.preview_item?.item?.id&&item.preview_item.item.id!==id)throw Error('Item preview identity did not match');
  const binding=item.preview_item?.binding;
  if(binding?.type&&!/^[A-Z_]{1,40}$/.test(binding.type))throw Error('Item binding format was unrecognised');
  return {type:binding?.type||null,name:label(binding),status:binding?.type?'verified':'unreported'};
}

export async function itemBinding(env,id) {
  const key='item-binding:'+id;
  const row=await env.DB.prepare('SELECT data,expires FROM api_cache WHERE key=?').bind(key).first();
  const saved=row?JSON.parse(row.data):null;
  if(row?.expires>epoch())return saved;
  let binding;
  try {
    if(await state(env,'blizzard_cooldown')>epoch())throw Error('Provider refresh paused');
    const item=await api(env,'/data/wow/item/'+id,'static');
    binding={...normalizeItemBinding(item,id),observed_at:new Date().toISOString()};
  } catch {
    binding=saved?.type?{...saved,status:'stale'}:{type:null,name:'',status:'unavailable',observed_at:null};
  }
  const ttl=['verified','unreported'].includes(binding.status)?604800:900;
  await env.DB.prepare('INSERT OR REPLACE INTO api_cache(key,data,expires) VALUES(?,?,?)')
    .bind(key,JSON.stringify(binding),epoch()+ttl).run();
  return binding;
}
