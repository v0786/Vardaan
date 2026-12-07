export function totalMinor(items) {
  if (!Array.isArray(items)) throw new Error('Invalid items');
  let total = 0;
  for (const item of items) {
    if (!item || typeof item !== 'object') throw new Error('Invalid item');
    const { quantity, unitMinor } = item;
    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      !Number.isSafeInteger(unitMinor) ||
      unitMinor < 0
    ) {
      throw new Error('Invalid item');
    }
    total += quantity * unitMinor;
    if (!Number.isSafeInteger(total)) throw new Error('Amount overflow');
  }
  return total;
}

export function canAccess(membership, organizationId, permission) {
  return Boolean(
    membership &&
      typeof membership === 'object' &&
      typeof organizationId === 'string' &&
      organizationId.length > 0 &&
      membership.organizationId === organizationId &&
      Array.isArray(membership.permissions) &&
      membership.permissions.includes(permission)
  );
}

export function paymentAccess(payment, expected) {
  if (
    !payment ||
    typeof payment !== 'object' ||
    !expected ||
    typeof expected !== 'object'
  ) {
    return false;
  }
  return (
    payment.verified === true &&
    payment.status === 'PAID' &&
    typeof expected.orderId === 'string' &&
    expected.orderId.length > 0 &&
    payment.orderId === expected.orderId &&
    Number.isSafeInteger(expected.amountMinor) &&
    payment.amountMinor === expected.amountMinor &&
    typeof expected.currency === 'string' &&
    payment.currency === expected.currency
  );
}
