import {archiveProject,createProject,listProjects,studioLink} from './projects-store.mjs';

const byId = id => document.getElementById(id);
const list = byId('project-list');
const status = byId('project-status');
const date = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
let projects = [];
let busy = false;

function action(label,handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button secondary';
  button.textContent = label;
  button.disabled = busy;
  button.addEventListener('click',handler);
  return button;
}

function render() {
  const search = byId('find-project').value.trim().toLowerCase();
  const archived = byId('archived-projects').checked;
  const matches = projects.filter(project => project.archived === archived && project.title.toLowerCase().includes(search));
  list.replaceChildren();
  byId('create-project').disabled = busy;
  for (const project of matches) {
    const card = document.createElement('li');
    const title = document.createElement('h2');
    title.textContent = project.title;
    const details = document.createElement('p');
    details.textContent = project.assets + (project.assets === 1 ? ' file' : ' files') +
      ' · ' + project.duration.toFixed(1) + ' s';
    const saved = document.createElement('p');
    saved.className = 'hint';
    saved.textContent = project.updatedAt ? 'Edited ' + date.format(project.updatedAt) : 'Saved in this browser';
    const controls = document.createElement('div');
    controls.className = 'project-card-actions';
    if (!archived) {
      const open = document.createElement('a');
      open.className = 'button primary';
      open.href = studioLink(project.id);
      open.textContent = 'Open';
      open.setAttribute('aria-label','Open ' + project.title);
      controls.append(open,action('Duplicate',() => void change(() => createProject(project.id),true)));
    }
    controls.append(action(archived ? 'Restore' : 'Archive',() => void change(async () => {
      await archiveProject(project.id,!archived);
      status.textContent = archived ? 'Project restored.' : 'Project archived. You can restore it later.';
    })));
    card.append(title,details,saved,controls);
    list.append(card);
  }
  if (!matches.length && !busy && !status.textContent) {
    status.textContent = search ? 'No projects match that title.' :
      archived ? 'No archived projects.' : 'Start a new project or open Studio to make your first film.';
  }
}

async function change(operation,open = false) {
  if (busy) return;
  busy = true;
  status.textContent = '';
  render();
  try {
    const result = await operation();
    if (open) location.href = studioLink(result);
    else projects = (await listProjects()).sort((a,b) => b.updatedAt-a.updatedAt);
  } catch (error) {
    status.textContent = error.message || 'Could not open the local project library.';
  } finally {
    busy = false;
    render();
  }
}

byId('create-project').addEventListener('click',() => void change(() => createProject(),true));
for (const id of ['find-project','archived-projects']) {
  byId(id).addEventListener('input',() => { status.textContent = ''; render(); });
}
await change(async () => {});
