/* Taiwan catalog and historical references; source details in docs/motorcycle-catalog.md. */
(function(root){
 const models=[
  {
    "brand": "Yamaha",
    "name": "YZF-R15",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_R15",
    "image": "/assets/motorcycles/yamaha-motor_r15.png"
  },
  {
    "brand": "Yamaha",
    "name": "MT-15",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_MT15",
    "image": "/assets/motorcycles/yamaha-motor_mt15.png"
  },
  {
    "brand": "Yamaha",
    "name": "XSR 155",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_XSR155",
    "image": "/assets/motorcycles/yamaha-motor_xsr155.png"
  },
  {
    "brand": "Yamaha",
    "name": "NMAX",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_NMAX",
    "image": "/assets/motorcycles/yamaha-motor_nmax.png"
  },
  {
    "brand": "Yamaha",
    "name": "AUGUR",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_AUGUR",
    "image": "/assets/motorcycles/yamaha-motor_augur.png"
  },
  {
    "brand": "Yamaha",
    "name": "CYGNUS XR",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_CYGNUS_XR",
    "image": "/assets/motorcycles/yamaha-motor_cygnus_xr.png"
  },
  {
    "brand": "Yamaha",
    "name": "CYGNUS X",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_CYGNUS_X",
    "image": "/assets/motorcycles/yamaha-motor_cygnus_x.png"
  },
  {
    "brand": "Yamaha",
    "name": "FORCE 2.0",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_FORCE20",
    "image": "/assets/motorcycles/yamaha-motor_force20.png"
  },
  {
    "brand": "Yamaha",
    "name": "RS NEO",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_RSNeo",
    "image": "/assets/motorcycles/yamaha-motor_rsneo.png"
  },
  {
    "brand": "Yamaha",
    "name": "Limi",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_Limi",
    "image": "/assets/motorcycles/yamaha-motor_limi.png"
  },
  {
    "brand": "Yamaha",
    "name": "Vinoora",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_Vinoora",
    "image": "/assets/motorcycles/yamaha-motor_vinoora.png"
  },
  {
    "brand": "Yamaha",
    "name": "BW'S",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_BWS",
    "image": "/assets/motorcycles/yamaha-motor_bws.png"
  },
  {
    "brand": "Yamaha",
    "name": "AXIS Z / Zii",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_AxisZ",
    "image": "/assets/motorcycles/yamaha-motor_axisz.png"
  },
  {
    "brand": "Yamaha",
    "name": "JOG",
    "source": "https://www.yamaha-motor.com.tw/motor/motor_JOG",
    "image": "/assets/motorcycles/yamaha-motor_jog.png"
  },
  {
    "brand": "SYM",
    "name": "Fiddle DX",
    "source": "https://tw.sym-global.com/fiddle-dx",
    "image": "/assets/motorcycles/sym-fiddle-dx.webp"
  },
  {
    "brand": "SYM",
    "name": "JET SL+ 158",
    "source": "https://tw.sym-global.com/jetsl158",
    "image": "/assets/motorcycles/sym-jetsl158.webp"
  },
  {
    "brand": "SYM",
    "name": "MMBCU",
    "source": "https://tw.sym-global.com/mmbcu",
    "image": "/assets/motorcycles/sym-mmbcu.webp"
  },
  {
    "brand": "SYM",
    "name": "New DRGBT",
    "source": "https://tw.sym-global.com/drgbt2",
    "image": "/assets/motorcycles/sym-drgbt2.webp"
  },
  {
    "brand": "SYM",
    "name": "4MICA 150",
    "source": "https://tw.sym-global.com/4mica150",
    "image": "/assets/motorcycles/sym-4mica150.webp"
  },
  {
    "brand": "SYM",
    "name": "JET SL",
    "source": "https://tw.sym-global.com/jetsl125",
    "image": "/assets/motorcycles/sym-jetsl125.webp"
  },
  {
    "brand": "SYM",
    "name": "CLBCU",
    "source": "https://tw.sym-global.com/clbcu",
    "image": "/assets/motorcycles/sym-clbcu.webp"
  },
  {
    "brand": "SYM",
    "name": "全新迪爵 125",
    "source": "https://tw.sym-global.com/2022duke125",
    "image": "/assets/motorcycles/sym-2022duke125.webp"
  },
  {
    "brand": "SYM",
    "name": "Fiddle 125",
    "source": "https://tw.sym-global.com/fiddle125",
    "image": "/assets/motorcycles/sym-fiddle125.webp"
  },
  {
    "brand": "SYM",
    "name": "迪爵 125",
    "source": "https://tw.sym-global.com/duke125",
    "image": "/assets/motorcycles/sym-duke125.webp"
  },
  {
    "brand": "SYM",
    "name": "4MICA 125",
    "source": "https://tw.sym-global.com/4mica125",
    "image": "/assets/motorcycles/sym-4mica125.webp"
  },
  {
    "brand": "SYM",
    "name": "活力 125",
    "source": "https://tw.sym-global.com/vivo125",
    "image": "/assets/motorcycles/sym-vivo125.webp"
  },
  {
    "brand": "SYM",
    "name": "KRNBT",
    "source": "https://tw.sym-global.com/krnbt",
    "image": "/assets/motorcycles/sym-krnbt.webp"
  },
  {
    "brand": "SYM",
    "name": "JET SR",
    "source": "https://tw.sym-global.com/jet-sr",
    "image": "/assets/motorcycles/sym-jet-sr.webp"
  },
  {
    "brand": "SYM",
    "name": "Z1 attila",
    "source": "https://tw.sym-global.com/z1-attila",
    "image": "/assets/motorcycles/sym-z1-attila.webp"
  },
  {
    "brand": "SYM",
    "name": "野狼傳奇",
    "source": "https://tw.sym-global.com/legend",
    "image": "/assets/motorcycles/sym-legend.webp"
  },
  {
    "brand": "SYM",
    "name": "野狼",
    "source": "https://tw.sym-global.com/wolf",
    "image": "/assets/motorcycles/sym-wolf.webp"
  },
  {
    "brand": "SYM",
    "name": "Fiddle LT",
    "source": "https://tw.sym-global.com/fiddle-lt",
    "image": "/assets/motorcycles/sym-fiddle-lt.webp"
  },
  {
    "brand": "SYM",
    "name": "Woo 115",
    "source": "https://tw.sym-global.com/woo-115",
    "image": "/assets/motorcycles/sym-woo-115.webp"
  },
  {
    "brand": "KYMCO",
    "name": "K1E 125",
    "source": "https://www.kymco.com.tw/motor/k1e",
    "image": "/assets/motorcycles/kymco-k1e.png"
  },
  {
    "brand": "KYMCO",
    "name": "新K1 125 特仕版",
    "source": "https://www.kymco.com.tw/motor/k1-125-sport",
    "image": "/assets/motorcycles/kymco-k1-125-sport.png"
  },
  {
    "brand": "KYMCO",
    "name": "RTS R 135 2026",
    "source": "https://www.kymco.com.tw/motor/rts-r-135-2026",
    "image": "/assets/motorcycles/kymco-rts-r-135-2026.png"
  },
  {
    "brand": "KYMCO",
    "name": "RTS R 125 2026",
    "source": "https://www.kymco.com.tw/motor/rts-r-125-2026",
    "image": "/assets/motorcycles/kymco-rts-r-125-2026.png"
  },
  {
    "brand": "KYMCO",
    "name": "大樂Dollar 125 2026",
    "source": "https://www.kymco.com.tw/motor/dollar-125-2026",
    "image": "/assets/motorcycles/kymco-dollar-125-2026.png"
  },
  {
    "brand": "KYMCO",
    "name": "Like EURO 125 歐風特仕版",
    "source": "https://www.kymco.com.tw/motor/like-euro-125",
    "image": "/assets/motorcycles/kymco-like-euro-125.png"
  },
  {
    "brand": "KYMCO",
    "name": "Yogurt Slim 125 塑身特仕版",
    "source": "https://www.kymco.com.tw/motor/yogurt-slim-125",
    "image": "/assets/motorcycles/kymco-yogurt-slim-125.png"
  },
  {
    "brand": "KYMCO",
    "name": "新豪邁125",
    "source": "https://www.kymco.com.tw/motor/freeway",
    "image": "/assets/motorcycles/kymco-freeway.png"
  },
  {
    "brand": "KYMCO",
    "name": "大地名流2.0",
    "source": "https://www.kymco.com.tw/motor/goodway-125",
    "image": "/assets/motorcycles/kymco-goodway-125.png"
  },
  {
    "brand": "KYMCO",
    "name": "大樂Dollar 125",
    "source": "https://www.kymco.com.tw/motor/dollar-125",
    "image": "/assets/motorcycles/kymco-dollar-125.png"
  },
  {
    "brand": "KYMCO",
    "name": "GP 125",
    "source": "https://www.kymco.com.tw/motor/gp-125-eco7",
    "image": "/assets/motorcycles/kymco-gp-125-eco7.png"
  },
  {
    "brand": "KYMCO",
    "name": "MANY LED 125",
    "source": "https://www.kymco.com.tw/motor/Many-LED",
    "image": "/assets/motorcycles/kymco-many-led.png"
  },
  {
    "brand": "KYMCO",
    "name": "金牌125",
    "source": "https://www.kymco.com.tw/motor/jockey125-eco7",
    "image": "/assets/motorcycles/kymco-jockey125-eco7.png"
  },
  {
    "brand": "KYMCO",
    "name": "New X-Town ST 250",
    "source": "https://www.kymco.com.tw/motor/x-town-st250-new",
    "image": "/assets/motorcycles/kymco-x-town-st250-new.png"
  },
  {
    "brand": "KYMCO",
    "name": "G7",
    "source": "https://www.kymco.com.tw/motor/g7",
    "image": "/assets/motorcycles/kymco-g7.png"
  },
  {
    "brand": "KYMCO",
    "name": "RTS R 165 2026",
    "source": "https://www.kymco.com.tw/motor/rts-r-165-2026",
    "image": "/assets/motorcycles/kymco-rts-r-165-2026.png"
  },
  {
    "brand": "KYMCO",
    "name": "大樂Dollar 150 2026",
    "source": "https://www.kymco.com.tw/motor/dollar2026",
    "image": "/assets/motorcycles/kymco-dollar2026.png"
  },
  {
    "brand": "KYMCO",
    "name": "新K1 150 特仕版",
    "source": "https://www.kymco.com.tw/motor/k1-sport",
    "image": "/assets/motorcycles/kymco-k1-sport.png"
  },
  {
    "brand": "KYMCO",
    "name": "新K1 150 特仕版 ABS版",
    "source": "https://www.kymco.com.tw/motor/k1-sport-150abs",
    "image": "/assets/motorcycles/kymco-k1-sport-150abs.png"
  },
  {
    "brand": "KYMCO",
    "name": "大樂Dollar 150",
    "source": "https://www.kymco.com.tw/motor/dollar-150",
    "image": "/assets/motorcycles/kymco-dollar-150.png"
  },
  {
    "brand": "KYMCO",
    "name": "X TOWN ST",
    "source": "https://www.kymco.com.tw/motor/x-town-st250",
    "image": "/assets/motorcycles/kymco-x-town-st250.png"
  },
  {
    "brand": "KYMCO",
    "name": "RCS Moto 150",
    "source": "https://www.kymco.com.tw/motor/rcs-moto-150",
    "image": "/assets/motorcycles/kymco-rcs-moto-150.png"
  },
  {
    "brand": "KYMCO",
    "name": "超級金牌150",
    "source": "https://www.kymco.com.tw/motor/SuperJockey-150-eco7",
    "image": "/assets/motorcycles/kymco-superjockey-150-eco7.png"
  },
  {
    "brand": "KYMCO",
    "name": "Laddi 115",
    "source": "https://www.kymco.com.tw/motor/laddi",
    "image": "/assets/motorcycles/kymco-laddi.png"
  },
  {
    "brand": "KYMCO",
    "name": "Genie 115 LED 星鑽特飾版",
    "source": "https://www.kymco.com.tw/motor/genie_led_star",
    "image": "/assets/motorcycles/kymco-genie_led_star.png"
  },
  {
    "brand": "KYMCO",
    "name": "Genie星鑽特飾版",
    "source": "https://www.kymco.com.tw/motor/genie_star",
    "image": "/assets/motorcycles/kymco-genie_star.png"
  },
  {
    "brand": "KYMCO",
    "name": "iMany",
    "source": "https://www.kymco.com.tw/motor/imany110-eco7",
    "image": "/assets/motorcycles/kymco-imany110-eco7.png"
  },
  {
    "brand": "KYMCO",
    "name": "Racing S 125",
    "source": "https://www.kymco.com.tw/storage/app/media/Motors/125/RacingS125-2017/racing-s.pdf",
    "image": "/assets/motorcycles/kymco-racing-s-125-2018.png",
    "legacy": true
  },
  {
    "brand": "KYMCO",
    "name": "VJR 125",
    "source": "https://www.kymco.com.tw/storage/app/media/Motors/125/VJR125-2017-Noodoe/20170822.pdf",
    "image": "/assets/motorcycles/kymco-vjr-125-2017.png",
    "legacy": true
  }
];
 for(const model of models)model.transparent={"/assets/motorcycles/kymco-dollar-125-2026.png":true,"/assets/motorcycles/kymco-dollar-125.png":true,"/assets/motorcycles/kymco-dollar-150.png":true,"/assets/motorcycles/kymco-dollar2026.png":true,"/assets/motorcycles/kymco-freeway.png":true,"/assets/motorcycles/kymco-g7.png":true,"/assets/motorcycles/kymco-genie_led_star.png":true,"/assets/motorcycles/kymco-genie_star.png":true,"/assets/motorcycles/kymco-goodway-125.png":true,"/assets/motorcycles/kymco-gp-125-2018.png":true,"/assets/motorcycles/kymco-gp-125-eco7.png":true,"/assets/motorcycles/kymco-imany110-eco7.png":true,"/assets/motorcycles/kymco-jockey-125-2019.png":true,"/assets/motorcycles/kymco-jockey125-eco7.png":true,"/assets/motorcycles/kymco-k1-125-sport.png":true,"/assets/motorcycles/kymco-k1-sport-150abs.png":true,"/assets/motorcycles/kymco-k1-sport.png":true,"/assets/motorcycles/kymco-k1e.png":true,"/assets/motorcycles/kymco-laddi.png":true,"/assets/motorcycles/kymco-like-125-2018.png":true,"/assets/motorcycles/kymco-like-125-2021.png":true,"/assets/motorcycles/kymco-like-euro-125.png":true,"/assets/motorcycles/kymco-many-110-2017.png":true,"/assets/motorcycles/kymco-many-125-2020.png":true,"/assets/motorcycles/kymco-many-led.png":true,"/assets/motorcycles/kymco-new-famous-125-2021.png":true,"/assets/motorcycles/kymco-racing-s-125-2018.png":true,"/assets/motorcycles/kymco-rcs-moto-150.png":true,"/assets/motorcycles/kymco-rts-r-125-2026.png":true,"/assets/motorcycles/kymco-rts-r-135-2026.png":true,"/assets/motorcycles/kymco-rts-r-165-2026.png":true,"/assets/motorcycles/kymco-superjockey-150-eco7.png":true,"/assets/motorcycles/kymco-vjr-125-2017.png":true,"/assets/motorcycles/kymco-vjr-125-2022.png":true,"/assets/motorcycles/kymco-x-town-st250-new.png":true,"/assets/motorcycles/kymco-x-town-st250.png":true,"/assets/motorcycles/kymco-yogurt-slim-125.png":true,"/assets/motorcycles/sym-2022duke125.webp":true,"/assets/motorcycles/sym-4mica125.webp":true,"/assets/motorcycles/sym-4mica150.webp":true,"/assets/motorcycles/sym-all-new-duke-2017.jpg":false,"/assets/motorcycles/sym-clbcu.webp":true,"/assets/motorcycles/sym-drgbt-2019.jpeg":false,"/assets/motorcycles/sym-drgbt2.webp":true,"/assets/motorcycles/sym-duke-cbs-2022-reference.jpeg":false,"/assets/motorcycles/sym-duke125.webp":true,"/assets/motorcycles/sym-fiddle-125-2020.jpeg":false,"/assets/motorcycles/sym-fiddle-dx-2021.jpeg":false,"/assets/motorcycles/sym-fiddle-dx.webp":true,"/assets/motorcycles/sym-fiddle-lt-2020.jpeg":false,"/assets/motorcycles/sym-fiddle-lt.webp":true,"/assets/motorcycles/sym-fiddle125.webp":true,"/assets/motorcycles/sym-jet-s-2015.jpg":false,"/assets/motorcycles/sym-jet-sl-plus-2024.png":false,"/assets/motorcycles/sym-jet-sr-2020.jpeg":false,"/assets/motorcycles/sym-jet-sr.webp":true,"/assets/motorcycles/sym-jetsl125.webp":true,"/assets/motorcycles/sym-jetsl158.webp":true,"/assets/motorcycles/sym-krnbt.webp":true,"/assets/motorcycles/sym-legend.webp":true,"/assets/motorcycles/sym-mmbcu.webp":false,"/assets/motorcycles/sym-vivo125.webp":true,"/assets/motorcycles/sym-wolf.webp":true,"/assets/motorcycles/sym-woo-115.webp":true,"/assets/motorcycles/sym-z1-attila-2017-reference.jpg":false,"/assets/motorcycles/sym-z1-attila.webp":true,"/assets/motorcycles/yamaha-axisz-2020.png":true,"/assets/motorcycles/yamaha-cygnus-2017-g4.jpg":false,"/assets/motorcycles/yamaha-cygnus-2018-g5-abs.jpeg":false,"/assets/motorcycles/yamaha-cygnus-2023.jpg":false,"/assets/motorcycles/yamaha-cygnus-wgp-2022.jpg":false,"/assets/motorcycles/yamaha-force-2021.png":true,"/assets/motorcycles/yamaha-limi-2020.png":true,"/assets/motorcycles/yamaha-motor_augur.png":true,"/assets/motorcycles/yamaha-motor_axisz.png":true,"/assets/motorcycles/yamaha-motor_bws.png":true,"/assets/motorcycles/yamaha-motor_cygnus_x.png":true,"/assets/motorcycles/yamaha-motor_cygnus_xr.png":true,"/assets/motorcycles/yamaha-motor_force20.png":true,"/assets/motorcycles/yamaha-motor_jog.png":true,"/assets/motorcycles/yamaha-motor_limi.png":true,"/assets/motorcycles/yamaha-motor_mt15.png":true,"/assets/motorcycles/yamaha-motor_nmax.png":true,"/assets/motorcycles/yamaha-motor_r15.png":true,"/assets/motorcycles/yamaha-motor_rsneo.png":true,"/assets/motorcycles/yamaha-motor_vinoora.png":true,"/assets/motorcycles/yamaha-motor_xsr155.png":true,"/assets/motorcycles/yamaha-nmax-2020.png":true,"/assets/motorcycles/yamaha-r15-2025-left.png":true,"/assets/motorcycles/yamaha-r15m-2026-left.png":true,"/assets/motorcycles/yamaha-rsneo-2021.png":true}[model.image]||false;
 root.MotorcycleCatalog=Object.freeze({brands:Object.freeze(['Yamaha','KYMCO','SYM']),models:Object.freeze(models.map(Object.freeze))});
})(typeof window==='undefined'?globalThis:window);
