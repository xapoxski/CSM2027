export async function consumeReservedActivityParts(client:any,activityId:number,userId:number,reference:string){
  const parts=(await client.query("SELECT * FROM parts WHERE activity_id=$1 AND consumed_at IS NULL AND reserved_at IS NOT NULL AND status IN ('Reserveret','Del modtaget','Klar til montering') FOR UPDATE",[activityId])).rows;
  for(const part of parts){
    if(!part.part_catalog_id||!part.warehouse_id)continue;
    const stock=(await client.query("SELECT quantity,reserved_quantity FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2 FOR UPDATE",[part.warehouse_id,part.part_catalog_id])).rows[0];
    if(!stock||Number(stock.quantity)<Number(part.quantity)||Number(stock.reserved_quantity)<Number(part.quantity))throw new Error(`${part.description}: den reserverede lagerbeholdning stemmer ikke`);
    await client.query("UPDATE warehouse_stock SET quantity=quantity-$1,reserved_quantity=reserved_quantity-$1,updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",[part.quantity,part.warehouse_id,part.part_catalog_id]);
    await client.query("UPDATE tracked_stock_units SET status='Forbrugt',updated_at=now() WHERE part_catalog_id=$1 AND warehouse_id=$2 AND activity_id=$3 AND status='Reserveret'",[part.part_catalog_id,part.warehouse_id,activityId]);
    await client.query("UPDATE parts SET status='Forbrugt',type='Forbrug',supplied_at=COALESCE(supplied_at,now()),consumed_at=now(),updated_at=now() WHERE id=$1",[part.id]);
    await client.query("INSERT INTO inventory_transactions(part_catalog_id,from_warehouse_id,activity_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,'forbrug',$4,'Forbrugt på sag',$5,$6,$7)",[part.part_catalog_id,part.warehouse_id,activityId,part.quantity,reference,part.order_number,userId]);
    await client.query("INSERT INTO stock_movements(part_catalog_id,activity_id,movement_type,quantity,note,created_by) VALUES($1,$2,'forbrug',$3,$4,$5)",[part.part_catalog_id,activityId,-Number(part.quantity),reference,userId]);
    await client.query("UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",[part.part_catalog_id]);
  }
  return parts.length;
}
