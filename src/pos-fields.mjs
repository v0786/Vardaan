export const labels = {
  sale: 'Record sale', order: 'Create order', dispatch: 'Dispatch or collect order',
  cancel: 'Cancel unpaid order', ticket: 'Send to kitchen', prepare: 'Mark ticket prepared',
  payment: 'Collect outstanding balance', refund: 'Record customer return',
  open: 'Open till session', close: 'Close and reconcile till', till: 'Add till',
  product: 'Add product', vendor: 'Add vendor', purchase: 'Create purchase order',
  receive: 'Receive goods', supplierReturn: 'Dispatch supplier return', recipe: 'Set menu recipe',
  price: 'Set wholesale price', member: 'Assign staff access', branch: 'Add branch', customer: 'Add customer',
};
export const sections = {
  Sell: ['sale', 'customer'],
  Orders: ['order', 'dispatch', 'cancel', 'ticket', 'prepare', 'payment'],
  Inventory: ['product', 'vendor', 'purchase', 'receive', 'supplierReturn', 'recipe', 'price'],
  Returns: ['refund'],
  Reports: ['open', 'close'],
  Settings: ['till', 'member', 'branch'],
};

const name = ['name', 'Name', 'text'];
const lines = ['lines', 'Items', 'lines'];
const tenders = ['tenders', 'Recorded tenders', 'tenders'];
const customer = ['customer', 'Customer (optional)', 'customer', true];
const session = ['session', 'Till session', 'open'];
const order = ['reference', 'Customer order', 'order'];
const note = ['note', 'Note (optional)', 'text', true];
const vendorDocument = ['document', 'Vendor document reference', 'text'];

export const fields = {
  customer: [name], vendor: [name], till: [name], branch: [name],
  member: [['userId', 'Staff Supabase Auth user ID', 'text'], ['role', 'Branch role', ['manager', 'cashier', 'inventory', 'kitchen']]],
  product: [name, ['sku', 'SKU', 'text'], ['barcode', 'Barcode (optional)', 'text', true],
    ['baseUnit', 'Base stock unit', 'text'], ['caseSize', 'Base units per case', 'positive', false, 1],
    ['price', 'Base unit price in ₹', 'money'], ['taxBps', 'Tax in percent', 'money']],
  purchase: [['vendor', 'Vendor', 'vendor'], lines],
  receive: [['reference', 'Purchase order', 'purchase'], vendorDocument, lines],
  supplierReturn: [['reference', 'Goods receipt', 'receive'], vendorDocument, lines],
  recipe: [['reference', 'Menu item', 'product'], ['lines', 'Ingredients for one menu item', 'lines']],
  price: [['reference', 'Customer', 'customer'], ['productId', 'Product', 'product'], ['price', 'Customer unit price in ₹', 'money']],
  order: [['mode', 'Order type', ['retail', 'restaurant', 'wholesale']], customer,
    ['service', 'Service', ['dine-in', 'takeaway']], ['table', 'Table', 'text'], note, lines],
  dispatch: [order, ['method', 'Fulfillment', ['delivery', 'pickup']], note, lines],
  cancel: [order, ['note', 'Cancellation reason', 'text']],
  ticket: [order],
  prepare: [['reference', 'Kitchen ticket', 'ticket']],
  sale: [session, ['reference', 'Existing order (optional)', 'order', true], customer, lines, tenders,
    ['credit', 'Authorize outstanding wholesale balance', 'checkbox']],
  payment: [session, ['reference', 'Credit sale', 'sale'], tenders],
  refund: [session, ['reference', 'Original sale', 'sale'], lines, tenders,
    ['restock', 'Return these items to stock', 'checkbox']],
  open: [['reference', 'Till', 'till'], ['amount', 'Opening cash in ₹', 'money']],
  close: [['reference', 'Till session', 'open'], ['amount', 'Counted cash in ₹', 'money']],
};

export function toMinor(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
