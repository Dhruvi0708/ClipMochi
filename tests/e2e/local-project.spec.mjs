import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';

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
  expect(frame.name).toBe('Weekend film-thumbnail.png');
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
  expect(backup.name).toBe('Backup film.clipmochi');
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
  expect(backup.name).toBe('Rescue this edit.clipmochi');
});
