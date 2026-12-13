import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {expect,test} from '@playwright/test';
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
  await expect(page.getByRole('button',{name:'Download video',exact:true})).toBeDisabled();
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
  await page.locator('#backup-file').setInputFiles({name:backup.name,mimeType:'application/octet-stream',buffer:backup.bytes});
  await page.waitForURL(/studio\.html\?project=/);
  expect(page.url()).not.toBe(original);
  await expect(page.locator('.multitrack-clip')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Mute Music track 1'})).toHaveAttribute('aria-pressed','true');
  await page.getByText('Version history',{exact:true}).click();
  await page.getByRole('button',{name:'Restore With music',exact:true}).click();
  await expect(page.getByRole('button',{name:'Mute Music track 1'})).toHaveAttribute('aria-pressed','false');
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
