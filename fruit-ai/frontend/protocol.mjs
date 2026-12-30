export const root='https://postharvest.hortgro.co.za/stone-fruit/';
export const stages=[
 ['Production','production','Check orchard records for cultivar suitability, crop load and the plant protection programme.'],
 ['Planning','planning','Compare the crop forecast with available pickers, packing capacity, cold rooms and bookings. Check the contingency plan for power interruptions.'],
 ['Harvest','harvest','Review maturity samples and picking conditions. Check for wet fruit, heat exposure and picker handling.'],
 ['Before packing','accumulation-prior-to-packing','Check bin covers, shade and the route to cooling. Look for delays, rising fruit temperature and damage during transfers.'],
 ['Packing','packing','Check line stops, hygiene, ventilation and packaging against the exporter specification. Review any delay between receipt and packing.'],
 ['Palletisation','palletisation','Inspect stack stability, straps and traceability labels. Check how long the pallet stayed in the packing area.'],
 ['Export inspection','inspection','Check the PPECB booking and presentation record against the packing date. Resolve findings with the responsible inspector.'],
 ['Forced-air cooling','forced-air-cooling','Check the cooling start, package airflow and pulp temperature curve against the current cultivar programme. Plums treated with 1-MCP need separate instructions.'],
 ['Transport','transportation','Check dispatch pulp temperatures, refrigeration settings, logger placement and power connections during handover.'],
 ['Terminal storage','terminal-interim-cold-store','Verify terminal handover and storage records against the applicable cold-chain instructions.'],
 ['Shipping','shipping','Check shipping instructions against cultivar, maturity and transport mode. Review the recorded voyage temperatures.'],
 ['Marketing','marketing','Collect feedback from the receiver. Review ripening, remaining market life and sales timing for this cultivar.']
].map(([name,slug,check],i)=>({id:i+1,name,check,url:root+(i+1)+'-'+slug+'/'}));

export const limits=[
 {id:5,field:'packing',label:'Receipt to packing completion',hours:12},
 {id:6,field:'pallet',label:'Pallet start to completion',hours:3},
 {id:8,field:'cooling',label:'Harvest to forced-air cooling start',hours:24,strict:true}
];
export function evaluate(limit,raw,special){
 if(limit.id===8&&special)return 'Check special programme';
 if(raw===undefined||raw===null||String(raw).trim()==='')return 'Missing time';
 const hours=Number(raw);
 if(!Number.isFinite(hours)||hours<0)return 'Invalid time';
 return (limit.strict?hours<limit.hours:hours<=limit.hours)?'Within guideline':'Review delay';
}

// PACK OS prompts suggest records to inspect. They cannot establish a cause.
const related={1:[3,5],2:[3,4,5],3:[3,5,8],4:[3,4],5:[4,5,6],6:[1,2,7],7:[1,3,4],9:[3,4,5,6],10:[3,8,9,11]};
export function checksFor(id){
 return (related[id]||[]).map(n=>stages[n-1]);
}
