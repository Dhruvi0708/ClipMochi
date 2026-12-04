import * as THREE from './vendor/three.module.min.js';

const sphere = new THREE.SphereGeometry(1, 20, 14);
const cube = new THREE.BoxGeometry(1, 1, 1);
const ring = new THREE.TorusGeometry(1, .19, 14, 40);
const cylinder = new THREE.CylinderGeometry(1, 1, 1, 32);
const materials = new Map();
const plum = '#3c254d';
const cream = '#fff1de';

function smileGeometry(teeth = false) {
  const smile = new THREE.Shape();
  smile.moveTo(-.145,.04);
  smile.quadraticCurveTo(0,-.023,.145,.04);
  if (teeth) {
    smile.quadraticCurveTo(.125,-.018,.088,-.039);
    smile.quadraticCurveTo(0,-.072,-.088,-.039);
    smile.quadraticCurveTo(-.125,-.018,-.145,.04);
  } else {
    smile.bezierCurveTo(.15,-.12,.082,-.164,0,-.164);
    smile.bezierCurveTo(-.082,-.164,-.15,-.12,-.145,.04);
  }
  return new THREE.ShapeGeometry(smile,18);
}

const smile = smileGeometry();
const teeth = smileGeometry(true);
const heartOutline = new THREE.Shape();
heartOutline.moveTo(0,-.84);
heartOutline.bezierCurveTo(-.38,-.46,-.91,-.08,-.91,.36);
heartOutline.bezierCurveTo(-.91,.91,-.26,1.04,0,.6);
heartOutline.bezierCurveTo(.26,1.04,.91,.91,.91,.36);
heartOutline.bezierCurveTo(.91,-.08,.38,-.46,0,-.84);
const heartGeometry = new THREE.ExtrudeGeometry(heartOutline,{
  depth:.2,bevelEnabled:true,bevelSize:.11,bevelThickness:.11,bevelSegments:3,curveSegments:12
});
const hitMaterial = new THREE.MeshBasicMaterial({visible:false});

function piece(parent, geometry, color, position, size) {
  if (!materials.has(color)) {
    materials.set(color, new THREE.MeshStandardMaterial({color, roughness:.75}));
  }
  const object = new THREE.Mesh(geometry, materials.get(color));
  object.position.set(...position);
  object.scale.set(...size);
  parent.add(object);
  return object;
}

function mochi(kind) {
  const palette = {
    milo: ['#b69ae4','#9271ce','#7754ac'],
    yellow: ['#f6d583','#e4a966','#926999'],
    mint: ['#a1d9c5','#76bfae','#7664aa']
  };
  const [skin, shade, accessory] = palette[kind];
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(sphere,new THREE.MeshBasicMaterial({
    color:'#6e4a94', transparent:true, opacity:.14, depthWrite:false
  }));
  shadow.position.y = -.03;
  shadow.scale.set(.77,.036,.53);
  root.add(shadow);
  const puppet = new THREE.Group();
  root.add(puppet);
  const body = new THREE.Group();
  puppet.add(body);
  piece(body,sphere,skin,[0,.97,0],[.9,.87,.71]);
  const feet = [];
  const arms = [];
  const eyes = [];
  for (const side of [-1,1]) {
    feet.push(piece(puppet,sphere,shade,[side*.36,.16,.26],[.28,.18,.37]));
    const arm = new THREE.Group();
    arm.position.set(side*.73,.82,.16);
    body.add(arm);
    piece(arm,sphere,skin,[side*.12,0,.08],[.28,.16,.19]);
    arms.push(arm);
    const eye = new THREE.Group();
    eye.position.set(side*.242,1.063,.674);
    body.add(eye);
    piece(eye,sphere,plum,[0,0,0],[.082,.109,.038]);
    piece(eye,sphere,'#fffaff',[-.026,.036,.034],[.029,.032,.014]);
    piece(eye,sphere,'#dfcaff',[.026,-.04,.035],[.013,.014,.009]);
    eyes.push(eye);
    piece(body,sphere,'#f5a6ab',[side*.405,.889,.615],[.116,.058,.027]);
    for (const index of [0,1,2]) {
      piece(body,sphere,'#f6c3cc',[side*(.371+index*.026),.896+(index%2)*.023,.643-index*.014],[.01,.01,.008]);
    }
  }
  const mouth = new THREE.Group();
  mouth.position.set(0,.931,.716);
  body.add(mouth);
  piece(mouth,smile,plum,[0,0,0],[1,1,1]);
  piece(mouth,teeth,'#fff4e8',[0,0,.005],[.84,.78,1]);
  piece(mouth,sphere,'#e982a1',[.025,-.12,.006],[.068,.028,.006]);
  if (kind === 'milo') {
    const beret = new THREE.Group();
    beret.position.set(-.08,1.69,.01);
    beret.rotation.z = .24;
    body.add(beret);
    piece(beret,sphere,accessory,[0,.04,0],[.76,.22,.61]);
    piece(beret,sphere,'#8864bf',[-.07,.19,0],[.64,.17,.53]);
    piece(beret,sphere,accessory,[-.12,.345,-.08],[.06,.11,.055]);
    piece(beret,sphere,'#f6c374',[.43,.114,.462],[.098,.087,.048]);
    piece(beret,sphere,'#fff0b4',[.446,.126,.502],[.045,.044,.012]);
    const camera = new THREE.Group();
    camera.position.set(.33,.49,.65);
    camera.rotation.z = -.13;
    body.add(camera);
    piece(camera,cube,plum,[0,0,0],[.56,.35,.28]);
    piece(camera,sphere,'#936cb7',[.04,.015,.161],[.179,.172,.098]);
    piece(camera,sphere,'#35244e',[.04,.015,.232],[.124,.122,.051]);
    piece(camera,sphere,'#b9a6e4',[.011,.05,.278],[.046,.039,.015]);
    piece(camera,cube,'#a587cb',[-.14,.211,0],[.14,.1,.18]);
  } else if (kind === 'mint') {
    const band = piece(body,ring,accessory,[0,1.28,-.045],[.71,.64,.46]);
    band.geometry = new THREE.TorusGeometry(1,.13,12,32,Math.PI);
    for (const side of [-1,1]) {
      piece(body,sphere,accessory,[side*.78,1.23,.08],[.19,.27,.25]);
      piece(body,sphere,'#bfabe6',[side*.87,1.23,.13],[.12,.21,.19]);
    }
    const mic = piece(body,sphere,accessory,[-.49,.87,.58],[.28,.045,.046]);
    mic.rotation.z = -.34;
  } else {
    const board = new THREE.Group();
    board.position.set(.19,.53,.65);
    board.rotation.z = .12;
    body.add(board);
    piece(board,cube,plum,[0,0,0],[.52,.31,.09]);
    piece(board,cube,cream,[0,-.03,.049],[.31,.025,.01]);
    const clapper = new THREE.Group();
    clapper.position.set(-.25,.17,0);
    clapper.rotation.z = .24;
    board.add(clapper);
    piece(clapper,cube,plum,[.26,.031,0],[.55,.085,.1]);
    for (const stripe of [.09,.24,.39]) {
      piece(clapper,cube,cream,[stripe,.031,.054],[.069,.084,.008]).rotation.z = -.3;
    }
  }
  const hit = new THREE.Mesh(sphere,hitMaterial);
  hit.position.set(0,1.06,0);
  hit.scale.set(.99,1.1,.77);
  root.add(hit);
  const effects = new THREE.Group();
  effects.visible = false;
  root.add(effects);
  const heart = piece(effects,heartGeometry,'#ee8bb7',[0,0,0],[.15,.15,.15]);
  const sparkles = [-1,1].map(side => {
    const flare = new THREE.Group();
    effects.add(flare);
    const tint = side < 0 ? '#ffd993' : '#e8ccfa';
    piece(flare,sphere,tint,[0,0,0],[.035,.13,.03]);
    piece(flare,sphere,tint,[0,0,0],[.107,.034,.03]);
    return flare;
  });
  return {root,puppet,shadow,body,feet,arms,eyes,mouth,hit,effects,heart,sparkles,energy:0,beat:0};
}

function pose(actor, time, phase, scroll, cheering, dt, look) {
  const {puppet,shadow,body,feet,arms,eyes,mouth,effects,heart,sparkles} = actor;
  actor.energy = THREE.MathUtils.damp(actor.energy,cheering ? 1 : 0,cheering ? 12 : 7,dt);
  const energy = actor.energy;
  actor.beat += dt * (energy > .015 ? 8.4 : 0);
  if (energy < .015) actor.beat = 0;
  const beat = actor.beat + phase;
  const sway = Math.sin(beat);
  const hop = Math.max(0,Math.sin(beat*1.72));
  const stride = time * 2.5 + phase;
  const step = Math.sin(stride);
  const blink = Math.cos(time * 1.27 + phase) > .996;
  const skip = Math.pow(Math.max(0,Math.sin(stride*.5)),8);
  puppet.position.y = .115*Math.abs(step) + .17*skip + hop*.34*energy;
  puppet.rotation.y = .22*Math.sin(time*.92+phase) + scroll*.22 + energy*(look.x*.32 + sway*.3);
  puppet.rotation.x = energy*(-.09 - look.y*.14 + hop*.11);
  puppet.rotation.z = .05*Math.sin(stride) + energy*sway*.19;
  puppet.scale.setScalar(1+energy*.08);
  mouth.scale.set(1+energy*.36,1+energy*.17,1);
  body.scale.y = 1 + .024 * Math.sin(stride * 2);
  shadow.scale.x = .77 - puppet.position.y * .7;
  feet.forEach((foot,index) => { foot.position.z = .26 + step * (index ? .17 : -.17); });
  arms.forEach((arm,index) => { arm.rotation.z = (index ? 1 : -1) * (.22 + .29*Math.sin(stride + index) + (index ? .8 : .35)*skip); });
  eyes.forEach(eye => { eye.scale.y = blink ? .095 : 1-energy*(.19+.16*hop); });
  arms[0].rotation.z -= energy*(.68+.48*sway);
  arms[1].rotation.z += energy*(.68-.48*sway);
  effects.visible = energy > .025;
  const effectScale = Math.min(1,energy*1.45);
  heart.scale.setScalar(.15*effectScale);
  heart.position.set(.79+.15*sway,1.82+.27*hop,.42);
  heart.rotation.y = beat*.8;
  sparkles.forEach((flare,index) => {
    const side = index ? 1 : -1;
    flare.position.set(side*(.95+.13*hop),1.31+.52*index+.13*sway,.34);
    flare.scale.setScalar((.76+.26*hop)*effectScale);
    flare.rotation.z = beat*side*.54;
  });
}

function makeStage(canvas) {
  const kind = canvas.dataset.crew;
  const stage = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-3,3,2,-2,.1,30);
  const hero = kind === 'hero';
  const center = hero ? 1.15 : .96;
  camera.position.set(0,center+1.33,9);
  camera.lookAt(0,center,0);
  const key = new THREE.DirectionalLight('#fff2dd',3.3);
  key.position.set(-3,6,5);
  const rim = new THREE.DirectionalLight('#ead4ff',2.1);
  rim.position.set(3,3,-4);
  stage.add(new THREE.HemisphereLight('#fffbfb','#c1a9d6',2.05),key,rim);
  const actors = (hero ? ['milo','yellow','mint'] : [kind]).map(mochi);
  actors.forEach(actor => stage.add(actor.root));
  const decorations = [];
  if (hero) {
    const [, yellow, mint] = actors;
    yellow.root.scale.setScalar(.68);
    yellow.root.position.set(-1.52,-.07,.16);
    mint.root.scale.setScalar(.72);
    mint.root.position.set(1.5,0,-.17);
    const sparkles = [[-2,1.81,-.31],[1.91,1.92,-.2],[1.09,2.29,-.4],[-.95,2.38,-.38]];
    for (const [index, position] of sparkles.entries()) {
      const star = new THREE.Group();
      star.position.set(...position);
      star.rotation.z = index * .35;
      decorations.push({star,height:position[1]});
      stage.add(star);
      piece(star,sphere,index%2 ? '#e3b1d4' : '#ffd999',[0,0,0],[.038,.151,.033]);
      piece(star,sphere,index%2 ? '#e3b1d4' : '#ffd999',[0,0,0],[.126,.036,.032]);
    }
  }
  return {canvas,stage,camera,actors,targets:actors.map(actor => actor.hit),hero,decorations,visible:false,renderer:null,unavailable:false};
}

export function mountCrew(canvases) {
  const stages = [...canvases].map(makeStage);
  const views = new Map(stages.map(view => [view.canvas,view]));
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) views.get(entry.target).visible = entry.isIntersecting;
    invalidate();
  });
  for (const {canvas} of stages) visibility.observe(canvas);

  function prepareRenderer(view) {
    const {canvas} = view;
    try {
      const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
      renderer.setClearColor(0,0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;
      view.renderer = renderer;
      canvas.addEventListener('webglcontextlost',() => {
        view.unavailable = true;
        canvas.classList.remove('ready');
      });
      canvas.addEventListener('webglcontextrestored',() => {
        view.unavailable = false;
        invalidate();
      });
    } catch {
      view.unavailable = true;
    }
  }
  let moving = false;
  let frame;
  let last = 0;
  let time = .55;
  let pointer;
  let lastHit;
  let lastHitAt = -Infinity;
  const ray = new THREE.Raycaster();
  const cursor = new THREE.Vector2();

  function locateMascot({canvas,stage,camera,actors,targets},box,timestamp) {
    if (!moving || !pointer || timestamp > pointer.until) return undefined;
    const {x,y} = pointer;
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return undefined;
    if (document.elementFromPoint(x,y)?.closest('a,button,input,textarea,select,[contenteditable]')) return undefined;
    cursor.set((x-box.left)/box.width*2-1,1-(y-box.top)/box.height*2);
    stage.updateMatrixWorld(true);
    ray.setFromCamera(cursor,camera);
    const hit = ray.intersectObjects(targets,false)[0];
    if (hit) {
      lastHit = actors.find(actor => actor.hit === hit.object);
      lastHitAt = timestamp;
    }
    if (actors.includes(lastHit) && timestamp-lastHitAt < 145) return lastHit;
    return undefined;
  }

  function draw(timestamp) {
    frame = undefined;
    if (moving) invalidate();
    if (moving && timestamp - last < 30) return;
    const dt = moving ? Math.min(.05,(timestamp-last)/1000) : .05;
    last = timestamp;
    if (moving) time = timestamp / 1000;
    for (const view of stages) {
      if (!view.visible || view.unavailable) continue;
      const {canvas,stage,camera,actors,hero,decorations} = view;
      const box = canvas.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight || !box.width || !box.height) continue;
      if (!view.renderer) prepareRenderer(view);
      const {renderer} = view;
      if (!renderer) continue;
      const scale = Math.min(devicePixelRatio || 1,1.25,720/box.width,600/box.height);
      const width = Math.round(box.width*scale);
      const height = Math.round(box.height*scale);
      if (width !== view.width || height !== view.height) {
        view.width = width;
        view.height = height;
        renderer.setSize(width,height,false);
        const aspect = width/height;
        const halfHeight = hero ? Math.max(1.51,2.47/aspect) : Math.max(1.16,1.38/aspect);
        camera.top = halfHeight;
        camera.bottom = -halfHeight;
        camera.left = -halfHeight*aspect;
        camera.right = halfHeight*aspect;
        camera.updateProjectionMatrix();
      }
      const scroll = moving ? Math.max(-1,Math.min(1,(innerHeight/2-box.top-box.height/2)/(innerHeight*.65))) : 0;
      const direction = canvas.dataset.crew === 'mint' ? 1 : -1;
      const travel = Math.max(0,camera.right - 1.14);
      actors.forEach((actor,index) => {

        const origin = hero ? [0,-1.52,1.5][index] : 0;
        const drift = Math.sin(time*(hero ? .82 : .67)+index);
        const displacement = hero ? .2*drift + .25*scroll : travel*(direction*.73*scroll + .21*drift);
        actor.root.position.x = origin + displacement;
        if (!hero) actor.root.rotation.y = .28*direction + .11*drift;
      });
      const hovered = locateMascot(view,box,timestamp);
      actors.forEach((actor,index) => pose(actor,time,index*1.48,scroll,actor === hovered,dt,cursor));
      decorations.forEach(({star,height},index) => {
        const float = Math.sin(time*.95+index);
        star.position.y = height + float*.11 + scroll*.16;
        star.rotation.z = index*.35 + time*.22;
        star.scale.setScalar(.91 + float*.13);
      });
      renderer.render(stage,camera);
      if (!canvas.classList.contains('ready')) canvas.classList.add('ready');
    }
  }

  function invalidate() {
    if (frame === undefined && !document.hidden && stages.some(view => view.visible && !view.unavailable)) {
      frame = requestAnimationFrame(draw);
    }
  }
  addEventListener('pointermove',event => {
    if (event.pointerType !== 'touch') pointer = {x:event.clientX,y:event.clientY,until:Infinity};
  },{passive:true});
  addEventListener('pointerdown',event => {
    if (event.pointerType === 'touch') pointer = {x:event.clientX,y:event.clientY,until:performance.now()+1600};
  },{passive:true});
  const clearPointer = () => { pointer = undefined; };
  document.documentElement.addEventListener('pointerleave',clearPointer);
  addEventListener('blur',clearPointer);
  addEventListener('resize',invalidate);
  addEventListener('scroll',invalidate,{passive:true});
  document.addEventListener('visibilitychange',invalidate);
  return {setMotion(enabled) {
    moving = enabled;
    if (!moving) {
      for (const {actors} of stages) for (const actor of actors) actor.energy = 0;
    }
    invalidate();
  }};
}
