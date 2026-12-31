import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { Banco } from './banco.js';
import { Contas, Erro } from './conta.js';
import { Amigos } from './amigos.js';
import { Torneios, CAPAS, CAPA_BYTES } from './torneios.js';
import { Loja, CATEGORIAS } from './loja.js';
import { Admin, ESCRITA, SEM_PRAZO } from './admin.js';
import { criarCorreio } from './correio.js';
import { criarGoogle } from './google.js';
import { FOTO_BYTES } from './foto.js';
import { Partida, MODOS } from './truco.js';
import { jogadaDoRobo } from './robo.js';
import { PartidaSinuca, SINUCAS } from './sinuca.js';
import { podeFicar } from '../public/fisica.js';
import { tacadaDoRobo } from './robo-sinuca.js';
import { FAIXAS, NOMES_SALAS, SALAS, TEMPOS, chaveNick, custo, fimDoMes, mesDe, nivelDe, premio, taxa, AVATARES } from './config.js';

const ARQUIVOS = {
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/tema.js': ['tema.js', 'text/javascript'], '/giro.js': ['giro.js', 'text/javascript'], '/avatar.js': ['avatar.js', 'text/javascript'], '/conta.js': ['conta.js', 'text/javascript'], '/amigos.js': ['amigos.js', 'text/javascript'], '/admin.js': ['admin.js', 'text/javascript'], '/torneios.js': ['torneios.js', 'text/javascript'], '/loja.js': ['loja.js', 'text/javascript'], '/visual.js': ['visual.js', 'text/javascript'], '/som.js': ['som.js', 'text/javascript'], '/musica.js': ['musica.js', 'text/javascript'], '/sintese.js': ['sintese.js', 'text/javascript'], '/sinuca.js': ['sinuca.js', 'text/javascript'], '/truco.js': ['truco.js', 'text/javascript'], '/esfera.js': ['esfera.js', 'text/javascript'], '/queda.js': ['queda.js', 'text/javascript'],
  '/img/verso.jpg': ['img/verso-raiz.webp', 'image/webp'], // endereço antigo: janelas abertas antes da troca ainda pedem
  '/fisica.js': ['fisica.js', 'text/javascript'], '/estilo.css': ['estilo.css', 'text/css'],
  ...Object.fromEntries(['capa.jpg', 'capa-celular.jpg', 'podio-truco.webp', 'podio-truco-celular.webp', 'podio-sinuca.webp', 'podio-sinuca-celular.webp', 'coroa.webp', 'sala-tacos.webp', 'ficha.webp', ...['classico', 'premium', 'shadow', 'bone', 'royal', 'eclipse'].map((t) => `taco-${t}.webp`), 'truco.jpg', 'sinuca.jpg', ...['raiz', 'faroeste', 'shogun', 'reliquia', 'imperial', 'draconica'].flatMap((v) => [`verso-${v}.webp`, `verso-${v}-p.webp`, `verso-${v}-m.webp`]), ...['boteco', 'sinuca', 'praia', 'campo', 'quebrada'].flatMap((f) => [`fundo-${f}.webp`, `fundo-${f}-p.webp`]), ...['classica', 'boteco', 'rua', 'atlantida', 'imperial', 'eclipse'].map((m) => `mesa-${m}.webp`), 'feltro.jpg', 'logo.png', 'logo-mesa.png', ...['paulista', 'mineiro', 'bola8', 'bola9', 'brasileira'].flatMap((m) => [`sala-${m}.jpg`, `sala-${m}-celular.jpg`, `foto-${m}.jpg`, `leque-${m}.webp`])].map((n) => ['/img/' + n, ['img/' + n, n.endsWith('png') ? 'image/png' : n.endsWith('webp') ? 'image/webp' : 'image/jpeg']])),
  ...Object.fromEntries(CAPAS.flatMap((c) => [`torneio-${c}.jpg`, `torneio-${c}-p.jpg`]).map((n) => ['/img/' + n, ['img/' + n, 'image/jpeg']])),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`/img/elo-${n}.svg`, [`img/elo-${n}.svg`, 'image/svg+xml']])),
  '/img/av-robo.svg': ['img/av-robo.svg', 'image/svg+xml'],
  ...Object.fromEntries(Array.from({ length: AVATARES }, (_, i) => `img/av-${i + 1}.webp`).map((n) => ['/' + n, [n, 'image/webp']])),
};
const SEGURANCA = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
};
const ehSinuca = (modo) => Object.hasOwn(SINUCAS, modo);
const modoValido = (modo) => typeof modo === 'string' && (Object.hasOwn(MODOS, modo) || ehSinuca(modo));
const cookieDe = (req) => /(?:^|;\s*)cd_g=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1];
const aparelhoDe = (req) => { const u = req.headers['user-agent'] ?? ''; return (/Mobi|Android|iPhone|iPad/.test(u) ? 'celular' : 'computador') + (/Edg\//.test(u) ? ' com Edge' : /Firefox\//.test(u) ? ' com Firefox' : /Chrome\//.test(u) ? ' com Chrome' : /Safari\//.test(u) ? ' com Safari' : ''); };

export function criarServidor({ arquivo, tempos = {}, correio = criarCorreio(), google = criarGoogle(), limites = true, agora = Date.now }) {
  const T = { ...TEMPOS, ...tempos };
  const banco = new Banco(arquivo, agora);
  banco.devolverPendentes();
  const online = new Map(); // id -> { nome, conexoes, fila, jogo, queda, toques }
  const filas = new Map(); // "modo:entrada" -> { id, jogador }
  const contas = new Contas({ banco, correio, agora, limites }), amigos = new Amigos({ banco, contas, agora }), loja = new Loja({ banco, agora });
  const convites = new Map(); // id -> { id, de, para, modo, entrada, vence, relogio }
  let partidas = 0, numeroConvite = 0;
  let encerrado = false;

  const jogador = ({ id, nome, foto, protegida }) => {
    if (!online.has(id)) online.set(id, { id, nome, foto, protegida: !!protegida, conexoes: new Set(), fila: null, jogo: null, queda: null, toques: [], miras: [], ...loja.de(id) });
    return online.get(id);
  };

  const montarMesas = () => SALAS.map((e, i) => ({ n: i + 1, nome: NOMES_SALAS[i], faixa: FAIXAS[Math.floor(i / 3)], xp: banco.ajustes.xp[i], entrada: e, taxa: taxa(e), custo: custo(e), premio: premio(e) }));
  let listaMesas = montarMesas();
  const salasAbertas = () => Object.fromEntries([...filas.keys()].map((k) => [k, 1]));
  // Quantas pessoas estão no site e jogando agora. Conta contas ligadas, não abas; o robô não é gente.
  let vivos = { n: 0, modos: {}, salas: {} }, vivosMandados = JSON.stringify(vivos);
  function contarVivos() {
    vivos = { n: 0, modos: {}, salas: {} };
    for (const p of online.values()) {
      if (!p.conexoes.size) continue;
      vivos.n++;
      if (!jogando(p)) continue;
      const { entrada, treino, partida: { modo } } = p.jogo;
      vivos.modos[modo] = (vivos.modos[modo] ?? 0) + 1;
      if (entrada && !treino) { const k = modo + ':' + entrada; vivos.salas[k] = (vivos.salas[k] ?? 0) + 1; }
    }
  }
  // Uma conta por segundo, e só se manda quando algum número mudou.
  const relogioVivos = setInterval(() => {
    contarVivos(); const novo = JSON.stringify(vivos);
    if (novo === vivosMandados) return;
    vivosMandados = novo; for (const id of online.keys()) evento(id, 'vivos', vivos);
  }, T.vivos ?? 1000);
  const nivel = (id) => ({ nivel: nivelDe(banco.xpTotal(id)).n, elo: banco.elo(id) });
  function estado(p) {
    let jogo = null;
    if (p.jogo) {
      const g = p.jogo, j = g.jogadores.indexOf(p), outro = g.jogadores[1 - j];
      jogo = {
        ...g.partida.visao(j), id: g.id, numero: g.numero, treino: g.treino, entrada: g.entrada, premio: g.entrada ? premio(g.entrada) : 0, custo: g.entrada ? custo(g.entrada) : 0, torneio: g.torneio ? { id: g.torneio.id, nome: g.torneio.nome, fase: g.torneio.fase, campeao: g.campeao, ...g.desfecho?.[p.id] } : null, resultado: g.ganhos?.[p.id] ?? null,
        adversario: outro?.nome ?? 'Robô do Boteco', fotoDele: outro ? outro.foto : 'av-robo', nivelDele: outro ? nivel(outro.id) : null, duelo: Math.max(0, g.abre - Date.now()), usaDele: outro ? { taco: outro.usa.taco } : null, // só o taco é visto pelos dois; verso, mesa e fundo são de quem usa
        caiu: !!outro && outro.conexoes.size === 0,
        resta: g.prazo ? Math.max(0, g.prazo - Date.now()) : null, total: g.sinuca ? T.tacada : T.jogada,
      };
    }
    return {
      eu: { nome: p.nome, foto: p.foto, ...nivel(p.id), dono: p.id === admin.dono() || undefined, protegida: p.protegida, saldo: banco.saldo(p.id), recarga: banco.recarga(p.id), itens: p.itens, usa: p.usa }, salas: salasAbertas(), vivos, jogo,
      fila: p.fila && { modo: p.fila.modo, entrada: p.fila.entrada, ha: Date.now() - p.fila.desde },
      mesas: listaMesas,
    };
  }
  const enviar = (p) => {
    if (!p.conexoes.size) return;
    const msg = `data: ${JSON.stringify(estado(p))}\n\n`;
    for (const r of p.conexoes) r.write(msg);
  };
  const enviarLobby = () => { for (const p of online.values()) if (!p.jogo) enviar(p); };
  const enviarJogo = (g) => g.jogadores.forEach((p) => p && p.jogo === g && enviar(p));

  // ---------- amigos: quem está on-line, mensagens e convites ----------
  const evento = (id, tipo, dados) => { for (const r of online.get(id)?.conexoes ?? []) r.write(`event: ${tipo}\ndata: ${JSON.stringify(dados)}\n\n`); };
  const jogando = (p) => !!p?.jogo && p.jogo.partida.fase !== 'fim';
  function situacao(id) {
    const p = online.get(id);
    if (!p?.conexoes.size) return { situacao: 'offline' };
    return jogando(p) ? { situacao: 'partida', modo: p.jogo.partida.modo } : { situacao: 'online' };
  }
  // Várias mudanças seguidas viram um aviso só.
  const avisos = new Map();
  function mandarLista(id) {
    if (encerrado || avisos.has(id) || !online.get(id)?.conexoes.size) return;
    avisos.set(id, setTimeout(() => { avisos.delete(id); if (!encerrado) evento(id, 'amigos', amigos.lista(id, situacao)); }, T.aviso ?? 120));
  }
  const avisarAmigos = (id) => { for (const a of amigos.ids(id)) mandarLista(a); };

  const verConvite = (c, quem) => ({ id: c.id, nome: quem.nome, foto: quem.foto, elo: banco.elo(quem.id), modo: c.modo, entrada: c.entrada, resta: Math.max(0, c.vence - Date.now()) });
  function mandarConvites(id, aviso) {
    const l = [...convites.values()], meu = l.find((c) => c.de.id === id);
    evento(id, 'convites', { recebidos: l.filter((c) => c.para.id === id).map((c) => verConvite(c, c.de)), enviado: meu ? verConvite(meu, meu.para) : null, aviso });
  }
  function fecharConvite(c, avisoDe, avisoPara) {
    if (!convites.delete(c.id)) return;
    clearTimeout(c.relogio);
    mandarConvites(c.de.id, avisoDe); mandarConvites(c.para.id, avisoPara);
  }
  // Quem começou a jogar ou entrou em uma fila não segura mais o próprio convite.
  function largarConvites(p, recebidos) {
    for (const c of [...convites.values()]) {
      if (c.de === p) fecharConvite(c, undefined, `${p.nome} não está mais esperando`);
      else if (recebidos && c.para === p) fecharConvite(c, `${p.nome} entrou em outra partida`);
    }
  }
  function convidar(s, { nick, modo, entrada }) {
    if (!modoValido(modo) || !SALAS.includes(entrada)) throw new Erro('Mesa inválida');
    const eu = jogador(s), alvo = amigos.achar(nick, s.id), ele = online.get(alvo.id), r = amigos.relacao(s.id, alvo.id);
    if (r === 'bloqueado') throw new Erro('Desbloqueie essa pessoa primeiro');
    if (jogando(eu)) throw new Erro('Termine a partida primeiro');
    if (eu.fila) throw new Erro('Saia da fila primeiro');
    livreDeTorneio(s.id);
    // Sem amizade, a resposta não conta se a pessoa está on-line, jogando ou bloqueou.
    const fechado = new Erro(`${alvo.nome} não pode receber convites agora`);
    if (alvo.chamar === 'ninguem' || (alvo.chamar === 'amigos' && r !== 'amigos') || amigos.bloqueou(alvo.id, s.id)) throw fechado;
    if (!ele?.conexoes.size) throw r === 'amigos' ? new Erro(`${alvo.nome} está off-line`) : fechado;
    if (torneios.ocupado(alvo.id)) throw r === 'amigos' ? new Erro(`${alvo.nome} está em um torneio`) : fechado;
    if (jogando(ele)) throw r === 'amigos' ? new Erro(`${alvo.nome} está em partida`) : fechado;
    if ([...convites.values()].filter((c) => c.para === ele).length >= 5) throw fechado;
    if (banco.saldo(s.id) < custo(entrada)) throw new Erro('Faltam fichas para esta sala');
    contas.freio('convite:' + s.id, 20, 600000); contas.freio(`convite:${s.id}:${alvo.id}`, 5, 600000);
    largarConvites(eu);
    const espera = T.convite ?? 45000, c = { id: ++numeroConvite, de: eu, para: ele, modo, entrada, vence: Date.now() + espera };
    c.relogio = setTimeout(() => fecharConvite(c, `${ele.nome} não respondeu`), espera);
    convites.set(c.id, c);
    mandarConvites(eu.id); mandarConvites(ele.id);
  }
  function responderConvite(s, { id, acao }) {
    const c = convites.get(id);
    if (!c || (acao === 'cancelar' ? c.de.id : c.para.id) !== s.id) throw new Erro('Esse convite não vale mais');
    if (acao === 'cancelar') return fecharConvite(c, undefined, `${c.de.nome} cancelou o convite`);
    if (acao === 'recusar') return fecharConvite(c, `${c.para.nome} não quis jogar agora`);
    if (acao !== 'aceitar') throw new Erro('Pedido inválido');
    if (jogando(c.para)) throw new Erro('Termine a partida primeiro');
    livreDeTorneio(c.para.id);
    if (torneios.ocupado(c.de.id)) { fecharConvite(c); throw new Erro(`${c.de.nome} não está mais esperando`); }
    if (!c.de.conexoes.size || jogando(c.de)) { fecharConvite(c); throw new Erro(`${c.de.nome} não está mais esperando`); }
    if (banco.saldo(c.para.id) + (c.para.fila ? custo(c.para.fila.entrada) : 0) < custo(c.entrada)) throw new Erro('Faltam fichas para esta sala');
    if (banco.saldo(c.de.id) < custo(c.entrada)) { fecharConvite(c, 'Faltam fichas para esta sala'); throw new Erro(`${c.de.nome} ficou sem fichas para esta sala`); }
    sairDaFila(c.para);
    const mesa = banco.abrir(c.modo, c.entrada, c.de.id);
    try { banco.completar(mesa, c.para.id); } catch (e) { banco.devolver(mesa); throw e; }
    iniciar(c.modo, c.entrada, mesa, [c.de, c.para]);
    enviarLobby();
  }

  // ---------- torneios ----------
  const livreDeTorneio = (id) => { const m = torneios.ocupado(id); if (m) throw new Erro(m); };
  const mandarChamada = (id, aviso) => evento(id, 'torneio', { chamada: torneios.chamadaDe(id), aviso });
  let mudouTorneio = null;
  const torneios = new Torneios({ banco, agora, chamada: T.chamada ?? 90000, ao: {
    saldo: (id) => { const p = online.get(id); if (p) enviar(p); },
    // Ao religar o site ninguém está conectado ainda, e os torneios ainda estão sendo montados.
    aviso: (id, texto) => online.has(id) && evento(id, 'torneio', { chamada: torneios.chamadaDe(id), aviso: texto }),
    chamar: (id) => mandarChamada(id),
    parar: (id) => { for (const p of online.values()) if (p.jogo?.torneio?.id === id && jogando(p)) { clearTimeout(p.jogo.relogio); p.jogo = null; enviar(p); avisarAmigos(p.id); if (!p.conexoes.size) contarQueda(p); } },
    tirarDaFila: (id) => { const p = online.get(id); if (p) { sairDaFila(p); largarConvites(p, true); } },
    mudou: () => { if (encerrado || mudouTorneio) return; mudouTorneio = setTimeout(() => { mudouTorneio = null; if (!encerrado) for (const id of online.keys()) evento(id, 'torneios', {}); }, T.aviso ?? 120); },
    comecar({ torneio, modo, contas: ids }) {
      iniciar(modo, 0, `${torneio.id}:${torneio.rodada}:${torneio.n}`, ids.map((id) => { const c = contas.conta(id); return jogador({ ...c, protegida: !!(c.email || c.google) }); }), torneio);
    },
  } });

  // ---------- painel do dono ----------
  const admin = new Admin({ banco, contas, loja, torneios, correio, agora, ao: {
    situacao, refrescar,
    aoVivo() {
      const jogos = new Set(), gente = [];
      for (const p of online.values()) { if (jogando(p)) jogos.add(p.jogo); if (p.conexoes.size) gente.push({ id: p.id, nome: p.nome, foto: p.foto, fila: p.fila && { modo: p.fila.modo, entrada: p.fila.entrada }, ...situacao(p.id) }); }
      return { online: gente, partidas: [...jogos].map((g) => ({ numero: g.numero, modo: g.partida.modo, entrada: g.entrada, treino: g.treino, torneio: g.torneio?.nome ?? null, a: g.jogadores[0].nome, b: g.jogadores[1]?.nome ?? 'Robô do Boteco', placar: g.partida.modo === 'bola8' || g.partida.modo === 'bola9' ? null : g.partida.pontos, ha: Date.now() - g.desde })) };
    },
    suspender(id) {
      torneios.retirar(id);
      const p = online.get(id); if (!p) return;
      largarConvites(p, true); sairDaFila(p); desistir(p, 'desistiu');
      for (const r of p.conexoes) r.end();
    },
    torneios: () => { for (const id of online.keys()) evento(id, 'torneios', {}); },
    publico: () => { listaMesas = montarMesas(); for (const p of online.values()) { Object.assign(p, loja.de(p.id)); evento(p.id, 'novidade', {}); if (!p.jogo) enviar(p); } },
  } });

  function programar(g) {
    clearTimeout(g.relogio);
    g.prazo = null;
    const m = g.partida;
    if (m.fase === 'fim') return;
    if (m.fase === 'rodada' || m.fase === 'mao') {
      g.relogio = setTimeout(() => { m.avancar(); seguir(g); }, m.fase === 'mao' ? T.mao : T.rodada);
      return;
    }
    if (m.fase === 'tacada') {
      g.relogio = setTimeout(() => { m.avancar(); seguir(g); }, T.animacao ?? m.duracao);
      return;
    }
    // Enquanto a tela do duelo está aberta, o tempo da primeira jogada ainda não corre.
    const vez = m.vez, limite = g.sinuca ? T.tacada : T.jogada, abertura = Math.max(0, g.abre - Date.now());
    if (!g.jogadores[vez]) {
      // Mão nova: o robô espera as cartas serem distribuídas na tela.
      const nova = !g.sinuca && g.mao !== m.mao;
      g.mao = m.mao;
      if (g.sinuca) return roboTaca(g, vez, abertura);
      g.relogio = setTimeout(() => { m.agir(vez, jogadaDoRobo(m.visao(vez))); seguir(g); }, abertura + (nova ? T.robo * 2 : T.robo));
      return;
    }
    g.prazo = Date.now() + abertura + limite;
    g.relogio = setTimeout(() => {
      if (g.sinuca) m.estourar(vez);
      else m.agir(vez, m.fase === 'jogar' ? { tipo: 'carta', indice: 0 } : { tipo: 'correr' });
      seguir(g);
    }, abertura + limite);
  }
  // O robô também mira: procura o ângulo, ajusta, puxa o taco e só então taca.
  function roboTaca(g, vez, abertura) {
    const m = g.partida, t = tacadaDoRobo(m.visao(vez)), lado = Math.random() < 0.5 ? -1 : 1, livre = m.naMao ? { x: t.x, y: t.y } : null;
    const passos = [[0.3, 0.3, 0], [0.55, -0.07, 0], [0.5, 0, 0], [0.45, 0, t.forca]];
    const andar = (i, espera) => {
      g.relogio = setTimeout(() => {
        if (i === passos.length) { m.agir(vez, t); return seguir(g); }
        const [dura, desvio, r] = passos[i];
        mostrarMira(g, vez, { a: t.angulo + desvio * lado, r, ...livre, calma: true });
        andar(i + 1, dura * T.robo);
      }, espera);
    };
    andar(0, abertura);
  }
  // Só desenho: o que o adversário vê do taco de quem está mirando. Não muda nada no jogo.
  function mostrarMira(g, vez, d) {
    g.mira = { seq: g.partida.seq, ...d };
    const outro = g.jogadores[1 - vez];
    if (outro?.jogo === g) evento(outro.id, 'mira', g.mira);
  }
  function seguir(g) {
    if (g.partida.fase === 'fim' && !g.pago) {
      g.pago = true;
      g.jogadores.forEach((p) => p && clearTimeout(p.queda));
      const venceu = g.partida.vencedor;
      if (g.torneio) g.desfecho = torneios.terminou(g.torneio, g.jogadores[venceu].id, g.partida.motivo === 'desistiu' ? 'Desistiu' : g.partida.motivo === 'queda' ? 'Caiu da partida' : !g.sinuca || g.partida.modo === 'brasileira' ? `${g.partida.pontos[venceu]} × ${g.partida.pontos[1 - venceu]}` : null);
      else if (!g.treino) g.ganhos = banco.pagar(g.id, g.jogadores[venceu].id);
      for (const p of g.jogadores) if (p) avisarAmigos(p.id);
    }
    programar(g);
    enviarJogo(g);
  }
  function iniciar(modo, entrada, id, jogadores, torneio = null) {
    const g = { id, torneio, numero: ++partidas, desde: Date.now(), abre: Date.now() + T.duelo, campeao: torneio ? torneios.premioDoCampeao(torneio.id) : 0, entrada, jogadores, treino: !jogadores[1], sinuca: ehSinuca(modo), partida: ehSinuca(modo) ? new PartidaSinuca(modo) : new Partida(modo) };
    for (const p of jogadores) if (p) { p.jogo = g; p.fila = null; largarConvites(p, true); avisarAmigos(p.id); }
    seguir(g);
    for (const p of jogadores) if (p && !p.conexoes.size) contarQueda(p);
  }
  function sairDaFila(p) {
    if (!p.fila) return;
    filas.delete(p.fila.chave);
    banco.devolver(p.fila.id);
    p.fila = null;
    enviarLobby();
  }
  function desistir(p, motivo) {
    const g = p.jogo;
    if (!g || g.partida.fase === 'fim') return;
    g.partida.encerrar(1 - g.jogadores.indexOf(p), motivo);
    seguir(g);
  }
  function contarQueda(p) {
    clearTimeout(p.queda);
    if (encerrado) return;
    p.queda = setTimeout(() => {
      if (p.conexoes.size) return;
      if (p.fila) sairDaFila(p);
      desistir(p, 'queda');
      p.jogo = null;
      online.delete(p.id);
    }, p.fila ? T.filaQueda : T.queda);
  }

  const virada = setInterval(() => { try { contas.faxina(); amigos.faxina(); if (banco.fecharMeses()) enviarLobby(); } catch (e) { console.error(e); } }, 30000);

  const relogioTorneios = setInterval(() => { try { torneios.tique(); } catch (e) { console.error(e); } }, T.torneios ?? 1000);

  const acoes = {
    mesa(p, { modo, entrada }) {
      if (!modoValido(modo) || !SALAS.includes(entrada)) throw new Erro('Mesa inválida');
      if (p.jogo || p.fila) throw new Erro('Você já está em uma mesa');
      livreDeTorneio(p.id);
      const chave = `${modo}:${entrada}`, espera = filas.get(chave);
      if (espera) {
        banco.completar(espera.id, p.id);
        filas.delete(chave);
        iniciar(modo, entrada, espera.id, [espera.jogador, p]);
      } else {
        const id = banco.abrir(modo, entrada, p.id);
        p.fila = { id, chave, modo, entrada, desde: Date.now() };
        filas.set(chave, { id, jogador: p });
        largarConvites(p);
        if (!p.conexoes.size) contarQueda(p);
      }
      enviarLobby();
    },
    treino(p, { modo }) {
      if (!modoValido(modo)) throw new Erro('Modalidade inválida');
      if (p.jogo || p.fila) throw new Erro('Você já está em uma mesa');
      livreDeTorneio(p.id);
      iniciar(modo, 0, null, [p, null]);
    },
    jogada(p, { seq, tipo, indice, angulo, forca, x, y, ex, ey }) {
      const g = p.jogo;
      if (!g) throw new Erro('Você não está jogando');
      if (seq !== g.partida.seq) throw new Erro('A mesa já mudou, tente de novo', 409);
      g.partida.agir(g.jogadores.indexOf(p), { tipo, indice, angulo, forca, x, y, ex, ey });
      seguir(g);
    },
    mira(p, { seq, a, r, x, y }) {
      const g = p.jogo, m = g?.partida, j = g?.jogadores.indexOf(p);
      // Mira atrasada é comum quando a rede engasga: some sem reclamar.
      if (!g?.sinuca || seq !== m.seq || m.fase !== 'jogar' || m.vez !== j) return;
      if (!Number.isFinite(a) || Math.abs(a) > 10 || !Number.isFinite(r) || r < 0 || r > 1) throw new Erro('Pedido inválido');
      mostrarMira(g, j, { a, r, ...(m.naMao && Number.isFinite(x) && Number.isFinite(y) && podeFicar(m.bolas, x, y, m.naMao) && { x, y }) });
    },
    cancelar: sairDaFila,
    desistir: (p) => desistir(p, 'desistiu'),
    fechar(p) {
      if (p.jogo && p.jogo.partida.fase !== 'fim') throw new Erro('A partida ainda não acabou');
      p.jogo = null;
      enviar(p);
    },
    recarregar(p) {
      if (p.jogo || p.fila) throw new Erro('Termine a partida primeiro');
      banco.recarregar(p.id);
      enviar(p);
    },
  };

  // Mudou algo que os outros veem: atualiza quem está on-line e a mesa em que ele está.
  function refrescar(id) {
    const p = online.get(id), c = contas.conta(id);
    if (!p) return;
    p.nome = c.nome; p.foto = c.foto; p.protegida = !!(c.email || c.google); Object.assign(p, loja.de(id));
    if (p.jogo) enviarJogo(p.jogo); else enviar(p);
    mandarLista(id); avisarAmigos(id);
  }
  function derrubar(id, sessoes) { for (const r of online.get(id)?.conexoes ?? []) if (sessoes.includes(r.sessao)) r.end(); }

  // Pedidos sem estar logado. Cada um devolve o que a página recebe.
  const portas = {
    'criar-conta': async (d, req) => ({ token: await contas.criar(d, ipDe(req), aparelhoDe(req)) }),
    login: async (d, req) => ({ token: await contas.entrar(d, ipDe(req), aparelhoDe(req)) }),
    esqueci: (d, req) => { contas.esqueci(d, ipDe(req)); return { ok: true }; },
    async redefinir(d, req) {
      const { token, caidas } = await contas.redefinir(d, ipDe(req), aparelhoDe(req)), { id } = banco.porToken(token);
      derrubar(id, caidas); refrescar(id);
      return { token };
    },
    async 'google-comecar'({ para, atual }, req, res) {
      if (!google.ligado) throw new Erro('A entrada com o Google ainda não está ligada neste site');
      if (!['entrar', 'ligar', 'confirmar'].includes(para)) throw new Erro('Pedido inválido');
      contas.freio('google:' + ipDe(req), 30, 900000);
      const s = para === 'entrar' ? null : sessaoDe(req);
      if (para === 'ligar') await contas.identidade(s, atual);
      const { url, cookie } = google.comecar({ para, conta: s?.id, sessao: s?.sessao });
      res.setHeader('Set-Cookie', cookie);
      return { url };
    },
    'google-terminar'({ codigo }, req) {
      const r = google.buscarResultado(codigo, cookieDe(req));
      return r.para === 'entrar' ? { para: 'entrar', nova: r.nova, token: banco.criarSessao(r.conta, aparelhoDe(req)) } : r;
    },
  };
  async function voltaDoGoogle(req, res) {
    const q = new URL(req.url, 'http://x').searchParams, cookie = cookieDe(req);
    let r;
    try {
      if (!google.ligado) throw new Erro('A entrada com o Google ainda não está ligada neste site');
      const { ida, pessoa } = await google.voltar({ state: q.get('state'), code: q.get('code') }, cookie);
      if (ida.para === 'entrar') { const { conta, caidas, nova } = contas.entrarComGoogle(pessoa, ipDe(req)); derrubar(conta, caidas); refrescar(conta); if (!nova) contas.anotar(conta, `Entrada com o Google em ${aparelhoDe(req)}`); r = { para: 'entrar', conta, nova }; }
      else if (ida.para === 'ligar') { contas.ligarGoogle(ida.conta, pessoa); refrescar(ida.conta); r = { para: 'ligar' }; }
      else { contas.confirmarGoogle(ida.conta, ida.sessao, pessoa); r = { para: 'confirmar' }; }
    } catch (e) { if (e.code) console.error(e); r = { erro: e.code || e.name !== 'Error' ? 'O Google não respondeu. Tente de novo.' : e.message }; }
    res.writeHead(302, { ...SEGURANCA, Location: '/#google=' + google.guardar(r, cookie) });
    res.end();
  }
  // Pedidos de quem está logado, sobre a própria conta.
  const daConta = {
    proteger: async (s, d) => { await contas.proteger(s, d); refrescar(s.id); },
    senha: async (s, d) => derrubar(s.id, await contas.trocarSenha(s, d)),
    email: (s, d) => contas.trocarEmail(s, d),
    'codigo-email': (s) => contas.pedirConfirmacao(s),
    'confirmar-email': (s, d) => derrubar(s.id, contas.confirmarEmail(s, d)),
    inscrever: (s, d) => torneios.inscrever(s.id, d),
    desinscrever: (s, d) => torneios.desinscrever(s.id, d),
    'entrar-torneio': (s, d) => { if (jogando(online.get(s.id))) throw new Erro('Termine a partida primeiro'); if (!online.get(s.id)?.conexoes.size) throw new Erro('Sem conexão com o site'); torneios.entrar(s.id, d); },
    comprar: (s, d) => { loja.comprar(s.id, d); refrescar(s.id); },
    usar: (s, d) => { loja.usar(s.id, d); refrescar(s.id); },
    nick: (s, d) => { contas.trocarNick(s.id, d.nome); refrescar(s.id); },
    chamar: (s, d) => contas.chamar(s.id, d.quem),
    avatar: (s, d) => { contas.porAvatar(s.id, d.avatar); refrescar(s.id); },
    'tirar-foto': (s) => { contas.largarFoto(s.id); refrescar(s.id); },
    denunciar: (s, d) => { const id = contas.denunciar(s.id, d, (a, b) => amigos.provas(a, b)); if (id) refrescar(id); },
    amizade: (s, d) => {
      const { id, novo } = amigos.mudar(s.id, d);
      if (d.acao === 'bloquear') for (const c of [...convites.values()]) if ((c.de.id === s.id && c.para.id === id) || (c.de.id === id && c.para.id === s.id)) fecharConvite(c, c.de.id === id ? `${c.para.nome} não quis jogar agora` : undefined);
      mandarLista(s.id); mandarLista(id);
      if (novo) evento(id, 'pedido', { nome: s.nome });
    },
    mensagem: (s, d) => { const { ele, m } = amigos.mandar(s.id, d); evento(s.id, 'mensagem', { ...m, com: ele.nome, minha: true }); evento(ele.id, 'mensagem', { ...m, com: s.nome, minha: false }); mandarLista(ele.id); },
    lida: (s, d) => { amigos.ler(s.id, d); mandarLista(s.id); },
    convidar, convite: responderConvite,
    'sair-dos-outros': (s) => { derrubar(s.id, banco.encerrarSessoes(s.id, s.sessao)); contas.anotar(s.id, 'Saída dos outros aparelhos'); },
    sair: (s) => { if (!s.protegida) throw new Erro('Crie e-mail e senha antes de sair, ou você perde esta conta'); banco.db.prepare('DELETE FROM sessoes WHERE hash = ?').run(s.sessao); derrubar(s.id, [s.sessao]); },
  };
  const ipDe = (req) => req.socket.remoteAddress;

  async function bruto(req, max) {
    if (+req.headers['content-length'] > max) throw new Erro('Arquivo grande demais', 413);
    const partes = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw new Erro('Arquivo grande demais', 413); partes.push(c); }
    return Buffer.concat(partes);
  }
  async function corpo(req) {
    if (!req.headers['content-type']?.startsWith('application/json')) throw new Erro('Formato inválido', 415);
    let t = '';
    for await (const c of req) { t += c; if (t.length > 2048) throw new Erro('Pedido grande demais', 413); }
    let d;
    try { d = JSON.parse(t); } catch { throw new Erro('Pedido inválido'); }
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Erro('Pedido inválido');
    return d;
  }
  function sessaoDe(req) {
    const t = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1], s = t && banco.porToken(t);
    if (!s) throw new Erro('Entre novamente', 401);
    if (s.suspensa > agora()) throw new Erro(`Sua conta está suspensa ${s.suspensa >= SEM_PRAZO ? 'sem prazo para voltar' : 'até ' + new Date(s.suspensa).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}. Motivo: ${s.suspensao}.`, 451);
    return s;
  }
  function limitar(lista, max, janela) {
    const agora = Date.now();
    while (lista.length && lista[0] < agora - janela) lista.shift();
    if (lista.length >= max) throw new Erro('Calma aí, muitos pedidos seguidos', 429);
    lista.push(agora);
  }

  const servidor = http.createServer(async (req, res) => {
    const json = (status, d) => { res.writeHead(status, { ...SEGURANCA, 'Content-Type': 'application/json; charset=utf-8', ...(status === 413 && { Connection: 'close' }) }); res.end(JSON.stringify(d)); };
    try {
      const rota = req.url.split('?')[0];
      if (req.method === 'GET' && Object.hasOwn(ARQUIVOS, rota)) {
        const [nome, tipo] = ARQUIVOS[rota];
        const dados = await readFile(new URL(`../public/${nome}`, import.meta.url));
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': tipo.startsWith('image/') ? tipo : `${tipo}; charset=utf-8`, ...(tipo.startsWith('image/') && { 'Cache-Control': 'max-age=3600' }) });
        return res.end(dados);
      }
      if (req.method === 'GET' && rota === '/api/publico') return json(200, { mesas: listaMesas, salas: salasAbertas(), vivos, google: google.ligado, email: correio.modo, loja: { categorias: CATEGORIAS, itens: loja.itens } });
      if (req.method === 'GET' && rota === google.caminho) return await voltaDoGoogle(req, res);
      if (req.method === 'GET' && /^\/foto\/[a-f0-9]{32}$/.test(rota)) {
        const dados = contas.foto(rota.slice(6));
        if (!dados) throw new Erro('Não encontrado', 404);
        res.writeHead(200, { ...SEGURANCA, 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=300' });
        return res.end(dados);
      }
      if (req.method === 'GET' && /^\/capa\/[a-f0-9]{32}$/.test(rota)) {
        const dados = torneios.capa(rota.slice(6));
        if (!dados) throw new Erro('Não encontrado', 404);
        res.writeHead(200, { ...SEGURANCA, 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=3600' });
        return res.end(dados);
      }
      if (req.method === 'GET' && rota === '/api/perfil') return json(200, contas.perfil(sessaoDe(req)));
      if (req.method === 'GET' && rota === '/api/historico') return json(200, contas.historico(sessaoDe(req).id, Number(new URL(req.url, 'http://x').searchParams.get('antes')) || Infinity));
      if (req.method === 'GET' && rota === '/api/jogador') {
        const s = sessaoDe(req), nick = new URL(req.url, 'http://x').searchParams.get('nick'), j = contas.publico(nick);
        if (chaveNick(j.nome) === chaveNick(s.nome)) return json(200, j);
        const { id } = amigos.achar(nick, s.id);
        return json(200, { ...j, relacao: amigos.relacao(s.id, id), escreveu: amigos.provas(s.id, id).length > 0 });
      }
      if (req.method === 'GET' && rota === '/api/buscar') return json(200, { lista: amigos.buscar(sessaoDe(req).id, new URL(req.url, 'http://x').searchParams.get('nick')) });
      if (req.method === 'GET' && rota === '/api/conversa') { const q = new URL(req.url, 'http://x').searchParams; return json(200, amigos.conversa(sessaoDe(req).id, q.get('nick'), Number(q.get('antes')) || Infinity)); }
      if (req.method === 'GET' && rota === '/api/ranking') {
        const t = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1], eu = (t && banco.porToken(t)?.id) || null, hora = agora();
        return json(200, { mes: mesDe(hora), resta: fimDoMes(hora) - hora, premios: banco.ajustes.premios, truco: banco.ranking('truco', eu), sinuca: banco.ranking('sinuca', eu), total: eu ? banco.xpTotal(eu) : 0 });
      }
      if (req.method === 'GET' && (rota === '/api/torneios' || rota === '/api/torneio')) {
        const t = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization ?? '')?.[1], eu = (t && banco.porToken(t)?.id) || null;
        return json(200, rota === '/api/torneios' ? { lista: torneios.lista(eu) } : torneios.ver(new URL(req.url, 'http://x').searchParams.get('id'), eu));
      }
      if (rota.startsWith('/api/admin/')) {
        const s = sessaoDe(req), qual = rota.slice(11), q = new URL(req.url, 'http://x').searchParams;
        if (req.method === 'GET' && qual === 'estado') return json(200, admin.estado(s));
        if (req.method === 'POST' && qual === 'assumir') { await admin.assumir(s, await corpo(req)); return json(200, { ok: true }); }
        if (req.method === 'POST' && qual === 'abrir') return json(200, await admin.abrir(s, await corpo(req), aparelhoDe(req)));
        // O painel se atualiza sozinho: isso não conta como uso, senão a trava nunca fecharia.
        admin.exigir(s, qual !== 'painel');
        if (req.method === 'GET') {
          const ver = { painel: () => admin.painel(), jogadores: () => admin.jogadores(q.get('q'), +q.get('p')), jogador: () => admin.jogador(q.get('id')), torneios: () => admin.verTorneios(), loja: () => admin.verLoja(), ajustes: () => admin.verAjustes(), denuncias: () => admin.denuncias(), registro: () => admin.registro(+q.get('antes')) };
          if (Object.hasOwn(ver, qual)) return json(200, ver[qual]());
        } else if (req.method === 'POST' && qual === 'fechar') { admin.abertas.delete(s.sessao); return json(200, { ok: true }); }
        else if (req.method === 'POST' && qual === 'capa') {
          if (req.headers['content-type'] !== 'image/jpeg') throw new Erro('Essa imagem não serve. Use uma imagem JPG, PNG ou WebP.', 415);
          const d = await bruto(req, CAPA_BYTES); admin.exigir(s); return json(200, admin.capa(d));
        }
        else if (req.method === 'POST' && ESCRITA.includes(qual)) { const d = await corpo(req); admin.exigir(s); admin[qual](d); return json(200, { ok: true }); }
        throw new Erro('Não encontrado', 404);
      }
      if (req.method === 'GET' && rota === '/api/eventos') {
        const s = sessaoDe(req), p = jogador(s);
        res.sessao = s.sessao;
        if (p.conexoes.size >= 5) throw new Erro('Muitas abas abertas', 429);
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': 'text/event-stream; charset=utf-8' });
        clearTimeout(p.queda);
        p.conexoes.add(res); contarVivos();
        const pulso = setInterval(() => res.write(': oi\n\n'), 15000);
        res.on('close', () => {
          clearInterval(pulso);
          p.conexoes.delete(res);
          if (!p.conexoes.size && !encerrado) { largarConvites(p); avisarAmigos(p.id); contarQueda(p); if (p.jogo) enviarJogo(p.jogo); }
        });
        if (p.jogo) enviarJogo(p.jogo); else enviar(p);
        if (p.jogo?.mira && p.jogo.mira.seq === p.jogo.partida.seq && p.jogo.partida.vez !== p.jogo.jogadores.indexOf(p)) evento(p.id, 'mira', p.jogo.mira);
        mandarLista(p.id); mandarConvites(p.id); mandarChamada(p.id);
        if (p.conexoes.size === 1) avisarAmigos(p.id);
        return;
      }
      const nome = rota.startsWith('/api/') ? rota.slice(5) : '';
      if (req.method === 'POST' && Object.hasOwn(acoes, nome)) {
        const p = jogador(sessaoDe(req));
        if (nome === 'mira') limitar(p.miras, 90, 5000); else limitar(p.toques, 20, 5000);
        const d = await corpo(req);
        acoes[nome](p, d);
        return json(200, { ok: true });
      }
      if (req.method === 'POST' && Object.hasOwn(portas, nome)) return json(200, await portas[nome](await corpo(req), req, res));
      if (req.method === 'POST' && nome === 'foto') {
        const s = sessaoDe(req);
        if (req.headers['content-type'] !== 'image/jpeg') throw new Erro('Essa imagem não serve. Use uma foto JPG, PNG ou WebP.', 415);
        contas.porFoto(s.id, await bruto(req, FOTO_BYTES)); refrescar(s.id);
        return json(200, { ok: true });
      }
      if (req.method === 'POST' && Object.hasOwn(daConta, nome)) {
        const s = sessaoDe(req);
        contas.freio('conta:' + s.id, 120, 60000);
        await daConta[nome](s, await corpo(req));
        return json(200, { ok: true });
      }
      json(404, { erro: 'Não encontrado' });
    } catch (e) {
      if (!res.headersSent) json(e.status ?? 400, { erro: e.code ? 'Algo deu errado' : e.message });
      if (e.code) console.error(e);
    }
  });
  servidor.on('close', () => {
    encerrado = true;
    clearInterval(virada); clearInterval(relogioTorneios); clearInterval(relogioVivos); clearTimeout(mudouTorneio);
    for (const c of convites.values()) clearTimeout(c.relogio);
    for (const t of avisos.values()) clearTimeout(t);
    for (const p of online.values()) { clearTimeout(p.queda); if (p.jogo) clearTimeout(p.jogo.relogio); }
    banco.fechar();
  });
  return { servidor, banco, torneios, admin };
}
