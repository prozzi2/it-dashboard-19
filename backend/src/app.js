import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { importFiles, getReport, getStatus, getImportLog, root } from './service.js';
import { timestamp } from './kpi.mjs';
import { localTime } from './validation.js';

const upload = multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:3,fields:1}});
export const app = express();
app.disable('x-powered-by');
app.use('/api',(_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
app.get('/api/status',(_req,res) => res.json(getStatus()));
app.get('/api/import-log',(_req,res) => res.json(getImportLog()));

app.post('/api/import',upload.array('files',3),async(req,res,next) => {
  try {
    const buffers = Object.create(null);
    for (const f of req.files || []) buffers[f.originalname] = f.buffer;
    const {ok,entry,duplicate} = await importFiles(buffers);
    if (!ok) return res.status(422).json({status:'rejected',errors:entry.errors,
      previous_dataset_preserved:getStatus().has_data,import_id:entry.import_id});
    res.status(duplicate ? 200 : 201).json({status:entry.status,duplicate,import_id:entry.import_id,
      dataset_id:entry.dataset_id,counts:entry.counts,imported_at:getStatus().imported_at});
  } catch (e) { next(e); }
});

function report(req,res,next) {
  const invalid = message => res.status(400).json({error:{code:'INVALID_FILTER',message}});
  const filters = {};
  for (const key of ['from','to','queue','assignee','priority']) {
    const value = req.query[key];
    if (!value) continue;
    if (typeof value !== 'string') return invalid('Неверный фильтр ' + key);
    if (key === 'from' || key === 'to') {
      const dt = value.length === 10 ? value+'T00:00:00' : value;
      if (!Number.isFinite(timestamp(dt))) return invalid('Некорректная дата ' + key);
      filters[key] = localTime(dt).slice(0,10);
    } else filters[key] = value;
  }
  if (filters.from && filters.to && filters.from > filters.to) return invalid('Дата начала позже даты окончания');
  if (req.query.dataset_id && req.query.dataset_id !== getStatus().dataset_id)
    return res.status(409).json({error:{message:'Данные изменились. Обновите отчёт.'}});
  res.locals.report = getReport(filters);
  next();
}
app.get('/api/report',report,(_req,res) => res.json(res.locals.report));
app.get('/api/report.csv',report,(_req,res) => {
  const result = res.locals.report;
  if (result.empty) return res.status(204).end();
  const cols = ['queue','priority','resp_avg','resolve_avg','breach_rate','load_avg'];
  const escape = value => {
    const s = value == null ? '' : typeof value === 'number' ? String(Math.round(value*10)/10) : value;
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"','""') + '"' : s;
  };
  const lines = result.groups.map(g => cols.map(c => escape(g[c])).join(','));
  res.attachment('sla-report.csv').type('text/csv').send('\uFEFF'+[cols.join(','),...lines].join('\r\n'));
});

for (const name of ['T1','T2']) app.use('/api/samples/'+name,express.static(path.join(root,'data',name)));
app.use('/api/samples/T04-a',express.static(path.join(root,'docs/R1/data/sample/negative/T04-a-bad-ticket-ref')));
app.use(express.static(path.join(root,'dist')));
app.use((err,_req,res,_next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({error:{code:'UPLOAD_ERROR',message:err.message}});
  console.error(err);
  res.status(500).json({error:{code:'INTERNAL_ERROR',message:'Внутренняя ошибка сервера'}});
});
