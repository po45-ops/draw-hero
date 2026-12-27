(function () {
  "use strict";
  const enemies = {
    goblin:{ id:"goblin", name:"Goblin", hp:1, speed:1, color:"#65a84d", reward:100, icon:"G", trait:{icon:"⚡",label:"ว่องไว"}, sprite3d:"assets/enemies/3d/goblin-sheet.webp" },
    skeleton:{ id:"skeleton", name:"Skeleton", hp:1, speed:1.08, color:"#d7d9cf", reward:110, icon:"S", trait:{icon:"☠",label:"ไม่หวั่นไหว"}, sprite3d:"assets/enemies/3d/skeleton-sheet.webp" },
    orc:{ id:"orc", name:"Orc", hp:2, shield:1, speed:.82, color:"#3d7446", reward:150, icon:"O", trait:{icon:"◆",label:"เกราะ 1 ชั้น"}, sprite3d:"assets/enemies/3d/orc-sheet.webp" },
    shadow:{ id:"shadow", name:"Shadow", hp:2, speed:1.2, color:"#7557ff", reward:170, icon:"Sh", trait:{icon:"◌",label:"เงาฉับไว"}, sprite3d:"assets/enemies/3d/shadow-sheet.webp" },
    ghost:{ id:"ghost", name:"Flying Ghost", hp:1, speed:1.35, color:"#86d7e7", reward:145, icon:"Gh", trait:{icon:"↝",label:"บินเร็ว"}, sprite3d:"assets/enemies/3d/shadow-sheet.webp" },
    armoredDemon:{ id:"armoredDemon", name:"Armored Demon", hp:3, shield:1, speed:.7, color:"#a23d48", reward:220, icon:"D", trait:{icon:"◆",label:"เกราะปีศาจ"}, sprite3d:"assets/enemies/3d/demon-sheet.webp" },
    bossDemon:{ id:"bossDemon", name:"Boss Demon", hp:12, shield:2, speed:.48, color:"#c63d3d", reward:1000, icon:"B", boss:true, trait:{icon:"♛",label:"จอมมาร"}, sprite3d:"assets/enemies/3d/demon-sheet.webp" }
  };
  const get = id => Object.assign({}, enemies[id] || enemies.goblin);
  window.DrawHero = window.DrawHero || {};
  window.DrawHero.Enemies = { all: enemies, get };
})();
