/** 2026 business-only planning model. No employee tax reduction, rental income or mortgage deduction. */
export interface IncomeAssumptions {profit:number;minimum:number;age:number;children:number;withheld:number;previousAdvance:number;advanceRate:number;firstYear:boolean;paid:number;receiptCharge:number;}
export function incomeTax2026(profit:number,age:number,children:number){
 const c=Math.min(20,Math.max(0,Math.floor(children)));
 const rates=[c>=4?0:.09,c>=4?0:[.20,.18,.16,.09][Math.min(c,3)],Math.max(0,.26-.02*c),.34,.39,.44];
 if(age<=25){rates[0]=0;rates[1]=0;}else if(age<=30)rates[1]=c>=4?0:.09;
 const limits=[1000000,1000000,1000000,1000000,2000000,Infinity];
 let left=Math.max(0,profit),tax=0;
 for(let i=0;i<limits.length;i++){const slice=Math.min(left,limits[i]);tax+=slice*rates[i];left-=slice;if(left<=0)break;}
 return Math.round(tax);
}
export function incomePosition(a:IncomeAssumptions){
 const basis=Math.max(0,a.profit,a.minimum);
 const tax=incomeTax2026(basis,a.age,a.children);
 const advance=Math.max(0,Math.round(tax*a.advanceRate/100*(a.firstYear?.5:1))-a.withheld);
 const balance=tax+advance+a.receiptCharge-a.withheld-a.previousAdvance-a.paid;
 return {basis,tax,advance,balance,additional:Math.max(0,balance),possibleCredit:Math.max(0,-balance)};
}

/** Salary occupies the lower bands. Article 16 reduces salary tax only. */
export function mixedIncomePosition(a:IncomeAssumptions,salary:{taxable:number;withheld:number}){
 const businessBasis=Math.max(0,a.profit,a.minimum);
 const basis=businessBasis+Math.max(0,salary.taxable);
 const scaleTax=incomeTax2026(basis,a.age,a.children);
 const salaryScaleTax=incomeTax2026(salary.taxable,a.age,a.children);
 const reductions=[77700,90000,112000,134000,158000,178000];
 const c=Math.max(0,Math.floor(a.children));
 const allowance=(reductions[Math.min(c,5)]+Math.max(0,c-5)*22000);
 const salaryReduction=Math.min(salaryScaleTax,Math.max(0,allowance-Math.round(Math.max(0,salary.taxable-1200000)*.02)));
 const tax=scaleTax-salaryReduction;
 const businessTax=scaleTax-salaryScaleTax;
 const calculatedAdvance=Math.max(0,Math.round(businessTax*a.advanceRate/100*(a.firstYear?.5:1))-a.withheld);
 const advance=calculatedAdvance<=3000?0:calculatedAdvance;
 const balance=tax+advance+a.receiptCharge-a.withheld-salary.withheld-a.previousAdvance-a.paid;
 return {basis,businessBasis,tax,advance,balance,additional:Math.max(0,balance),possibleCredit:Math.max(0,-balance),salaryReduction};
}
