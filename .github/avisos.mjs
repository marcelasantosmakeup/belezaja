// BelezaJá: avisos no celular da Marcela.
// - 30 minutos antes de cada atendimento ("Atendimento às 15:00 · Luciana Souza · Design")
// - quando chega agendamento pela página
// Roda no GitHub Actions a cada 5 minutos. Lê a agenda com a chave de serviço guardada no segredo FIREBASE_SA.
import webpush from 'web-push';
import fs from 'node:fs';

const ANTES = 30; // minutos
const agora = Date.now();
const hojeSP = new Date(agora - 3 * 3600e3).toISOString().slice(0, 10); // horário de Brasília
const amanhaSP = new Date(agora - 3 * 3600e3 + 864e5).toISOString().slice(0, 10);
const dm = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';

async function carregar() {
  if (process.env.AV_TEST_JSON) return JSON.parse(fs.readFileSync(process.env.AV_TEST_JSON, 'utf8'));
  if (!process.env.FIREBASE_SA) { console.log('Falta o segredo FIREBASE_SA no GitHub.'); process.exit(0); }
  const { default: admin } = await import('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
  const db = admin.firestore();
  const [cfg, av, ...bs] = await db.getAll(db.doc('dados/config'), db.doc('dados/avisos'),
    ...Array.from({ length: 16 }, (_, i) => db.doc('dados/agendamentos_' + i)));
  const ags = [];
  for (const b of bs) if (b.exists) for (const [id, a] of Object.entries(b.get('i') || {})) ags.push({ ...a, id });
  const peds = (await db.collection('pedidos').where('criado', '>', agora - 864e5).get()).docs.map(d => ({ ...d.data(), id: d.id }));
  return { chaves: cfg.exists ? (cfg.get('cfg') || {}).avisos : null, subs: av.exists ? Object.values(av.get('subs') || {}) : [], ags, peds };
}

const { chaves, subs, ags, peds } = await carregar();
if (!chaves || !chaves.pub || !chaves.priv || !subs.length) { console.log('Avisos ainda não ativados no celular.'); process.exit(0); }
webpush.setVapidDetails('mailto:marcelaogra@gmail.com', chaves.pub, chaves.priv);

let enviados = {};
try { enviados = JSON.parse(fs.readFileSync('enviados.json', 'utf8')); } catch {}
const fila = [];

// 30 min antes
for (const a of ags) {
  if (a.tipo === 'bloqueio' || a.status === 'cancelado' || a.status === 'faltou' || !a.ini) continue;
  if (a.data !== hojeSP && a.data !== amanhaSP) continue;
  const k = 'a:' + a.id + '@' + a.data + 'T' + a.ini;
  if (enviados[k]) continue;
  const min = Math.round((Date.parse(`${a.data}T${a.ini}:00-03:00`) - agora) / 60000);
  if (min > 95 || min < -10) continue; // o GitHub só confere de hora em hora: avisa na primeira conferência até 1h35 antes, para chegar sempre antes do horário
  const serv = (a.servicos || []).map(s => s.nome).filter(Boolean).join(' + ');
  fila.push({ k, title: min > 2 ? `Atendimento às ${a.ini} (em ${min} min)` : `Atendimento agora, às ${a.ini}`, body: [a.clienteNome, serv].filter(Boolean).join(' · ') });
}

// agendamento novo pela página
for (const p of peds) {
  const k = 'p:' + p.id;
  if (enviados[k]) continue;
  const pago = p.status === 'confirmado';
  if (!pago && agora - (+p.criado || 0) < 5 * 60000) continue; // espera a cliente terminar de pagar
  if (p.status === 'recusado') continue;
  fila.push({ k, title: pago ? '🌐 Novo agendamento pela página ✓' : '🌐 Novo pedido pela página', body: `${p.nome || 'Cliente'} · ${dm(p.data)} às ${p.ini}${p.servico ? ' · ' + p.servico : ''}${pago ? ' · sinal pago' : ' · confira o sinal na InfinitePay'}` });
}

// pedido parado: 30 minutos sem confirmação
for (const p of peds) {
  if (p.status !== 'aguardando' && p.status !== 'verificar') continue;
  if (agora - (+p.criado || 0) < 30 * 60000 || (p.data && p.data < hojeSP)) continue;
  const k = 'q:' + p.id;
  if (enviados[k]) continue;
  fila.push({ k, title: '⏳ Pedido aguardando há 30 min', body: `${p.nome || 'Cliente'} · ${dm(p.data)} às ${p.ini} · confira na InfinitePay se o sinal entrou` });
}

let n = 0;
for (const f of fila) {
  const payload = JSON.stringify({ title: f.title, body: f.body, tag: f.k, url: './#agenda' });
  for (const s of subs) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 1800, urgency: 'high' }); n++; }
    catch (e) { console.log('Um aparelho não recebeu:', e.statusCode || e.message); }
  }
  enviados[f.k] = agora;
}
for (const k in enviados) if (agora - enviados[k] > 4 * 864e5) delete enviados[k];
fs.writeFileSync('enviados.json', JSON.stringify(enviados));
console.log('Avisos enviados:', n);
