import {bodyJSON,currentUser,requireMember,requireWrite,stamp,WebError} from './auth.mjs';

function positiveInteger(value) {
  return Number.isSafeInteger(value) && value>0;
}

async function contribute(env,user,body) {
  const {request_id:requestId,item_id:itemId,quantity,character_id:characterId}=body||{};
  if(typeof requestId!=='string'||!requestId||requestId.length>100||!positiveInteger(itemId)||
      !(quantity===0||positiveInteger(quantity)))throw new WebError('Choose a request, a material and a whole number of items.');
  if(quantity===0){
    await env.DB.prepare('DELETE FROM craft_contributions WHERE request_id=? AND item_id=? AND user_id=?')
      .bind(requestId,itemId,user.id).run();
    return;
  }
  if(!positiveInteger(characterId)||!user.characters.some(c=>c.id===characterId)){
    throw new WebError('Choose one of your verified characters.',403);
  }

  // Reserve from the request's stored, expanded shopping list. Check the current
  // recipient, donor, status and remaining quantity inside the same SQLite write.
  // Replacing your own promise is idempotent even after a lost HTTP response.
  const saved=await env.DB.prepare(`INSERT INTO craft_contributions(request_id,item_id,user_id,character_id,quantity,updated_at)
    SELECT r.id,?,l.user_id,l.character_id,?,? FROM requests r
    JOIN character_links l ON l.user_id=? AND l.character_id=?
    JOIN verified_membership m ON m.character_id=l.character_id AND m.generation=(SELECT published FROM sync WHERE id=1)
    JOIN verified_membership recipient ON recipient.character_id=r.character_id AND recipient.generation=m.generation
    JOIN json_each(r.materials_json,'$.shopping_list') i
    WHERE r.id=? AND r.kind='craft' AND r.status IN ('open','claimed')
    AND json_extract(r.materials_json,'$.status')='verified'
    AND json_extract(i.value,'$.id')=?
    AND json_type(i.value,'$.quantity')='integer'
    AND json_extract(i.value,'$.quantity')>=?+COALESCE((
      SELECT SUM(c.quantity) FROM current_craft_contributions c
      WHERE c.request_id=r.id AND c.item_id=? AND c.user_id<>l.user_id
    ),0)
    ON CONFLICT(request_id,item_id,user_id) DO UPDATE SET
      character_id=excluded.character_id,quantity=excluded.quantity,updated_at=excluded.updated_at`)
    .bind(itemId,quantity,stamp(),user.id,characterId,requestId,itemId,quantity,itemId).run();
  if(!(saved.meta?.changes??saved.changes)){
    throw new WebError('This order or its remaining quantities changed. Refresh the list and check what is still needed.',409);
  }
}

export async function craftPlanningRoute(request,env){
  const user=await currentUser(request,env);
  requireMember(user);
  if(request.method==='POST'){
    requireWrite(request,user);
    await contribute(env,user,await bodyJSON(request));
  }else if(request.method!=='GET')throw new WebError('Use GET or POST.',405);
  const {results}=await env.DB.prepare(`SELECT request_id,item_id,quantity,character_name,
    CASE WHEN user_id=? THEN character_id END AS own_character_id
    FROM current_craft_contributions
    WHERE request_id IN (SELECT id FROM requests ORDER BY created_at DESC LIMIT 150)
    ORDER BY updated_at`).bind(user.id).all();
  return {contributions:results};
}
