import { som, tocar } from './som.js';
import { musica } from './musica.js';
import { nomeDoElo, porAvatar } from './avatar.js';
import { girar } from './giro.js';
import { criarConta } from './conta.js';
import { criarAmigos } from './amigos.js';
import { criarLoja } from './loja.js';
import { criarTorneios } from './torneios.js';
import { registrar, vestir } from './visual.js';
import { desenharTruco, pararTruco } from './truco.js';
import { desenharSinuca, pararSinuca, textoSinuca, corDaBola, miraDele } from './sinuca.js';
const $ = (id) => document.getElementById(id);
const NOME = { paulista: 'Truco Paulista', mineiro: 'Truco Mineiro', bola8: 'Sinuca — Bola 8', bola9: 'Sinuca — Bola 9', brasileira: 'Sinuca Brasileira' };
const FAMILIA = { truco: ['paulista', 'mineiro'], sinuca: ['bola8', 'bola9', 'brasileira'] };
const familiaDe = (m) => (FAMILIA.truco.includes(m) ? 'truco' : 'sinuca');
const chaveSessao = 'caidentro:' + (new URLSearchParams(location.search).get('jogador') ?? '1');
const fichas = (c) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
let token = localStorage.getItem(chaveSessao), E = null, P = { mesas: [], salas: {} }, R = null, V = { n: 0, modos: {}, salas: {} };
let partida = null, perfilVisto = '', qualRanking = 'truco', rEntrada = true, rVisto = '', noFim = false, noSaguao = false;
let nivel = '', mesasNaTela = '', filaDesde = 0;
let direto = false, depois = null, fimPrazo = 0, total = 1, fimVisto = false, ligado = 0;

function el(tag, props = {}, ...filhos) { const n = Object.assign(document.createElement(tag), props); n.append(...filhos); return n; }
function svg(tag, attrs = {}, texto) { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (texto) n.textContent = texto; return n; }
const icone = (id) => { const s = svg('svg'); s.append(svg('use', { href: '#i-' + id })); return s; };
let sumir;
function erro(msg) { $('erro').textContent = msg; $('erro').hidden = false; clearTimeout(sumir); sumir = setTimeout(() => ($('erro').hidden = true), 4000); }

async function pedir(rota, dados = {}) {
  try {
    const r = await fetch('/api/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(dados) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro);
    return d;
  } catch (e) { erro(e instanceof TypeError ? 'Sem conexão com o site' : e.message); return null; }
}
async function buscarPublico() {
  try { P = await (await fetch('/api/publico')).json(); if (!E) V = P.vivos ?? V; registrar(P.loja.itens); if (!E?.jogo) desenhar(); } catch { /* tenta na próxima */ }
}
// Conta suspensa: fica como visitante, com o motivo na tela. A entrada continua guardada para quando o prazo acabar.
function suspenso(msg) { ligado++; token = E = null; C.esquecer(); M.esquecer(); Vitrine.esquecer(); Copa.esquecer(); painel?.esquecer(); irPara('inicio'); desenhar(); $('sus-texto').textContent = msg; if (!$('d-suspensa').open) $('d-suspensa').showModal(); }
async function conectar() {
  const minha = ++ligado;
  while (token && minha === ligado) {
    try {
      const r = await fetch('/api/eventos', { headers: { Authorization: 'Bearer ' + token } });
      if (r.status === 401) { localStorage.removeItem(chaveSessao); token = null; E = null; C.esquecer(); M.esquecer(); Vitrine.esquecer(); Copa.esquecer(); buscarPublico(); return desenhar(); }
      if (r.status === 451) { suspenso((await r.json()).erro); return; }
      if (!r.ok) throw new Error();
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = '';
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) break;
        const partes = (resto + value).split('\n\n');
        resto = partes.pop();
        for (const p of partes) if (p.startsWith('event: ')) { const [, tipo, d] = /^event: (\w+)\ndata: (.*)$/.exec(p) ?? []; if (tipo === 'torneio') Copa.receber(JSON.parse(d)); else if (tipo === 'torneios') Copa.mudou(); else if (tipo === 'mira') miraDele(JSON.parse(d)); else if (tipo === 'novidade') buscarPublico(); else if (tipo === 'vivos') { V = JSON.parse(d); pintarVivos(); } else if (tipo) M.receber(tipo, JSON.parse(d)); } else if (p.startsWith('data: ')) { E = JSON.parse(p.slice(6)); E.em = performance.now(); V = E.vivos ?? V; desenhar(); if (depois) { const f = depois; depois = null; f(); } }
      }
    } catch { /* tenta de novo abaixo */ }
    erro('Reconectando…');
    await new Promise((ok) => setTimeout(ok, 1500));
  }
}
async function buscarRanking() {
  try { R = await (await fetch('/api/ranking', { headers: token ? { Authorization: 'Bearer ' + token } : {} })).json(); if (pagina() === 'ranking' && !E?.jogo) desenharRanking(); } catch { /* tenta na próxima */ }
}
// Ações de jogo pedem a conta antes, se a pessoa ainda não entrou.
function comConta(f) { if (E) return f(); depois = f; C.abrir('criar'); }
let sumirAviso;
function aviso(msg) { const n = $('aviso-conta'); n.textContent = msg; if (n.matches(':popover-open')) n.hidePopover(); n.showPopover(); clearTimeout(sumirAviso); sumirAviso = setTimeout(() => n.hidePopover(), 5000); }

const pagina = () => { const h = location.hash.slice(1); return h === 'torneios' || h.startsWith('torneios/') ? 'torneios' : token && (h === 'admin' || h.startsWith('admin/')) ? 'admin' : NOME[h] || ['ranking', 'loja', 'termos', 'privacidade'].includes(h) || (['perfil', 'inventario'].includes(h) && token) ? h : 'inicio'; };
function desenhar() {
  const jogando = !!E?.jogo;
  vestir(E?.eu.usa, E?.jogo?.usaDele);
  if (!jogando) noFim = false;
  // Um convite aceito na tela final emenda uma partida na outra: começa tudo do zero.
  if (jogando && E.jogo.numero !== partida) { if (partida !== null && fimVisto) { noFim = fimVisto = false; noSaguao = true; pararSinuca(); pararTruco(); scrollTo(0, 0); } partida = E.jogo.numero; }
  M.ajustar(!!E && (!jogando || noFim));
  virarMesa(jogando && !noFim); musica.ambiente(jogando && !noFim);
  $('jogo').hidden = !jogando || noFim; $('fim').hidden = !noFim;
  for (const id of ['topo', 'lateral', 'miolo']) $(id).hidden = jogando;
  // Só avisa quem estava no site quando a partida começou, não quem recarregou a página no meio.
  if (jogando) Copa.chamar();
  if (jogando && noSaguao && $('aviso-conta').matches(':popover-open')) $('aviso-conta').hidePopover();
  if (jogando) { if (noSaguao && !E.jogo.treino) tocar('encontrada'); noSaguao = false; return emDuelo(E.jogo) ? null : desenharJogo(E.jogo); }
  fecharDuelo();
  noSaguao = !!E;
  if ($('d-sair').open) $('d-sair').close();
  pararSinuca(); pararTruco();
  fimVisto = false;
  const pg = pagina();
  document.querySelectorAll('.menu-topo a,.lateral a').forEach((a) => { const on = a.hash === '#' + (NOME[pg] ? 'inicio' : pg); a.classList.toggle('ativo', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  $('entrar').hidden = $('criar').hidden = !!E; $('saldo').hidden = !E; $('avatar').classList.toggle('vago-av', !E);
  $('avatar').setAttribute('aria-label', E ? 'Meu perfil' : 'Ajustes e regras');
  if (E) {
    $('saldo').textContent = fichas(E.eu.saldo) + ' fichas';
    porAvatar($('avatar'), E.eu.nome, E.eu.foto, E.eu.elo);
  } else { delete $('avatar').dataset.de; $('avatar').replaceChildren(icone('pessoa')); }
  $('recarregar').hidden = !E || !!E.fila || E.eu.saldo >= E.eu.recarga; if (E) $('recarregar').title = `Completa o saldo até ${fichas(E.eu.recarga)} fichas, de graça`;
  $('espera').hidden = !E?.fila;
  if (E?.fila) {
    const s = salaDe(E.fila.entrada);
    filaDesde = performance.now() - E.fila.ha;
    $('espera').className = `espera s${s.n}`;
    $('espera-icone').replaceChildren(icone('s' + s.n));
    $('espera-texto').textContent = `${s.nome} · ${NOME[E.fila.modo]} · entrada ${fichas(s.entrada)}`;
    $('espera-nota').textContent = `Se sair, suas ${fichas(s.custo)} fichas voltam inteiras.`;
    relogioDaFila();
  }
  $('p-inicio').hidden = pg !== 'inicio'; $('p-ranking').hidden = pg !== 'ranking'; $('p-perfil').hidden = pg !== 'perfil'; $('p-loja').hidden = pg !== 'loja'; $('p-inventario').hidden = pg !== 'inventario'; for (const n of document.querySelectorAll('.so-conta')) n.hidden = !E; $('p-torneios').hidden = pg !== 'torneios'; $('p-admin').hidden = pg !== 'admin'; $('p-termos').hidden = pg !== 'termos'; $('p-privacidade').hidden = pg !== 'privacidade'; $('pe-site').hidden = pg === 'admin'; $('pf-admin').hidden = !E?.eu.dono; Copa.chamar(); $('p-valores').hidden = !NOME[pg];
  // O perfil é buscado ao abrir e quando algo dele muda, não a cada novidade do salão.
  const pf = pg === 'perfil' && E ? JSON.stringify(E.eu) : ''; if (pf && pf !== perfilVisto) C.atualizar(); perfilVisto = pf;
  if (pg === 'ranking') desenharRanking();
  else if (pg === 'torneios') Copa.desenhar();
  else if (pg === 'loja') Vitrine.desenhar();
  else if (pg === 'inventario') Vitrine.inventario();
  else if (NOME[pg]) desenharMesas(pg);
  pintarVivos();
}
// Os números ao vivo mudam no lugar, sem redesenhar a página.
// Quem joga mais quem espera, contando você. Sem a entrada, soma todas as salas da modalidade.
const jogadoresEm = (m, entrada) => entrada === undefined ? (V.modos[m] ?? 0) + Object.keys(salas()).filter((k) => k.startsWith(m + ':')).length : (V.salas[`${m}:${entrada}`] ?? 0) + (salas()[`${m}:${entrada}`] ? 1 : 0);
function pintarVivos() {
  const por = (n, q, texto) => { if (n.textContent !== texto) n.textContent = texto; n.classList.toggle('ninguem', !q); }, gente = (q) => quanto(q, 'jogador', 'jogadores');
  for (const n of document.querySelectorAll('[data-vivo]')) {
    const m = n.dataset.vivo;
    if (m) por(n, jogadoresEm(m), gente(jogadoresEm(m))); else por(n, V.n, V.n ? quanto(V.n, 'jogador on-line', 'jogadores on-line') : 'Seja o primeiro a cair dentro');
  }
  for (const n of document.querySelectorAll('[data-sala]')) { const [m, entrada] = n.dataset.sala.split(':'), q = jogadoresEm(m, entrada); por(n, q, gente(q)); }
}
const salas = () => (E ?? P).salas;
const salaDe = (entrada) => (E ?? P).mesas.find((s) => s.entrada === entrada);
function relogioDaFila() {
  if (!E?.fila) return;
  const t = Math.max(0, Math.floor((performance.now() - filaDesde) / 1000)), texto = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  document.querySelectorAll('[data-fila]').forEach((n) => (n.textContent = texto));
}
setInterval(relogioDaFila, 500);
function irPara(pg) { location.hash = pg; }
const mesPorExtenso = (mes) => new Date(mes + '-15T12:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, (l) => l.toUpperCase());
const quanto = (n, um, varios) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const aproveitamento = (l) => Math.round((l.vitorias / l.partidas) * 100) + '%';
function desenharRanking() {
  for (const q of ['truco', 'sinuca']) { $('r-' + q).className = q === qualRanking ? 'ativo' : ''; $('r-capa').classList.toggle('c-' + q, q === qualRanking); $('r-' + q).setAttribute('aria-pressed', q === qualRanking); }
  if (!R) return;
  const { lista, eu, campeoes } = R[qualRanking], dias = Math.floor(R.resta / 86400000), horas = Math.floor(R.resta / 3600000) % 24, min = Math.floor(R.resta / 60000) % 60;
  const jogo = qualRanking === 'truco' ? 'truco' : 'sinuca';
  $('r-mes').textContent = `${mesPorExtenso(R.mes)} · os três primeiros ganham prêmio`;
  $('r-prazo').textContent = dias ? `${quanto(dias, 'dia', 'dias')} e ${horas}h` : `${horas}h ${min}min`;
  // A página se atualiza sozinha: só redesenha quando algo mudou, e a entrada do pódio acontece uma vez por visita.
  const visto = JSON.stringify([qualRanking, R.mes, R.premios, R[qualRanking], R.total]); if (visto === rVisto && !rEntrada) return; rVisto = visto;
  if (rEntrada) { rEntrada = false; const c = $('r-capa'); c.classList.remove('entrada'); void c.offsetWidth; c.classList.add('entrada'); clearTimeout(c.fim); c.fim = setTimeout(() => c.classList.remove('entrada'), 1900); }
  $('podio').replaceChildren(...[1, 0, 2].map((i) => {
    const l = lista[i], sou = l && eu?.pos === l.pos;
    return el('div', { className: `degrau d${i + 1}${l ? '' : ' vago'}${sou ? ' sou' : ''}` },
      ...(i ? [] : [el('img', { className: 'd-coroa', src: '/img/coroa.webp?2', alt: '', width: 280, height: 210 })]),
      el('div', { className: 'd-aro' }, l ? porAvatar(el('span', { className: 'avatar' }), l.nome, l.foto) : el('span', { className: 'avatar', textContent: '?' })),
      l ? el('button', { className: 'd-nome elo-nick', textContent: l.nome + (sou ? ' (você)' : ''), onclick: () => C.verJogador(l.nome) }) : el('b', { className: 'd-nome', textContent: 'Vaga aberta' }), el('span', { className: 'd-xp', textContent: l ? `${l.xp.toLocaleString('pt-BR')} XP` : 'Pode ser sua' }),
      el('div', { className: 'd-pedestal' }, el('i', { className: 'd-tampo' }), el('div', { className: 'bloco' }, el('strong', { textContent: i + 1 + 'º' }), el('span', { className: 'd-premio' }, el('small', { textContent: 'Prêmio' }), el('b', { textContent: fichas(R.premios[i]) }), ' fichas'))));
  }));
  $('tabela').hidden = !lista.length;
  $('r-linhas').replaceChildren(...lista.map((l) => {
    const td = (rotulo, texto) => { const n = el('td', { textContent: texto }); n.dataset.r = rotulo; return n; };
    return el('tr', { className: (l.pos <= 10 ? 'dez' : '') + (l.pos <= 3 ? ' m' + l.pos : '') + (eu?.pos === l.pos ? ' sou' : '') }, el('td', { className: 't-pos' }, el('b', { textContent: l.pos + 'º' })), el('td', { className: 't-nome' }, porAvatar(el('span', { className: 'avatar' }), l.nome, l.foto, l.elo), el('button', { className: 'elo-nick', textContent: l.nome + (eu?.pos === l.pos ? ' (você)' : ''), onclick: () => C.verJogador(l.nome) })),
      td(l.partidas === 1 ? 'partida' : 'partidas', l.partidas), td(l.vitorias === 1 ? 'vitória' : 'vitórias', l.vitorias), td('aprov.', aproveitamento(l)), el('td', { className: 't-xp', textContent: l.xp.toLocaleString('pt-BR') }, el('small', { textContent: ' XP' })));
  }));
  $('minha-pos').replaceChildren(...(eu
    ? [el('strong', { textContent: eu.pos + 'º' }), el('p', {}, el('b', { textContent: 'Sua posição' }), `${eu.xp.toLocaleString('pt-BR')} XP no mês · ${quanto(eu.vitorias, 'vitória', 'vitórias')} em ${quanto(eu.partidas, 'partida', 'partidas')}`), el('span', { textContent: `XP total: ${R.total.toLocaleString('pt-BR')}` })]
    : [el('p', {}, el('b', { textContent: `Você ainda não está no ranking de ${jogo}` }), 'Uma partida valendo fichas já coloca você na lista.'), el('button', { className: 'forte', textContent: 'Jogar ' + jogo, onclick: () => { irPara('inicio'); addEventListener('hashchange', () => $('jogos-' + jogo).scrollIntoView(), { once: true }); } })]));
  $('campeoes').replaceChildren(...(campeoes.length
    ? campeoes.map((m) => el('div', {}, el('b', { textContent: mesPorExtenso(m.mes) }), ...m.podio.map((p) => el('span', { className: 'm' + p.pos }, el('i', { textContent: p.pos + 'º' }), `${p.nome} · ${p.xp.toLocaleString('pt-BR')} XP`))))
    : [el('p', { className: 'nota', textContent: 'Os primeiros campeões aparecem aqui quando o mês virar.' })]));
}
// Cartão de sala: ele inteiro é o botão. O valor é em fichas, então vai a ficha do Cai Dentro no lugar de cifrão.
function bilhete(s, m, minha, gente, falta) {
  const b = el('button', { className: 'bilhete' + (minha || (gente && !E?.fila) ? ' chama' : ''), disabled: !minha && (!!E?.fila || falta), onclick: () => (minha ? performance.now() - filaDesde > 700 && pedir('cancelar') : /* clique duplo não entra e sai */ comConta(() => pedir('mesa', { modo: m, entrada: s.entrada }))) });
  b.title = `${s.nome}: você paga ${fichas(s.custo)}, se ganhar leva ${fichas(s.premio)} e +${s.xp} XP`;
  b.setAttribute('aria-label', minha ? `Sair da fila da sala ${s.nome}` : `${gente ? 'Jogar agora' : 'Entrar'} na sala ${s.nome}, entrada ${fichas(s.entrada)}, taxa ${fichas(s.taxa)}`);
  const pe = el('span', { className: 'b-pe' });
  if (minha) { const t = el('span'); t.dataset.fila = ''; pe.append('Na fila ', t, ' · Sair'); }
  else if (gente) pe.append(E?.fila || falta ? '1 esperando' : '1 esperando · Jogar');
  else if (falta) pe.append('Faltam fichas');
  else pe.dataset.sala = `${m}:${s.entrada}`;
  b.append(el('span', { className: 'b-face' }, el('span', { className: 'b-cor' }), familiaDe(m) === 'truco' ? icone('par') : el('img', { src: '/img/sala-tacos.webp', alt: '', width: 600, height: 504 }),
    el('span', { className: 'b-texto' }, el('small', { textContent: 'Entrada' }), el('strong', {}, el('img', { src: '/img/ficha.webp', alt: '', width: 160, height: 160 }), el('b', { textContent: fichas(s.entrada) })), el('span', { textContent: `Taxa ${fichas(s.taxa)}` })), pe));
  return b;
}
function desenharMesas(m) {
  const f = familiaDe(m), lista = (E ?? P).mesas;
  $('familia').textContent = f === 'truco' ? 'Truco' : 'Sinuca';
  $('titulo-mesas').textContent = NOME[m];
  if (!$('faixa-leque').src.includes(m)) $('faixa-leque').src = `/img/leque-${m}.webp`; $('faixa-vivo').dataset.vivo = m;
  $('modos').replaceChildren(...FAMILIA[f].map((x) => { const b = el('button', { textContent: NOME[x].replace(/^(Truco|Sinuca)( —)? /, ''), className: x === m ? 'ativo' : '', onclick: () => irPara(x) }); b.setAttribute('aria-pressed', x === m); return b; }));
  $('treinar').disabled = !!E?.fila;
  // A página é redesenhada a cada novidade; os cards só mudam quando algo neles muda.
  const chave = JSON.stringify([m, nivel, lista.length, Object.keys(salas()).filter((k) => k.startsWith(m + ':')), E?.fila?.modo, E?.fila?.entrada, E?.eu.saldo]);
  if (chave === mesasNaTela) return;
  mesasNaTela = chave;
  const faixas = [...new Set(lista.map((s) => s.faixa))], tem = (s) => (E?.fila?.modo === m && E.fila.entrada === s.entrada) || salas()[`${m}:${s.entrada}`];
  $('niveis').replaceChildren(...['', ...faixas].map((x) => { const b = el('button', { className: x === nivel ? 'ativo' : '', textContent: x || 'Todas', onclick: () => { nivel = x; desenharMesas(m); } }); b.setAttribute('aria-pressed', x === nivel); return b; }));
  const mostra = lista.filter((s) => !nivel || s.faixa === nivel);
  // Cada sala fica sempre no mesmo lugar: a que tem gente esperando só acende.
  $('mesas').replaceChildren(...faixas.map((x) => [x, mostra.filter((s) => s.faixa === x)]).filter(([, ss]) => ss.length).map(([x, ss]) => el('section', { className: `g2 cor${faixas.indexOf(x) + 1}` }, el('h2', { textContent: x }), el('div', { className: 'mesas' }, ...ss.map((s) => {
    const minha = E?.fila?.modo === m && E.fila.entrada === s.entrada;
    return bilhete(s, m, minha, !minha && !!tem(s), !!E && !E.fila && E.eu.saldo < s.custo);
  })))));
  relogioDaFila(); pintarVivos();
}

const bolinha = (j, id, extra = '') => { const n = el('span', { className: 'bolinha ' + extra }), c = corDaBola(j.modo, id); n.style.background = c.lista ? `linear-gradient(#fffdf6 24%,${c.cor} 24% 76%,#fffdf6 76%)` : `radial-gradient(circle at 35% 28%,#fff9,transparent 38%),${c.cor}`; return n; };

function placarSinuca(j) {
  let chips = [[], []], pontos = j.pontos;
  if (j.modo === 'bola8') {
    chips = j.grupos.map((g) => (g ? [1, 2, 3, 4, 5, 6, 7].map((i) => { const id = g === 'lisas' ? i : i + 8; return bolinha(j, id, j.bolas.some((b) => b.id === id) ? '' : 'fora'); }) : []));
    pontos = j.grupos.map((g, i) => (g ? 7 - j.restantes[i] : 0));
  } else {
    chips = j.mortas.map((l) => l.map((id) => bolinha(j, id)));
    if (j.modo === 'bola9') pontos = j.mortas.map((l) => l.length);
  }
  $('chips-eu').replaceChildren(...chips[0]); $('chips-ele').replaceChildren(...chips[1]);
  const vez = j.modo === 'bola8' ? null : j.alvos[0], d = [];
  if (vez) { const b = bolinha(j, vez, 'grande'); b.textContent = vez; d.push('Bola da vez:', b); }
  else if (j.modo === 'bola8') { const q = j.quemJoga === 'ele' ? 1 : 0; d.push(j.saida ? 'Saída' : !j.grupos[q] ? 'Mesa aberta' : j.restantes[q] ? (q ? 'Dele(a): ' : 'Suas: ') + j.grupos[q] : 'Na bola 8'); }
  $('detalhe').replaceChildren(...d);
  return pontos;
}

function desenharJogo(j) {
  const sinuca = j.jogo === 'sinuca';
  $('jogo').className = (sinuca ? 'eh-sinuca' : 'eh-truco') + ' m-' + j.modo;
  $('truco').hidden = sinuca; $('sinuca').hidden = !sinuca;
  $('modo').textContent = NOME[j.modo];
  $('desistir').disabled = j.fase === 'fim';
  fimPrazo = j.resta == null ? 0 : E.em + j.resta; total = j.total;
  if (sinuca) jogoSinuca(j);
  else desenharTruco(j, { nome: E.eu.nome, foto: E.eu.foto, elo: E.eu.elo, pote: j.torneio ? j.torneio.fase : j.treino ? `Treino, até ${j.meta}` : `Pote ${fichas(j.premio)}`, pedir: (d) => pedir('jogada', d) });
  if (j.fase === 'fim' && !fimVisto) {
    fimVisto = true;
    if ($('d-sair').open) $('d-sair').close();
    if ($('regras').open) $('regras').close();
    if ($('d-conta').open) $('d-conta').close();
    // No truco, deixa ver a última carta e os últimos tentos antes do resultado.
    setTimeout(() => { if (!direto && E?.jogo?.fase === 'fim' && E.jogo.numero === j.numero) mostrarFim(E.jogo, sinuca); }, !sinuca && j.motivo === 'pontos' ? 1700 : 0);
  }
}
function jogoSinuca(j) {
  $('adversario').textContent = j.adversario;
  porAvatar($('av-eu'), E.eu.nome, E.eu.foto, E.eu.elo); porAvatar($('av-ele'), j.adversario, j.fotoDele, j.nivelDele?.elo);
  const parada = !['jogar', 'responder', 'decidir'].includes(j.fase);
  $('lado-eu').classList.toggle('vez', j.minhaVez); $('lado-ele').classList.toggle('vez', !j.minhaVez && !parada);
  $('turno').textContent = j.minhaVez ? 'Sua vez' : j.fase === 'tacada' ? 'Bolas rolando' : parada ? 'Aguarde' : 'Vez do outro';
  $('turno').classList.toggle('minha', j.minhaVez);
  $('aviso').textContent = j.caiu && j.fase !== 'fim' ? `${j.adversario} caiu. Tem 60 segundos para voltar.` : textoSinuca(j, j.adversario);
  const pontos = placarSinuca(j);
  desenharSinuca(j, (d) => pedir('jogada', d), [E.eu.nome, j.adversario], { mesa: E.eu.usa.mesa, taco: E.eu.usa.taco, tacoDele: j.usaDele?.taco }, mostrarMira);
  $('meus').textContent = pontos[0]; $('deles').textContent = pontos[1];
}
// Só o adversário recebe, e só para desenhar. Se um ponto se perder, o próximo corrige.
async function mostrarMira(d) { try { await fetch('/api/mira', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(d) }); } catch { /* o próximo ponto corrige */ } }

// ---------- a tela do duelo, antes de toda partida ----------
let dueloDe = null, relogioDuelo = 0;
// Diz se ela está na frente. O servidor manda quanto falta, para os dois verem juntos e o tempo de jogada só correr depois.
function emDuelo(j) {
  const falta = j.fase === 'fim' ? 0 : E.em + (j.duelo ?? 0) - performance.now() - 350;
  if (falta <= 0) { if (dueloDe !== null) sairDoDuelo(); return false; }
  if (dueloDe === j.numero) return true;
  dueloDe = j.numero;
  const d = $('duelo'), sala = j.treino || j.torneio ? null : salaDe(j.entrada), patente = (v) => (v ? `${nomeDoElo(v.elo)} · nível ${v.nivel}` : 'Parceiro de treino');
  $('du-modo').textContent = NOME[j.modo]; $('du-sala').textContent = j.torneio ? `${j.torneio.nome} · ${j.torneio.fase}` : sala ? `Sala ${sala.nome}` : 'Treino';
  porAvatar($('du-av-eu'), E.eu.nome, E.eu.foto, E.eu.elo); porAvatar($('du-av-ele'), j.adversario, j.fotoDele, j.nivelDele?.elo);
  $('du-eu').textContent = E.eu.nome; $('du-ele').textContent = j.adversario; $('du-nivel-eu').textContent = patente(E.eu); $('du-nivel-ele').textContent = patente(j.nivelDele);
  const premio = j.torneio ? j.torneio.campeao : j.premio;
  $('du-rotulo').textContent = j.torneio ? 'O campeão leva' : premio ? 'Quem vencer leva' : 'Valendo';
  $('du-premio').replaceChildren(...(premio ? [fichas(premio), el('small', { textContent: ' fichas' })] : ['Só a moral']));
  $('du-tempo').style.animationDuration = falta + 'ms';
  d.classList.remove('sai'); d.hidden = false;
  clearTimeout(relogioDuelo); relogioDuelo = setTimeout(desenhar, falta + 10);
  return true;
}
function sairDoDuelo() { dueloDe = null; clearTimeout(relogioDuelo); $('duelo').classList.add('sai'); relogioDuelo = setTimeout(() => { $('duelo').hidden = true; }, 350); }
function fecharDuelo() { if (dueloDe !== null) sairDoDuelo(); }

// ---------- sinuca no celular: mesa em pé ou deitada ----------
let mesaDeitada = localStorage.getItem('caidentro:mesa') === 'deitada';
const celularEmPe = () => innerWidth <= 760 && innerHeight > innerWidth;
function virarMesa(jogando) { girar(jogando && E.jogo.jogo === 'sinuca' && mesaDeitada && celularEmPe()); $('virar').setAttribute('aria-label', mesaDeitada ? 'Pôr a mesa em pé' : 'Pôr a mesa deitada'); }
function escolherMesa(deitada) {
  mesaDeitada = deitada; localStorage.setItem('caidentro:mesa', deitada ? 'deitada' : 'em-pe'); marcarMesa();
  const em = E?.jogo?.jogo === 'sinuca' && !$('jogo').hidden; virarMesa(em);
  if (em) aviso(deitada ? 'Mesa deitada: vire o celular de lado.' : celularEmPe() ? 'Mesa em pé.' : 'Vire o celular em pé para a mesa ficar em pé.');
}
const marcarMesa = () => document.querySelectorAll('[name=mesa-celular]').forEach((i) => (i.checked = (i.value === 'deitada') === mesaDeitada));
document.querySelectorAll('[name=mesa-celular]').forEach((i) => (i.onchange = () => escolherMesa(i.value === 'deitada'))); marcarMesa();
$('virar').onclick = () => escolherMesa(!mesaDeitada);
addEventListener('resize', () => { if (E?.jogo) virarMesa(!noFim); });
for (const id of ['av-ele', 'qa-ele']) $(id).onclick = () => { if (E?.jogo) (E.jogo.treino ? C.verRobo() : C.verJogador(E.jogo.adversario)); };
function mostrarFim(j, sinuca) {
  const g = j.vencedor === 'eu', r = j.resultado, custo = j.custo;
  const porque = { desistiu: g ? `${j.adversario} desistiu.` : 'Você desistiu.', queda: g ? `${j.adversario} não voltou a tempo.` : 'A conexão caiu.', tempo: g ? `${j.adversario} estourou o tempo três vezes.` : 'Você estourou o tempo três vezes.', matou8: g ? 'Você matou a 8.' : `${j.adversario} matou a 8.`, perdeu8: g ? `${j.adversario} matou a 8 na hora errada.` : 'Você matou a 8 na hora errada.', matou9: g ? 'Você matou a 9.' : `${j.adversario} matou a 9.` }[j.motivo] ?? (g ? 'Partida fechada no placar.' : `${j.adversario} fechou o placar primeiro.`);
  const copa = j.torneio, sala = j.treino || copa ? null : salaDe(j.entrada);
  $('fim').className = 'fim ' + (g ? 'vitoria' : 'derrota');
  $('fim-modo').textContent = NOME[j.modo] + (copa ? ` · ${copa.nome}, ${copa.fase}` : sala ? ` · ${sala.nome}` : ' · Treino');
  $('fim-titulo').textContent = copa?.lugar === 1 ? 'Você é o campeão!' : g ? 'Você venceu!' : 'Não foi dessa vez';
  $('fim-texto').textContent = porque;
  porAvatar($('fim-av-eu'), E.eu.nome, E.eu.foto, E.eu.elo); porAvatar($('fim-av-ele'), j.adversario, j.fotoDele, j.nivelDele?.elo); $('fim-ele').textContent = j.adversario;
  M.noFim(j.treino ? null : j.adversario);
  $('fim-jogador').disabled = j.treino; $('fim-jogador').title = j.treino ? '' : 'Ver perfil'; $('fim-jogador').onclick = () => C.verJogador(j.adversario);
  $('fim-placar').textContent = !sinuca || j.modo === 'brasileira' ? `${j.pontos[0]} × ${j.pontos[1]}` : g ? 'Venceu' : 'Perdeu';
  $('fim-dados').hidden = !r; $('fim-treino').hidden = !j.treino && !copa;
  $('fim-treino').textContent = !copa ? 'Era treino: nenhuma ficha mudou de mão, e treino não dá XP.' : copa.proxima ? `Você avançou. Próxima fase: ${copa.proxima}. O site chama quando o adversário estiver definido.` : copa.premio ? `${copa.lugar === 1 ? 'Prêmio de campeão' : 'Você ficou com o vice. Prêmio'}: ${fichas(copa.premio)} fichas. Saldo: ${fichas(E.eu.saldo)}.` : 'Você saiu do torneio. O próximo já está com inscrições abertas.';
  if (r) {
    const nome = r.jogo === 'truco' ? 'truco' : 'sinuca', antes = r.antes?.xp ?? 0, meta = r.acima?.xp ?? Math.max(1, r.depois.xp), falta = (r.acima?.xp ?? 0) - r.depois.xp;
    $('fim-fichas').textContent = (g ? '+' : '−') + fichas(g ? j.premio : custo);
    $('fim-fichas-nota').textContent = g ? `Lucro de ${fichas(j.premio - custo)}, já sem a entrada e a taxa. Saldo: ${fichas(E.eu.saldo)}.` : `Entrada e taxa da sala. Saldo: ${fichas(E.eu.saldo)}.`;
    $('fim-xp-nota').textContent = (r.acima ? (falta ? `Faltam ${falta.toLocaleString('pt-BR')} XP para alcançar ${r.acima.nome}, em ${r.depois.pos - 1}º.` : `Empatado em XP com ${r.acima.nome}, em ${r.depois.pos - 1}º.`) : 'Você está na frente de todo mundo.') + (r.repetidas ? ` Foi a ${r.repetidas + 1}ª partida contra ${j.adversario} hoje, então ${r.xp ? 'rendeu menos' : 'não deu XP'}.` : '');
    $('fim-qual').textContent = 'Ranking de ' + nome;
    $('fim-pos').textContent = r.depois.pos + 'º';
    const passo = r.antes ? r.antes.pos - r.depois.pos : null;
    $('fim-pos').className = passo > 0 || passo === null ? 'subiu' : passo < 0 ? 'caiu' : '';
    $('fim-pos-nota').textContent = passo === null ? 'Você entrou no ranking deste mês!' : passo > 0 ? `Subiu ${quanto(passo, 'posição', 'posições')}. Estava em ${r.antes.pos}º.` : passo < 0 ? `Caiu ${quanto(-passo, 'posição', 'posições')}. Estava em ${r.antes.pos}º.` : 'Manteve a posição.';
    // A barra vai de onde o jogador estava até onde chegou; o fim dela é quem está logo acima.
    const barra = $('fim-barra'), parte = (v) => Math.min(100, (v / meta) * 100) + '%', calmo = matchMedia('(prefers-reduced-motion:reduce)').matches, inicio = performance.now() + 500;
    barra.style.transition = 'none'; barra.style.width = parte(calmo ? r.depois.xp : antes); barra.offsetWidth; barra.style.transition = '';
    const conta = () => { const k = calmo ? 1 : Math.max(0, Math.min(1, (performance.now() - inicio) / 1100)); $('fim-xp').textContent = '+' + Math.round(r.xp * k); if (k > 0) barra.style.width = parte(r.depois.xp); if (k < 1 && noFim) requestAnimationFrame(conta); };
    noFim = true; conta();
  }
  $('fim-salas').hidden = !!copa;
  const semFichas = !j.treino && !copa && E.eu.saldo < custo;
  $('fim-de-novo').disabled = semFichas; $('fim-de-novo').textContent = copa ? 'Ver a chave' : semFichas ? 'Faltam fichas para esta sala' : 'Jogar de novo';
  tocar(g ? 'vitoria' : 'derrota');
  noFim = true; desenhar(); scrollTo(0, 0); $('fim-titulo').focus({ preventScroll: true });
}
setInterval(() => { const w = fimPrazo ? Math.max(0, Math.min(100, ((fimPrazo - performance.now()) / total) * 100)) + '%' : '0'; document.querySelectorAll('.tempo i').forEach((i) => (i.style.width = w)); }, 100);

const C = criarConta({
  el, fichas, aviso, quanto, botoesDoJogador: (j, refazer) => M.botoes(j, refazer), token: () => token, publico: () => P, eu: () => E?.eu, nomeDoModo: (m) => NOME[m],
  entrou(t) { token = t; localStorage.setItem(chaveSessao, token); const f = depois; $('d-entrar').close(); depois = f; C.esquecer(); perfilVisto = ''; conectar(); },
  saiu() { ligado++; M.esquecer(); Vitrine.esquecer(); Copa.esquecer(); painel?.esquecer(); localStorage.removeItem(chaveSessao); token = E = null; C.esquecer(); irPara('inicio'); desenhar(); buscarPublico(); },
});
$('d-entrar').addEventListener('close', () => { if (!token) depois = null; });
const M = criarAmigos({
  el, icone, fichas, aviso, modos: NOME, mandar: (...a) => C.mandar(...a), ler: (r) => C.ler(r), verJogador: (n) => C.verJogador(n), denunciar: (j) => C.denunciar(j),
  eu: () => E?.eu, mesas: () => (E ?? P).mesas, livre: () => !E?.jogo || E.jogo.fase === 'fim',
});
const Vitrine = criarLoja({ el, fichas, aviso, comConta, mandar: (...a) => C.mandar(...a), eu: () => E?.eu, publico: () => P });
const Copa = criarTorneios({ el, icone, fichas, aviso, comConta, irPara, modos: NOME, mandar: (...a) => C.mandar(...a), ler: (r) => C.ler(r), eu: () => E?.eu, onde: () => location.hash.slice(1), jogando: () => !!E?.jogo && E.jogo.fase !== 'fim' });
// A página do dono só é carregada quando alguém a abre. Quem manda em tudo dela é o servidor.
let painel = null;
async function abrirPainel() {
  if (!painel) { const { criarAdmin } = await import('./admin.js'); painel ??= criarAdmin({ el, fichas, aviso, irPara, modos: NOME, token: () => token, onde: () => location.hash.slice(1), perguntar: (...a) => C.perguntar(...a), google: (...a) => C.google(...a), desenhoDoItem: (i) => Vitrine.desenho(i), categorias: () => P.loja.categorias }); }
  painel.abrir();
}
$('entrar').onclick = () => { depois = null; C.abrir('login'); };
$('criar').onclick = () => { depois = null; C.abrir('criar'); };
$('escolher').onclick = () => $('jogos').scrollIntoView();
document.querySelectorAll('[data-ir]').forEach((b) => (b.onclick = () => irPara(b.dataset.ir)));
$('cancelar').onclick = () => pedir('cancelar');
$('treinar').onclick = () => { const m = pagina(); comConta(() => pedir('treino', { modo: m })); };
$('recarregar').onclick = () => pedir('recarregar');
const abrirRegras = (e) => { const parte = e?.currentTarget?.dataset.regras; $('regras').showModal(); $('regras').scrollTop = 0; if (parte) $('regras-' + parte).scrollIntoView(); };
document.querySelectorAll('[data-regras]').forEach((b) => (b.onclick = abrirRegras)); $('ajustes').onclick = abrirRegras;
$('avatar').onclick = () => (E ? irPara('perfil') : abrirRegras());
const temas = document.querySelectorAll('[name=tema],[name=tema-perfil]'), marcarTema = () => temas.forEach((t) => (t.checked = t.value === tema.atual()));
temas.forEach((t) => (t.onchange = () => { tema.trocar(t.value); marcarTema(); })); marcarTema();
const sairDoFim = async (pg, depoisDe) => { if (!(await pedir('fechar'))) return; if (pg) irPara(pg); buscarPublico(); depoisDe?.(); };
$('fim-inicio').onclick = () => sairDoFim('inicio');
$('fim-salas').onclick = () => sairDoFim(E.jogo.modo);
$('fim-de-novo').onclick = () => { const { modo, entrada, treino, torneio } = E.jogo; if (torneio) return sairDoFim('torneios/' + torneio.id, () => Copa.buscar()); sairDoFim(modo, () => (treino ? pedir('treino', { modo }) : pedir('mesa', { modo, entrada }))); };
for (const q of ['truco', 'sinuca']) $('r-' + q).onclick = () => { if (q === qualRanking) return; qualRanking = q; rEntrada = true; desenharRanking(); };
let praInicio = false;
const pedirSaida = (inicio) => {
  praInicio = inicio; const t = E?.jogo?.treino;
  $('sair-titulo').textContent = t ? 'Sair do treino?' : 'Desistir da partida?';
  $('sair-texto').textContent = t ? 'Nenhuma ficha está em jogo.' : E.jogo.torneio ? `${E.jogo.adversario} avança e você sai do torneio.` : `${E.jogo.adversario} vence e leva o pote de ${fichas(E.jogo.premio)} fichas.`;
  $('d-sair').showModal();
};
$('desistir').onclick = () => pedirSaida(false);
$('sair-sim').onclick = async () => {
  $('d-sair').close(); if (!praInicio) return pedir('desistir');
  // Quem saiu pelo logo vai direto ao início, sem passar pela tela de resultado.
  direto = true; if (await pedir('desistir')) await sairDoFim('inicio');
  direto = false; if (E?.jogo?.fase === 'fim' && !noFim) mostrarFim(E.jogo, E.jogo.jogo === 'sinuca');
};
// O logo leva ao alto da página inicial, de qualquer tela. No meio da partida, pergunta antes.
for (const a of document.querySelectorAll('a.logo')) a.onclick = (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); if (!E?.jogo) { irPara('inicio'); return scrollTo(0, 0); }
  if (E.jogo.fase === 'fim') sairDoFim('inicio', () => scrollTo(0, 0)); else pedirSaida(true);
};
// Termos e Privacidade: o índice leva à cláusula. No celular ele começa fechado.
for (const b of document.querySelectorAll('[data-clausula]')) b.onclick = () => { const s = $(b.dataset.clausula); s.focus({ preventScroll: true }); s.scrollIntoView(); };
if (matchMedia('(max-width:900px)').matches) document.querySelectorAll('.doc-indice').forEach((d) => (d.open = false));
// Rodapé: o que é da conta pede a conta antes; tocar na página em que já se está leva ao alto dela.
for (const a of document.querySelectorAll('#pe-site nav a')) a.onclick = (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  if ('conta' in a.dataset && !E) { e.preventDefault(); return comConta(() => irPara(a.hash.slice(1))); }
  if (a.hash === location.hash || (a.hash === '#inicio' && pagina() === 'inicio')) { e.preventDefault(); scrollTo(0, 0); }
};
$('ps-ano').textContent = Math.max(2026, new Date().getFullYear());
for (const b of document.querySelectorAll('.bt-som')) b.onclick = () => { som.alternar(); if (!som.mudo) tocar('mensagem'); };
for (const v of document.querySelectorAll('.vol')) { v.oninput = () => som.porVolume(+v.value); v.onchange = () => tocar('bola', { forca: 0.8 }); }
som.aoMudar(() => {
  const m = som.mudo;
  document.querySelectorAll('.bt-som').forEach((b) => { b.querySelector('use').setAttribute('href', m ? '#i-mudo' : '#i-som'); b.setAttribute('aria-label', m ? 'Ligar os sons' : 'Desligar os sons'); b.title = m ? 'Ligar os sons' : 'Desligar os sons'; b.classList.toggle('sem-som', m); });
  document.querySelectorAll('.vol').forEach((v) => (v.value = m ? 0 : som.volume));
  document.querySelectorAll('.vol-n').forEach((n) => (n.textContent = m ? 'Mudo' : som.volume + '%'));
});
for (const b of document.querySelectorAll('.bt-musica')) b.onclick = () => { musica.alternar(); aviso(musica.ligada ? 'Música ligada.' : 'Música desligada.'); };
for (const v of document.querySelectorAll('.vol-m')) v.oninput = () => musica.porVolume(+v.value);
musica.aoMudar(() => {
  const on = musica.ligada, texto = on ? 'Desligar a música' : 'Ligar a música';
  document.querySelectorAll('.bt-musica').forEach((b) => { b.classList.toggle('sem-musica', !on); b.setAttribute('aria-label', texto); b.title = texto; });
  document.querySelectorAll('.vol-m').forEach((v) => (v.value = on ? musica.volume : 0));
  document.querySelectorAll('.vol-mn').forEach((n) => (n.textContent = on ? musica.volume + '%' : 'Desligada'));
});
const cores = $('quatro-cores');
cores.checked = localStorage.getItem('caidentro:naipes') === '4';
const aplicarCores = () => document.body.classList.toggle('quatro', cores.checked);
cores.onchange = () => { localStorage.setItem('caidentro:naipes', cores.checked ? '4' : '2'); aplicarCores(); };
aplicarCores();
addEventListener('hashchange', () => { desenhar(); if (pagina() === 'ranking') { rEntrada = true; buscarRanking(); } if (pagina() === 'torneios') Copa.buscar(); if (pagina() === 'admin') abrirPainel(); scrollTo(0, 0); });
setInterval(() => { if (document.hidden) return; if (!token) buscarPublico(); if (pagina() === 'ranking' && !E?.jogo) buscarRanking(); }, 8000);
if (pagina() === 'ranking') buscarRanking();
if (pagina() === 'torneios') Copa.buscar();
buscarPublico().then(() => { if (pagina() === 'admin') abrirPainel(); });
if (token) conectar();
