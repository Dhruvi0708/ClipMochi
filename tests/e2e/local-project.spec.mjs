import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {expect,test} from '@playwright/test';
import {BufferSource,EncodedPacketSink,Input,Mp4InputFormat} from 'mediabunny';
import {readBackup} from '../../dist/project/backup.mjs';

async function photo(page,name,color) {
  const data = await page.evaluate(fill => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 72;
    const context = canvas.getContext('2d');
    context.fillStyle = fill;
    context.fillRect(0,0,128,72);
    return canvas.toDataURL('image/png').split(',')[1];
  },color);
  return {name,mimeType:'image/png',buffer:Buffer.from(data,'base64')};
}

async function studioProject(page,title) {
  await page.goto('/projects.html');
  await page.getByRole('button',{name:'New project'}).click();
  await page.waitForURL(/studio\.html\?project=/);
  await expect(page.locator('#title')).toBeEnabled();
  await page.getByLabel('Project title',{exact:true}).fill(title);
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
}

async function addPhoto(page,name,color) {
  await page.locator('#media').setInputFiles(await photo(page,name,color));
  await page.getByRole('button',{name:'Add ' + name + ' to timeline',exact:true}).click();
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
}

async function downloadFrom(page,name) {
  const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name,exact:true}).click()]);
  return {name:download.suggestedFilename(),bytes:await readFile(await download.path())};
}

async function downloadBackup(page) {
  await page.getByRole('button',{name:'Prepare project backup',exact:true}).click();
  const link = page.getByRole('link',{name:'Save backup file',exact:true});
  await expect(link).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'),link.click()]);
  return {name:download.suggestedFilename(),bytes:await readFile(await download.path())};
}

test('import, split, undo, close, reopen and export the saved frame',async ({page,context}) => {
  await studioProject(page,'Weekend film');
  await addPhoto(page,'Sunset.png','#e86c6c');
  await page.getByRole('button',{name:'Preview shot 1',exact:true}).click();
  await page.getByRole('button',{name:'Split at playhead',exact:true}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(2);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(1);
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(2);
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto('/projects.html');
  await reopened.getByRole('link',{name:'Open Weekend film',exact:true}).click();
  await expect(reopened.locator('#timeline > li')).toHaveCount(2);
  await expect(reopened.getByRole('button',{name:'Add Sunset.png to timeline',exact:true})).toBeEnabled();
  const frame = await downloadFrom(reopened,'Download frame as PNG');
  expect(frame.name).toMatch(/^Weekend[ _]film-thumbnail\.png$/);
  expect(frame.bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
});

test('exports a supported video from a reopened project',async ({page}) => {
  await studioProject(page,'Video smoke test');
  const canExport = await page.evaluate(() => typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    Array.from(document.getElementById('video-format').options).some(option => option.value !== 'auto' && !option.disabled));
  test.skip(!canExport,'This browser does not expose a supported canvas recorder format.');
  await addPhoto(page,'Lavender.png','#c094ff');
  const length = page.getByRole('spinbutton',{name:'Length (s)',exact:true});
  await length.fill('0.5');
  await length.press('Tab');
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  await page.reload();
  await expect(page.getByRole('spinbutton',{name:'Length (s)',exact:true})).toHaveValue('0.5');
  const [video] = await Promise.all([
    downloadFrom(page,'Download video'),
    expect(page.locator('#status')).toContainText('Film ready',{timeout:12000})
  ]);
  expect(video.name).toMatch(/\.(mp4|webm)$/);
  expect(video.bytes.length).toBeGreaterThan(500);
});

test('imports a complete backup as a separate project and restores named versions',async ({page}) => {
  await studioProject(page,'Backup film');
  await addPhoto(page,'Memory.png','#76bda1');
  await page.getByText('Version history',{exact:true}).click();
  await page.getByRole('textbox',{name:'Version name',exact:true}).fill('First draft');
  await page.getByRole('button',{name:'Save version',exact:true}).click();
  await expect(page.getByRole('button',{name:'Restore First draft',exact:true})).toBeVisible();
  const original = page.url();
  const backup = await downloadBackup(page);
  expect(backup.name).toMatch(/^Backup[ _]film\.clipmochi$/);
  await page.goto('/projects.html');
  await expect(page.getByRole('button',{name:'Import backup',exact:true})).toBeEnabled();
  await page.locator('#backup-file').setInputFiles({name:backup.name,mimeType:'application/octet-stream',buffer:backup.bytes});
  await page.waitForURL(/studio\.html\?project=/);
  expect(page.url()).not.toBe(original);
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('Backup film');
  await expect(page.locator('#timeline > li')).toHaveCount(1);
  await page.getByText('Version history',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Restore First draft',exact:true})).toBeVisible();
  await page.goto('/projects.html');
  await expect(page.getByRole('link',{name:'Open Backup film',exact:true})).toHaveCount(2);
});

test('recovers pending text and rejects unsupported files and corrupt backups',async ({page}) => {
  await studioProject(page,'Saved film');
  await page.evaluate(() => {
    const id = new URL(location.href).searchParams.get('project');
    localStorage.setItem('clipmochi:pending-text:' + id,JSON.stringify({
      owner:'interrupted-lifetime',base:['Saved film',''],draft:['Recovered film','Keep the good parts']
    }));
  });
  await page.reload();
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('Recovered film');
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  await page.locator('#media').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('not footage')});
  await expect(page.locator('#status')).toContainText('Choose a photo or video');
  await page.goto('/projects.html');
  await page.locator('#backup-file').setInputFiles({name:'broken.clipmochi',mimeType:'application/octet-stream',buffer:Buffer.from('broken archive')});
  await expect(page.locator('#project-status')).toContainText('supported format');
  await expect(page.getByRole('link',{name:'Open Recovered film',exact:true})).toHaveCount(1);
});

test('rejects a stale tab write and lets a storage failure fall back to backup',async ({page,context}) => {
  await studioProject(page,'Original title');
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByLabel('Project title',{exact:true})).toHaveValue('Original title');
  await page.getByLabel('Project title',{exact:true}).fill('Saved elsewhere');
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  await other.getByLabel('Project title',{exact:true}).fill('Conflicting edit');
  await expect(other.locator('#save-status')).toContainText('changed in another tab');
  await other.close();
  await page.bringToFront();
  await page.reload();
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('Saved elsewhere');

  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('Simulated full storage','QuotaExceededError'); };
  });
  await page.getByLabel('Project title',{exact:true}).fill('Rescue this edit');
  await expect(page.locator('#save-status')).toContainText('Browser storage is full');
  const backup = await downloadBackup(page);
  expect(backup.name).toMatch(/^Rescue[ _]this[ _]edit\.clipmochi$/);
});

test('undoes and redoes media removal, subtitles and audio settings',async ({page}) => {
  await studioProject(page,'Undo project');
  await addPhoto(page,'Spring.png','#ea90bb');
  await page.getByRole('button',{name:'Remove Spring.png',exact:true}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(0);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Add Spring.png to timeline',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(0);
  await page.getByRole('button',{name:'Undo',exact:true}).click();

  await page.getByRole('button',{name:'Add at playhead',exact:true}).click();
  const subtitle = page.getByLabel('Subtitle text',{exact:true});
  await subtitle.fill('First flowers');
  await subtitle.press('Tab');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(subtitle).toHaveValue('');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(subtitle).toHaveValue('First flowers');

  await page.locator('#music-volume').press('End');
  await expect(page.locator('#music-volume')).toHaveValue('100');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.locator('#music-volume')).toHaveValue('25');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(page.locator('#music-volume')).toHaveValue('100');
});

test('recovers timeline, subtitle and mix edits after an interrupted write',async ({page,context}) => {
  await studioProject(page,'Interrupted project');
  await addPhoto(page,'Garden.png','#a2cf96');
  const url = page.url();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('Simulated save interruption','QuotaExceededError'); };
  });
  const length = page.getByRole('spinbutton',{name:'Length (s)',exact:true});
  await length.fill('1.4');
  await length.press('Tab');
  await page.getByRole('button',{name:'Add at playhead',exact:true}).click();
  const subtitle = page.getByLabel('Subtitle text',{exact:true});
  await subtitle.fill('Recovered garden scene');
  await subtitle.press('Tab');
  await page.locator('#music-volume').press('End');
  await expect(page.locator('#save-status')).toContainText('Browser storage is full');
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(url);
  await expect(reopened.locator('#status')).toHaveText('Recovered unsaved project edits.');
  await expect(reopened.getByRole('spinbutton',{name:'Length (s)',exact:true})).toHaveValue('1.4');
  await expect(reopened.getByLabel('Subtitle text',{exact:true})).toHaveValue('Recovered garden scene');
  await expect(reopened.locator('#music-volume')).toHaveValue('100');
  await expect(reopened.locator('#save-status')).toHaveText('Saved on this device.');
});

test('inserts undoable title cards and opens an independent named-version draft',async ({page}) => {
  await studioProject(page,'Original cut');
  const original = page.url();
  await addPhoto(page,'Scene.png','#88ccff');
  await page.locator('#caption-file').setInputFiles({name:'words.vtt',mimeType:'text/vtt',
    buffer:Buffer.from('WEBVTT\n\n00:00.100 --> 00:01.500\nHello <00:00.700>world')});
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.getByText('Intro and outro cards',{exact:true}).click();
  await page.getByLabel('Intro title',{exact:true}).fill('Opening title');
  await page.getByRole('button',{name:'Insert title cards'}).click();
  const opening = page.getByRole('button',{name:/Opening title at 0.00/});
  await expect(opening).toBeVisible();
  await expect(page.getByRole('button',{name:/Scene.png at 2.00/})).toBeVisible();
  await expect(page.locator('#caption-list').getByLabel('Start (s)',{exact:true})).toHaveValue('2.1');
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backup.project.captions[0].wordTiming).toEqual([2.1,2.7]);
  await page.getByText('Version history',{exact:true}).click();
  await page.getByRole('textbox',{name:'Version name',exact:true}).fill('With cards');
  await page.getByRole('button',{name:'Save version',exact:true}).click();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(opening).toHaveCount(0);
  await expect(page.locator('#caption-list').getByLabel('Start (s)',{exact:true})).toHaveValue('0.1');
  await page.getByRole('button',{name:'Create draft from With cards'}).click();
  await page.getByRole('link',{name:'Open version draft'}).click();
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('Original cut · With cards');
  await expect(opening).toBeVisible();
  await page.goto(original);
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('Original cut');
  await expect(page.getByRole('button',{name:/Scene.png at 0.00/})).toBeVisible();
});

test('requires language download consent and applies a translated caption draft through undo history',async ({page}) => {
  await page.addInitScript(() => {
    window.translationRequests = 0;
    Object.defineProperty(window,'Translator',{configurable:true,value:{
      availability:async () => 'downloadable',
      create:async () => {
        window.translationRequests++;
        return {translate:async () => 'नमस्ते दुनिया',destroy() {}};
      }
    }});
  });
  await studioProject(page,'Translate captions');
  await page.locator('#caption-file').setInputFiles({name:'words.vtt',mimeType:'text/vtt',
    buffer:Buffer.from('WEBVTT\n\n00:00.100 --> 00:01.500\nHello <00:00.700>world')});
  const subtitle = page.getByLabel('Subtitle text',{exact:true});
  await expect(subtitle).toHaveValue('Hello world');
  await page.getByText('Translate captions locally',{exact:true}).click();
  await page.getByRole('button',{name:'Check language pair'}).click();
  const run = page.getByRole('button',{name:'Translate draft'});
  await run.click();
  await expect(page.locator('#translation-status')).toContainText('Allow');
  expect(await page.evaluate(() => window.translationRequests)).toBe(0);
  await page.getByRole('checkbox',{name:/Allow browser language-pack/}).check();
  await run.click();
  await expect(page.locator('#translation-preview')).toHaveText('नमस्ते दुनिया');
  await expect(subtitle).toHaveValue('Hello world');
  await page.getByRole('button',{name:'Apply translated captions'}).click();
  await expect(subtitle).toHaveValue('नमस्ते दुनिया');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(subtitle).toHaveValue('Hello world');
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backup.project.captions[0].wordTiming).toEqual([.1,.7]);
});

for (const format of ['webm','mp4']) test(`encodes silent multitrack ${format} frames at explicit timestamps`,async ({page}) => {
  await studioProject(page,'Timestamp test');
  const supported = await page.evaluate(async format => {
    if (!globalThis.VideoEncoder || !globalThis.VideoFrame) return false;
    const codec = format === 'mp4' ? {codec:'avc1.42001f',avc:{format:'avc'}} : {codec:'vp8'};
    return (await VideoEncoder.isConfigSupported({
      ...codec,width:854,height:480,bitrate:1927000,framerate:30,latencyMode:'quality'
    })).supported;
  },format);
  test.skip(!supported,`This runtime cannot encode ${format} with WebCodecs.`);
  await addPhoto(page,'Red still.png','#ff0000');
  await addPhoto(page,'Blue still.png','#0000ff');
  const lengths = page.getByLabel('Length (s)',{exact:true});
  for (const field of await lengths.all()) {
    await field.fill('1');
    await field.press('Tab');
  }
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await expect(page.getByRole('button',{name:/Blue still.png at 1.00 seconds/})).toBeVisible();
  await page.locator('#resolution').selectOption('480');
  await page.getByRole('combobox',{name:'Export timing'}).selectOption('timestamp');
  if (format === 'mp4') await page.locator('#video-format').selectOption(format);
  const [{name,bytes}] = await Promise.all([
    downloadFrom(page,'Download video'),
    expect(page.locator('#status')).toContainText('Timestamp-based',{timeout:15000})
  ]);
  expect(name.endsWith('.'+format)).toBe(true);
  if (format === 'mp4') expect(bytes.subarray(4,8).toString()).toBe('ftyp');
  const [first,second] = format === 'mp4' ? await timestampedMp4Pixels(page,bytes,[.25,1.25]) : [
    (await outputPixels(page,bytes,[[.5,.5]],'video/webm',.25))[0],
    (await outputPixels(page,bytes,[[.5,.5]],'video/webm',1.25))[0]
  ];
  expect(first[0]-first[2]).toBeGreaterThan(120);
  expect(second[2]-second[0]).toBeGreaterThan(120);
  await expect(page.getByRole('button',{name:'Watch finished film'})).toBeVisible();
});

test('opens a separate crew sample and imports and exports WebVTT captions',async ({page}) => {
  await studioProject(page,'Keep my project');
  const original = page.url();
  await page.getByRole('button',{name:'Open a sample project'}).click();
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('A day with the Mochi Crew');
  expect(page.url()).not.toBe(original);
  await expect(page.getByRole('list',{name:'Imported media'}).getByRole('listitem')).toHaveCount(3);
  await page.getByText('Editing tip from Milo',{exact:true}).click();
  await page.getByRole('button',{name:'Go to multitrack editor'}).click();
  await expect(page.getByRole('button',{name:'Open multitrack editor'})).toBeFocused();
  const motion = await page.locator('#studio-crew img').evaluate(image => getComputedStyle(image).animationName);
  expect(motion).toBe('none');
  const vtt = 'WEBVTT\n\ncaption-one\n00:00.100 --> 00:01.800\nHello &amp; welcome\n';
  await page.locator('#caption-file').setInputFiles({name:'sample.vtt',mimeType:'text/vtt',buffer:Buffer.from(vtt)});
  await expect(page.getByLabel('Subtitle text',{exact:true})).toHaveValue('Hello & welcome');
  await page.getByText('Subtitle style',{exact:true}).click();
  await page.getByRole('combobox',{name:'Subtitle animation'}).selectOption('karaoke');
  const saved = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(saved.project.subtitleStyle.animation).toBe('karaoke');
  expect(saved.project.captions).toEqual([{start:.1,end:1.8,text:'Hello & welcome'}]);
  const exported = await downloadFrom(page,'Download VTT');
  expect(exported.bytes.toString('utf8')).toContain('Hello &amp; welcome');
  await page.getByText('Social media kit',{exact:true}).click();
  await page.getByRole('combobox',{name:'Platform format'}).selectOption('square');
  await page.getByRole('button',{name:'Draft publishing copy'}).click();
  await expect(page.getByLabel('Publishing description')).toHaveValue('Hello & welcome');
  await page.getByRole('button',{name:'Create platform cut'}).click();
  await page.getByRole('link',{name:'Open platform cut'}).click();
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue(/Square post/);
  await expect(page.locator('#ratio')).toHaveValue('square');
  await expect(page.getByLabel('Subtitle text',{exact:true})).toHaveValue('Hello & welcome');
  await page.goto(original);
  await expect(page.getByLabel('Project title',{exact:true})).toHaveValue('Keep my project');
});

test('generates multitrack captions from the offline mix and preserves model word timing',async ({page}) => {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url,options) {
        if (!String(url).includes('speech-worker')) { super(url,options); return; }
        const code = `onmessage = ({data}) => {
          if (!data.wordTiming || !data.audio.some(value => Math.abs(value) > .04)) {
            postMessage({type:'error',message:'Missing the requested audio or word timing.'});
            return;
          }
          postMessage({type:'result',wordTiming:true,chunks:[
            {text:'Mochi',timestamp:[.25,.5]},{text:'morning!',timestamp:[.55,.9]}
          ]});
        };`;
        const fixture = URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
        super(fixture,options);
        this.addEventListener('message',() => URL.revokeObjectURL(fixture),{once:true});
      }
    };
  });
  await studioProject(page,'Caption timing');
  await addPhoto(page,'Backdrop.png','#caaddd');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await addTone(page,'narration',440);
  await page.getByLabel('Estimate word timing from speech').check();
  const canRender = await page.evaluate(() => Boolean(window.OfflineAudioContext ?? window.webkitOfflineAudioContext));
  await page.getByRole('button',{name:'Generate captions'}).click();
  if (!canRender) {
    await expect(page.locator('#speech-status')).toContainText('Offline audio rendering is unavailable');
    await expect(page.getByRole('button',{name:'Generate captions'})).toBeEnabled();
    return;
  }
  await expect(page.locator('#speech-status')).toContainText('Word timings are speech-model estimates');
  await expect(page.getByLabel('Subtitle text',{exact:true})).toHaveValue('Mochi morning!');
  const exported = await downloadFrom(page,'Download VTT');
  expect(exported.bytes.toString()).toContain('Mochi <00:00:00.550>morning!');
  const backedUp = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backedUp.project.captions[0].wordTiming).toEqual([.25,.55]);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.getByLabel('Subtitle text',{exact:true})).toHaveCount(0);
});

test('confirms Milo storyboard and multitrack proposals and rejects locked edits',async ({page}) => {
  await studioProject(page,'Milo review');
  await addPhoto(page,'Opening.png','#ff8888');
  await addPhoto(page,'Ending.png','#88aaff');
  await page.getByText('Milo Film Director',{exact:true}).click();
  await page.getByLabel('Film purpose').fill('Travel diary');
  await page.getByLabel('Audience',{exact:true}).fill('Family');
  await page.getByLabel('Target duration (s)',{exact:true}).fill('4');
  await page.getByRole('combobox',{name:'Style reference (optional)',exact:true}).selectOption({label:'Ending.png'});
  await page.getByRole('checkbox',{name:/Remember accepted mood/}).check();
  await page.getByRole('button',{name:'Draft storyboard'}).click();
  const board = page.getByRole('list',{name:'Proposed storyboard'});
  await expect(board.getByRole('listitem')).toHaveCount(2);
  await board.getByRole('button',{name:'Move earlier'}).last().click();
  await expect(board.getByRole('listitem').first()).toContainText('Ending.png');
  await page.getByRole('button',{name:'Apply proposal',exact:true}).click();
  await expect(page.locator('#prompt')).toHaveValue(/Travel diary/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('clipmochi:editing-preferences')).style)).toBe('memory');
  await page.getByRole('button',{name:'Delete editing preferences'}).click();
  expect(await page.evaluate(() => localStorage.getItem('clipmochi:editing-preferences'))).toBeNull();
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  const chip = page.getByRole('button',{name:/Ending.png at 0.00 seconds/});
  await chip.click();
  const message = page.getByLabel('Ask Milo to edit');
  const propose = page.getByRole('button',{name:'Propose edit',exact:true});
  await message.fill('move selected clip to 1 seconds');
  await propose.click();
  await expect(chip).toBeVisible();
  await page.getByRole('button',{name:'Compare frames at playhead'}).click();
  await expect(page.getByRole('region',{name:'Proposal frame comparison'})).toBeVisible();
  const colors = await page.locator('#milo-frames canvas').evaluateAll(canvases => canvases.map(canvas =>
    [...canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data.slice(0,3)]));
  expect(colors[0][2]).toBeGreaterThan(110);
  expect(colors[1][2]).toBeLessThan(110);
  await page.getByRole('button',{name:'Apply proposal',exact:true}).click();
  await expect(page.getByRole('button',{name:/Ending.png at 1.00 seconds/})).toBeVisible();
  await page.getByRole('button',{name:/Opening.png at/}).click();
  await message.fill('move it to 0.5 seconds');
  await propose.click();
  await page.getByRole('button',{name:'Apply proposal',exact:true}).click();
  await expect(page.getByRole('button',{name:/Ending.png at 0.50 seconds/})).toBeVisible();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(chip).toBeVisible();
  await chip.click();
  await page.getByRole('button',{name:'Lock Main video track 1',exact:true}).click();
  await message.fill('remove selected clip');
  await propose.click();
  await expect(page.locator('#milo-status')).toContainText('Unlock');
  await expect(chip).toBeVisible();
});

test('analyzes a generated photo locally and applies a reversible focus crop',async ({page}) => {
  await studioProject(page,'Focus review');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 72;
    const context = canvas.getContext('2d');
    context.fillStyle = '#090909';
    context.fillRect(0,0,128,72);
    context.fillStyle = '#fff';
    for (let x = 76; x < 115; x += 6) context.fillRect(x,18,3,36);
    return canvas.toDataURL().split(',')[1];
  });
  await page.locator('#media').setInputFiles({name:'Focus.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByRole('button',{name:'Add Focus.png to timeline',exact:true}).click();
  await page.getByText('Search inside your footage',{exact:true}).click();
  await page.getByRole('button',{name:'Suggest visual tags'}).click();
  await expect(page.locator('#visual-status')).toContainText('Allow the local visual search model download');
  await page.getByText('Review footage quality',{exact:true}).click();
  await page.getByRole('button',{name:'Analyze source',exact:true}).click();
  await expect(page.locator('#analysis-status')).toHaveText('Analyzed 1 sampled frame.');
  await expect(page.getByRole('list',{name:'Footage review'})).toContainText('Brightness');
  await expect(page.getByRole('list',{name:'Footage review'})).toContainText('low light, neutral palette');
  await page.locator('#media-search').fill('low light');
  await expect(page.getByRole('button',{name:'Add Focus.png to timeline'})).toBeVisible();
  await page.locator('#media-search').fill('');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.getByText('Review multitrack cut',{exact:true}).click();
  await page.getByRole('button',{name:'Check the timeline'}).click();
  await expect(page.getByRole('list',{name:'Cut review'})).toContainText('very dark');
  await page.getByRole('button',{name:'Apply exposure suggestion'}).click();
  const exposure = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(exposure.project.timeline.tracks[0].clips[0].grade.exposure).toBe(.35);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByRole('button',{name:/Focus.png at/}).click();
  await page.getByText('Stabilization and reframing',{exact:true}).click();
  await page.getByRole('button',{name:'Estimate motion or focus'}).click();
  await page.getByRole('button',{name:'Apply motion estimate'}).click();
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  const {motionAssist} = backup.project.timeline.tracks[0].clips[0];
  expect(motionAssist.mode).toBe('focus');
  expect(motionAssist.points[0][1]).toBeLessThan(-.04);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  const reverted = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(reverted.project.timeline.tracks[0].clips[0].motionAssist).toBeUndefined();
});

test('renders multitrack transitions in preview and PNG and saves undoable settings',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Transition film');
  await addPhoto(page,'Outgoing.png','#ff0000');
  await page.getByLabel('Length (s)',{exact:true}).fill('2');
  await page.getByLabel('Length (s)',{exact:true}).press('Tab');
  await page.locator('#media').setInputFiles(await photo(page,'Incoming.png','#0000ff'));
  await expect(page.getByRole('button',{name:'Add Incoming.png to timeline'})).toBeEnabled();
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  const row = page.locator('.multitrack-row').filter({has:page.locator('[data-track-type="video"]')});
  await row.getByLabel('Source media').selectOption({label:'Incoming.png'});
  await row.getByLabel('Duration (s)').fill('2');
  await row.getByRole('button',{name:'Add clip to Main video'}).click();
  await page.getByRole('button',{name:/Incoming.png at/}).click();
  await page.locator('#multitrack-inspector').getByLabel('Start (s)',{exact:true}).fill('1');
  await page.getByRole('button',{name:'Move selected clip',exact:true}).click();
  await page.getByText('Clip transition',{exact:true}).click();
  await page.getByLabel('Transition duration (s)').fill('1');
  await page.getByRole('button',{name:'Apply clip transition'}).click();
  await page.locator('#scrub').fill('1.5');
  const center = async () => (await previewPixels(page,[[.5,.5]]))[0];
  await expect.poll(async () => {
    const [red,,blue] = await center();
    return Math.min(red,blue) > 75 && Math.abs(red-blue) < 15;
  }).toBe(true);
  const png = await downloadFrom(page,'Download frame as PNG');
  const [pixel] = await outputPixels(page,png.bytes,[[.5,.5]]);
  expect(pixel).toEqual(await center());
  await page.getByLabel('Transition type').selectOption('dip');
  await page.getByRole('button',{name:'Apply clip transition'}).click();
  await expect.poll(async () => (await center()).slice(0,3)).toEqual([0,0,0]);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.getByLabel('Transition type')).toHaveValue('dissolve');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(page.getByLabel('Transition type')).toHaveValue('dip');
  await page.locator('#scrub').fill('2.25');
  await expect.poll(async () => (await center())[2]).toBeGreaterThan(200);
  await page.getByText('Color grade',{exact:true}).click();
  await page.getByLabel('Exposure (EV)',{exact:true}).fill('-1');
  await page.getByRole('button',{name:'Apply color grade'}).click();
  await expect.poll(async () => (await center())[2]).toBeLessThan(150);
  const graded = await downloadFrom(page,'Download frame as PNG');
  const [gradedPixel] = await outputPixels(page,graded.bytes,[[.5,.5]]);
  expect(gradedPixel).toEqual(await center());
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backup.project.timeline.tracks[0].clips.find(clip => clip.transition)).toMatchObject({
    transition:{kind:'dip'},grade:{exposure:-1}
  });
  await page.locator('#scrub').fill('0');
  await page.getByText('Animated photo collage',{exact:true}).click();
  await page.getByRole('combobox',{name:'Collage photo 1',exact:true}).selectOption({label:'Outgoing.png'});
  await page.getByRole('combobox',{name:'Collage photo 2',exact:true}).selectOption({label:'Incoming.png'});
  await page.getByRole('button',{name:'Add collage at playhead'}).click();
  await expect(page.locator('[data-track-type="overlay"] .multitrack-clip')).toHaveCount(2);
  await page.locator('#scrub').fill('0.9');
  await expect.poll(async () => (await previewPixels(page,[[.75,.5]]))[0][2]).toBeGreaterThan(200);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.locator('[data-track-type="overlay"] .multitrack-clip')).toHaveCount(0);
});

test('edits overlapping multitrack clips with drag, trim, split and history',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Layered film');
  await addPhoto(page,'Base.png','#ff2222');
  await page.locator('#media').setInputFiles(await photo(page,'Layer.png','#2244ff'));
  await expect(page.getByRole('button',{name:'Add Layer.png to timeline',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  const lanes = page.locator('#multitrack-lanes');
  const chips = lanes.locator('.multitrack-clip');
  await expect(chips).toHaveCount(1);
  await page.locator('#track-type').selectOption('photo');
  await page.getByRole('button',{name:'Add track',exact:true}).click();
  const photoTrack = lanes.locator('.multitrack-row').filter({has:page.locator('[data-track-type="photo"]')});
  await photoTrack.getByLabel('Source media').selectOption({label:'Layer.png'});
  await photoTrack.getByRole('button',{name:'Add clip to Photo',exact:true}).click();
  await expect(chips).toHaveCount(2);
  const pixel = () => page.locator('#screen').evaluate(canvas =>
    Array.from(canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data));
  await expect.poll(async () => { const [red,,blue] = await pixel(); return blue > red; }).toBe(true);
  await page.getByRole('button',{name:'Move down Photo track 1'}).click();
  await expect.poll(async () => { const [red,,blue] = await pixel(); return red > blue; }).toBe(true);
  await page.getByRole('button',{name:'Visibility Main video track 1'}).click();
  await expect.poll(async () => { const [red,,blue] = await pixel(); return blue > red; }).toBe(true);
  await page.getByRole('button',{name:'Mute Photo track 2'}).click();
  await expect(page.getByRole('button',{name:'Mute Photo track 2'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Lock Photo track 2'}).click();
  await expect(page.getByRole('button',{name:'Delete Photo track 2'})).toBeDisabled();
  await page.getByRole('button',{name:/Layer.png at 0.00 seconds/}).click();
  const moveClip = page.getByRole('button',{name:'Move selected clip',exact:true});
  await expect(moveClip).toBeDisabled();
  await page.getByRole('button',{name:'Lock Photo track 2'}).click();
  await page.getByRole('button',{name:/Layer.png at 0.00 seconds/}).dragTo(lanes.locator('[data-track-type="video"]'),
    {targetPosition:{x:35,y:12}});
  await expect(lanes.locator('[data-track-type="video"] .multitrack-clip')).toHaveCount(2);
  const moveStart = page.locator('#multitrack-inspector').getByLabel('Start (s)',{exact:true});
  await moveStart.fill('0.5');
  await moveClip.click();
  await page.getByLabel('Trim end (s)',{exact:true}).fill('0.5');
  await page.getByRole('button',{name:'Trim selected clip'}).click();
  await page.locator('#scrub').fill('1.5');
  await page.getByRole('button',{name:'Split selected clip at playhead'}).click();
  await expect(chips).toHaveCount(3);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(chips).toHaveCount(2);
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(chips).toHaveCount(3);
  await page.getByRole('button',{name:'Delete Photo track 2'}).click();
  await expect(lanes.locator('[data-track-type="photo"]')).toHaveCount(0);
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  await page.reload();
  await expect(chips).toHaveCount(3);
  await expect(page.getByRole('button',{name:'Download video',exact:true})).toBeEnabled();
  const frame = await downloadFrom(page,'Download frame as PNG');
  expect(frame.bytes.subarray(0,8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]));
  await page.locator('#track-type').selectOption('text');
  await page.getByRole('button',{name:'Add track',exact:true}).click();
  await page.locator('#multitrack-lanes').getByRole('textbox',{name:'Title',exact:true}).fill('Opening');
  await page.getByRole('button',{name:'Add clip to Text',exact:true}).click();
  await page.getByRole('button',{name:/Opening at 0.00 seconds/}).click();
  await page.getByRole('textbox',{name:'Selected title text',exact:true}).fill('A layered opening');
  await page.getByRole('button',{name:'Update selected title'}).click();
  await expect(page.getByRole('button',{name:/A layered opening at 0.00 seconds/})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await page.locator('#multitrack-zoom').selectOption('4');
  await expect.poll(() => lanes.evaluate(lane => lane.scrollWidth > lane.parentElement.clientWidth)).toBe(true);
  await page.getByRole('button',{name:'Preview',exact:true}).click();
  await expect.poll(async () => Number(await page.locator('#scrub').inputValue())).toBeGreaterThan(0);
  await expect(page.getByRole('button',{name:'Preview',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Switch to sequential editor'}).click();
  await expect(page.locator('#timeline > li')).toHaveCount(1);
});

test('migrates a stored legacy snapshot and preserves multitrack audio, recovery and named backups',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Recovered layers');
  await addPhoto(page,'Original.png','#aa33cc');
  await page.evaluate(() => new Promise((resolve,reject) => {
    const id = new URL(location.href).searchParams.get('project');
    const request = indexedDB.open('clipmochi',3);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('projects','readwrite');
      const store = transaction.objectStore('projects');
      const get = store.get(id);
      get.onsuccess = () => {
        const snapshot = get.result;
        snapshot.schemaVersion = 1;
        delete snapshot.timeline;
        store.put(snapshot,id);
      };
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  }));
  await page.reload();
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await expect(page.locator('.multitrack-clip')).toHaveCount(1);
  await page.locator('#track-type').selectOption('music');
  await page.getByRole('button',{name:'Add track',exact:true}).click();
  const wav = Buffer.alloc(44+16000);
  wav.write('RIFF',0); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(16000,40);
  await page.getByLabel('Import music',{exact:true}).setInputFiles({name:'music.wav',mimeType:'audio/wav',buffer:wav});
  await expect(page.getByRole('button',{name:'Add clip to Music',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Add clip to Music',exact:true}).click();
  await expect(page.locator('.multitrack-clip')).toHaveCount(2);
  await page.getByText('Version history',{exact:true}).click();
  await page.getByLabel('Version name',{exact:true}).fill('With music');
  await page.getByRole('button',{name:'Save version',exact:true}).click();
  await expect(page.getByRole('button',{name:'Restore With music',exact:true})).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('Simulated interruption','QuotaExceededError'); };
  });
  await page.getByRole('button',{name:'Mute Music track 1'}).click();
  await expect(page.locator('#save-status')).toContainText('Browser storage is full');
  await page.reload();
  await expect(page.locator('#status')).toHaveText('Recovered unsaved project edits.');
  await expect(page.getByRole('button',{name:'Mute Music track 1'})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  const original = page.url();
  const backup = await downloadBackup(page);
  const decoded = await readBackup(new Blob([backup.bytes]));
  expect(Buffer.from(await decoded.project.audioAssets[0].file.arrayBuffer())).toEqual(wav);
  expect(decoded.versions[0].snapshot.timeline.tracks[0].muted).toBe(false);
  await page.goto('/projects.html');
  await expect(page.getByRole('button',{name:'Import backup',exact:true})).toBeEnabled();
  await page.locator('#backup-file').setInputFiles({name:backup.name,mimeType:'application/octet-stream',buffer:backup.bytes});
  await page.waitForURL(/studio\.html\?project=/);
  expect(page.url()).not.toBe(original);
  await expect(page.locator('.multitrack-clip')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Mute Music track 1'})).toHaveAttribute('aria-pressed','true');
  await page.getByText('Version history',{exact:true}).click();
  await page.getByRole('button',{name:'Restore With music',exact:true}).click();
  await expect(page.getByRole('button',{name:'Mute Music track 1'})).toHaveAttribute('aria-pressed','false');
});

function tone(frequency,seconds = 1) {
  const rate = 16000;
  const count = Math.round(rate*seconds);
  const bytes = Buffer.alloc(44+2*count);
  bytes.write('RIFF',0);
  bytes.writeUInt32LE(bytes.length-8,4);
  bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);
  bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(rate,24);
  bytes.writeUInt32LE(rate*2,28);
  bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);
  bytes.write('data',36);
  bytes.writeUInt32LE(count*2,40);
  for (let i = 0; i < count; i++) bytes.writeInt16LE(Math.round(6000*Math.sin(2*Math.PI*frequency*i/rate)),44+2*i);
  return bytes;
}

async function addTrack(page,type) {
  await page.locator('#track-type').selectOption(type);
  await page.getByRole('button',{name:'Add track',exact:true}).click();
}

async function addTone(page,type,frequency) {
  await addTrack(page,type);
  await page.getByLabel('Import ' + type,{exact:true}).setInputFiles({
    name:type + '.wav',mimeType:'audio/wav',buffer:tone(frequency)
  });
  await page.getByRole('button',{name:'Add clip to ' + type[0].toUpperCase()+type.slice(1),exact:true}).click();
}

test('previews an emotion preset and applies it as one undoable edit',async ({page}) => {
  await studioProject(page,'Pacing study');
  await page.getByText('Emotion Curve',{exact:true}).click();
  const intensity = page.getByRole('slider',{name:'Climax intensity',exact:true});
  await page.getByRole('combobox',{name:'Pacing preset'}).selectOption('gentle');
  await expect(page.getByRole('list',{name:'Pacing preset preview'})).toContainText('Climax · 62% intensity');
  await expect(intensity).toHaveValue('95');
  await page.getByRole('button',{name:'Apply pacing preset'}).click();
  await expect(intensity).toHaveValue('62');
  await expect(page.getByRole('checkbox',{name:'Use the Emotion Curve'})).toBeChecked();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(intensity).toHaveValue('95');
  await expect(page.getByRole('checkbox',{name:'Use the Emotion Curve'})).not.toBeChecked();
});

test('suggests a quiet range and removes it as one undoable edit',async ({page}) => {
  await studioProject(page,'Narration review');
  const offline = await page.evaluate(() => typeof (window.OfflineAudioContext ?? window.webkitOfflineAudioContext) === 'function');
  test.skip(!offline,'This browser does not provide an offline Web Audio decoder.');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await addTrack(page,'narration');
  const voice = tone(440,2);
  voice.writeInt16LE(32767,44+2*4000);
  voice.fill(0,44+2*8000,44+2*24000);
  await page.getByLabel('Import narration',{exact:true}).setInputFiles({name:'Voice.wav',mimeType:'audio/wav',buffer:voice});
  const row = page.locator('.multitrack-row').filter({has:page.locator('[data-track-type="narration"]')});
  await row.getByLabel('Duration (s)').fill('2');
  await row.getByRole('button',{name:'Add clip to Narration'}).click();
  const clips = row.locator('.multitrack-clip');
  await clips.first().click();
  await page.getByText('Find quiet sections',{exact:true}).click();
  await page.getByRole('button',{name:'Scan clip audio'}).click();
  await expect(page.locator('.clip-waveform')).toBeVisible();
  await expect(page.getByRole('button',{name:'Apply suggested volume'})).toBeVisible();
  await page.getByText('Review multitrack cut',{exact:true}).click();
  await page.getByRole('button',{name:'Check the timeline'}).click();
  await expect(page.getByRole('list',{name:'Cut review'})).toContainText('Source audio peaks near full scale');
  await page.getByRole('button',{name:'Preview at 0.25 seconds'}).click();
  await expect(page.locator('#scrub')).toHaveValue('0.25');
  await page.getByRole('button',{name:/Seek to quiet section/}).click();
  await expect(page.locator('#scrub')).toHaveValue('0.58');
  await page.getByRole('button',{name:/Remove quiet section/}).click();
  await expect(clips).toHaveCount(2);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(clips).toHaveCount(1);
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(clips).toHaveCount(2);
  await clips.last().focus();
  await clips.last().press('End');
  await expect(page.locator('#scrub')).toHaveValue('2');
  await clips.last().press('Home');
  await expect(page.locator('#scrub')).toHaveValue('1.42');
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  const [first,second] = backup.project.timeline.tracks.find(track => track.type === 'narration').clips;
  expect(first.length).toBeCloseTo(.58);
  expect(second.sourceStart).toBeCloseTo(1.42);
  expect(Buffer.from(await backup.project.audioAssets[0].file.arrayBuffer())).toEqual(voice);
});

test('renders a synchronized multitrack WAV with overlap, trim and mute',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Layered sound');
  const offline = await page.evaluate(() => typeof (window.OfflineAudioContext ?? window.webkitOfflineAudioContext) === 'function');
  test.skip(!offline,'This browser does not provide an offline Web Audio renderer.');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.locator('#music-volume').press('End');
  await page.locator('#duck-music').uncheck();
  await addTone(page,'music',440);
  await page.getByRole('button',{name:/music.wav at 0.00 seconds/}).click();
  await page.getByLabel('Trim start (s)',{exact:true}).fill('.05');
  await page.getByRole('button',{name:'Trim selected clip',exact:true}).click();
  await page.locator('#scrub').fill('.25');
  await addTone(page,'narration',660);
  const take = () => downloadFrom(page,'Download audio');
  const both = (await take()).bytes;
  expect(both.toString('ascii',0,4)).toBe('RIFF');
  expect(both.readUInt32LE(24)).toBe(44100);
  expect(both.readUInt32LE(40)/(44100*4)).toBeCloseTo(1.25,4);
  function rms(bytes,from,to) {
    const start = Math.ceil(from*44100);
    const end = Math.floor(to*44100);
    let power = 0;
    for (let i = start; i < end; i++) power += bytes.readInt16LE(44+4*i)**2;
    return Math.sqrt(power/(end-start));
  }
  expect(rms(both,.1,.2)).toBeGreaterThan(1000);
  expect(rms(both,.4,.6)).toBeGreaterThan(rms(both,.1,.2)*1.3);
  expect(rms(both,1.09,1.17)).toBeGreaterThan(1000);
  await page.getByRole('button',{name:'Mute Narration track 1',exact:true}).click();
  const muted = (await take()).bytes;
  expect(rms(muted,1.09,1.17)).toBe(0);
  expect(rms(muted,.4,.6)).toBeLessThan(rms(both,.4,.6));
  await page.getByText('Emotion Curve',{exact:true}).click();
  await page.getByRole('combobox',{name:'Pacing preset'}).selectOption('gentle');
  await page.getByRole('button',{name:'Apply pacing preset'}).click();
  const shaped = (await take()).bytes;
  expect(rms(shaped,.1,.2)/rms(muted,.1,.2)).toBeCloseTo(.76,1);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.getByRole('checkbox',{name:'Use the Emotion Curve'})).not.toBeChecked();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(page.getByRole('button',{name:'Mute Narration track 1',exact:true})).toHaveAttribute('aria-pressed','false');
});

test('edits an inset by pointer and keyframes and matches the PNG at the same timestamp',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Inset film');
  await addPhoto(page,'Main.png','#ff0000');
  await page.locator('#media').setInputFiles(await photo(page,'Inset.png','#0033ff'));
  await expect(page.getByRole('button',{name:'Add Inset.png to timeline',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await addTrack(page,'overlay');
  const row = page.locator('.multitrack-row').filter({has:page.locator('[data-track-type="overlay"]')});
  await row.getByLabel('Source media').selectOption({label:'Inset.png'});
  await row.getByRole('button',{name:'Add clip to Overlay'}).click();
  const chip = page.getByRole('button',{name:/Inset.png at 0.00 seconds/});
  await chip.click();
  await page.getByLabel('Layout preset').selectOption('Centered inset');
  const bounds = page.locator('#pip-bounds');
  await expect(bounds).toBeVisible();
  const dragPoint = async (locator,dx,dy) => {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+dx,box.y+box.height/2+dy,{steps:5});
    await page.mouse.up();
  };
  await dragPoint(bounds,45,0);
  await expect.poll(async () => Number(await page.getByLabel('Position X (%)',{exact:true}).inputValue())).toBeGreaterThan(2);
  await dragPoint(bounds.locator('.pip-handle').nth(3),25,16);
  await expect.poll(async () => Number(await page.getByLabel('Scale (%)',{exact:true}).inputValue())).toBeGreaterThan(50);
  await page.getByLabel('Layout preset').selectOption('Centered inset');
  await page.getByLabel('Keyframe property').selectOption('x');
  await page.getByLabel('Clip time (s)',{exact:true}).fill('0');
  await page.getByLabel('Keyframe value').fill('-25');
  await page.getByRole('button',{name:'Save keyframe',exact:true}).click();
  await page.getByRole('combobox',{name:'Keyframe',exact:true}).selectOption('');
  await page.getByLabel('Clip time (s)',{exact:true}).fill('2');
  await page.getByLabel('Keyframe value').fill('25');
  await page.getByRole('button',{name:'Save keyframe',exact:true}).click();
  await expect(chip.locator('.keyframe-marker')).toHaveCount(2);
  await page.locator('#scrub').fill('1.5');
  await expect(page.getByLabel('Position X (%)',{exact:true})).toHaveValue('12.5');
  const canvasPaint = async () => page.locator('#screen').evaluate(canvas => {
    const sample = (x,y) => Array.from(canvas.getContext('2d').getImageData(canvas.width*x,canvas.height*y,1,1).data);
    return [sample(.2,.5),sample(.61,.47),sample(.94,.5)];
  });
  await expect.poll(async () => (await canvasPaint()).map(([red,,blue]) => red > blue)).toEqual([true,false,true]);
  const png = await downloadFrom(page,'Download frame as PNG');
  const decoded = await page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,'+data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image,0,0);
    return [.2,.61,.94].map((x,i) =>
      Array.from(context.getImageData(canvas.width*x,canvas.height*(i === 1 ? .47 : .5),1,1).data));
  },png.bytes.toString('base64'));
  const preview = await canvasPaint();
  decoded.flat().forEach((channel,index) => expect(Math.abs(channel-preview.flat()[index])).toBeLessThanOrEqual(3));
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(chip.locator('.keyframe-marker')).toHaveCount(1);
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect(chip.locator('.keyframe-marker')).toHaveCount(2);
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backup.project.timeline.tracks[0].clips[0].keyframes.x.map(key => key.value)).toEqual([-25,25]);
  await page.reload();
  await expect(chip.locator('.keyframe-marker')).toHaveCount(2);
});

for (const format of ['webm','mp4']) test(`exports timestamp-based ${format} with rendered audio at the intended offset`,async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Timestamped mix');
  const supported = await page.evaluate(async format => {
    if (!window.AudioEncoder || !window.AudioData || !window.VideoEncoder || !window.VideoFrame ||
        !(window.OfflineAudioContext ?? window.webkitOfflineAudioContext)) return false;
    const aac = format === 'mp4' ? {codec:'mp4a.40.2',aac:{format:'aac'}} : {codec:'opus',opus:{frameDuration:20000}};
    const avc = format === 'mp4' ? {codec:'avc1.42001f',avc:{format:'avc'}} : {codec:'vp8'};
    return (await AudioEncoder.isConfigSupported({...aac,sampleRate:48000,numberOfChannels:2,bitrate:128000})).supported &&
      (await VideoEncoder.isConfigSupported({...avc,width:480,height:480,bitrate:1200000,framerate:30,latencyMode:'quality'})).supported;
  },format);
  test.skip(!supported,`Timestamped ${format} with audio is unavailable in this runtime.`);
  await addPhoto(page,'Backdrop.png','#cc2266');
  await page.getByLabel('Length (s)',{exact:true}).fill('2');
  await page.getByLabel('Length (s)',{exact:true}).press('Tab');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.locator('#scrub').fill('.44');
  await addTone(page,'narration',440);
  await page.getByText('Review multitrack cut',{exact:true}).click();
  await page.getByRole('button',{name:'Analyze rendered mix'}).click();
  await expect(page.locator('#mix-analysis-status')).toContainText('No sample frames reached full scale');
  await expect(page.locator('#mix-analysis-status')).toContainText('dBTP');
  await expect(page.getByRole('button',{name:/Seek to peak at/})).toBeVisible();
  await page.locator('#resolution').selectOption('480');
  await page.locator('#ratio').selectOption('square');
  await page.locator('#export-timing').selectOption('timestamp');
  if (format === 'mp4') await page.locator('#video-format').selectOption(format);
  const [{bytes,name}] = await Promise.all([
    downloadFrom(page,'Download video'),
    expect(page.locator('#status')).toContainText('Timestamp-based',{timeout:15000})
  ]);
  expect(name.endsWith('.'+format)).toBe(true);
  expect(bytes.includes(Buffer.from(format === 'mp4' ? 'mp4a' : 'A_OPUS'))).toBe(true);
  const [pixel] = format === 'mp4' ? await timestampedMp4Pixels(page,bytes,[.8]) :
    await outputPixels(page,bytes,[[.5,.5]],'video/webm',.8);
  expect(pixel[0]-pixel[1]).toBeGreaterThan(80);
  const audio = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64),character => character.charCodeAt(0));
    const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
    const context = new Offline(1,1,48000);
    const decoded = await context.decodeAudioData(bytes.buffer);
    const data = decoded.getChannelData(0);
    const rms = (start,end) => {
      const samples = data.subarray(Math.round(start*48000),Math.round(end*48000));
      return Math.sqrt(samples.reduce((sum,value) => sum+value*value,0)/samples.length);
    };
    return {duration:decoded.duration,before:rms(.25,.40),sound:rms(.46,.52),after:rms(1.6,1.8)};
  },bytes.toString('base64'));
  expect(Math.abs(audio.duration-2)).toBeLessThan(.022);
  expect(audio.before).toBeLessThan(.015);
  expect(audio.sound).toBeGreaterThan(.04);
  expect(audio.after).toBeLessThan(.015);
});

test('records a multitrack video with an audio stream and selected output dimensions',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Recorded layers');
  const canRecord = await page.evaluate(() => typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    ['video/mp4','video/webm;codecs=vp8,opus','video/webm'].some(type => window.MediaRecorder?.isTypeSupported(type)));
  test.skip(!canRecord,'Canvas video and audio recording unavailable on this browser.');
  await addPhoto(page,'Backdrop.png','#cc2266');
  await page.getByLabel('Length (s)',{exact:true}).fill('1');
  await page.getByLabel('Length (s)',{exact:true}).press('Tab');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await addTone(page,'music',440);
  await addTrack(page,'text');
  await page.locator('#multitrack-lanes').getByLabel('Title',{exact:true}).fill('A finished cut');
  const row = page.locator('.multitrack-row').filter({has:page.locator('[data-track-type="text"]')});
  await row.getByLabel('Duration (s)').fill('1');
  await row.getByRole('button',{name:'Add clip to Text'}).click();
  await page.locator('#resolution').selectOption('480');
  await page.locator('#ratio').selectOption('square');
  await page.locator('#export-timing').selectOption('timestamp');
  const diagnostics = [];
  page.on('pageerror',error => diagnostics.push('page error: ' + error.message));
  await page.evaluate(() => {
    const Recorder = window.MediaRecorder;
    Object.defineProperty(window,'AudioEncoder',{configurable:true,value:undefined});
    window.recordedAudio = [];
    window.exportLifecycle = [];
    const add = (...event) => window.exportLifecycle.push(event);
    const Context = window.AudioContext;
    const resume = Context.prototype.resume;
    const decode = Context.prototype.decodeAudioData;
    Context.prototype.resume = async function(...args) {
      add('audio resume requested',this.state);
      const result = await resume.apply(this,args);
      add('audio resumed',this.state,this.currentTime);
      return result;
    };
    Context.prototype.decodeAudioData = async function(...args) {
      add('audio decode started');
      const result = await decode.apply(this,args);
      add('audio decoded',result.duration);
      return result;
    };
    window.MediaRecorder = class extends Recorder {
      constructor(stream,options) {
        add('recorder requested',options.mimeType,stream.getAudioTracks().length);
        super(stream,options);
        window.recordedAudio.push(stream.getAudioTracks().length);
        for (const kind of ['start','dataavailable','error','stop']) {
          this.addEventListener(kind,event => add(kind,this.state,event.data?.size ?? event.error?.name));
        }
      }
      start(...args) {
        add('recorder start called',this.state);
        return super.start(...args);
      }
      stop() {
        add('recorder stop called',this.state);
        return super.stop();
      }
    };
    const status = document.getElementById('status');
    new MutationObserver(() => add('status',status.textContent)).observe(status,{childList:true});
    document.getElementById('download').addEventListener('click',event =>
      add('download click',event.currentTarget.download));
  });
  let video;
  try {
    const [download] = await Promise.all([
      page.waitForEvent('download',{timeout:20000}),
      page.getByRole('button',{name:'Download video',exact:true}).click()
    ]);
    video = {name:download.suggestedFilename(),bytes:await readFile(await download.path())};
  } catch (error) {
    const lifecycle = await page.evaluate(() => window.exportLifecycle);
    throw new Error('Multitrack export did not download. ' + JSON.stringify({lifecycle,diagnostics}),{cause:error});
  }
  expect(video.name).toMatch(/\.(mp4|webm)$/);
  expect(video.bytes.length).toBeGreaterThan(500);
  await expect(page.locator('#status')).toContainText('480 × 480 px');
  await expect(page.locator('#status')).toContainText('Real-time fallback');
  expect(await page.evaluate(() => window.recordedAudio.at(-1))).toBe(1);
});

test('a suspended audio engine times out and can be cancelled without locking Studio',async ({page}) => {
  await studioProject(page,'Suspended output');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await addTone(page,'music',440);
  await page.evaluate(() => {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    window.AudioContext = class {
      resume() { return new Promise(() => {}); }
      close() { return Promise.resolve(); }
    };
    window.restoreExportAudio = () => { window.AudioContext = Context; };
  });
  const exportButton = page.getByRole('button',{name:'Download video',exact:true});
  await exportButton.click();
  await expect(page.locator('#status')).toHaveText('Starting audio output…');
  await page.getByRole('button',{name:'Cancel export',exact:true}).click();
  await expect(page.locator('#status')).toHaveText('Multitrack operation cancelled.');
  await expect(exportButton).toBeEnabled();
  await exportButton.click();
  await expect(page.locator('#status')).toContainText('Audio output did not start.',{timeout:8000});
  await expect(exportButton).toBeEnabled();
  await page.evaluate(() => window.restoreExportAudio());
});

test('restarts a failed recording from the beginning and releases capture tracks after cancellation',async ({page,browserName}) => {
  test.setTimeout(90000);
  await page.addInitScript(failWithError => {
    window.captureChecks = {formats:[],stopped:0,firstFrame:[]};
    const animationFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => {
      const rendering = document.getElementById('stop-render');
      // Leave the cancellation attempts active until the test sends their stop event.
      if (window.captureChecks.formats.length >= 3 && rendering && !rendering.hidden) return -1;
      return animationFrame(callback);
    };
    HTMLCanvasElement.prototype.captureStream = () => {
      const track = {requestFrame() {},stop() { window.captureChecks.stopped++; }};
      return {getTracks:() => [track],getVideoTracks:() => [track]};
    };
    window.MediaRecorder = class {
      static isTypeSupported(type) { return type.startsWith('video/'); }
      constructor(_stream,{mimeType}) {
        this.state = 'inactive';
        this.mimeType = mimeType;
        this.index = window.captureChecks.formats.push(mimeType);
      }
      start() {
        this.state = 'recording';
        const canvas = document.getElementById('screen');
        const [red,,blue] = canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data;
        window.captureChecks.firstFrame.push(red > blue);
        if (this.index === 1 && failWithError) queueMicrotask(() => {
          this.state = 'inactive';
          this.onerror();
        });
      }
      stop() {
        this.state = 'inactive';
        queueMicrotask(() => {
          this.ondataavailable({data:new Blob(this.index === 1 ? [] : ['encoded data'])});
          this.onstop();
        });
      }
    };
  },browserName === 'firefox');
  await studioProject(page,'Retry film');
  await addPhoto(page,'Retry.png','#cc2266');
  await addPhoto(page,'Later.png','#2244ff');
  const lengths = page.getByLabel('Length (s)',{exact:true});
  for (let index = 0; index < 2; index++) {
    await lengths.nth(index).fill('.8');
    await lengths.nth(index).press('Tab');
  }
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.locator('#scrub').fill('1.2');
  const video = await downloadFrom(page,'Download video');
  expect(video.name).toMatch(/\.webm$/);
  expect(await page.evaluate(() => window.captureChecks)).toEqual({
    formats:['video/mp4','video/webm;codecs=vp8'],stopped:2,firstFrame:[true,true]
  });
  await page.getByRole('button',{name:'Download video',exact:true}).click();
  await expect.poll(() => page.evaluate(() => window.captureChecks.formats.length)).toBe(3);
  await page.getByRole('button',{name:'Cancel export',exact:true}).click();
  await expect(page.locator('#status')).toHaveText('Multitrack operation cancelled.');
  expect(await page.evaluate(() => window.captureChecks.stopped)).toBe(3);
  await expect(page.getByRole('button',{name:'Download video',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Download video',exact:true}).click();
  await expect.poll(() => page.evaluate(() => window.captureChecks.formats.length)).toBe(4);
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#status')).toHaveText('Keep the Studio visible while rendering.');
  expect(await page.evaluate(() => window.captureChecks.stopped)).toBe(4);
});

function previewPixels(page,points) {
  return page.locator('#screen').evaluate((canvas,samples) =>
    samples.map(([x,y]) => Array.from(canvas.getContext('2d').getImageData(canvas.width*x,canvas.height*y,1,1).data)),points);
}

async function timestampedMp4Pixels(page,bytes,times) {
  // Read the encoded timeline directly. A paused HTML video in headless WebKit
  // can expose an empty Canvas image even when the H.264 packets decode correctly.
  const media = new Input({source:new BufferSource(bytes),formats:[new Mp4InputFormat()]});
  try {
    const track = await media.getPrimaryVideoTrack();
    const config = await track.getDecoderConfig();
    const packets = [];
    for await (const packet of new EncodedPacketSink(track).packets()) {
      packets.push({timestamp:packet.microsecondTimestamp,type:packet.type,data:Array.from(packet.data)});
    }
    const description = Array.from(new Uint8Array(config.description));
    return await page.evaluate(async ({config,packets,times}) => {
      const results = times.map(time => ({timestamp:time*1e6,distance:Infinity,pixel:null}));
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const context = canvas.getContext('2d',{willReadFrequently:true});
      let failure;
      const decoder = new VideoDecoder({output(frame) {
        try {
          for (const result of results) {
            const distance = Math.abs(result.timestamp-frame.timestamp);
            if (distance >= result.distance || distance > 18000) continue;
            context.clearRect(0,0,16,16);
            context.drawImage(frame,0,0,16,16);
            result.pixel = Array.from(context.getImageData(8,8,1,1).data);
            result.distance = distance;
          }
        } catch (error) { failure = error; }
        finally { frame.close(); }
      },error(error) { failure = error; }});
      try {
        decoder.configure({...config,description:Uint8Array.from(config.description)});
        for (const packet of packets) decoder.decode(new EncodedVideoChunk({...packet,data:Uint8Array.from(packet.data)}));
        await decoder.flush();
        if (failure) throw failure;
        if (results.some(result => !result.pixel)) throw new Error('No decoded MP4 frame at the requested timestamp.');
        return results.map(result => result.pixel);
      } finally { if (decoder.state !== 'closed') decoder.close(); }
    },{config:{...config,description},packets,times});
  } finally { media.dispose(); }
}

async function outputPixels(page,bytes,points,format = 'image/png',time = 0) {
  return page.evaluate(async ({data,points,format,time}) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data),character => character.charCodeAt(0))],
      {type:format}));
    const isVideo = format.startsWith('video/');
    const visual = isVideo ? document.createElement('video') : new Image();
    const webkit = isVideo && /AppleWebKit/.test(navigator.userAgent) && !/Chrom(?:e|ium)/.test(navigator.userAgent);
    if (webkit) {
      visual.className = 'multitrack-decoder';
      visual.muted = true;
      visual.playsInline = true;
      document.body.append(visual);
    }
    const ready = event => new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(new Error('Output did not decode in time.')),8000);
      visual.addEventListener(event,() => { clearTimeout(timer); resolve(); },{once:true});
      visual.addEventListener('error',() => { clearTimeout(timer); reject(visual.error ?? new Error('Output did not decode.')); },{once:true});
    });
    try {
      const loaded = ready(isVideo ? 'loadeddata' : 'load');
      visual.src = url;
      await loaded;
      if (isVideo && time) {
        const sought = ready('seeked');
        visual.currentTime = time;
        await sought;
        if (webkit) {
          // WebKit can complete a paused seek before the requested frame reaches Canvas.
          const frame = visual.requestVideoFrameCallback && new Promise(resolve => {
            let callback;
            const finish = () => {
              clearTimeout(timer);
              visual.cancelVideoFrameCallback?.(callback);
              resolve();
            };
            const next = (_,metadata) => {
              if (Math.abs(metadata.mediaTime-time) < .15) finish();
              else callback = visual.requestVideoFrameCallback(next);
            };
            const timer = setTimeout(finish,650);
            callback = visual.requestVideoFrameCallback(next);
          });
          await visual.play();
          if (frame) await frame;
          else await ready('timeupdate');
          visual.pause();
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = visual.videoWidth || visual.width;
      canvas.height = visual.videoHeight || visual.height;
      const context = canvas.getContext('2d');
      context.drawImage(visual,0,0);
      return points.map(([x,y]) => Array.from(context.getImageData(canvas.width*x,canvas.height*y,1,1).data));
    } finally {
      visual.removeAttribute('src');
      if (isVideo) { visual.pause(); visual.load(); visual.remove(); }
      URL.revokeObjectURL(url);
    }
  },{data:bytes.toString('base64'),points,format,time});
}

test('edits rectangle and ellipse masks, preserves feathered PiP pixels, and restores a named version',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Feathered layers');
  await addPhoto(page,'Base.png','#ff2222');
  await page.locator('#media').setInputFiles(await photo(page,'Top.png','#2222ff'));
  await expect(page.getByRole('button',{name:'Add Top.png to timeline',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await addTrack(page,'overlay');
  const lane = page.locator('.multitrack-row').filter({has:page.locator('[data-track-type="overlay"]')});
  await lane.getByLabel('Source media').selectOption({label:'Top.png'});
  await lane.getByRole('button',{name:'Add clip to Overlay'}).click();
  await page.getByRole('button',{name:/Top.png at 0.00 seconds/}).click();
  await page.getByText('Mask',{exact:true}).click();
  const shape = page.getByRole('combobox',{name:'Mask shape',exact:true});
  await shape.selectOption('rectangle');
  const set = async (name,value) => {
    const field = page.getByRole('spinbutton',{name,exact:true});
    await field.fill(value);
    await field.press('Tab');
  };
  await set('Mask width (%)','60');
  await set('Mask height (%)','60');
  const blueCorner = async () => {
    const [[red,,blue]] = await previewPixels(page,[[.23,.23]]);
    return blue > red;
  };
  await expect.poll(blueCorner).toBe(true);
  await shape.selectOption('ellipse');
  await expect.poll(blueCorner).toBe(false);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect.poll(blueCorner).toBe(true);
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await expect.poll(blueCorner).toBe(false);
  await shape.selectOption('rectangle');
  await set('Feather (%)','25');
  await expect.poll(async () => {
    const [[red,,blue]] = await previewPixels(page,[[.235,.5]]);
    return red > 65 && blue > 65;
  }).toBe(true);
  await set('Mask rotation (°)','12');
  await set('Position X (%)','10');
  const bounds = page.locator('#pip-bounds.pip-mask');
  await bounds.scrollIntoViewIfNeeded();
  const box = await bounds.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+22,box.y+box.height/2,{steps:4});
  await page.mouse.up();
  const maskX = page.getByRole('spinbutton',{name:'Mask X (%)',exact:true});
  await expect.poll(async () => Number(await maskX.inputValue())).toBeGreaterThan(1);
  await set('Scale (%)','75');
  const points = [[.13,.5],[.38,.5],[.63,.5],[.91,.5]];
  const png = await downloadFrom(page,'Download frame as PNG');
  const expected = (await previewPixels(page,points)).flat();
  (await outputPixels(page,png.bytes,points)).flat().forEach((value,index) =>
    expect(Math.abs(value-expected[index])).toBeLessThanOrEqual(5));
  await page.getByText('Version history',{exact:true}).click();
  await page.getByLabel('Version name',{exact:true}).fill('Feathered mask');
  await page.getByRole('button',{name:'Save version',exact:true}).click();
  const restore = page.getByRole('button',{name:'Restore Feathered mask',exact:true});
  await expect(restore).toBeVisible();
  await shape.selectOption('');
  await restore.click();
  await expect(page.getByRole('button',{name:/Top.png at 0.00 seconds/})).toBeVisible();
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backup.project.timeline.tracks[0].clips[0].mask).toMatchObject({shape:'rectangle',feather:25,rotation:12});
  expect(backup.versions.some(version => version.label === 'Feathered mask')).toBe(true);
});

function fixtureCapabilities(page,fixture) {
  return page.evaluate(async data => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data),value => value.charCodeAt(0))],{type:'video/webm'}));
    let timer;
    let source;
    try {
      source = await new Promise(resolve => {
        video.onloadeddata = () => resolve(true);
        video.onerror = () => resolve(false);
        timer = setTimeout(() => resolve(false),5000);
        video.src = url;
      });
    } finally {
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
    return {source,capture:typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
      ['video/mp4','video/webm;codecs=vp8','video/webm'].some(type => window.MediaRecorder?.isTypeSupported(type))};
  },fixture.toString('base64'));
}

test('seeks a reversed speed ramp through preview, masked video export, and a portable backup',async ({page}) => {
  test.setTimeout(90000);
  await studioProject(page,'Reverse and ramp');
  const fixture = await readFile(new URL('../fixtures/red-blue.webm',import.meta.url));
  const capabilities = await fixtureCapabilities(page,fixture);
  test.skip(!capabilities.source,'This runtime cannot decode the generated VP9 source fixture.');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.locator('#media').setInputFiles({
    name:'Red then blue.webm',mimeType:'video/webm',buffer:fixture
  });
  await page.getByRole('button',{name:'Add Red then blue.webm to timeline',exact:true}).click();
  await page.getByRole('button',{name:/Red then blue.webm at 0.00 seconds/}).click();
  await page.getByText('Playback and speed',{exact:true}).click();
  const reverse = page.getByRole('checkbox',{name:'Reverse video',exact:true});
  await reverse.check();
  await expect(page.getByText('Source audio is muted for this clip.',{exact:false})).toBeVisible();
  await page.getByRole('combobox',{name:'Speed ramp preset',exact:true}).selectOption('slow-fast-slow');
  await page.getByText('Custom speed points',{exact:true}).click();
  await page.getByRole('textbox',{name:'Speed points (timeline %, speed ×)',exact:true}).fill('0, 0.5\n100, 1.5');
  await page.getByRole('button',{name:'Apply speed points',exact:true}).click();
  const blueCenter = async () => {
    const [[red,,blue]] = await previewPixels(page,[[.5,.5]]);
    return blue > red;
  };
  await page.locator('#scrub').fill('.2');
  await expect.poll(blueCenter).toBe(true);
  await page.locator('#scrub').fill('1.7');
  await expect.poll(blueCenter).toBe(false);
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await page.getByText('Mask',{exact:true}).click();
  await page.getByRole('combobox',{name:'Mask shape',exact:true}).selectOption('rectangle');
  const outsideAndCenter = [[.08,.5],[.5,.5]];
  if (capabilities.capture) {
    await page.locator('#resolution').selectOption('480');
    const [download] = await Promise.all([
      page.waitForEvent('download',{timeout:20000}),
      page.getByRole('button',{name:'Download video',exact:true}).click()
    ]);
    const bytes = await readFile(await download.path());
    const format = download.suggestedFilename().endsWith('.webm') ? 'video/webm' : 'video/mp4';
    const [edge,center] = await outputPixels(page,bytes,outsideAndCenter,format,.25);
    expect(center[2]-center[0]).toBeGreaterThan(45);
    expect(edge[2]).toBeLessThan(78);
  }
  const originalUrl = page.url();
  const file = await downloadBackup(page);
  const backup = await readBackup(new Blob([file.bytes]));
  expect(backup.project.timeline.tracks[0].clips[0]).toMatchObject({
    reverse:true,speedCurve:{points:[[0,.5],[1,1.5]]},mask:{shape:'rectangle'}
  });
  expect(Buffer.from(await backup.project.media[0].file.arrayBuffer())).toEqual(fixture);
  await page.goto('/projects.html');
  await expect(page.getByRole('button',{name:'Import backup',exact:true})).toBeEnabled();
  await page.locator('#backup-file').setInputFiles({name:file.name,mimeType:'application/octet-stream',buffer:file.bytes});
  await page.waitForURL(/studio\.html\?project=/);
  expect(page.url()).not.toBe(originalUrl);
  await page.getByRole('button',{name:/Red then blue.webm at 0.00 seconds/}).click();
  await page.locator('#scrub').fill('.2');
  await expect.poll(blueCenter).toBe(true);
});

async function proxyProject(page,title) {
  await studioProject(page,title);
  const fixture = await readFile(new URL('../fixtures/red-blue.webm',import.meta.url));
  const {source} = await fixtureCapabilities(page,fixture);
  test.skip(!source,'This runtime cannot decode the generated VP9 source fixture.');
  await page.getByRole('button',{name:'Open multitrack editor'}).click();
  await page.locator('#media').setInputFiles({name:'Proxy source.webm',mimeType:'video/webm',buffer:fixture});
  await page.getByRole('button',{name:'Add Proxy source.webm to timeline',exact:true}).click();
  await page.getByText('Preview Performance',{exact:true}).click();
  await page.getByRole('combobox',{name:'Preview quality',exact:true}).selectOption('performance');
  return fixture;
}

test('generates and restores local proxies while preserving originals, edits and backup bytes',async ({page}) => {
  test.setTimeout(90000);
  const fixture = await proxyProject(page,'Disposable proxy');
  await page.getByRole('button',{name:'Generate proxies',exact:true}).click();
  await expect(page.locator('#proxy-status')).toContainText('1 ready.',{timeout:30000});
  await expect(page.locator('#proxy-usage')).toContainText('1 cached');
  const info = await page.evaluate(() => new Promise((resolve,reject) => {
    const opening = indexedDB.open('clipmochi-preview-cache');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(['entries','frames']);
      const request = tx.objectStore('entries').getAll();
      request.onsuccess = () => {
        const entry = request.result[0];
        const frames = tx.objectStore('frames').get(entry.key);
        frames.onsuccess = () => {
          const {data,ends} = frames.result;
          resolve({
            timing:[entry.duration,entry.fps,ends.length,entry.width,entry.height],
            packed:data instanceof ArrayBuffer && data.byteLength === entry.bytes && ends.at(-1) === entry.bytes,
            jpegFrames:[0,...ends.slice(0,-1)].every(offset =>
              new DataView(data,offset,2).getUint16(0) === 0xffd8)
          });
        };
      };
      tx.oncomplete = () => db.close();
    };
  }));
  expect(info).toEqual({timing:[2,15,30,96,54],packed:true,jpegFrames:true});

  await page.getByRole('button',{name:/Proxy source.webm at 0.00 seconds/}).click();
  await page.getByText('Playback and speed',{exact:true}).click();
  await page.getByRole('checkbox',{name:'Reverse video',exact:true}).check();
  await page.getByRole('combobox',{name:'Speed ramp preset',exact:true}).selectOption('slow-fast-slow');
  await page.getByText('Mask',{exact:true}).click();
  await page.getByRole('combobox',{name:'Mask shape',exact:true}).selectOption('ellipse');
  const scrub = page.locator('#scrub');
  const centerColor = async () => {
    const [[red,,blue]] = await previewPixels(page,[[.5,.5]]);
    return blue-red;
  };
  await scrub.fill('.25');
  const points = [[.05,.5],[.5,.5]];
  await expect.poll(async () => {
    const [edge,center] = await previewPixels(page,points);
    return center[2]-center[0] > 50 && edge[2] < 60;
  }).toBe(true);
  const preview = (await previewPixels(page,points)).flat();
  const png = await downloadFrom(page,'Download frame as PNG');
  const original = (await outputPixels(page,png.bytes,points)).flat();
  original.forEach((value,index) => expect(Math.abs(value-preview[index])).toBeLessThanOrEqual(24));
  const backup = await readBackup(new Blob([(await downloadBackup(page)).bytes]));
  expect(backup.project.timeline.tracks[0].clips[0]).toMatchObject({reverse:true,mask:{shape:'ellipse'}});
  expect(Buffer.from(await backup.project.media[0].file.arrayBuffer())).toEqual(fixture);
  expect(Object.keys(backup.project.media[0]).some(key => /proxy|frames/.test(key))).toBe(false);
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.');
  await page.addInitScript(() => {
    const native = globalThis.createImageBitmap;
    const nativeDecode = HTMLImageElement.prototype.decode;
    const track = image => {
      if (image.naturalWidth === 96 || image.width === 96) window.decodedProxy = true;
      return image;
    };
    if (native) globalThis.createImageBitmap = (...args) => native.apply(globalThis,args).then(track);
    HTMLImageElement.prototype.decode = function() {
      return nativeDecode.call(this).then(() => { if (this.src.startsWith('blob:')) track(this); });
    };
  });
  await page.reload();
  await page.getByText('Preview Performance',{exact:true}).click();
  await expect(page.locator('#proxy-usage')).toContainText('1 cached');
  await expect(page.getByRole('combobox',{name:'Preview quality',exact:true})).toHaveValue('performance');
  await scrub.fill('.25');
  await expect.poll(() => page.evaluate(() => window.decodedProxy === true)).toBe(true);
  await expect.poll(centerColor).toBeGreaterThan(50);
  await page.getByRole('button',{name:'Clear proxy cache',exact:true}).click();
  await expect(page.locator('#proxy-status')).toHaveText('Preview caches cleared.');
  await expect(page.locator('#proxy-usage')).toContainText('0 cached');
  await scrub.fill('1.7');
  await expect.poll(centerColor).toBeLessThan(-50);
  await scrub.fill('.25');
  await expect.poll(centerColor).toBeGreaterThan(50);
});

test('cancels a stalled proxy encoder and reports cache quota errors without blocking editing',async ({page}) => {
  test.setTimeout(90000);
  await proxyProject(page,'Proxy recovery');
  await page.evaluate(() => {
    window.nativeProxyEncoding = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(...args) {
      if (args[1] === 'image/jpeg') {
        window.reachedProxyEncoding = true;
        return;
      }
      return window.nativeProxyEncoding.apply(this,args);
    };
  });
  const generate = page.getByRole('button',{name:'Generate proxies',exact:true});
  await generate.click();
  await expect.poll(() => page.evaluate(() => window.reachedProxyEncoding)).toBe(true);
  await page.getByRole('button',{name:'Cancel generation',exact:true}).click();
  await expect(page.locator('#proxy-status')).toContainText('Generation stopped.');
  await expect(page.locator('#proxy-usage')).toContainText('0 cached');
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = window.nativeProxyEncoding;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(...args) {
      if (this.transaction.db.name === 'clipmochi-preview-cache') throw new DOMException('Simulated quota','QuotaExceededError');
      return put.apply(this,args);
    };
  });
  await generate.click();
  await expect(page.locator('#proxy-status')).toContainText('Browser storage is full.',{timeout:30000});
  await expect(generate).toBeEnabled();
  await page.locator('#scrub').fill('1.5');
  await expect.poll(async () => {
    const [[red,,blue]] = await previewPixels(page,[[.5,.5]]);
    return blue-red > 50;
  }).toBe(true);
});

test('persists and backs up a 32 MiB original',async ({page,browserName},info) => {
  test.setTimeout(90000);
  await studioProject(page,'Storage evaluation');
  const source = await photo(page,'Large.png','#afa1ff');
  const size = 32*1024*1024;
  const bytes = Buffer.concat([source.buffer,randomBytes(size-source.buffer.length)]);
  const path = info.outputPath(source.name);
  await writeFile(path,bytes);
  const started = performance.now();
  await page.locator('#media').setInputFiles(path);
  await page.getByRole('button',{name:'Add Large.png to timeline',exact:true}).click({timeout:30000});
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.',{timeout:30000});
  const saved = performance.now();
  await page.reload();
  await expect(page.locator('#timeline > li')).toHaveCount(1,{timeout:20000});
  const reopened = performance.now();
  const title = page.getByLabel('Project title',{exact:true});
  await title.fill('Storage evaluation edited');
  await title.press('Tab');
  await expect(page.locator('#save-status')).toHaveText('Saved on this device.',{timeout:30000});
  const edited = performance.now();
  const backup = await downloadBackup(page);
  const packed = await readBackup(new Blob([backup.bytes]));
  const file = packed.project.media[0].file;
  expect(file.size).toBe(size);
  expect(Buffer.from(await file.slice(-32).arrayBuffer())).toEqual(bytes.subarray(-32));
  console.log(`${browserName} 32 MiB: import + save ${Math.round(saved-started)} ms, reopen ${Math.round(reopened-saved)} ms, metadata edit ${Math.round(edited-reopened)} ms, backup ${Math.round(performance.now()-edited)} ms`);
});
