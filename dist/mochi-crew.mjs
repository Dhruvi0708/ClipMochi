import * as THREE from './vendor/three.module.min.js';

const sphere = new THREE.SphereGeometry(1, 32, 24);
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
  piece(body,smile,plum,[0,.931,.716],[1,1,1]);
  piece(body,teeth,'#fff4e8',[0,.931,.721],[.84,.78,1]);
  piece(body,sphere,'#e982a1',[.025,.811,.722],[.068,.028,.006]);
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
  return {root,puppet,shadow,body,feet,arms,eyes};
}

function pose(actor, time, phase, scroll) {
  const {puppet,shadow,body,feet,arms,eyes} = actor;
  const stride = time * 2.5 + phase;
  const step = Math.sin(stride);
  const blink = Math.cos(time * 1.27 + phase) > .996;
  const skip = Math.pow(Math.max(0,Math.sin(stride*.5)),8);
  puppet.position.y = .115 * Math.abs(step) + .17 * skip;
  puppet.rotation.y = .22 * Math.sin(time*.92+phase) + scroll*.22;
  puppet.rotation.z = .05 * Math.sin(stride);
  body.scale.y = 1 + .024 * Math.sin(stride * 2);
  shadow.scale.x = .77 - puppet.position.y * .7;
  feet.forEach((foot,index) => { foot.position.z = .26 + step * (index ? .17 : -.17); });
  arms.forEach((arm,index) => { arm.rotation.z = (index ? 1 : -1) * (.22 + .29*Math.sin(stride + index) + (index ? .8 : .35)*skip); });
  eyes.forEach(eye => { eye.scale.y = blink ? .095 : 1; });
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
  return {canvas,stage,camera,actors,hero,decorations,context:canvas.getContext('2d')};
}

export function mountCrew(canvases) {
  const renderer = new THREE.WebGLRenderer({alpha:true,antialias:true});
  renderer.setClearColor(0,0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  const stages = [...canvases].map(makeStage);
  let moving = false;
  let frame;
  let last = 0;
  let time = .55;

  function draw(timestamp) {
    frame = undefined;
    if (moving && !document.hidden) frame = requestAnimationFrame(draw);
    if (moving && timestamp - last < 30) return;
    last = timestamp;
    if (moving) time = timestamp / 1000;
    for (const {canvas,stage,camera,actors,hero,decorations,context} of stages) {
      const box = canvas.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight || !box.width || !box.height) continue;
      const scale = Math.min(devicePixelRatio,hero ? 1.6 : 1.4);
      const width = Math.round(box.width*scale);
      const height = Math.round(box.height*scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width,height,false);
      const aspect = width/height;
      const halfHeight = hero ? Math.max(1.51, 2.47/aspect) : Math.max(1.16,1.38/aspect);
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.left = -halfHeight*aspect;
      camera.right = halfHeight*aspect;
      camera.updateProjectionMatrix();
      const scroll = moving ? Math.max(-1,Math.min(1,(innerHeight/2-box.top-box.height/2)/(innerHeight*.65))) : 0;
      const direction = canvas.dataset.crew === 'mint' ? 1 : -1;
      const travel = Math.max(0,camera.right - 1.14);
      actors.forEach((actor,index) => {
        pose(actor,time,index*1.48,scroll);
        const origin = hero ? [0,-1.52,1.5][index] : 0;
        const drift = Math.sin(time*(hero ? .82 : .67)+index);
        const displacement = hero ? .2*drift + .25*scroll : travel*(direction*.73*scroll + .21*drift);
        actor.root.position.x = origin + displacement;
        if (!hero) actor.root.rotation.y = .28*direction + .11*drift;
      });
      decorations.forEach(({star,height},index) => {
        const float = Math.sin(time*.95+index);
        star.position.y = height + float*.11 + scroll*.16;
        star.rotation.z = index*.35 + time*.22;
        star.scale.setScalar(.91 + float*.13);
      });
      renderer.render(stage,camera);
      context.clearRect(0,0,width,height);
      context.drawImage(renderer.domElement,0,0);
      canvas.classList.add('ready');
    }
  }

  function invalidate() {
    if (frame === undefined) frame = requestAnimationFrame(draw);
  }
  addEventListener('resize',invalidate);
  addEventListener('scroll',invalidate,{passive:true});
  document.addEventListener('visibilitychange',invalidate);
  renderer.domElement.addEventListener('webglcontextlost', () => {
    moving = false;
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    for (const {canvas,context} of stages) {
      canvas.classList.remove('ready');
      context.clearRect(0,0,canvas.width,canvas.height);
    }
  });
  return {setMotion(enabled) {
    moving = enabled;
    invalidate();
  }};
}
