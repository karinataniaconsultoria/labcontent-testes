// Desenho da frase por cima do vídeo, no navegador (canvas).
// Tradução de vfa/estilos.py da aplicação do PC: mesmas medidas, quebra de linha e faixa segura.
// Medidas em pixels de um quadro de 1080 x 1920; em outros tamanhos tudo é proporcional.

export const LARGURA = 1080;
export const ALTURA = 1920;

// Faixa segura do Reels: fora dela ficam o topo do app, o nome, a legenda e os botões da direita.
export const FAIXA_SEGURA = { topo: 270, base: ALTURA - 420, esquerda: 65, direita: LARGURA - 120 };

export const POSICOES = { em_cima: 'Em cima', meio: 'Meio', embaixo: 'Embaixo' };

export const ESTILOS = {
  // ESTILO2.png: serifada estreita branca, sombra suave, linhas bem juntas
  delicado: {
    id: 'delicado', nome: 'Delicado',
    familia: 'Instrument Serif', peso: 400,
    tamanho: 80, entrelinha: 0.92, espacamento: -1.5, engrossar: 1.3,
    cor: '#ffffff',
    sombra: { cor: '0,0,0', opacidade: 0.45, desfoque: 9, dy: 3 },
    alinhamento: 'centro', largura_max: 0.50, largura_longa: 0.68, centro_y: 0.55, max_linhas: 5,
  },
  // LC Serif = Source Serif 4 fixada em peso 430 e tamanho óptico 20
  caixa: {
    id: 'caixa', nome: 'Caixa branca',
    familia: 'LC Serif', peso: 400,
    tamanho: 47, entrelinha: 1.16, espacamento: 0, engrossar: 0,
    cor: '#141414',
    caixa: { cor: '#ffffff', x: 0.40, topo: 0.50, base: 0.42 },
    alinhamento: 'esquerda', largura_max: 0.74, centro_y: 0.55, max_linhas: 4,
  },
  contorno: {
    id: 'contorno', nome: 'Contorno',
    familia: 'Instrument Serif', peso: 400,
    tamanho: 76, entrelinha: 0.95, espacamento: -1.5, engrossar: 1.3,
    cor: '#ffffff',
    contorno: { cor: '#191919', largura: 3 },
    sombra: { cor: '0,0,0', opacidade: 0.25, desfoque: 6, dy: 2 },
    alinhamento: 'centro', largura_max: 0.77, centro_y: 0.60, max_linhas: 4,
  },
  // LC Sans = TikTok Sans fixada em peso 800
  classico: {
    id: 'classico', nome: 'Clássico',
    familia: 'LC Sans', peso: 800,
    tamanho: 54, entrelinha: 1.16, espacamento: -1.5, engrossar: 0,
    cor: '#ffffff',
    contorno: { cor: '#0f0f0f', largura: 2.5 },
    sombra: { cor: '0,0,0', opacidade: 0.30, desfoque: 5, dy: 2 },
    alinhamento: 'centro', largura_max: 0.78, centro_y: 0.663, max_linhas: 5,
  },
};

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const segmentador = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('pt', { granularity: 'grapheme' }) : null;

function grafemas(texto) {
  if (!texto) return [];
  return segmentador ? Array.from(segmentador.segment(texto), (s) => s.segment) : Array.from(texto);
}

export function limpar(frase) {
  const linhas = (frase || '').normalize('NFC').replace(/\r/g, '').split('\n').map((l) => l.split(/\s+/).filter(Boolean).join(' '));
  while (linhas.length && !linhas[0]) linhas.shift();
  while (linhas.length && !linhas[linhas.length - 1]) linhas.pop();
  return linhas.join('\n');
}

function novoCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

class Medidor {
  constructor(ctx, e, tamanho) {
    this.ctx = ctx;
    this.tamanho = tamanho;
    this.esp = (e.espacamento * tamanho) / e.tamanho;
    this.font = `${e.peso} ${tamanho}px "${e.familia}", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif`;
    this.cache = new Map();
  }

  w(g) {
    let v = this.cache.get(g);
    if (v === undefined) {
      this.ctx.font = this.font;
      v = this.ctx.measureText(g).width;
      this.cache.set(g, v);
    }
    return v;
  }

  largura(texto) {
    const gs = grafemas(texto);
    if (!gs.length) return 0;
    return gs.reduce((s, g) => s + this.w(g), 0) + this.esp * (gs.length - 1);
  }
}

function gulosa(palavras, m, limite) {
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (atual && m.largura(teste) > limite) {
      linhas.push(atual);
      atual = p;
    } else {
      atual = teste;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

// Quebra no limite e depois equilibra: a menor largura com o mesmo nº de linhas
// (evita uma palavra sozinha na última linha).
function quebrar(paragrafo, m, limite) {
  const palavras = paragrafo.split(' ').filter(Boolean);
  if (!palavras.length) return [''];
  const linhas = gulosa(palavras, m, limite);
  if (linhas.length === 1) return linhas;
  let baixo = Math.max(...palavras.map((p) => m.largura(p)));
  let alto = limite;
  for (let i = 0; i < 14; i++) {
    const meio = (baixo + alto) / 2;
    if (gulosa(palavras, m, meio).length <= linhas.length) alto = meio;
    else baixo = meio;
  }
  return gulosa(palavras, m, alto);
}

// Escolhe largura e tamanho e quebra as linhas. Frase longa: primeiro o texto ocupa mais
// largura (até largura_longa); se ainda não couber, a fonte diminui.
function diagramar(ctx, frase, e, escala) {
  const base = e.tamanho * escala;
  const estreita = e.largura_max;
  const larga = e.largura_longa ?? e.largura_max;
  const tentativas = [];
  const passos = larga > estreita ? 5 : 1;
  for (let k = 0; k < passos; k++) tentativas.push([base, estreita + ((larga - estreita) * k) / 4]);
  for (let fator = 0.94; fator >= 0.6; fator *= 0.94) tentativas.push([base * fator, larga]);
  let m;
  let linhas;
  for (const [tamanho, largura] of tentativas) {
    const limite = largura * LARGURA * escala;
    m = new Medidor(ctx, e, Math.max(8, Math.round(tamanho)));
    linhas = frase.split('\n').flatMap((par) => quebrar(par, m, limite));
    if (linhas.every((l) => m.largura(l) <= limite) && linhas.length <= e.max_linhas) break;
  }
  return { m, linhas };
}

function escrever(ctx, m, linhas, xs, bases, dx, dy, { contorno, cor, grosso }) {
  ctx.font = m.font;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  linhas.forEach((linha, i) => {
    let x = xs[i] + dx;
    const y = bases[i] + dy;
    for (const g of grafemas(linha)) {
      const emoji = EMOJI.test(g);
      if (contorno) {
        if (!emoji) {
          ctx.strokeStyle = contorno.cor;
          ctx.lineWidth = 2 * contorno.largura;
          ctx.strokeText(g, x, y);
        }
      } else {
        ctx.fillStyle = cor;
        ctx.fillText(g, x, y);
        if (grosso && !emoji) {
          ctx.strokeStyle = cor;
          ctx.lineWidth = 2 * grosso;
          ctx.strokeText(g, x, y);
        }
      }
      x += m.w(g) + m.esp;
    }
  });
}

/**
 * Frase desenhada no estilo, num canvas transparente 9:16 (largura x largura*16/9).
 * posicao: em_cima | meio | embaixo. Em qualquer posição o texto fica dentro da faixa segura.
 */
export function desenharCamada(frase, estiloId, largura = LARGURA, posicao = 'meio') {
  const e = ESTILOS[estiloId] || Object.values(ESTILOS)[0];
  const escala = largura / LARGURA;
  const W = largura;
  const H = Math.round((largura * ALTURA) / LARGURA);
  const camada = novoCanvas(W, H);
  let texto = limpar(frase);
  if (e.maiusculas) texto = texto.toUpperCase();
  if (!texto) return camada;

  const ctx = camada.getContext('2d');
  const { m, linhas } = diagramar(ctx, texto, e, escala);
  const tam = m.tamanho;
  const lh = tam * e.entrelinha;
  ctx.font = m.font;
  const cap = ctx.measureText('H').actualBoundingBoxAscent;
  const larguras = linhas.map((l) => m.largura(l));
  const alturaBloco = cap + lh * (linhas.length - 1);
  const topo = e.centro_y * H - alturaBloco / 2;
  const bases = linhas.map((_, i) => topo + cap + lh * i);
  const xs = e.alinhamento === 'esquerda'
    ? linhas.map(() => (W - Math.max(...larguras)) / 2)
    : larguras.map((w) => (W - w) / 2);

  // área visível (para encaixar na faixa segura)
  const grosso = e.engrossar * escala;
  const borda = e.contorno ? e.contorno.largura * escala + grosso : grosso;
  const sobe = Math.max(...linhas.slice(0, 1).map((l) => ctx.measureText(l).actualBoundingBoxAscent), cap);
  const desce = linhas.length ? ctx.measureText(linhas[linhas.length - 1]).actualBoundingBoxDescent : 0;
  const folgaSombra = e.sombra ? (e.sombra.dy + e.sombra.desfoque * 0.5) * escala : 0;
  let x0 = Math.min(...xs) - borda;
  let x1 = Math.max(...xs.map((x, i) => x + larguras[i])) + borda;
  let y0 = bases[0] - sobe - borda;
  let y1 = bases[bases.length - 1] + desce + borda + folgaSombra;
  let caixa = null;
  if (e.caixa) {
    const c = e.caixa;
    caixa = {
      x: Math.round(Math.min(...xs) - c.x * tam), y: Math.round(topo - c.topo * tam),
      x2: Math.round(Math.min(...xs) + Math.max(...larguras) + c.x * tam), y2: Math.round(bases[bases.length - 1] + c.base * tam),
    };
    x0 = Math.min(x0, caixa.x); x1 = Math.max(x1, caixa.x2);
    y0 = Math.min(y0, caixa.y); y1 = Math.max(y1, caixa.y2);
  }

  const f = Object.fromEntries(Object.entries(FAIXA_SEGURA).map(([k, v]) => [k, v * escala]));
  let dy = { em_cima: f.topo - y0, embaixo: f.base - y1 }[posicao] ?? 0;
  dy = Math.max(f.topo - y0, Math.min(dy, f.base - y1)); // frase alta demais: vale o topo
  const dx = Math.max(f.esquerda - x0, Math.min(0, f.direita - x1));

  if (caixa) {
    ctx.fillStyle = e.caixa.cor;
    ctx.fillRect(caixa.x + dx, caixa.y + dy, caixa.x2 - caixa.x, caixa.y2 - caixa.y);
  }

  // texto numa camada à parte; a sombra sai do conjunto (como no PC), não de cada letra
  const textoCanvas = novoCanvas(W, H);
  const t = textoCanvas.getContext('2d');
  if (e.contorno) escrever(t, m, linhas, xs, bases, dx, dy, { contorno: { cor: e.contorno.cor, largura: borda } });
  escrever(t, m, linhas, xs, bases, dx, dy, { cor: e.cor, grosso });

  if (e.sombra) {
    const s = e.sombra;
    ctx.save();
    ctx.shadowColor = `rgba(${s.cor},${s.opacidade})`;
    ctx.shadowBlur = s.desfoque * escala * 2;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = s.dy * escala;
    ctx.drawImage(textoCanvas, 0, 0);
    ctx.restore();
  } else {
    ctx.drawImage(textoCanvas, 0, 0);
  }
  return camada;
}

export async function carregarFontes() {
  const familias = [...new Set(Object.values(ESTILOS).map((e) => `${e.peso} 80px "${e.familia}"`))];
  await Promise.all(familias.map((f) => document.fonts.load(f)));
}
