(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  class BattleEngine {
    constructor(game,onFinish){
      this.game=game;this.onFinish=onFinish;this.running=false;this.paused=false;this.raf=0;this.lastTime=0;this.heroActionTimer=0;this.pendingTimers=new Set();
      this.board=null;this.stage=null;this.enemies=[];this.questions=[];this.questionCursor=0;this.slotIndex=0;
      this.hp=3;this.score=0;this.combo=0;this.bestCombo=0;this.correct=0;this.wrong=0;this.accuracyTotal=0;this.skillGauge=0;
      this.timeLeft=0;this.questionTime=0;this.startTime=0;this.slowUntil=0;this.freezeUntil=0;this.impactUntil=0;this.hintUsed=false;this.completedQuestions=0;this.mastery={level:1,xp:0};
      this.boundLoop=this.loop.bind(this);this.bindControls();
    }
    bindControls(){
      $("cast-spell").addEventListener("click",()=>this.cast());
      $("clear-drawing").addEventListener("click",()=>this.board&&this.board.clear());
      $("undo-drawing").addEventListener("click",()=>this.board&&this.board.undo());
      $("redo-drawing").addEventListener("click",()=>this.board&&this.board.redo());
      $("pen-tool").addEventListener("click",()=>this.selectTool("pen"));
      $("eraser-tool").addEventListener("click",()=>this.selectTool("eraser"));
      $("stroke-width").addEventListener("input",event=>this.board&&this.board.setWidth(event.target.value));
      $("hint-button").addEventListener("click",()=>this.showHint());
      $("read-question").addEventListener("click",()=>this.readQuestion(true));
      $("skill-button").addEventListener("click",()=>this.useSkill());
      $("pause-button").addEventListener("click",()=>this.pause());
      $("resume-button").addEventListener("click",()=>this.resume());
    }
    selectTool(tool){if(!this.board)return;this.board.setTool(tool);$("pen-tool").classList.toggle("active",tool==="pen");$("eraser-tool").classList.toggle("active",tool==="eraser");}
    prepareStage(stage){
      const difficulty=window.DrawHero.Levels.difficulties[this.game.difficulty]||window.DrawHero.Levels.difficulties.easy;
      const merged=Object.assign({},stage);
      merged.timeLimit=stage.practice?Number(stage.timeLimit):Number(stage.timeLimit)||difficulty.timeLimit;
      merged.enemySpeed=(Number(stage.enemySpeed)>0?Number(stage.enemySpeed):(stage.practice?0.85:1))*difficulty.speed;
      merged.recognitionThreshold=Number(stage.recognitionThreshold)||difficulty.threshold;
      merged.guideMode=stage.guideMode||difficulty.guideMode;
      merged.simultaneous=difficulty.simultaneous;
      return merged;
    }
    start(stage){
      this.stop();this.stage=this.prepareStage(stage);this.game.currentStage=stage;
      this.questions=(stage.questions||[]).map(window.DrawHero.Content.resolve).filter(Boolean);
      if(!this.questions.length)this.questions=[window.DrawHero.Content.byType("shape")[0]];
      this.questionCursor=0;this.slotIndex=0;this.enemies=[];this.mastery=this.game.characterMastery(this.game.characterId);this.hp=(window.DrawHero.Characters.get(this.game.characterId).hp||3)+(this.mastery.level>=3?1:0);
      this.score=0;this.combo=0;this.bestCombo=0;this.correct=0;this.wrong=0;this.accuracyTotal=0;this.skillGauge=0;this.completedQuestions=0;
      this.startTime=performance.now();this.slowUntil=0;this.freezeUntil=0;this.impactUntil=0;this.hintUsed=false;
      this.readingQuestionKey=null;this.readingGrace=0;this.readingBudget=0;this.recognizing=false;
      this.renderPlayer();this.updateHud();this.initBoard();this.spawnEnemies();this.setQuestion();
      this.running=true;this.paused=false;this.lastTime=performance.now();this.raf=requestAnimationFrame(this.boundLoop);
      window.DrawHero.Audio.play("click");
    }
    initBoard(){
      if(this.board)this.board.destroy();
      this.board=new window.DrawHero.DrawingBoard($("drawing-canvas"),{autoFit:true,onStart:()=>window.DrawHero.Audio.ensure()});
      this.board.setWidth($("stroke-width").value);this.selectTool("pen");
    }
    renderPlayer(){
      const character=window.DrawHero.Characters.get(this.game.characterId);
      $("player-unit").innerHTML=this.heroMarkup(character,false);
      const skill=window.DrawHero.Skills.get(character.skill);$("skill-name").textContent=skill.name;$("skill-icon").textContent=skill.icon;
    }
    heroMarkup(character,withName){return `<div class="model-sprite hero-combat-model pose-idle" style="--model-sheet:url('../${character.sprite3d}');--hero:${character.color}" role="img" aria-label="${character.name}"></div>${withName?`<b class="hero-nameplate">${character.name}</b>`:""}`;}
    playHeroAction(action,duration=700){
      const sprite=$("player-unit").querySelector(".hero-combat-model");if(!sprite)return;
      clearTimeout(this.heroActionTimer);sprite.classList.remove("pose-idle","pose-run","pose-attack","pose-skill");void sprite.offsetWidth;sprite.classList.add(`pose-${action}`);
      this.heroActionTimer=setTimeout(()=>{sprite.classList.remove("pose-run","pose-attack","pose-skill");sprite.classList.add("pose-idle");},duration);
    }
    spawnEnemies(){
      const layer=$("enemy-layer");layer.innerHTML="";this.enemies=[];
      const count=this.stage.boss?1:Math.min(this.stage.simultaneous||1,Math.max(1,this.questions.length));
      for(let i=0;i<count;i+=1)this.addEnemy(i);
    }
    addEnemy(index){
      const type=this.stage.enemyTypes[index%this.stage.enemyTypes.length]||"goblin";
      const data=window.DrawHero.Enemies.get(type);if(this.stage.boss){data.hp=Math.max(data.hp,this.questions.length);data.boss=true;}
      const element=document.createElement("div");element.className=`enemy-unit${data.boss?" boss":""}`;element.style.setProperty("--enemy",data.color);
      const question=this.questions[(this.questionCursor+index)%this.questions.length];
      element.innerHTML=`<div class="enemy-trait" title="${this.escape(data.trait.label)}"><i>${data.trait.icon}</i><span>${this.escape(data.trait.label)}</span></div><div class="target-bubble">${this.escape(question.display)}</div><div class="model-sprite enemy-3d-sprite pose-run" style="--model-sheet:url('../${data.sprite3d}')" role="img" aria-label="${data.name}"></div><div class="enemy-hp"><i></i></div>`;
      $("enemy-layer").appendChild(element);
      const enemy={data,element,hp:data.hp,maxHp:data.hp,shield:Number(data.shield)||0,distance:80+index*4,question};if(enemy.shield)element.classList.add("has-shield");this.enemies.push(enemy);this.positionEnemy(enemy);
    }
    escape(value){const node=document.createElement("span");node.textContent=String(value);return node.innerHTML;}
    activeEnemy(){return this.enemies[0]||null;}
    currentQuestion(){const enemy=this.activeEnemy();return enemy?enemy.question:this.questions[this.questionCursor%this.questions.length];}
    splitAnswer(answer){
      // One written cluster per slot: a vowel or tone mark stays on its consonant.
      const slots=[];for(const char of String(answer).normalize("NFC"))if(/\s/.test(char))continue;else if(slots.length&&/[\u0e31\u0e33-\u0e3a\u0e47-\u0e4e]/.test(char))slots[slots.length-1]+=char;else slots.push(char);
      return slots;
    }
    // Recognizer units differ from written clusters (แ = 2 stems, น้ำ = 2 parts).
    slotForUnit(answer,unit){const slots=this.splitAnswer(answer);let seen=0;for(let i=0;i<slots.length;i+=1){seen+=window.DrawHero.Handwriting.units(slots[i]).length;if(unit<seen)return {number:i+1,text:slots[i]};}return {number:unit+1,text:""};}
    // Shrink long questions to fit instead of breaking inside a Thai word.
    fitTarget(){
      const node=$("target-display"),style=getComputedStyle(node),max=parseFloat(style.getPropertyValue("--target-max"))||64,lines=parseFloat(style.getPropertyValue("--target-lines"))||2;
      node.style.whiteSpace=String(this.currentQuestion().type||"").startsWith("math_")?"nowrap":"";
      const fits=(from,to,rows)=>{for(let size=from;size>=to;size-=2){node.style.fontSize=`${size}px`;if(node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=size*1.2*rows+16)return true;}return false;};
      // Prefer one line; use more only when that would make the text too small.
      if(!(fits(max,lines>1?38:20,1)||fits(Math.min(max,48),20,lines)))fits(20,14,lines+2);
    }
    answerUnits(question){return question.wholeAnswer?[String(question.answer).trim()]:this.splitAnswer(question.answer);}
    currentCharacter(){const question=this.currentQuestion(),units=this.answerUnits(question);return units[Math.min(this.slotIndex,units.length-1)]||String(question.answer);}
    categoryFor(question){if(String(question.type||"").startsWith("math_"))return"math";if(String(question.type||"").includes("phrase"))return"phrase";if(String(question.type||"").includes("word")||question.type.endsWith("_basic"))return"word";if(question.type==="english_lower")return"english_letter";return question.type;}
    setQuestion(){
      const q=this.currentQuestion();if(!q)return;
      const readingKey=`${this.questionCursor}:${q.id||this.questions.indexOf(q)}`;
      if(this.readingQuestionKey!==readingKey){this.readingQuestionKey=readingKey;this.readingBudget=6;this.readingGrace=0;this.hintUsed=false;}
      this.slotIndex=0;this.questionTime=this.stage.practice?this.stage.timeLimit:Number(q.timeLimit)||this.stage.timeLimit;if(this.questionTime>0&&this.game.characterId==="es"&&!this.stage.practice)this.questionTime+=2;this.timeLeft=this.questionTime;
      const unlimitedHint=this.game.mode==="practice"||this.game.characterId==="mimi";
      if($("hint-count"))$("hint-count").textContent=unlimitedHint?"ไม่จำกัด":this.hintUsed?"ใช้แล้ว":"ใช้ได้ 1 ครั้ง";
      $("target-display").textContent=q.display;$("target-hint").textContent=q.hint||"วาดตามโจทย์";this.fitTarget();
      const category=this.categoryFor(q);document.querySelectorAll("#battle-category-tabs [data-category]").forEach(tab=>tab.classList.toggle("active",tab.dataset.category===category));
      this.renderSlots();this.applyGuide();this.updateEnemyBubbles();this.updateHud();
      const caseInsensitive=this.acceptsEnglishCase(q);
      if(q.language==="en")$("target-hint").textContent=caseInsensitive?"เขียนได้ทั้งพิมพ์ใหญ่และพิมพ์เล็ก แล้วร่ายเวทครั้งเดียว":q.type==="english_lower"?"ฝึกเขียนตัวพิมพ์เล็กตามโจทย์":"ฝึกเขียนตัวพิมพ์ใหญ่ตามโจทย์";
      window.DrawHero.Handwriting.prepare(this.currentCharacter(),q.language,{caseInsensitive}).then(()=>{if(this.board&&this.currentQuestion()===q){this.board.redraw();this.fitTarget();}});
      $("accuracy-fill").style.width="0%";$("accuracy-value").textContent="—";
      $("recognition-feedback").className="recognition-feedback";
      $("recognition-feedback").textContent="เขียนคำตอบให้ครบ แล้วกดร่ายเวท";
      this.readQuestion(false);
    }
    readQuestion(manual){
      if(this.paused||!this.currentQuestion())return;
      window.DrawHero.Audio.readQuestion(this.currentQuestion(),$("read-question"),manual?message=>this.message(message):null);
    }
    renderSlots(){
      const question=this.currentQuestion(),chars=this.splitAnswer(question.answer),container=$("character-slots");container.innerHTML="";
      if(String(question.type||"").startsWith("math_"))return;
      if(chars.length<=1)return;
      chars.forEach((char,index)=>{const span=document.createElement("span");span.textContent=char;span.className=question.wholeAnswer?"current all-at-once":index<this.slotIndex?"done":index===this.slotIndex?"current":"";container.appendChild(span);});
    }
    applyGuide(){
      const q=this.currentQuestion();
      const geometry=(q.recognitionMode||this.stage.contentType)==="geometry";
      // Words and sentences are traced too; arithmetic never reveals its answer.
      const traceable=!!this.stage.practice&&!q.type?.startsWith("math_");
      this.board.practiceFrame=traceable&&!geometry;
      // In stages the model fades out as difficulty rises (full, dotted, fade, none).
      const story=["story","custom"].includes(this.game.mode)&&!this.stage.practice&&!q.type?.startsWith("math_");
      const guideMode=story?window.DrawHero.Levels.difficulties[this.game.difficulty].guideMode:this.stage.guideMode;
      const guided=(traceable||story)&&guideMode!=="none"&&this.game.save.settings.showGuide!==false;
      this.board.ruled=!geometry;
      this.board.setGuide(guided?this.currentCharacter():"",guided?guideMode:"none");
    }
    updateEnemyBubbles(){this.enemies.forEach((enemy,index)=>{const q=index===0?this.currentQuestion():enemy.question;const bubble=enemy.element.querySelector(".target-bubble");if(bubble)bubble.textContent=q.display;});}
    acceptsEnglishCase(question){return question.language==="en"&&!["english_letter","english_lower"].includes(question.type);}
    grantReadingGrace(){
      if((this.readingGrace||0)>0||!(this.readingBudget>0))return false;
      const seconds=Math.min(3,this.readingBudget);this.readingBudget-=seconds;this.readingGrace=seconds;return true;
    }
    cast(){
      if(this.recognizing)return;
      if(!this.running||this.paused||!this.board||!this.board.hasDrawing()){this.message("วาดคำตอบก่อนนะ!","warn");return;}
      const question=this.currentQuestion(),target=this.currentCharacter();
      const mode=(question.recognitionMode||this.stage.contentType)==="geometry"?"geometry":"raster";
      const payload={mode,strokes:this.board.strokes,canvas:this.board.exportRecognitionCanvas(),target,options:{language:question.language,caseInsensitive:window.DrawHero.BattleEngine.prototype.acceptsEnglishCase(question)}};
      if(this.board.practiceFrame){
        const fit=this.board.practiceFit(),feedback=$("recognition-feedback");
        if(fit.inside<.94){feedback.textContent="เขียนให้อยู่ในกรอบจาง ๆ แล้วลองอีกครั้ง";feedback.className="recognition-feedback close";return;}
        // The frame guides placement; every answer still uses the same character
        // check, including legible handwriting that does not trace the font exactly.
      }
      let result;this.recognizing=true;
      try{result=mode==="raster"?window.DrawHero.Handwriting.recognize(payload):window.DrawHero.Recognizer.recognize(payload);}
      finally{this.recognizing=false;this.lastTime=performance.now();}
      const difficulty=window.DrawHero.Levels.difficulties[this.game.difficulty];
      let threshold=Number(question.threshold)||Number(this.stage.recognitionThreshold)||difficulty.threshold;
      if(this.game.difficulty==="easy")threshold=Math.min(threshold,48);
      $("accuracy-fill").style.width=`${result.status==="uncertain"||result.status==="empty"?0:result.score}%`;$("accuracy-value").textContent=result.status==="uncertain"||result.status==="empty"?"—":`${result.score}%`;
      if(mode==="raster"){
        const feedback=$("recognition-feedback");
        if(result.status==="empty"){feedback.textContent="ยังไม่มีเส้นคำตอบบนกระดาน";feedback.className="recognition-feedback retry";return;}
        if(result.status==="uncertain"){
          const reason=result.details.reason;
          const unclear=result.details.units?.findIndex(unit=>unit.score<65||unit.margin<-3||unit.ambiguousPair);
          const slot=unclear>=0?window.DrawHero.BattleEngine.prototype.slotForUnit.call(window.DrawHero.BattleEngine.prototype,target,unclear):null,targetLabel=slot&&slot.text&&!question.type?.startsWith("math_")?` (${slot.text})`:"";
          feedback.textContent=reason==="loading"?"กำลังเตรียมตัวอักษร…":unclear>=0?`ยังอ่านตัวที่ ${slot.number}${targetLabel} ไม่ชัด • แก้เฉพาะตัวนี้ได้ • ไม่นับผิด`:reason==="segmentation"?"ยังแยกตัวอักษรไม่ชัด • ตรวจช่องไฟ/ตัวที่ขาดหรือเกิน • ไม่นับผิด":"ลองปรับรูปทรงอีกนิด • ไม่นับผิด";
          if(window.DrawHero.BattleEngine.prototype.grantReadingGrace.call(this))this.message("พัก 3 วินาที แก้ลายมือได้เลย");
          feedback.className="recognition-feedback close";
          window.DrawHero.Audio.play("retry");return;
        }
        if(result.status==="incorrect"){
          const mismatch=result.details.units?.findIndex(unit=>unit.margin<=-12&&unit.bestScore>=87);
          const slot=mismatch>=0?window.DrawHero.BattleEngine.prototype.slotForUnit.call(window.DrawHero.BattleEngine.prototype,target,mismatch):null,targetLabel=slot&&slot.text&&!question.type?.startsWith("math_")?` (${slot.text})`:"";
          feedback.textContent=mismatch>=0?`ตรวจตัวที่ ${slot.number}${targetLabel} อีกครั้ง • แก้เฉพาะตัวนี้ได้`:"ตรวจพบตัวอักษรต่างจากโจทย์ ลองตรวจทีละตัวอีกครั้ง";feedback.className="recognition-feedback retry";
          this.wrongAnswer(result.score);return;
        }
        this.showRecognitionFeedback(result.score,65,true);this.correctAnswer(result.score);return;
      }
      this.showRecognitionFeedback(result.score,threshold,true);
      if(window.DRAW_HERO_DEBUG){$("debug-panel").hidden=false;$("debug-panel").textContent=`score ${result.score} / ${threshold} • ${question.id} • ${JSON.stringify(result.details)}`;}
      if(result.score>=threshold)this.correctAnswer(result.score);else this.wrongAnswer(result.score);
    }
    correctAnswer(accuracy){
      this.readingGrace=0;
      this.correct+=1;this.combo+=1;this.bestCombo=Math.max(this.bestCombo,this.combo);this.accuracyTotal+=accuracy;
      this.skillGauge=Math.min(100,this.skillGauge+(this.mastery.level>=2?26:22));this.board.clear();
      const units=this.answerUnits(this.currentQuestion());
      if(this.slotIndex<units.length-1){this.slotIndex+=1;this.timeLeft=Math.max(3,this.timeLeft);this.renderSlots();this.applyGuide();this.message(accuracy>82?"PERFECT!":"GOOD!");window.DrawHero.Audio.play("success");this.updateHud();return;}
      this.completedQuestions+=1;
      const maxHp=(window.DrawHero.Characters.get(this.game.characterId).hp||3)+(this.mastery.level>=3?1:0);
      if(this.game.characterId==="leen"&&this.combo>0&&this.combo%8===0&&this.hp<maxHp)this.hp+=1;
      this.game.recordAttempt(this.currentQuestion().type,true,accuracy);
      const diff=window.DrawHero.Levels.difficulties[this.game.difficulty];const fast=this.questionTime?this.timeLeft/this.questionTime:1;
      const comboBonus=1+Math.min(this.combo,10)*.1;const gained=Math.round((this.currentQuestion().reward||100)*(diff.scoreMultiplier||1)*comboBonus+fast*50+accuracy*.5);
      const critical=this.combo>0&&this.combo%5===0;this.score+=gained;this.attackEnemy(critical?2:1,gained,true,critical);this.message(critical?`CRITICAL COMBO x${this.combo}!`:(accuracy>82?"PERFECT!":"GOOD!"));
      window.DrawHero.Audio.play(critical?"critical":"spell");this.advanceAfterHit();
    }
    showRecognitionFeedback(score,threshold,confident=true){
      const node=$("recognition-feedback");if(!node)return;let state="retry",text="ปรับรูปทรงแล้วลองอีกครั้ง";
      if(score>=threshold&&confident){state="success";text=score>=85?"เส้นสวยและแม่นยำมาก":"ผ่านแล้ว — รูปทรงถูกต้อง";}
      else if(score>=threshold&&!confident){state="retry";text="รูปแบบยังไม่ตรงกับคำตอบ กรุณาเขียนใหม่ให้ครบ";}
      else if(score>=Math.max(20,threshold-15)){state="close";text=`ใกล้แล้ว อีก ${Math.max(1,threshold-score)}% • ลากเส้นให้ใกล้แบบมากขึ้น`;}
      node.className=`recognition-feedback ${state}`;node.textContent=text;
    }
    wrongAnswer(score){this.wrong+=1;this.combo=0;this.game.recordAttempt(this.currentQuestion().type,false,score);this.message(score>0?`ใกล้แล้ว! ${score}%`:"ยังไม่มีเส้นเวท");window.DrawHero.Audio.play("wrong");this.updateHud();}
    attackEnemy(damage,score,animate=true,critical=false){
      const enemy=this.activeEnemy();if(!enemy)return;if(animate)this.playHeroAction(critical?"skill":"attack",critical?900:720);this.impactUntil=performance.now()+(critical?150:75);
      if(enemy.shield>0){enemy.shield-=1;enemy.element.classList.remove("has-shield");enemy.element.classList.add("shield-break");this.message("เกราะแตก!");window.DrawHero.Audio.play("shield");damage=0;}
      enemy.hp=Math.max(0,enemy.hp-damage);enemy.element.querySelector(".enemy-hp i").style.width=`${enemy.hp/enemy.maxHp*100}%`;enemy.element.classList.remove("hit","critical-hit");void enemy.element.offsetWidth;enemy.element.classList.add(critical?"critical-hit":"hit");
      const projectile=document.createElement("i");projectile.className="projectile";projectile.style.setProperty("--target-x",`${Math.max(20,enemy.distance)}%`);$("projectile-layer").appendChild(projectile);setTimeout(()=>projectile.remove(),650);
      const floating=document.createElement("b");floating.className=`floating-damage${critical?" critical":""}`;floating.textContent=damage?`${critical?"CRITICAL ":""}-${damage}  +${score}`:`SHIELD BREAK  +${score}`;floating.style.left=`${enemy.distance}%`;floating.style.bottom="48%";$("projectile-layer").appendChild(floating);setTimeout(()=>floating.remove(),900);
      const field=$("battlefield");field.classList.remove("impact-shake");void field.offsetWidth;field.classList.add("impact-shake");
      if(enemy.hp<=0){enemy.element.classList.add("defeated");setTimeout(()=>{enemy.element.remove();},650);this.enemies.shift();}
    }
    later(fn,ms){const timer=setTimeout(()=>{this.pendingTimers.delete(timer);if(this.running)fn();},ms);this.pendingTimers.add(timer);return timer;}
    advanceAfterHit(){
      // Survival keeps going until the hearts run out.
      if(this.stage.endless&&this.stage.refill&&this.questionCursor+1>=this.questions.length)this.questions.push(...this.stage.refill().map(window.DrawHero.Content.resolve).filter(Boolean));
      const enemy=this.activeEnemy();
      if(!enemy){
        this.questionCursor+=1;
        if(this.questionCursor>=this.questions.length){this.later(()=>this.finish(true),650);return;}
        this.addEnemy(0);
      } else {
        this.questionCursor+=1;
        if(this.stage.boss)enemy.question=this.questions[this.questionCursor%this.questions.length];
        else if(!this.stage.boss)enemy.question=this.questions[this.questionCursor%this.questions.length];
      }
      if(this.questionCursor>=this.questions.length&&!this.stage.boss){this.later(()=>this.finish(true),650);return;}
      this.setQuestion();
    }
    showHint(){
      if(!this.running||this.paused)return;
      const unlimited=this.game.mode==="practice"||this.game.characterId==="mimi";
      if(this.hintUsed&&!unlimited){this.message("ข้อนี้ใช้คำใบ้แล้ว");return;}
      this.hintUsed=true;$("hint-count").textContent=unlimited?"ไม่จำกัด":"ใช้แล้ว";this.message(this.currentQuestion().hint||"อ่านโจทย์ แล้วเขียนคำตอบให้ครบ");
    }
    useSkill(){
      if(this.skillGauge<100){this.message(`พลังสกิล ${Math.round(this.skillGauge)}%`);return;}
      const skill=window.DrawHero.Skills.get(window.DrawHero.Characters.get(this.game.characterId).skill);this.skillGauge=0;this.playHeroAction("skill",1100);$("battlefield").classList.remove("skill-burst");void $("battlefield").offsetWidth;$("battlefield").classList.add("skill-burst");
      if(skill.type==="destroyAll"){
        this.enemies.slice().forEach(enemy=>{if(!enemy.data.boss){enemy.hp=0;enemy.element.classList.add("defeated");setTimeout(()=>enemy.element.remove(),600);}});
        this.enemies=this.enemies.filter(enemy=>enemy.data.boss);if(!this.enemies.length)this.advanceAfterHit();
      } else if(skill.type==="damage"){
        const target=this.activeEnemy();this.attackEnemy(skill.value||3,0,false);if(target&&target.hp<=0)this.advanceAfterHit();
      } else if(skill.type==="slow")this.slowUntil=performance.now()+(skill.duration||5000);
      else if(skill.type==="freeze")this.freezeUntil=performance.now()+(skill.duration||5000);
      this.message(skill.name);window.DrawHero.Audio.play("spell");this.updateHud();
    }
    loop(now){
      if(!this.running)return;const delta=Math.min(.05,(now-this.lastTime)/1000||0);this.lastTime=now;
      if(!this.paused){
        const readingProtected=this.recognizing||(this.readingGrace||0)>0;
        this.readingGrace=Math.max(0,(this.readingGrace||0)-delta);
        const frozen=now<this.freezeUntil||now<this.impactUntil||readingProtected;
        const slow=now<this.slowUntil ? .45 : 1;
        if(!frozen){
          if(this.questionTime>0)this.timeLeft=Math.max(0,this.timeLeft-delta);
          this.enemies.slice().forEach(enemy=>{let phase=1;if(enemy.data.boss&&enemy.hp<enemy.maxHp*.5)phase=1.35;enemy.distance-=delta*3*this.stage.enemySpeed*Math.max(.8,enemy.data.speed||1)*slow*phase;this.positionEnemy(enemy);if(enemy.distance<=8)this.enemyReached(enemy);});
        }
        if(!readingProtected&&this.questionTime>0&&this.timeLeft<=0){this.wrong+=1;this.combo=0;this.timeLeft=this.questionTime;this.message("หมดเวลา — รีบวาดใหม่!");window.DrawHero.Audio.play("wrong");}
        this.updateTimer();
      }
      this.raf=requestAnimationFrame(this.boundLoop);
    }
    positionEnemy(enemy){const field=$("battlefield").clientWidth||1000,half=enemy.element.offsetWidth/2,edge=Math.max(8,(half+12)/field*100);enemy.element.style.left=`${Math.max(edge,Math.min(100-edge,enemy.distance))}%`;enemy.element.classList.toggle("is-warning",enemy.distance<=27&&enemy.distance>8);}
    enemyReached(enemy){
      if(enemy.attacking)return;enemy.attacking=true;const index=this.enemies.indexOf(enemy);if(index>=0)this.enemies.splice(index,1);
      const sprite=enemy.element.querySelector(".enemy-3d-sprite");if(sprite){sprite.classList.remove("pose-run");sprite.classList.add("pose-attack");}enemy.element.classList.add("enemy-strike");
      const timer=setTimeout(()=>{this.pendingTimers.delete(timer);enemy.element.remove();if(!this.running)return;$("player-unit").classList.remove("player-hit");void $("player-unit").offsetWidth;$("player-unit").classList.add("player-hit");
        if(this.game.mode==="practice"||(this.stage&&this.stage.practice)){
          this.message("ฝึกเขียนต่อได้เลย");
          if(!this.enemies.length&&this.questionCursor<this.questions.length)this.addEnemy(0);
          this.timeLeft=this.questionTime;this.updateEnemyBubbles();this.updateHud();return;
        }
        this.combo=0;this.wrong+=1;this.hp=Math.max(0,this.hp-1);this.message("เสียหัวใจ 1 ดวง");
        if(this.hp<=0){this.finish(false);return;}
        if(this.questionCursor<this.questions.length)this.addEnemy(0);this.setQuestion();this.updateHud();
      },420);this.pendingTimers.add(timer);
    }
    updateTimer(){const pct=this.questionTime?Math.max(0,this.timeLeft/this.questionTime):1;$("battle-timer").textContent=this.questionTime?Math.ceil(this.timeLeft):"∞";$("timer-ring").style.strokeDashoffset=String(113*(1-pct));}
    updateHud(){
      $("battle-world").textContent=this.game.mode.toUpperCase();$("battle-stage-name").textContent=this.stage.name;
      $("battle-hearts").textContent=this.game.mode==="practice"?"∞":Array.from({length:Math.max(0,this.hp)},()=>"♥").join(" ");
      $("battle-score").textContent=this.score.toLocaleString();$("battle-combo").textContent=`x${this.combo}`;
      $("battle-wave").textContent=`${Math.min(this.completedQuestions+1,this.questions.length)}/${this.stage.endless?"∞":this.questions.length}`;
      $("skill-fill").style.width=`${this.skillGauge}%`;this.updateTimer();
    }
    message(text){const box=$("battle-message");box.textContent=text;box.classList.remove("pop");void box.offsetWidth;box.classList.add("pop");}
    pause(){if(!this.running)return;window.DrawHero.Audio.stopSpeech();this.paused=true;if($("pause-stage"))$("pause-stage").textContent=this.stage?`${this.stage.world||0}-${this.stage.level||1}`:"—";if($("pause-score"))$("pause-score").textContent=this.score.toLocaleString();if($("pause-hearts"))$("pause-hearts").textContent=this.game.mode==="practice"?"∞":Array.from({length:Math.max(0,this.hp)},()=>"♥").join(" ");const audio=this.game.save.settings;if($("pause-music"))$("pause-music").textContent=audio.music?"เปิด":"ปิด";if($("pause-sound"))$("pause-sound").textContent=audio.sound?"เปิด":"ปิด";$("pause-modal").hidden=false;}
    resume(){if(!this.running)return;$("pause-modal").hidden=true;this.paused=false;this.lastTime=performance.now();}
    finish(victory){
      if(!this.running)return;if(this.stage.endless&&this.correct>=21)victory=true;window.DrawHero.Audio.stopSpeech();this.running=false;cancelAnimationFrame(this.raf);$("pause-modal").hidden=true;
      const elapsed=Math.max(1,Math.round((performance.now()-this.startTime)/1000));const accuracy=this.correct?Math.round(this.accuracyTotal/this.correct):0;
      const ratio=this.correct/Math.max(1,this.correct+this.wrong);const stars=ratio>=.9?3:ratio>=.65?2:1;
      const xp=this.stage.rewardXP!==undefined?Number(this.stage.rewardXP):50,coins=this.stage.rewardCoins!==undefined?Number(this.stage.rewardCoins):20;
      const result={victory,stageId:this.stage.id,stageName:this.stage.name,score:this.score,accuracy,correct:this.correct,wrong:this.wrong,bestCombo:this.bestCombo,time:elapsed,stars:victory?stars:0,xp:victory?xp:0,coins:victory?coins:0};
      if(victory)window.DrawHero.Audio.play("victory");if(this.onFinish)this.onFinish(result);
    }
    stop(){window.DrawHero.Audio.stopSpeech();this.running=false;this.paused=false;cancelAnimationFrame(this.raf);clearTimeout(this.heroActionTimer);this.pendingTimers.forEach(timer=>clearTimeout(timer));this.pendingTimers.clear();this.enemies=[];if($("enemy-layer"))$("enemy-layer").innerHTML="";if($("projectile-layer"))$("projectile-layer").innerHTML="";if($("pause-modal"))$("pause-modal").hidden=true;if($("tutorial-modal"))$("tutorial-modal").hidden=true;if($("battlefield"))$("battlefield").classList.remove("skill-burst");if(this.board){this.board.destroy();this.board=null;}}
  }
  window.DrawHero.BattleEngine=BattleEngine;
})();
