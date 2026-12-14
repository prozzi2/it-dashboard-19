import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { app } from './app.js';
import { initialize } from './service.js';
const port = Number(process.env.PORT || 3000);
const url = 'http://127.0.0.1:' + port;
const open = () => {
  if (!process.argv.includes('--open')) return;
  const [cmd,...args] = process.platform === 'darwin' ? ['open',url]
    : process.platform === 'win32' ? ['rundll32','url.dll,FileProtocolHandler',url] : ['xdg-open',url];
  spawn(cmd,args,{stdio:'ignore'}).on('error',() => console.log('Откройте ' + url));
};
let ready;
const server = createServer(async (req,res) => {
  try { await ready; }
  catch { res.writeHead(503).end(); return; }
  app(req,res);
});
server.listen(port,process.env.HOST || '127.0.0.1',async () => {
  try {
    ready = initialize();
    await ready;
    console.log('ИТ-Дашборд · ' + url + '\nОставьте это окно открытым. Для остановки нажмите Ctrl+C.');
    open();
  } catch (e) { console.error(e); server.close(); process.exitCode = 1; }
});
server.on('error', async e => {
  if (e.code === 'EADDRINUSE') {
    try {
      const data = await (await fetch(url+'/api/status',{signal:AbortSignal.timeout(1500)})).json();
      if (typeof data.has_data === 'boolean' && 'dataset_id' in data) {
        console.log('Уже запущено · ' + url); open(); return;
      }
    } catch {}
    console.error('Порт занят. Закройте другой сервер или измените PORT.');
  } else console.error(e);
  process.exitCode = 1;
});
