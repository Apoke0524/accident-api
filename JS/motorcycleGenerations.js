/* Taiwan reference variants. Dates suggest a choice; the rider confirms it. */
(function(root){
 const groups=[{
  id:'yamaha-cygnus-125',brand:'Yamaha',name:'勁戰',model:'CYGNUS X',aliases:['CYGNUS X','CYGNUS GRYPHUS','勁戰'],earlierLabel:'較早世代（第1–5代）',
  choices:[
   ...[1,2,3].map(n=>({id:String(n),label:'第'+n+'代',since:null,image:'',earlier:true})),
   {id:'4',label:'第4代',since:null,referenceYear:2017,earlier:true,image:'/assets/motorcycles/yamaha-cygnus-2017-g4.jpg',note:'2017 配色外型參考'},
   {id:'5',label:'第5代',since:null,referenceYear:2018,earlier:true,image:'/assets/motorcycles/yamaha-cygnus-2018-g5-abs.jpeg',note:'2018 ABS 配備外型參考'},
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
 },

  {
    "id": "kymco-reference-0",
    "brand": "KYMCO",
    "name": "Racing S 125",
    "model": "Racing S 125",
    "aliases": [
      "Racing S",
      "RacingS125",
      "Racing S 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "racing-s-125-2018",
        "label": "2018 型錄款",
        "since": null,
        "referenceYear": 2018,
        "image": "/assets/motorcycles/kymco-racing-s-125-2018.png",
        "note": "外觀參考，請核對車身"
      }
    ]
  },
  {
    "id": "kymco-reference-1",
    "brand": "KYMCO",
    "name": "VJR 125",
    "model": "VJR 125",
    "aliases": [
      "VJR",
      "VJR125",
      "VJR 125 4V TCS"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "vjr-125-2017",
        "label": "2017 型錄款",
        "since": null,
        "referenceYear": 2017,
        "image": "/assets/motorcycles/kymco-vjr-125-2017.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "vjr-125-2022",
        "label": "2022 TCS",
        "since": null,
        "referenceYear": 2022,
        "image": "/assets/motorcycles/kymco-vjr-125-2022.png",
        "note": "外觀參考，請核對車身"
      }
    ]
  },
  {
    "id": "kymco-reference-2",
    "brand": "KYMCO",
    "name": "GP 125",
    "model": "GP 125",
    "aliases": [
      "GP 125",
      "GP125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "gp-125-2018",
        "label": "2018 型錄款",
        "since": null,
        "referenceYear": 2018,
        "image": "/assets/motorcycles/kymco-gp-125-2018.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "gp-125-current",
        "label": "現行款",
        "since": null,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/kymco-gp-125-eco7.png",
        "note": "外觀參考，請核對車身"
      }
    ]
  },
  {
    "id": "kymco-reference-3",
    "brand": "KYMCO",
    "name": "Many 125",
    "model": "MANY LED 125",
    "aliases": [
      "MANY LED 125",
      "NEW Many 125",
      "Many 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "many-125-2020",
        "label": "2020 型錄款",
        "since": null,
        "referenceYear": 2020,
        "image": "/assets/motorcycles/kymco-many-125-2020.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "many-125-current",
        "label": "現行 LED",
        "since": null,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/kymco-many-led.png",
        "note": "外觀參考，請核對車身"
      }
    ]
  },
  {
    "id": "kymco-reference-4",
    "brand": "KYMCO",
    "name": "LIKE 125",
    "model": "Like EURO 125 歐風特仕版",
    "aliases": [
      "Like EURO 125 歐風特仕版",
      "LIKE 125",
      "Like 125",
      "Like EURO 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "like-125-2018",
        "label": "2018 型錄款",
        "since": null,
        "referenceYear": 2018,
        "image": "/assets/motorcycles/kymco-like-125-2018.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "like-125-2021",
        "label": "2021 型錄款",
        "since": null,
        "referenceYear": 2021,
        "image": "/assets/motorcycles/kymco-like-125-2021.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "like-euro-current",
        "label": "2026 歐風款",
        "since": 2026,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/kymco-like-euro-125.png",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "kymco-reference-5",
    "brand": "KYMCO",
    "name": "名流125",
    "model": "大地名流2.0",
    "aliases": [
      "大地名流2.0",
      "新名流125",
      "大地名流",
      "Goodway 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "new-famous-125-2021",
        "label": "2021 新名流",
        "since": null,
        "referenceYear": 2021,
        "image": "/assets/motorcycles/kymco-new-famous-125-2021.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "goodway-current",
        "label": "2024 大地名流2.0",
        "since": 2024,
        "referenceYear": 2024,
        "image": "/assets/motorcycles/kymco-goodway-125.png",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "kymco-reference-6",
    "brand": "KYMCO",
    "name": "金牌 125",
    "model": "金牌125",
    "aliases": [
      "金牌125",
      "Jockey 125",
      "金牌 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "jockey-125-2019",
        "label": "2019 型錄款",
        "since": null,
        "referenceYear": 2019,
        "image": "/assets/motorcycles/kymco-jockey-125-2019.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "jockey-125-current",
        "label": "現行款",
        "since": null,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/kymco-jockey125-eco7.png",
        "note": "外觀參考，請核對車身"
      }
    ]
  },
  {
    "id": "kymco-reference-7",
    "brand": "KYMCO",
    "name": "Many 110",
    "model": "iMany",
    "aliases": [
      "iMany",
      "NEW Many 110",
      "Many110"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "many-110-2017",
        "label": "2017 NEW Many",
        "since": null,
        "referenceYear": 2017,
        "image": "/assets/motorcycles/kymco-many-110-2017.png",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "imany-current",
        "label": "現行 iMany",
        "since": null,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/kymco-imany110-eco7.png",
        "note": "外觀參考，請核對車身"
      }
    ]
  },
  {
    "id": "sym-reference-0",
    "brand": "SYM",
    "name": "DRGBT",
    "model": "New DRGBT",
    "aliases": [
      "New DRGBT",
      "DRG BT",
      "DRGBT"
    ],
    "usesYears": false,
    "choices": [
      {
        "id": "drgbt-2019",
        "label": "第1代",
        "since": 2019,
        "referenceYear": 2019,
        "image": "/assets/motorcycles/sym-drgbt-2019.jpeg",
        "note": "配色與配備依年款不同"
      },
      {
        "id": "new-drgbt-2024",
        "label": "第2代",
        "since": 2024,
        "referenceYear": 2024,
        "image": "/assets/motorcycles/sym-drgbt2.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-1",
    "brand": "SYM",
    "name": "JET S / SR",
    "model": "JET SR",
    "aliases": [
      "JET SR",
      "JET S"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "jet-s-2015",
        "label": "2015 JET S",
        "since": 2015,
        "referenceYear": 2015,
        "image": "/assets/motorcycles/sym-jet-s-2015.jpg",
        "note": "配色與配備依年款不同"
      },
      {
        "id": "jet-sr-2020",
        "label": "2020 JET SR",
        "since": 2020,
        "referenceYear": 2020,
        "image": "/assets/motorcycles/sym-jet-sr-2020.jpeg",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-2",
    "brand": "SYM",
    "name": "JET SL 125",
    "model": "JET SL",
    "aliases": [
      "JET SL",
      "JET SL 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "jet-sl-2021",
        "label": "2021 ABS",
        "since": 2021,
        "referenceYear": 2021,
        "image": "",
        "note": "配色與配備依年款不同"
      },
      {
        "id": "jet-sl-current",
        "label": "現行款",
        "since": 2021,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/sym-jetsl125.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-3",
    "brand": "SYM",
    "name": "JET SL+ 158",
    "model": "JET SL+ 158",
    "aliases": [
      "JET SL+ 158",
      "JET SL+",
      "JET SL+ Super C"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "jet-sl-plus-2024",
        "label": "2024 TCS",
        "since": 2024,
        "referenceYear": 2024,
        "image": "/assets/motorcycles/sym-jet-sl-plus-2024.png",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-4",
    "brand": "SYM",
    "name": "Fiddle 125",
    "model": "Fiddle 125",
    "aliases": [
      "Fiddle 125",
      "Fiddle125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "fiddle-125-2020",
        "label": "2020 ABS",
        "since": 2020,
        "referenceYear": 2020,
        "image": "/assets/motorcycles/sym-fiddle-125-2020.jpeg",
        "note": "配色與配備依年款不同"
      },
      {
        "id": "fiddle-125-2026",
        "label": "2026 電驅款",
        "since": 2026,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/sym-fiddle125.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-5",
    "brand": "SYM",
    "name": "Fiddle LT",
    "model": "Fiddle LT",
    "aliases": [
      "Fiddle LT"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "fiddle-lt-2020",
        "label": "2020 ABS",
        "since": 2020,
        "referenceYear": 2020,
        "image": "/assets/motorcycles/sym-fiddle-lt-2020.jpeg",
        "note": "配色與配備依年款不同"
      },
      {
        "id": "fiddle-lt-current",
        "label": "現行 CBS",
        "since": 2020,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/sym-fiddle-lt.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-6",
    "brand": "SYM",
    "name": "Fiddle DX",
    "model": "Fiddle DX",
    "aliases": [
      "Fiddle DX",
      "Fiddle DX 158"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "fiddle-dx-2021",
        "label": "2021 CBS",
        "since": null,
        "referenceYear": 2021,
        "image": "/assets/motorcycles/sym-fiddle-dx-2021.jpeg",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "fiddle-dx-158-2025",
        "label": "2025 158cc",
        "since": 2025,
        "referenceYear": 2025,
        "image": "/assets/motorcycles/sym-fiddle-dx.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-7",
    "brand": "SYM",
    "name": "全新迪爵125",
    "model": "全新迪爵 125",
    "aliases": [
      "全新迪爵 125",
      "全新迪爵",
      "DUKE 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "all-new-duke-2017",
        "label": "2017 鼓煞",
        "since": 2017,
        "referenceYear": 2017,
        "image": "/assets/motorcycles/sym-all-new-duke-2017.jpg",
        "note": "配色與配備依年款不同"
      },
      {
        "id": "all-new-duke-2022",
        "label": "2022 改款",
        "since": 2022,
        "referenceYear": 2022,
        "image": "/assets/motorcycles/sym-2022duke125.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-8",
    "brand": "SYM",
    "name": "迪爵125",
    "model": "迪爵 125",
    "aliases": [
      "迪爵 125",
      "迪爵",
      "DUKE",
      "DUKE 125 CBS"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "duke-cbs-2022-reference",
        "label": "2022 CBS",
        "since": null,
        "referenceYear": 2022,
        "image": "/assets/motorcycles/sym-duke-cbs-2022-reference.jpeg",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "duke-125-2026",
        "label": "2026 CBS",
        "since": 2026,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/sym-duke125.webp",
        "note": "配色與配備依年款不同"
      }
    ]
  },
  {
    "id": "sym-reference-9",
    "brand": "SYM",
    "name": "Z1 attila",
    "model": "Z1 attila",
    "aliases": [
      "Z1 attila",
      "Z1 attila 125"
    ],
    "usesYears": true,
    "choices": [
      {
        "id": "z1-attila-2017-reference",
        "label": "2017 年款",
        "since": null,
        "referenceYear": 2017,
        "image": "/assets/motorcycles/sym-z1-attila-2017-reference.jpg",
        "note": "外觀參考，請核對車身"
      },
      {
        "id": "z1-attila-current",
        "label": "現行款",
        "since": null,
        "referenceYear": 2026,
        "image": "/assets/motorcycles/sym-z1-attila.webp",
        "note": "外觀參考，請核對車身"
      }
    ]
  }
];
 for(const group of groups)if(!group.aliases.includes(group.model))group.aliases.push(group.model);
 const transparentImages=new Set(["/assets/motorcycles/yamaha-motor_cygnus_x.png","/assets/motorcycles/yamaha-nmax-2020.png","/assets/motorcycles/yamaha-motor_nmax.png","/assets/motorcycles/yamaha-motor_r15.png","/assets/motorcycles/kymco-racing-s-125-2018.png","/assets/motorcycles/kymco-vjr-125-2017.png","/assets/motorcycles/kymco-vjr-125-2022.png","/assets/motorcycles/kymco-gp-125-2018.png","/assets/motorcycles/kymco-gp-125-eco7.png","/assets/motorcycles/kymco-many-125-2020.png","/assets/motorcycles/kymco-many-led.png","/assets/motorcycles/kymco-like-125-2018.png","/assets/motorcycles/kymco-like-125-2021.png","/assets/motorcycles/kymco-like-euro-125.png","/assets/motorcycles/kymco-new-famous-125-2021.png","/assets/motorcycles/kymco-goodway-125.png","/assets/motorcycles/kymco-jockey-125-2019.png","/assets/motorcycles/kymco-jockey125-eco7.png","/assets/motorcycles/kymco-many-110-2017.png","/assets/motorcycles/kymco-imany110-eco7.png","/assets/motorcycles/sym-drgbt2.webp","/assets/motorcycles/sym-jetsl125.webp","/assets/motorcycles/sym-fiddle125.webp","/assets/motorcycles/sym-fiddle-lt.webp","/assets/motorcycles/sym-fiddle-dx.webp","/assets/motorcycles/sym-2022duke125.webp","/assets/motorcycles/sym-duke125.webp","/assets/motorcycles/sym-z1-attila.webp"]);
 for(const group of groups)for(const choice of group.choices)choice.transparent=transparentImages.has(choice.image);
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
  const yearOf=c=>c.since??c.referenceYear;
  return group.choices.filter(c=>Number.isInteger(yearOf(c))&&yearOf(c)<=approximateYear).sort((a,b)=>yearOf(b)-yearOf(a))[0]||null;
 }
 root.MotorcycleGenerations={groups,resolve,value,suggest,needsConfirmation(brand,model){return Boolean(resolve(brand,model));}};
})(typeof window==='undefined'?globalThis:window);
