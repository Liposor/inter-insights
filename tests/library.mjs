import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc } from 'firebase/firestore';

const base = 'http://127.0.0.1:5173/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const title = 'Teste de organização ' + Date.now();
const folderName = 'Pasta temporária ' + Date.now();
let createdFolder;
let createdSurvey;
const page = await browser.newPage({ reducedMotion: 'reduce' });
try {
  await page.goto(base);
  await page.getByLabel('E-mail').fill('admin@inter.exemplo');
  await page.getByLabel('Senha').fill('InterLocal2026!');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.getByRole('navigation',{name:'Menu administrativo'}).getByRole('link',{name:'Pesquisas',exact:true}).click();
  await page.getByRole('button',{name:'Nova pasta'}).waitFor();
  const { sid, lid } = await page.evaluate(async title => {
    const repo = await import('/src/repository.ts');
    const { auth } = await import('/src/firebase.ts');
    const sid = await repo.saveSurvey({title,description:'Coleta de teste',mode:'classic',opening:false,
      questions:[{id:'nota',kind:'nps',title:'Sua nota',options:[],required:true,condition:null}]},auth.currentUser.uid);
    const lid = await repo.publishSurvey(sid,'Teste local',1);
    await repo.submitResponse(await repo.publicSurvey(lid),{nota:9},5000);
    return {sid,lid};
  },title);
  createdSurvey = sid;
  await page.reload();
  await page.getByRole('button',{name:'Nova pasta'}).click();
  await page.getByLabel('Nome da pasta').fill(folderName);
  await page.getByRole('button',{name:'Criar pasta'}).click();
  await page.getByRole('button',{name:folderName,exact:true}).waitFor();
  createdFolder = await page.evaluate(async name => (await (await import('/src/repository.ts')).folders()).find(f => f.name === name).id,folderName);
  await page.getByRole('button',{name:'Todas',exact:true}).click();
  const row = page.getByRole('row').filter({has:page.getByRole('link',{name:title,exact:true})});
  await row.getByRole('link',{name:title,exact:true}).click();
  await page.getByRole('link',{name:'Configurações e versões'}).click();
  await page.getByLabel('Pasta',{exact:true}).selectOption({label:folderName});
  await page.getByLabel('Meta de respostas').fill('1');
  await page.getByLabel('Encerramento automático').fill('2020-01-01T12:00');
  await page.getByRole('button',{name:'Salvar configurações'}).click();
  await page.getByRole('heading',{name:'Coleta · Encerrada'}).waitFor();
  const guest = await browser.newPage({ reducedMotion: 'reduce' });
  await guest.goto(base+'#/p/'+lid);
  await guest.getByRole('heading',{name:'Pesquisa indisponível'}).waitFor();
  await page.getByLabel('Encerramento automático').fill('2099-12-31T12:00');
  await page.getByRole('button',{name:'Salvar configurações'}).click();
  await page.getByRole('heading',{name:'Coleta · Ativa'}).waitFor();
  await guest.reload(); await guest.getByRole('button',{name:'Iniciar pesquisa'}).waitFor();
  await page.getByRole('button',{name:'Encerrar agora'}).click();
  await page.getByRole('button',{name:'Reabrir coleta'}).click();
  await page.getByRole('heading',{name:'Coleta · Ativa'}).waitFor();
  await page.getByRole('button',{name:'Registrar versão atual'}).click();
  await page.getByText('Versão 2 · '+title,{exact:false}).waitFor();
  await page.goto(base+'#/');
  await page.locator('.goal-list>div').filter({hasText:title}).getByText(/100% · Meta atingida/).waitFor();
  await page.goto(base+'#/pesquisas');
  await page.getByRole('button',{name:folderName,exact:true}).click();
  await row.getByRole('button',{name:'Compartilhar'}).click();
  assert.equal(await page.getByLabel('Endereço público').inputValue(),base+'#/p/'+lid);
  await row.getByRole('link',{name:'Ver resultados'}).click();
  await page.getByRole('heading',{name:'Distribuição das respostas'}).waitFor();
  await page.getByLabel('Versão publicada').selectOption({index:1});
  await page.locator('section').filter({has:page.getByRole('heading',{name:'Distribuição das respostas'})}).getByText('9',{exact:true}).waitFor();
  const settings = base+'#/pesquisas/'+sid+'/ajustes';
  async function bin() {
    await page.goto(settings);
    await page.getByRole('button',{name:'Mover para a lixeira'}).click();
    await page.getByRole('button',{name:'Lixeira',exact:true}).click();
    return page.locator('article').filter({hasText:title});
  }
  const trashed = await bin();
  await trashed.getByRole('button',{name:'Restaurar'}).click();
  await trashed.waitFor({state:'hidden'});
  await page.goto(settings);
  assert.equal(await page.getByLabel('Meta de respostas').inputValue(),'1');
  const discard = await bin();
  page.once('dialog',d => d.accept());
  await discard.getByRole('button',{name:'Excluir permanentemente'}).click();
  await discard.waitFor({state:'hidden'});
  await page.waitForFunction(async sid => {
    const r = await import('/src/repository.ts');
    return !(await r.surveys()).some(s=>s.id===sid) && !(await r.versions(sid)).length && !(await r.countResponses(sid)) &&
      !(await r.listLinks('publicLinks',sid)).length;
  },sid);
  await guest.reload(); await guest.getByRole('heading',{name:'Pesquisa indisponível'}).waitFor();
  console.log('Pastas, meta, prazo, reabertura, versões, compartilhamento, gráficos, restauração e exclusão permanente validados.');
} catch (error) {
  console.error('Tela ao falhar:',page.url(),(await page.locator('main').innerText().catch(()=> '')).slice(0,800));
  throw error;
} finally {
  if (createdSurvey) await page.evaluate(async ({id,title}) => {
    const repo = await import('/src/repository.ts');
    let s = (await repo.surveys()).find(s=>s.id === id && s.title === title);
    if (!s) return;
    if (s.bin === 'live') {
      await repo.updateSettings(s,{bin:'trash'});
      s = (await repo.surveys()).find(s=>s.id===id);
    }
    await repo.purgeSurvey(s);
  },{id:createdSurvey,title});
  await browser.close();
  if (createdFolder) {
    const env = await initializeTestEnvironment({projectId:'demo-inter-insights',firestore:{host:'127.0.0.1',port:8080}});
    try { await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(),'orgs','inter-limeira','folders',createdFolder))); }
    finally { await env.cleanup(); }
  }
}
