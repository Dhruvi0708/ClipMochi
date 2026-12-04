const colors = [
  ['#fff6cc','#eab65f','#a57135'],
  ['#fef5ff','#cfaff5','#8558c4'],
  ['#ecfff4','#91d9bb','#468d75'],
  ['#fff2f6','#eeacc8','#b45b8a']
];

const positions = [
  [.05,.31],[.46,.12],[.93,.25],[.94,.73],[.49,.81],[.11,.87],[.71,.17],
  [.19,.22],[.52,.53],[.79,.71],[.07,.62],[.31,.63],[.62,.34],[.86,.48],
  [.24,.79],[.68,.91],[.38,.38],[.96,.91]
];
const mobileStarCount = 11;

function makeStarSprite(star) {
  const [shine,edge,outline] = star.colors;
  const size = star.size;
  const sprite = document.createElement('canvas');
  const half = Math.ceil(size+14);
  sprite.width = sprite.height = half*2;
  const context = sprite.getContext('2d');
  context.translate(half,half);
  context.shadowColor = edge;
  context.shadowBlur = 12;
  const gradient = context.createLinearGradient(-size,-size,size,size);
  gradient.addColorStop(0,'#fff');
  gradient.addColorStop(.36,shine);
  gradient.addColorStop(1,edge);
  context.beginPath();
  context.moveTo(0,-size);
  context.quadraticCurveTo(size*.22,-size*.23,size*.93,-size*.13);
  context.quadraticCurveTo(size*1.04,0,size*.73,size*.09);
  context.quadraticCurveTo(size*.25,size*.25,size*.11,size*.92);
  context.quadraticCurveTo(0,size*1.07,-size*.11,size*.92);
  context.quadraticCurveTo(-size*.25,size*.25,-size*.73,size*.09);
  context.quadraticCurveTo(-size*1.04,0,-size*.93,-size*.13);
  context.quadraticCurveTo(-size*.22,-size*.23,0,-size);
  context.fillStyle = gradient;
  context.fill();
  context.shadowBlur = 0;
  context.strokeStyle = outline;
  context.globalAlpha *= .64;
  context.lineWidth = 1.1;
  context.stroke();
  return sprite;
}

export function mountRunawayStars(hero) {
  const canvas = document.createElement('canvas');
  canvas.className = 'runaway-stars';
  canvas.setAttribute('aria-hidden','true');
  document.body.append(canvas);
  const context = canvas.getContext('2d');
  const stars = positions.map(([x,y],index) => ({
    startX:x,startY:y,x:0,y:0,vx:index%2 ? 23 : -17,vy:6-index*2,
    angle:index*.59,spin:index%2 ? .24 : -.35,size:(index < 7 ? 9 : 6)+(index%4)*2.5,colors:colors[index%colors.length]
  }));
  for (const star of stars) star.sprite = makeStarSprite(star);
  const pointer = {x:0,y:0,active:false};
  const sparks = [];
  let moving = false;
  let visible = false;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let frame;
  let previous = 0;

  function resize() {
    const oldWidth = width;
    const oldHeight = height;
    width = document.documentElement.clientWidth;
    height = innerHeight;
    pixelRatio = Math.min(devicePixelRatio || 1,1.2);
    canvas.width = Math.round(width*pixelRatio);
    canvas.height = Math.round(height*pixelRatio);
    context.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    for (const star of stars) {
      star.x = oldWidth ? star.x*width/oldWidth : star.startX*width;
      star.y = oldHeight ? star.y*height/oldHeight : star.startY*height;
    }
    invalidate();
  }

  function invalidate() {
    if (frame === undefined && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function draw(timestamp) {
    frame = undefined;
    if (moving && previous && timestamp-previous < 31) {
      invalidate();
      return;
    }
    const elapsed = Math.min(.055,(timestamp-(previous || timestamp))/1000);
    previous = timestamp;
    const floor = Math.min(height,hero.getBoundingClientRect().bottom + 42);
    context.clearRect(0,0,width,height);
    if (!visible || floor < 40) return;
    const top = Math.min(78,height*.15);
    context.save();
    context.beginPath();
    context.rect(0,top,width,Math.max(0,floor-top));
    context.clip();

    for (const [index,star] of stars.entries()) {
      if (width < 550 && index >= mobileStarCount) break;
      if (moving) {
        const dx = star.x-pointer.x;
        const dy = star.y-pointer.y;
        const distance = Math.hypot(dx,dy);
        const radius = width < 550 ? 94 : 146;
        const fleeing = pointer.active && distance < radius;
        if (fleeing) {
          const force = 720*(1-distance/radius);
          star.vx += (distance > 1 ? dx/distance : 1)*force*elapsed;
          star.vy += (distance > 1 ? dy/distance : -.5)*force*elapsed;
          if (distance < radius*.57 && Math.random() < elapsed*18) {
            sparks.push({x:star.x,y:star.y,vx:-star.vx*.16,vy:-star.vy*.16,life:.48,color:star.colors[1]});
          }
        } else {
          const blend = 1-Math.exp(-elapsed*.85);
          const driftX = Math.cos(timestamp/2400+index*1.7)*19 + (index%2 ? 13 : -11);
          const driftY = Math.sin(timestamp/2100+index*.9)*15;
          star.vx += (driftX-star.vx)*blend;
          star.vy += (driftY-star.vy)*blend;
        }
        const speed = Math.hypot(star.vx,star.vy);
        if (speed > 245) {
          star.vx *= 245/speed;
          star.vy *= 245/speed;
        }
        star.x += star.vx*elapsed;
        star.y += star.vy*elapsed;
        star.angle += (star.spin + (fleeing ? star.vx*.014 : 0))*elapsed;
        const margin = star.size+5;
        if (star.x < margin || star.x > width-margin) {
          star.x = Math.max(margin,Math.min(width-margin,star.x));
          star.vx *= -.78;
        }
        if (star.y < top+margin || star.y > floor-margin) {
          star.y = Math.max(top+margin,Math.min(floor-margin,star.y));
          star.vy *= -.78;
        }
      }
      context.globalAlpha = .76 + .22*Math.sin(timestamp/820+index*1.3)**2;
      const mid = star.sprite.width/2;
      context.setTransform(pixelRatio,0,0,pixelRatio,star.x*pixelRatio,star.y*pixelRatio);
      context.rotate(star.angle);
      context.drawImage(star.sprite,-mid,-mid);
    }

    context.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    for (let index=sparks.length-1; index>=0; index--) {
      const spark = sparks[index];
      if (moving) {
        spark.life -= elapsed;
        spark.x += spark.vx*elapsed;
        spark.y += spark.vy*elapsed;
      }
      if (spark.life <= 0) {
        sparks.splice(index,1);
        continue;
      }
      context.globalAlpha = spark.life/.48;
      context.fillStyle = spark.color;
      context.beginPath();
      context.arc(spark.x,spark.y,1.2+spark.life*3,0,Math.PI*2);
      context.fill();
    }
    context.restore();
    if (moving) invalidate();
  }

  addEventListener('pointermove',event => {
    if (!event.isPrimary || event.pointerType === 'touch') return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.active = true;
  },{passive:true});
  document.documentElement.addEventListener('pointerleave',() => { pointer.active = false; });
  addEventListener('blur',() => { pointer.active = false; });
  addEventListener('resize',resize);
  addEventListener('scroll',invalidate,{passive:true});
  document.addEventListener('visibilitychange',invalidate);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    canvas.hidden = !visible;
    if (visible) invalidate();
  });
  observer.observe(hero);
  resize();

  return {setMotion(enabled) {
    moving = enabled;
    previous = 0;
    invalidate();
  }};
}
