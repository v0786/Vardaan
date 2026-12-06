import { isDeepStrictEqual } from 'node:util';

const schema = 'vardaan_pos';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const permissions = {
  owner: ['member', 'branch', 'till', 'product', 'vendor', 'customer', 'purchase', 'receive', 'supplierReturn', 'open', 'order', 'dispatch', 'sale', 'refund', 'close', 'cancel', 'recipe', 'price', 'ticket', 'prepare', 'payment'],
  manager: ['till', 'product', 'vendor', 'customer', 'purchase', 'receive', 'supplierReturn', 'open', 'order', 'dispatch', 'sale', 'refund', 'close', 'cancel', 'recipe', 'price', 'ticket', 'prepare', 'payment'],
  cashier: ['customer', 'open', 'order', 'dispatch', 'sale', 'close', 'ticket', 'payment'],
  inventory: ['product', 'vendor', 'purchase', 'receive', 'supplierReturn'],
  kitchen: ['prepare'],
};

export class PosError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function requireValue(condition, message, status) {
  if (!condition) throw new PosError(message, status);
}
function id(value) {
  requireValue(typeof value === 'string' && uuid.test(value), 'Invalid record ID.');
  return value.toLowerCase();
}
function text(value, label, optional = false) {
  const clean = typeof value === 'string' ? value.trim() : '';
  requireValue((optional || clean.length > 0) && clean.length <= 160, `Enter a valid ${label}.`);
  return clean;
}
function int(value, label, minimum = 0, maximum = 1_000_000_000) {
  requireValue(Number.isSafeInteger(value) && value >= minimum && value <= maximum, `Enter a valid ${label}.`);
  return value;
}
function sum(values) {
  return int(values.reduce((total, value) => total + value, 0), 'total', 0, Number.MAX_SAFE_INTEGER);
}
function quantities(lines) {
  const result = new Map();
  for (const line of lines) result.set(line.productId, (result.get(line.productId) ?? 0) + line.quantity);
  return result;
}

export async function branches(db, userId) {
  const { rows } = await db.query(`SELECT b.id, b.name, o.name AS organization, m.role
    FROM ${schema}.memberships m JOIN ${schema}.branches b ON b.id=m.branch_id
    JOIN ${schema}.organizations o ON o.id=b.organization_id WHERE m.user_id=$1 ORDER BY o.name,b.name`, [id(userId)]);
  return rows;
}
async function membership(db, branchId, userId) {
  const { rows: [member] } = await db.query(`SELECT m.role,b.organization_id
    FROM ${schema}.memberships m JOIN ${schema}.branches b ON b.id=m.branch_id
    WHERE m.branch_id=$1 AND m.user_id=$2`, [id(branchId), id(userId)]);
  requireValue(member, 'You do not have access to this branch.', 403);
  return member;
}
export async function workspace(db, branchId, userId) {
  const { role } = await membership(db, branchId, userId);
  const products = await db.query(`SELECT p.*,coalesce(s.quantity,0)::text AS quantity,coalesce(s.reserved,0)::text AS reserved
    FROM ${schema}.products p LEFT JOIN ${schema}.stock s
    ON s.branch_id=p.branch_id AND s.product_id=p.id WHERE p.branch_id=$1 ORDER BY p.name`, [branchId]);
  const visible = {
    cashier: ['till', 'customer', 'open', 'close', 'order', 'dispatch', 'sale', 'refund', 'cancel', 'ticket', 'prepare', 'payment', 'price'],
    inventory: ['vendor', 'purchase', 'receive', 'supplierReturn'],
    kitchen: ['ticket', 'prepare', 'cancel'],
  }[role];
  const records = await db.query(`SELECT id,kind,data,created_at,actor FROM ${schema}.records
    WHERE branch_id=$1 AND ($2::text[] IS NULL OR kind=ANY($2)) ORDER BY created_at DESC,id`, [branchId, visible ?? null]);
  const movements = ['owner', 'manager', 'inventory'].includes(role) ? await db.query(
    `SELECT m.record_id,m.product_id,m.quantity,r.kind,r.created_at,p.name,p.base_unit
    FROM ${schema}.stock_movements m JOIN ${schema}.records r
    ON r.branch_id=m.branch_id AND r.id=m.record_id JOIN ${schema}.products p
    ON p.branch_id=m.branch_id AND p.id=m.product_id WHERE m.branch_id=$1
    ORDER BY r.created_at DESC,r.id,m.product_id LIMIT 100`, [branchId],
  ) : { rows: [] };
  return { role, allowed: permissions[role], products: role === 'kitchen' ? [] : products.rows,
    records: records.rows, movements: movements.rows };
}

async function record(db, branchId, reference, kind) {
  const { rows: [found] } = await db.query(`SELECT id,data,actor,created_at FROM ${schema}.records
    WHERE branch_id=$1 AND id=$2 AND kind=$3`, [branchId, id(reference), kind]);
  requireValue(found, `Select an existing ${kind} record.`, 404);
  return found;
}
async function related(db, branchId, kind, reference) {
  const { rows } = await db.query(`SELECT data FROM ${schema}.records
    WHERE branch_id=$1 AND kind=$2 AND data->>'reference'=$3`, [branchId, kind, reference]);
  return rows.map(row => row.data);
}
async function linesFor(db, branchId, lines, pricing) {
  requireValue(Array.isArray(lines) && lines.length > 0 && lines.length <= 100, 'Add between 1 and 100 lines.');
  const seen = new Set();
  const result = [];
  for (const line of lines) {
    const productId = id(line?.productId);
    requireValue(pricing?.repeat || !seen.has(productId), 'Combine duplicate product lines.');
    seen.add(productId);
    const { rows: [product] } = await db.query(`SELECT * FROM ${schema}.products WHERE branch_id=$1 AND id=$2`, [branchId, productId]);
    requireValue(product, 'Select an existing product.', 404);
    const unit = line.unit === 'case' ? 'case' : 'base';
    const conversion = unit === 'case' ? product.case_size : 1;
    const quantity = int(int(line.quantity, 'quantity', 1, 1_000_000) * conversion, 'base quantity', 1);
    const snapshot = { productId, name: product.name, sku: product.sku, baseUnit: product.base_unit, unit, conversion, quantity };
    if (pricing) {
      const listed = pricing.customer ? await latest(db, branchId, 'price', pricing.customer, productId) : null;
      const price = listed?.price ?? Number(product.price);
      const discount = int(line.discount ?? 0, 'discount');
      requireValue(!discount || ['owner', 'manager'].includes(pricing.role), 'A manager must authorize discounts.', 403);
      const subtotal = sum([price * quantity]);
      requireValue(discount <= subtotal, 'Discount exceeds the line subtotal.');
      const net = subtotal - discount;
      const tax = Number((BigInt(net) * BigInt(product.tax_bps) + 5000n) / 10000n);
      Object.assign(snapshot, { price, discount, modifier: text(line.modifier, 'modifier', true), taxBps: product.tax_bps, net, tax, total: sum([net, tax]) });
    }
    result.push(snapshot);
  }
  return result;
}
function checkRemaining(lines, original, posted) {
  const remaining = quantities(original);
  for (const [product, quantity] of quantities(posted.flatMap(document => document.lines))) {
    remaining.set(product, (remaining.get(product) ?? 0) - quantity);
  }
  for (const [product, quantity] of quantities(lines)) {
    requireValue(quantity <= (remaining.get(product) ?? 0), 'Quantity exceeds the remaining amount on the original document.', 409);
  }
}
async function activeSession(db, branchId, session, userId, role) {
  const opened = await record(db, branchId, session, 'open');
  requireValue(opened.actor === userId || ['owner', 'manager'].includes(role), 'This till session belongs to another cashier.', 403);
  requireValue(!(await related(db, branchId, 'close', opened.id)).length, 'This till session is closed.', 409);
  return opened;
}
function payments(input) {
  requireValue(Array.isArray(input) && input.length > 0 && input.length <= 20, 'Add at least one tender.');
  return input.map(entry => {
    requireValue(['cash', 'card', 'upi'].includes(entry?.method), 'Select cash, card, or UPI.');
    return { method: entry.method, amount: int(entry.amount, 'tender amount', 1, Number.MAX_SAFE_INTEGER) };
  });
}
function movement(lines, sign) {
  return new Map([...quantities(lines)].map(([product, quantity]) => [product, sign * quantity]));
}
async function latest(db, branchId, kind, reference, productId) {
  const { rows: [found] } = await db.query(`SELECT data FROM ${schema}.records WHERE branch_id=$1
    AND kind=$2 AND data->>'reference'=$3 AND ($4::text IS NULL OR data->>'productId'=$4)
    ORDER BY created_at DESC,id DESC LIMIT 1`, [branchId, kind, reference, productId ?? null]);
  return found?.data;
}

async function postStock(db, branchId, requestId, changes, reservations) {
  for (const product of new Set([...changes.keys(), ...reservations.keys()])) {
    const delta = changes.get(product) ?? 0;
    const reserved = reservations.get(product) ?? 0;
    await db.query(`INSERT INTO ${schema}.stock (branch_id,product_id,quantity)
      VALUES ($1,$2,0) ON CONFLICT DO NOTHING`, [branchId, product]);
    const changed = await db.query(`UPDATE ${schema}.stock SET quantity=quantity+$3,reserved=reserved+$4
      WHERE branch_id=$1 AND product_id=$2 AND reserved+$4>=0 AND quantity+$3>=reserved+$4
      RETURNING quantity`, [branchId, product, delta, reserved]);
    requireValue(changed.rows.length, 'Insufficient stock to post this transaction.', 409);
    if (delta) await db.query(`INSERT INTO ${schema}.stock_movements VALUES ($1,$2,$3,$4)`, [branchId, requestId, product, delta]);
    if (reserved) await db.query(`INSERT INTO ${schema}.reservation_movements VALUES ($1,$2,$3,$4)`, [branchId, requestId, product, reserved]);
  }
}

async function prepare(db, branchId, userId, role, organizationId, requestId, kind, input) {
  let data;
  let changes = new Map();
  let reservations = new Map();
  switch (kind) {
    case 'branch': {
      data = { name: text(input.name, 'branch name') };
      await db.query(`INSERT INTO ${schema}.branches VALUES ($1,$2,$3)`, [requestId, organizationId, data.name]);
      await db.query(`INSERT INTO ${schema}.memberships VALUES ($1,$2,'owner')`, [requestId, userId]);
      break;
    }
    case 'member': {
      const memberId = id(input.userId);
      requireValue(Object.hasOwn(permissions, input.role) && input.role !== 'owner', 'Select a staff role.');
      requireValue(memberId !== userId, 'You cannot change your own membership.');
      await db.query(`INSERT INTO ${schema}.memberships VALUES ($1,$2,$3)
        ON CONFLICT (branch_id,user_id) DO UPDATE SET role=excluded.role
        WHERE memberships.role <> 'owner'`, [branchId, memberId, input.role]);
      data = { userId: memberId, role: input.role };
      break;
    }
    case 'product': {
      data = {
        name: text(input.name, 'product name'), sku: text(input.sku, 'SKU'),
        barcode: text(input.barcode, 'barcode', true) || null, baseUnit: text(input.baseUnit, 'base unit'),
        price: int(input.price, 'unit price'), taxBps: int(input.taxBps, 'tax rate', 0, 10000),
        caseSize: int(input.caseSize, 'case size', 1, 1_000_000),
      };
      await db.query(`INSERT INTO ${schema}.products VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [branchId, requestId, data.name, data.sku, data.barcode, data.baseUnit, data.price, data.taxBps, data.caseSize]);
      break;
    }
    case 'customer':
    case 'vendor':
    case 'till':
      data = { name: text(input.name, `${kind} name`) };
      break;
    case 'purchase': {
      const vendor = await record(db, branchId, input.vendor, 'vendor');
      const lines = (await linesFor(db, branchId, input.lines)).map((line, index) => ({
        ...line, cost: int(input.lines[index].cost ?? 0, 'base unit cost'),
      }));
      data = { vendor: vendor.id, lines, total: sum(lines.map(line => line.cost * line.quantity)) };
      break;
    }
    case 'receive':
    case 'supplierReturn': {
      const parent = await record(db, branchId, input.reference, kind === 'receive' ? 'purchase' : 'receive');
      const lines = await linesFor(db, branchId, input.lines);
      checkRemaining(lines, parent.data.lines, await related(db, branchId, kind, parent.id));
      for (const line of lines) {
        line.cost = parent.data.lines.find(item => item.productId === line.productId).cost ?? 0;
      }
      data = { reference: parent.id, vendor: parent.data.vendor, document: text(input.document, 'vendor document reference'),
        lines, total: sum(lines.map(line => line.cost * line.quantity)) };
      changes = movement(lines, kind === 'receive' ? 1 : -1);
      break;
    }
    case 'open': {
      const till = await record(db, branchId, input.reference, 'till');
      for (const opening of await related(db, branchId, 'open', till.id)) {
        requireValue((await related(db, branchId, 'close', opening.session)).length, 'This till already has an open session.', 409);
      }
      data = { reference: till.id, session: requestId, openingCash: int(input.amount, 'opening cash') };
      break;
    }
    case 'recipe': {
      const [menu] = await linesFor(db, branchId, [{ productId: input.reference, quantity: 1 }]);
      const lines = await linesFor(db, branchId, input.lines);
      requireValue(!lines.some(line => line.productId === menu.productId), 'A menu item cannot be its own ingredient.');
      data = { reference: menu.productId, lines };
      break;
    }
    case 'price': {
      const customer = await record(db, branchId, input.reference, 'customer');
      const [product] = await linesFor(db, branchId, [{ productId: input.productId, quantity: 1 }]);
      data = { reference: customer.id, productId: product.productId, price: int(input.price, 'customer unit price') };
      break;
    }
    case 'order': {
      const customer = input.customer ? await record(db, branchId, input.customer, 'customer') : null;
      const mode = input.mode ?? 'retail';
      requireValue(['retail', 'restaurant', 'wholesale'].includes(mode), 'Select an order type.');
      const service = mode === 'restaurant' ? input.service : null;
      requireValue(mode !== 'restaurant' || ['dine-in', 'takeaway'].includes(service), 'Select dine-in or takeaway.');
      const table = service === 'dine-in' ? text(input.table, 'table') : null;
      const lines = await linesFor(db, branchId, input.lines, { customer: mode === 'wholesale' ? customer?.id : null, role, repeat: mode === 'restaurant' });
      if (mode !== 'restaurant') reservations = movement(lines, 1);
      data = { customer: customer?.id ?? null, mode, service, table, lines, note: text(input.note, 'order note', true), total: sum(lines.map(line => line.total)) };
      break;
    }
    case 'ticket': {
      const order = await record(db, branchId, input.reference, 'order');
      requireValue(order.data.mode === 'restaurant', 'Select a restaurant order.');
      requireValue(!await latest(db, branchId, 'cancel', order.id) && !await latest(db, branchId, 'ticket', order.id), 'This order cannot be sent to the kitchen.', 409);
      const ingredients = [];
      for (const line of order.data.lines) {
        const recipe = await latest(db, branchId, 'recipe', line.productId);
        requireValue(recipe, `Set up a recipe for ${line.name} first.`);
        for (const ingredient of recipe.lines) {
          ingredients.push({ ...ingredient, quantity: int(ingredient.quantity * line.quantity, 'ingredient quantity', 1) });
        }
      }
      data = { reference: order.id, service: order.data.service, table: order.data.table, lines: order.data.lines, ingredients };
      break;
    }
    case 'prepare': {
      const ticket = await record(db, branchId, input.reference, 'ticket');
      requireValue(!await latest(db, branchId, 'prepare', ticket.id) && !await latest(db, branchId, 'cancel', ticket.data.reference),
        'This ticket cannot be prepared.', 409);
      data = { reference: ticket.id, order: ticket.data.reference, lines: ticket.data.lines };
      changes = movement(ticket.data.ingredients, -1);
      break;
    }
    case 'cancel': {
      const order = await record(db, branchId, input.reference, 'order');
      requireValue(!await latest(db, branchId, 'cancel', order.id) && !await latest(db, branchId, 'sale', order.id) &&
        !await latest(db, branchId, 'dispatch', order.id), 'This order has already been settled, dispatched, or canceled.', 409);
      const ticket = await latest(db, branchId, 'ticket', order.id);
      let waste = [];
      if (ticket) {
        const { rows } = await db.query(`SELECT 1 FROM ${schema}.records WHERE branch_id=$1 AND kind='prepare' AND data->>'order'=$2`, [branchId, order.id]);
        if (rows.length) waste = ticket.ingredients;
      }
      if (order.data.mode !== 'restaurant') reservations = movement(order.data.lines, -1);
      data = { reference: order.id, reason: text(input.note, 'cancellation reason'), waste };
      break;
    }
    case 'dispatch': {
      const order = await record(db, branchId, input.reference, 'order');
      requireValue(order.data.mode !== 'restaurant' && !await latest(db, branchId, 'cancel', order.id), 'This order cannot be dispatched.');
      const lines = await linesFor(db, branchId, input.lines);
      checkRemaining(lines, order.data.lines, await related(db, branchId, 'dispatch', order.id));
      requireValue((await related(db, branchId, 'sale', order.id)).length, 'Record payment or authorized credit before dispatch.', 409);
      const method = input.method ?? 'delivery';
      requireValue(['delivery', 'pickup'].includes(method), 'Select pickup or delivery.');
      data = { reference: order.id, lines, method, note: text(input.note, 'dispatch note', true) };
      changes = movement(lines, -1);
      reservations = movement(lines, -1);
      break;
    }
    case 'sale': {
      const session = await activeSession(db, branchId, input.session, userId, role);
      const order = input.reference ? await record(db, branchId, input.reference, 'order') : null;
      if (order) requireValue(!await latest(db, branchId, 'sale', order.id) && !await latest(db, branchId, 'cancel', order.id),
        'This order has already been settled or canceled.', 409);
      if (order?.data.mode === 'restaurant') {
        const { rows } = await db.query(`SELECT 1 FROM ${schema}.records WHERE branch_id=$1 AND kind='prepare' AND data->>'order'=$2`, [branchId, order.id]);
        requireValue(rows.length, 'Prepare the kitchen ticket before closing the sale.');
      }
      const customer = input.customer ? await record(db, branchId, input.customer, 'customer') : null;
      const lines = order?.data.lines ?? await linesFor(db, branchId, input.lines, { role });
      const total = sum(lines.map(line => line.total));
      const tenders = Array.isArray(input.tenders) && !input.tenders.length ? [] : payments(input.tenders);
      const paid = sum(tenders.map(tender => tender.amount));
      const credit = input.credit === true && order?.data.mode === 'wholesale' &&
        order.data.customer && ['manager', 'owner'].includes(role);
      requireValue(paid <= total && (paid === total || credit), 'Tenders must equal the sale total unless wholesale credit is authorized.');
      data = { session: session.id, reference: order?.id ?? null, customer: order?.data.customer ?? customer?.id ?? null, lines, total, tenders, balance: total - paid };
      if (!order) changes = movement(lines, -1);
      break;
    }
    case 'payment': {
      const sale = await record(db, branchId, input.reference, 'sale');
      const session = await activeSession(db, branchId, input.session, userId, role);
      const tenders = payments(input.tenders);
      const received = sum((await related(db, branchId, 'payment', sale.id)).map(document => document.total));
      const total = sum(tenders.map(tender => tender.amount));
      requireValue(total <= sale.data.balance - received, 'Payment exceeds the outstanding balance.');
      data = { reference: sale.id, session: session.id, tenders, total };
      break;
    }
    case 'refund': {
      const sale = await record(db, branchId, input.reference, 'sale');
      const session = await activeSession(db, branchId, input.session, userId, role);
      const lines = await linesFor(db, branchId, input.lines);
      const previous = await related(db, branchId, 'refund', sale.id);
      const order = sale.data.reference ? await record(db, branchId, sale.data.reference, 'order') : null;
      const fulfilled = order && order.data.mode !== 'restaurant'
        ? (await related(db, branchId, 'dispatch', order.id)).flatMap(document => document.lines)
        : sale.data.lines;
      const installments = await related(db, branchId, 'payment', sale.id);
      requireValue(sum(installments.map(document => document.total)) === sale.data.balance, 'Settle the outstanding balance before refunding.');
      requireValue(order?.data.mode !== 'restaurant' || input.restock !== true, 'Prepared restaurant orders cannot be restocked.');
      checkRemaining(lines, fulfilled, previous);
      const returned = quantities(previous.flatMap(document => document.lines));
      const total = sum(lines.map(line => {
        const original = sale.data.lines.filter(item => item.productId === line.productId);
        const before = BigInt(returned.get(line.productId) ?? 0);
        const after = before + BigInt(line.quantity);
        const originalAmount = BigInt(sum(original.map(item => item.total)));
        const originalQuantity = BigInt(quantities(original).get(line.productId));
        return Number(originalAmount * after / originalQuantity - originalAmount * before / originalQuantity);
      }));
      const tenders = total === 0 && Array.isArray(input.tenders) && !input.tenders.length ? [] : payments(input.tenders);
      requireValue(sum(tenders.map(tender => tender.amount)) === total, 'Refund tenders must equal the return value.');
      for (const method of new Set(tenders.map(tender => tender.method))) {
        const paid = sum([...sale.data.tenders, ...installments.flatMap(document => document.tenders)].filter(tender => tender.method === method).map(tender => tender.amount));
        const refunded = sum([...previous.flatMap(document => document.tenders), ...tenders]
          .filter(tender => tender.method === method).map(tender => tender.amount));
        requireValue(refunded <= paid, 'Refund exceeds the amount paid by that method.');
      }
      data = { reference: sale.id, session: session.id, lines, total, tenders, restock: input.restock === true };
      if (data.restock) changes = movement(lines, 1);
      break;
    }
    case 'close': {
      const session = await activeSession(db, branchId, input.reference, userId, role);
      const { rows } = await db.query(`SELECT kind,data FROM ${schema}.records
        WHERE branch_id=$1 AND kind IN ('sale','refund','payment') AND data->>'session'=$2`, [branchId, session.id]);
      const totals = Object.fromEntries(['cash', 'card', 'upi'].map(method => [method, { sales: 0, refunds: 0 }]));
      for (const row of rows) {
        for (const tender of row.data.tenders) {
          const field = row.kind === 'refund' ? 'refunds' : 'sales';
          totals[tender.method][field] = sum([totals[tender.method][field], tender.amount]);
        }
      }
      const expected = session.data.openingCash + totals.cash.sales - totals.cash.refunds;
      const counted = int(input.amount, 'counted cash');
      data = { reference: session.id, expected, counted, variance: counted - expected, totals };
      break;
    }
    default:
      throw new PosError('Unknown POS operation.');
  }
  return { data, changes, reservations };
}

export async function execute(db, branchId, userId, command) {
  branchId = id(branchId);
  userId = id(userId);
  const requestId = id(command?.requestId);
  const kind = command.kind;
  const input = command.input;
  requireValue(input && typeof input === 'object' && !Array.isArray(input), 'Enter the operation details.');
  await db.query('BEGIN');
  try {
    await membership(db, branchId, userId);
    await db.query(`SELECT id FROM ${schema}.branches WHERE id=$1 FOR UPDATE`, [branchId]);
    const member = await membership(db, branchId, userId);
    requireValue(permissions[member.role].includes(kind), 'You do not have permission for this operation.', 403);
    const { rows: [prior] } = await db.query(`SELECT id,kind,data,request,actor,created_at FROM ${schema}.records
      WHERE branch_id=$1 AND id=$2`, [branchId, requestId]);
    if (prior) {
      requireValue(prior.actor === userId && prior.kind === kind && isDeepStrictEqual(prior.request, input),
        'This request ID was already used for a different operation.', 409);
      await db.query('COMMIT');
      return prior;
    }
    const { data, changes, reservations } = await prepare(db, branchId, userId, member.role, member.organization_id, requestId, kind, input);
    const { rows: [posted] } = await db.query(`INSERT INTO ${schema}.records (branch_id,id,kind,data,actor,request)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,kind,data,actor,created_at`, [branchId, requestId, kind, data, userId, input]);
    await postStock(db, branchId, requestId, changes, reservations);
    await db.query('COMMIT');
    return posted;
  } catch (error) {
    await db.query('ROLLBACK');
    if (error.code === '23505') throw new PosError('That SKU, barcode, or record already exists.', 409);
    throw error;
  }
}
