import test from 'node:test';import assert from 'node:assert/strict';import {totalMinor,canAccess,paymentAccess} from '../src/domain.mjs';import {products} from '../src/catalog.mjs';
test('catalog unique',()=>{assert.equal(products.length,13);assert.equal(new Set(products.map(p=>p.id)).size,13)});
test('money integer arithmetic',()=>{assert.equal(totalMinor([{quantity:2,unitMinor:29900}]),59800);assert.throws(()=>totalMinor([{quantity:-1,unitMinor:1}]))});
test('tenant boundary',()=>{const m={organizationId:'a',permissions:['read']};assert.equal(canAccess(m,'a','read'),true);assert.equal(canAccess(m,'b','read'),false);assert.equal(canAccess(m,'a','write'),false)});
test('payment verification required',()=>{const e={orderId:'1',amountMinor:29900,currency:'INR'};assert.equal(paymentAccess({...e,status:'PAID',verified:false},e),false);assert.equal(paymentAccess({...e,status:'PAID',verified:true},e),true);assert.equal(paymentAccess({...e,amountMinor:1,status:'PAID',verified:true},e),false);assert.equal(paymentAccess(null,e),false);assert.equal(canAccess(null,'a','read'),false)});

