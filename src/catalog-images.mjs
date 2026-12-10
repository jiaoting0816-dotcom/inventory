export async function imageCorrectionsFor(db, owner) {
 const rows=(await db.prepare(`SELECT item_id,variant_id,outdated_url
  FROM inventory_image_corrections WHERE owner_id=?`).bind(owner).all()).results;
 return new Set(rows.map(row=>imageCorrectionKey(row.item_id,row.variant_id,row.outdated_url)));
}

export const imageCorrectionKey=(item,variant,url)=>JSON.stringify([item,variant,url]);
