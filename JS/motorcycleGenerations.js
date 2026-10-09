/* Taiwan reference variants. Dates suggest a choice; the rider confirms it. */
(function(root){
 const groups=[{
  id:'yamaha-cygnus-125',brand:'Yamaha',name:'勁戰',model:'CYGNUS X',aliases:['CYGNUS X','CYGNUS GRYPHUS','勁戰'],
  choices:[
   ...[1,2,3].map(n=>({id:String(n),label:'第'+n+'代',since:null,image:''})),
   {id:'4',label:'第4代',since:null,image:'/assets/motorcycles/yamaha-cygnus-2017-g4.jpg',note:'2017 配色外型參考'},
   {id:'5',label:'第5代',since:null,image:'/assets/motorcycles/yamaha-cygnus-2018-g5-abs.jpeg',note:'2018 ABS 配備外型參考'},
   {id:'6',label:'第6代',since:2020,image:'/assets/motorcycles/yamaha-cygnus-wgp-2022.jpg',note:'WGP 特仕配色參考'},
   {id:'6.5',label:'第6.5代',since:2023,image:'/assets/motorcycles/yamaha-cygnus-2023.jpg'},
   {id:'7',label:'第7代',since:2025,image:'/assets/motorcycles/yamaha-motor_cygnus_x.png'}
  ]
 },{
  id:'yamaha-nmax',brand:'Yamaha',name:'NMAX',model:'NMAX',aliases:['NMAX'],usesYears:true,
  choices:[
   {id:'2020',label:'2020 年款',since:2020,image:'/assets/motorcycles/yamaha-nmax-2020.png'},
   {id:'2022',label:'2022 改款',since:2022,image:''},
   {id:'2025',label:'2025 改款',since:2025,image:'/assets/motorcycles/yamaha-motor_nmax.png'}
  ]
 },{
  id:'yamaha-r15',brand:'Yamaha',name:'YZF-R15',model:'YZF-R15',aliases:['YZF-R15'],usesYears:true,
  choices:[
   {id:'2021',label:'2021 年款',since:2021,image:''},
   {id:'v4',label:'第4代',since:2022,image:'/assets/motorcycles/yamaha-motor_r15.png',note:'現售配色外型參考'}
  ]
 }];
 const key=s=>typeof s==='string'?s.trim().toLocaleUpperCase('en'):'';
 const value=(group,choice)=>group.name+'（'+(choice?.label||'世代待確認')+'）';
 function resolve(brand,model){
  for(const group of groups){
   if(key(group.brand)!==key(brand))continue;
   const choice=group.choices.find(c=>value(group,c)===model);
   if(choice)return {group,choice,confirmed:true};
   if(model===value(group,null))return {group,choice:null,deferred:true};
   if(group.aliases.some(alias=>key(alias)===key(model)))return {group,choice:null};
  }
  return null;
 }
 function suggest(group,age,year=new Date().getFullYear()){
  if(typeof age!=='number'||!Number.isFinite(age)||age<0||age>100||!Number.isInteger(year))return null;
  const approximateYear=year-age;
  return group.choices.filter(c=>c.since!==null&&c.since<=approximateYear).sort((a,b)=>b.since-a.since)[0]||null;
 }
 root.MotorcycleGenerations={groups,resolve,value,suggest,needsConfirmation(brand,model){return Boolean(resolve(brand,model));}};
})(typeof window==='undefined'?globalThis:window);
