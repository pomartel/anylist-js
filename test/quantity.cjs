const {test} = require('node:test');
const assert = require('node:assert/strict');
const protobuf = require('../lib/protocol');
const Item = require('../lib/item');

test('quantity writes round-trip the complete list item and retain failed edits for retry', async () => {
	const original = protobuf.ListItem.decode(new protobuf.ListItem({
		identifier: 'id', listId: 'list', name: 'milk', recipeId: 'r', rawIngredient: 'milk',
		photoIds: ['photo'], storeIds: ['store'], prices: [{storeId: 'store', details: 'sale'}],
		categoryMatchId: 'dairy', categoryAssignments: [{identifier: 'a', categoryId: 'c'}],
		quantityPb: {rawQuantity: '2'}, deprecatedQuantity: '2', checked: true,
	}).toBuffer());
	let wire;
	const client = {post: async (_, {body}) => {
		wire = protobuf.PBListOperationList.decode(body._streams.find(Buffer.isBuffer)).operations[0];
	}};
	const item = new Item(original, {client, protobuf, uid: 'u'});
	item.quantity = '500 g';
	item.checked = false;
	item.details = 'organic';
	const post = client.post;
	client.post = async () => {throw new Error('offline');};
	await assert.rejects(item.save(), /offline/);
	client.post = post;
	await item.save();
	assert.equal(wire.metadata.handlerId, 'update-list-item');
	assert.equal(wire.listItem.quantityPb.rawQuantity, '500 g');
	assert.deepEqual(wire.listItem, {...original, quantityPb: wire.listItem.quantityPb,
		checked: false, details: 'organic', deprecatedQuantity: ''});
	item.checked = true;
	await item.save();
	assert.equal(wire.metadata.handlerId, 'set-list-item-checked');
	item.quantity = '';
	await item.save();
	assert.equal(wire.listItem.quantityPb, null);
});
