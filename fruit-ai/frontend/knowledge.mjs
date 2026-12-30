const guide='https://www.hortgro-science.co.za/wp-content/uploads/docs/2026/03/Revised-Stone-Fruit-Disorder-Guide.pdf#page=';
const plum='https://app.hortgro-science.co.za/generic-information/plum/';
export const topics=[
 {name:'Sunburn',id:7,source:guide+22,link:'Stone Fruit Disorder Guide · pp. 22–25',
  varieties:['Ruby Sun','Laetitia','Sapphire','African Delight'],
  cue:'Look for a distinct red patch on the skin. More advanced damage may flatten the surface or leave blisters and cracks.',
  check:'Compare the same patch across rotations to rule out reflections. On Ruby Sun, compare the patch with the surrounding natural colour. The guide includes a separate African Delight chart.'},
 {name:'Concentric cracks',id:4,source:guide+44,link:'Stone Fruit Disorder Guide · pp. 44–45',varieties:['African Delight'],
  cue:'Fine curved splits may form around the stem. Inspect the skin around the stem cavity at high magnification.',
  check:'Mark the stem cavity separately. Trace cracks outside it. Inside the stem region only bruising and soft spots count as defects.'},
 {name:'Grey mould rot',id:3,source:'https://app.hortgro-science.co.za/decay-type/plum/grey-mould-rot/',link:'Hortgro Science · Grey mould rot',
  cue:'An irregular brown lesion may later develop a grey or brown coating of spores.',
  check:'Confirm decay with a grader. The Rot class covers multiple causes. A dark mark alone cannot identify the organism.'},
 {name:'Bruising',id:9,source:'https://www.hortgro.co.za/wp-content/uploads/docs/2020/11/11.2.1.C.cold_storage_of_plums_pdf.pdf#page=2',link:'Hortgro · Cold storage of plums',
  cue:'Overmature plums are vulnerable to bruising. A patch of discolouration can have several causes.',
  check:'Compare the same area across camera views and verify suspected impact damage physically before marking a bruise.'},
 {name:'Soft spots',id:10,source:plum+'overripeness/',link:'Hortgro Science · Overripeness',
  cue:'Overripeness can soften the flesh beneath the skin. Local softness by itself does not establish the cause.',
  check:'Use physical firmness checks to establish the label. A SOFT channel image alone does not confirm softness. Mark only a confirmed local patch.'},
 {name:'Shrivel',source:plum+'shrivel/',link:'Hortgro Science · Shrivel',
  cue:'Moisture loss can leave wrinkles radiating from the stem across the shoulders and onto the cheek.',
  check:'Inspect several angles for folds. Keep shrivel separate from a skin split. This project has no dedicated shrivel class.'},
 {name:'Heat damage',source:guide+28,link:'Stone Fruit Disorder Guide · p. 28',varieties:['Songold','Laetitia','Fortune'],
  cue:'Red or yellow changes on the surface may darken in storage. The guide flags susceptibility in these cultivars.',
  check:'Review handling and heat exposure records. Do not automatically classify the colour change as sunburn.'},
 {name:'Internal browning',internal:true,source:plum+'internal-browning/',link:'Hortgro Science · Internal browning',
  cue:'Flesh can brown while the skin still appears normal.',
  check:'Confirm with a cut sample or validated internal measurement. Do not infer this condition from a dark area on the skin.'},
 {name:'Gel breakdown',internal:true,source:plum+'gel-breakdown/',link:'Hortgro Science · Gel breakdown',
  cue:'Breakdown can begin in the flesh beside the stone while the outer flesh still looks sound.',
  check:'Check the flesh around the stone on a cut sample. Keep this finding separate from surface defects.'}
];

export function examplesFor(rows,marks,id){
 if(!id)return [];
 return rows.flatMap(row=>{
  if(!row.reviewed||row.fruit!=='plum')return [];
  const found=marks[row.id]?.filter(m=>m.class_id===id)||[];
  return found.length?[{row,found}]:[];
 });
}

export function cropFor(row,m){
 const side=Math.max(70,1.6*Math.max(m.width*row.width,m.height*row.height));
 const w=Math.min(1,side/row.width),h=Math.min(1,side/row.height);
 return {x:Math.min(1-w,Math.max(0,m.x_center-w/2)),y:Math.min(1-h,Math.max(0,m.y_center-h/2)),w,h};
}

export function reviewFlag(row,marks,mark){
 const repeated=marks.some(m=>m.class_id!==mark.class_id&&m.width===mark.width&&m.height===mark.height&&
  m.x_center===mark.x_center&&m.y_center===mark.y_center);
 const ratio=row.width/row.height;
 const wide=ratio>=2.7&&ratio<=5&&(mark.width>.12||mark.height>.38);
 return [wide?'Check view boundaries':'',repeated?'Same area, multiple labels':''].filter(Boolean).join(' · ');
}

export function rgbFor(library,row){
 if(!row.capture)return null;
 return library.find(x=>x.channel==='RGB'&&x.fruit===row.fruit&&x.capture===row.capture&&
  x.width===row.width&&x.height===row.height);
}
