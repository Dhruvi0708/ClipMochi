const lessons = {
  import:['Choose photos or videos to start. Studio keeps the original files in your local project.','Go to media import','media'],
  arrange:['Add shots in library order and create a rough cut. You can reorder or trim every shot.','Go to rough cut','cut'],
  layers:['Open the multitrack editor to place titles and overlays above your main video.','Go to multitrack editor','multitrack-toggle'],
  review:['Check the cut before exporting. Studio can suggest fixes and seek to the affected clips.','Open cut review','review-multitrack'],
  export:['Choose a format and download a copy of your finished film. Your timeline remains editable.','Go to download','export']
};

export function connectStudioCrew() {
  const panel = document.getElementById('studio-crew');
  const message = document.getElementById('studio-crew-message');
  const progress = document.getElementById('studio-crew-progress');
  const reveal = document.getElementById('studio-crew-reveal');
  const film = document.getElementById('studio-crew-film');
  const lesson = document.getElementById('crew-lesson');
  const lessonText = document.getElementById('crew-lesson-text');
  const lessonAction = document.getElementById('crew-lesson-action');
  let lessonKey;
  let output;
  if ('IntersectionObserver' in globalThis) {
    new IntersectionObserver(([entry]) => { panel.dataset.offscreen = String(!entry.isIntersecting); }).observe(panel);
  }
  reveal.addEventListener('click',() => {
    if (!output) return;
    if (film.hidden) {
      film.src = output;
      film.hidden = false;
      reveal.textContent = 'Close film preview';
      film.focus();
    } else {
      film.pause();
      film.removeAttribute('src');
      film.load();
      film.hidden = true;
      reveal.textContent = 'Watch finished film';
    }
  });
  lessonAction.addEventListener('click',() => {
    const target = document.getElementById(lessons[lessonKey][2]);
    if (target instanceof HTMLDetailsElement) target.open = true;
    const focus = target instanceof HTMLDetailsElement ? target.querySelector('summary') : target;
    focus.focus();
    if (document.activeElement !== focus) target.scrollIntoView({block:'center'});
  });
  return {
    guide({busy,mediaCount,duration,multitrack}) {
      const key = !mediaCount ? 'import' : !duration ? 'arrange' : !multitrack ? 'layers' : output ? 'export' : 'review';
      if (key !== lessonKey) {
        lessonKey = key;
        const [text,label] = lessons[key];
        lessonText.textContent = text;
        lessonAction.textContent = label;
      }
      lessonAction.disabled = busy;
      lesson.hidden = false;
    },
    stage(phase,text,value) {
      panel.dataset.phase = phase;
      if (text !== message.textContent) message.textContent = text;
      progress.hidden = !['media','story','analysis','audio','captions','export'].includes(phase);
      if (Number.isFinite(value)) progress.value = Math.max(0,Math.min(1,value));
      else progress.removeAttribute('value');
      if (phase === 'export') {
        output = undefined;
        reveal.hidden = true;
        if (!film.hidden) {
          film.pause();
          film.removeAttribute('src');
          film.load();
          film.hidden = true;
        }
        reveal.textContent = 'Watch finished film';
      }
    },
    finish(url) {
      output = url;
      this.stage('done','The crew finished your film.');
      reveal.hidden = false;
    }
  };
}

export async function sampleMedia() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext('2d');
  const media = [];
  for (const [index,name] of ['Lavender morning','Peach afternoon','Mint evening'].entries()) {
    context.fillStyle = ['#d7c3ff','#ffbe9e','#bce7d1'][index];
    context.fillRect(0,0,640,360);
    context.fillStyle = '#fdf7fe';
    context.beginPath();
    context.arc(145+index*155,175,80,0,2*Math.PI);
    context.fill();
    context.fillStyle = '#392b53';
    context.font = '600 36px sans-serif';
    context.textAlign = 'center';
    context.fillText(name,320,312);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
    if (!blob?.size) throw new Error('This browser could not create the sample images.');
    const file = new File([blob],name+'.png',{type:'image/png'});
    media.push({id:crypto.randomUUID(),file,duration:15,isPhoto:true,width:640,height:360,thumbnail:canvas.toDataURL('image/webp',.6)});
  }
  canvas.width = canvas.height = 0;
  return media;
}
