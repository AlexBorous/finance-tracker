import assert from 'node:assert/strict';
import {incomeTax2026,mixedIncomePosition,type IncomeAssumptions} from '../../lib/income-tax';
const a:IncomeAssumptions={profit:4090786,minimum:0,age:28,children:0,withheld:697100,previousAdvance:0,advanceRate:55,firstYear:false,paid:0,receiptCharge:0};
const salary={taxable:524876,withheld:56295};
const recorded=mixedIncomePosition(a,salary);
assert.equal(recorded.basis,4615662);
assert.equal(recorded.salaryReduction,47239); // cannot use the whole €777 against business tax
assert.equal(recorded.tax,972869);
assert.equal(recorded.advance,0);
assert.equal(recorded.additional,219474);
const expected=mixedIncomePosition({...a,withheld:1019355},salary);
assert.equal(expected.additional,0);
assert.equal(expected.possibleCredit,102781);
const boundary=mixedIncomePosition({...a,profit:a.profit-615662},salary);
assert.equal(boundary.basis,4000000);
assert.equal(recorded.tax-boundary.tax,240108);
assert.equal(boundary.possibleCredit,20634);
// Minimum business income prevents expenses from endlessly lowering the basis.
assert.equal(mixedIncomePosition({...a,profit:0,minimum:1200000},salary).businessBasis,1200000);
// A salary-only year produces no business advance; reductions never exceed salary tax.
const salaryOnly=mixedIncomePosition({...a,profit:0,withheld:0},salary);
assert.equal(salaryOnly.tax,0);
assert.equal(salaryOnly.advance,0);
assert.equal(salaryOnly.possibleCredit,salary.withheld);
assert.equal(incomeTax2026(2000000,28,0),180000);
assert.equal(incomeTax2026(2000000,31,0),290000);
console.log('Mixed salary/business tax: salary reduction, withholding, bracket boundary, minimum floor, advance and refunds: ok');
