(function(){
  "use strict";
  const proto=window.DrawHero.DrawingBoard.prototype,original=proto.drawGuide;
  const FONT='"TH Sarabun PSK","DH Thai Looped",sans-serif',BASELINE=.68;
  // Place the model text on the writing line. Sizes come from the font's own
  // metrics, so single letters keep one consistent height across ก–ฮ.
  proto.guideLayout=function(w,h){
    const ctx=document.createElement("canvas").getContext("2d"),text=this.guide||"ก";ctx.font=`100px ${FONT}`;
    const m=ctx.measureText(text),tall=ctx.measureText("ฟ"),low=ctx.measureText("ญ");
    const up=Math.max(m.actualBoundingBoxAscent,tall.actualBoundingBoxAscent),down=Math.max(m.actualBoundingBoxDescent,low.actualBoundingBoxDescent);
    const size=Math.min(h*.54/up,h*.2/down,w*.78/Math.max(1,m.width))*100;
    const body=size*ctx.measureText("ก").actualBoundingBoxAscent/100;
    // Long phrases are small, so sit them nearer the middle of a tall board.
    const baseline=Math.min(h*BASELINE,h*.54+body*.5);
    return {text,size,baseline,head:baseline-body};
  };
  proto.drawGuide=function(){
    if(!this.practiceFrame&&!this.ruled){original.call(this);return;}
    const ctx=this.ctx,w=this.canvas.width,h=this.canvas.height,unit=Math.max(1,h/420),visible=this.guide&&this.guideMode!=="none"&&this.guideOpacity>0;
    ctx.save();ctx.strokeStyle="#876d4670";ctx.lineWidth=2*unit;ctx.setLineDash([8*unit,9*unit]);if(this.practiceFrame)ctx.strokeRect(w*.08,h*.1,w*.84,h*.8);
    const lines=[h*BASELINE];if(visible){const layout=this.guideLayout(w,h);lines[0]=layout.baseline;if(layout.baseline-layout.head>h*.12)lines.push(layout.head);}
    lines.forEach(y=>{ctx.beginPath();ctx.moveTo(w*.08,y);ctx.lineTo(w*.92,y);ctx.stroke();});ctx.restore();
    if(!visible)return;
    const guide=this.practiceTemplate(this.guideMode==="dotted");ctx.save();ctx.globalAlpha=(this.guideMode==="dotted"?.5:.3)*this.guideOpacity;ctx.drawImage(guide,0,0,w,h);ctx.restore();
  };
  proto.practiceTemplate=function(dotted=false){
    const c=document.createElement("canvas"),rect=this.canvas.getBoundingClientRect(),scale=Math.min(2,window.devicePixelRatio||1);
    c.width=Math.max(100,Math.round((rect.width||720)*scale));c.height=Math.max(100,Math.round((rect.height||420)*scale));
    const ctx=c.getContext("2d"),layout=proto.guideLayout.call(this,c.width,c.height);
    ctx.font=`${layout.size}px ${FONT}`;ctx.textAlign="center";ctx.textBaseline="alphabetic";ctx.fillStyle="#000";
    if(dotted){ctx.strokeStyle="#000";ctx.lineWidth=1.5*scale;ctx.setLineDash([3*scale,4*scale]);ctx.strokeText(layout.text,c.width/2,layout.baseline);}else ctx.fillText(layout.text,c.width/2,layout.baseline);
    return c;
  };
  proto.practiceFit=function(){
    const ink=this.exportRecognitionCanvas(),template=this.practiceTemplate(),w=180,h=Math.max(80,Math.round(w*ink.height/ink.width));
    function mask(source){const c=document.createElement("canvas");c.width=w;c.height=h;const ctx=c.getContext("2d");ctx.drawImage(source,0,0,w,h);return ctx.getImageData(0,0,w,h).data;}
    const a=mask(ink),b=mask(template);let total=0,inside=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(a[(y*w+x)*4+3]>50){total++;if(x>=w*.06&&x<=w*.94&&y>=h*.08&&y<=h*.92)inside++;}
    if(!total)return {inside:0,coverage:0,precision:0};
    function coverage(from,to){let count=0,hit=0;const radius=Math.max(3,Math.round(Math.min(w,h)*.035));for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(from[(y*w+x)*4+3]>50){count++;let near=false;for(let dy=-radius;dy<=radius&&!near;dy++)for(let dx=-radius;dx<=radius;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&xx<w&&yy>=0&&yy<h&&to[(yy*w+xx)*4+3]>50){near=true;break;}}if(near)hit++;}return hit/Math.max(1,count);}
    return {inside:inside/total,coverage:coverage(b,a),precision:coverage(a,b)};
  };
})();
