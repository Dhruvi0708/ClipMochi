import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

const path = relative => fileURLToPath(new URL(relative,import.meta.url));

export default defineConfig({
  root:path('./dist'),
  base:'./',
  publicDir:false,
  worker:{format:'es'},
  build:{
    outDir:path('./outputs/web'),
    emptyOutDir:true,
    rolldownOptions:{
      input:{
        home:path('./dist/index.html'),
        studio:path('./dist/studio.html'),
        projects:path('./dist/projects.html')
      }
    }
  },
  plugins:[{
    name:'clipmochi-classic-assets',
    apply:'build',
    async generateBundle() {
      for (const fileName of ['opening.js','vendor/LICENSE']) {
        this.emitFile({type:'asset',fileName,source:await readFile(path('./dist/' + fileName))});
      }
      this.emitFile({type:'asset',fileName:'vendor/mediabunny-LICENSE',
        source:await readFile(path('./node_modules/mediabunny/LICENSE'))});
    }
  }]
});
