export function totalMinor(items) {
 let total=0;
 for(const {quantity,unitMinor} of items){
 if(!Number.isSafeInteger(quantity)||quantity<1||!Number.isSafeInteger(unitMinor)||unitMinor<0) throw new Error('Invalid item');
 total+=quantity*unitMinor;
 if(!Number.isSafeInteger(total)) throw new Error('Amount overflow');
 } return total;
}
export function canAccess(membership,organizationId,permission){
 return Boolean(membership && membership.organizationId===organizationId && membership.permissions.includes(permission));
}
export function paymentAccess(payment,expected){
 return payment.verified===true && payment.status==='PAID' && payment.orderId===expected.orderId && payment.amountMinor===expected.amountMinor && payment.currency===expected.currency;
}

