extends RefCounted

static func initialize(checkpoint: Dictionary,party_size: int) -> void:
	checkpoint.merge({"gold":15,"supplyStock":{},"stash":[],"inventories":[]})
	while checkpoint.inventories.size() < party_size:
		var inventory: Array = ["healing-potion"] if checkpoint.inventories.is_empty() else []
		checkpoint.inventories.append(inventory)

static func stock_left(checkpoint: Dictionary,item: String,offer: Dictionary) -> int:
	return int(checkpoint.supplyStock.get(item,offer.quantity))

static func buy(checkpoint: Dictionary,stock: Dictionary,owner: int,item: String) -> bool:
	if not stock.has(item) or owner < 0 or owner >= checkpoint.inventories.size():
		return false
	var offer: Dictionary = stock[item]
	var remaining := stock_left(checkpoint,item,offer)
	if remaining < 1 or checkpoint.gold < offer.price:
		return false
	checkpoint.supplyStock[item] = remaining - 1
	checkpoint.gold -= offer.price
	checkpoint.inventories[owner].append(item)
	return true

static func transfer(checkpoint: Dictionary,owner: int,item: String,to_stash: bool) -> bool:
	if owner < 0 or owner >= checkpoint.inventories.size():
		return false
	var inventory: Array = checkpoint.inventories[owner]
	var stash: Array = checkpoint.stash
	var source := inventory if to_stash else stash
	var target := stash if to_stash else inventory
	var index := source.find(item)
	if index < 0:
		return false
	target.append(source.pop_at(index))
	return true
