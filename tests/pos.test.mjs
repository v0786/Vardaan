import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { branches, execute, workspace } from '../server/operations.mjs';

test('operational POS posts retail, vendor, restaurant and wholesale workflows in PostgreSQL', async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8'));
    const organization = randomUUID();
    const branch = randomUUID();
    const owner = randomUUID();
    const cashier = randomUUID();
    const kitchen = randomUUID();
    const outsider = randomUUID();
    await db.query("INSERT INTO vardaan_pos.organizations VALUES ($1,'Store')", [organization]);
    await db.query("INSERT INTO vardaan_pos.branches VALUES ($1,$2,'First Branch')", [branch, organization]);
    await db.query("INSERT INTO vardaan_pos.memberships VALUES ($1,$2,'owner'),($1,$3,'cashier'),($1,$4,'kitchen')", [branch, owner, cashier, kitchen]);
    const post = (kind, input, actor = owner, requestId = randomUUID()) => execute(db, branch, actor, { requestId, kind, input });
    const product = (name, price, taxBps = 0) => post('product', {
      name, sku: name, barcode: name, baseUnit: 'each', caseSize: 4, price, taxBps,
    });
    const line = (item, quantity, unit = 'base') => ({ productId: item.id, quantity, unit });
    const tender = (amount, method = 'cash') => ({ method, amount });
    const stock = async item => (await workspace(db, branch, owner)).products.find(product => product.id === item.id);

    assert.equal((await branches(db, owner)).length, 1);
    assert.deepEqual(await branches(db, outsider), []);
    await assert.rejects(workspace(db, branch, outsider), { status: 403 });
    await assert.rejects(post('vendor', { name: 'Denied' }, cashier), { status: 403 });
    const second = await post('branch', { name: 'Second Branch' });
    assert.equal((await branches(db, owner)).length, 2);
    await assert.rejects(workspace(db, second.id, cashier), { status: 403 });

    const vendor = await post('vendor', { name: 'Supplier' });
    const tea = await product('Tea', 100, 500);
    const milk = await product('Milk', 75);
    const menu = await product('Milk tea', 300);
    const purchase = await post('purchase', { vendor: vendor.id, lines: [line(tea, 4, 'case'), line(milk, 12)] });
    const receipt = await post('receive', {
      reference: purchase.id, document: 'Supplier-1', lines: [line(tea, 2, 'case'), line(milk, 7)],
    });
    await post('receive', { reference: purchase.id, document: 'Supplier-2', lines: [line(tea, 2, 'case')] });
    await assert.rejects(post('receive', { reference: purchase.id, document: 'Overage', lines: [line(tea, 1)] }), { status: 409 });
    await post('supplierReturn', { reference: receipt.id, document: 'Return-1', lines: [line(tea, 1)] });
    assert.equal((await stock(tea)).quantity, '15');

    const till = await post('till', { name: 'Counter' });
    const session = await post('open', { reference: till.id, amount: 1000 }, cashier);
    await assert.rejects(post('open', { reference: till.id, amount: 0 }, cashier), { status: 409 });

    const saleInput = { session: session.id, lines: [line(tea, 2)], tenders: [tender(210)] };
    const sale = await post('sale', saleInput, cashier);
    assert.equal(sale.data.total, 210);
    assert.equal((await post('sale', saleInput, cashier, sale.id)).id, sale.id);
    await assert.rejects(post('sale', { ...saleInput, customer: randomUUID() }, cashier, sale.id), { status: 409 });
    assert.equal((await stock(tea)).quantity, '13');

    const failedId = randomUUID();
    await assert.rejects(post('sale', {
      session: session.id, lines: [line(tea, 1), line(milk, 8)], tenders: [tender(705)],
    }, cashier, failedId), { status: 409 });
    assert.equal((await stock(tea)).quantity, '13');
    assert.ok(!(await workspace(db, branch, owner)).records.some(item => item.id === failedId));

    await post('refund', { reference: sale.id, session: session.id, lines: [line(tea, 1)], tenders: [tender(105)], restock: true });
    assert.equal((await stock(tea)).quantity, '14');

    await post('recipe', { reference: menu.id, lines: [line(tea, 1), line(milk, 2)] });
    const dineIn = await post('order', { mode: 'restaurant', service: 'dine-in', table: '3',
      lines: [{ ...line(menu, 2), modifier: 'No sugar' }] }, cashier);
    const ticket = await post('ticket', { reference: dineIn.id }, cashier);
    assert.equal((await workspace(db, branch, kitchen)).records[0].data.lines[0].modifier, 'No sugar');
    await post('prepare', { reference: ticket.id }, kitchen);
    assert.equal((await stock(milk)).quantity, '3');
    await assert.rejects(post('prepare', { reference: ticket.id }, kitchen), { status: 409 });
    await post('sale', { reference: dineIn.id, session: session.id, tenders: [tender(300, 'upi'), tender(300, 'card')] }, cashier);

    const customer = await post('customer', { name: 'Trade customer' });
    await post('price', { reference: customer.id, productId: tea.id, price: 80 });
    const wholesale = await post('order', { mode: 'wholesale', customer: customer.id, lines: [line(tea, 2, 'case')] });
    assert.equal(wholesale.data.total, 672);
    assert.equal((await stock(tea)).reserved, '8');
    const creditSale = await post('sale', { reference: wholesale.id, session: session.id, credit: true, tenders: [tender(200)] });
    assert.equal(creditSale.data.balance, 472);
    await post('dispatch', { reference: wholesale.id, lines: [line(tea, 3)] });
    assert.equal((await stock(tea)).reserved, '5');
    await assert.rejects(post('dispatch', { reference: wholesale.id, lines: [line(tea, 6)] }), { status: 409 });
    await post('payment', { reference: creditSale.id, session: session.id, tenders: [tender(472, 'upi')] });
    await post('dispatch', { reference: wholesale.id, lines: [line(tea, 5)] });
    assert.equal((await stock(tea)).reserved, '0');
    const held = await post('order', { lines: [line(tea, 1)] });
    await post('cancel', { reference: held.id, note: 'Customer canceled' });
    assert.equal((await stock(tea)).reserved, '0');

    const closed = await post('close', { reference: session.id, amount: 1300 }, cashier);
    assert.equal(closed.data.expected, 1305);
    assert.equal(closed.data.variance, -5);
    assert.equal(closed.data.totals.upi.sales, 772);
    await assert.rejects(post('sale', saleInput, cashier), { status: 409 });
  } finally {
    await db.close();
  }
});
