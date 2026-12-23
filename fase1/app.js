import { abrir, quadro, editar, suportaEdicao } from './editor.js';
import { desenharCamada, carregarFontes, ESTILOS } from './frase.js?v=2';

const $ = (id) => document.getElementById(id);
const LARG_PREVIA = 540;

const ua = navigator.userAgent;
const ehIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const estado = {
  arquivo: null,
  aberto: null,
  duracao: 0,
  inicio: 0,
  len: 8,
  posicao: 'meio',
  estilo: 'delicado',
  audio: 'sem_som',
  resultado: null,
  cancelar: false,
};

// ---------- relatório ----------
const rel = {
  inicio: new Date(),
  linhas: [],
};
function log(txt) {
  const s = ((performance.now()) / 1000).toFixed(1).padStart(6);
  rel.linhas.push(`[${s}s] ${txt}`);
  desenharRelatorio();
}
function recursos() {
  const r = [];
  r.push(`WebCodecs: ${suportaEdicao() ? 'sim' : 'NÃO'}`);
  let compartilhar = false;
  try { compartilhar = !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], 'x.mp4', { type: 'video/mp4' })] }); } catch { /* sem suporte */ }
  r.push(`compartilhar arquivo: ${compartilhar ? 'sim' : 'não'}`);
  r.push(`manter tela acesa: ${'wakeLock' in navigator ? 'sim' : 'não'}`);
  r.push(`memória: ${navigator.deviceMemory ? navigator.deviceMemory + ' GB' : 'n/d'}`);
  return r.join(' · ');
}
function desenharRelatorio() {
  $('relatorio').textContent = [
    'LabContent · Vídeo Frase · teste Fase 1',
    `Data: ${rel.inicio.toLocaleString('pt-BR')}`,
    `Aparelho: ${ua}`,
    `Tela: ${screen.width}×${screen.height} @${devicePixelRatio}x`,
    `Recursos: ${recursos()}`,
    '',
    ...rel.linhas,
  ].join('\n');
}
window.addEventListener('error', (e) => log(`ERRO (página): ${e.message}`));
window.addEventListener('unhandledrejection', (e) => log(`ERRO (página): ${e.reason?.message || e.reason}`));

$('copiar').addEventListener('click', async () => {
  const txt = $('relatorio').textContent;
  try {
    await navigator.clipboard.writeText(txt);
    $('copiar').textContent = 'Copiado ✓';
  } catch {
    const r = document.createRange();
    r.selectNodeContents($('relatorio'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    $('copiar').textContent = 'Selecionado: toque em Copiar';
  }
  setTimeout(() => { $('copiar').textContent = 'Copiar relatório'; }, 2500);
});

// ---------- formatação ----------
const mb = (b) => `${(b / 1048576).toFixed(1).replace('.', ',')} MB`;
const seg = (s) => `${s.toFixed(1).replace('.', ',')} s`;
function relogio(s) {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, '0').replace('.', ',')}`;
}

// ---------- 1. escolher o vídeo ----------
if (!suportaEdicao()) {
  $('semSuporte').hidden = false;
  $('semSuporte').innerHTML = 'Este navegador não tem o recurso de edição de vídeo (WebCodecs). '
    + (ehIOS ? 'Atualize o iPhone (Ajustes › Geral › Atualização de Software) e use o Safari.' : 'Use o Chrome atualizado.');
}
desenharRelatorio();
carregarFontes().catch(() => log('aviso: a fonte do estilo não carregou')).then(desenharFrase);
for (const e of Object.values(ESTILOS)) $('estilo').add(new Option(e.nome, e.id));
$('estilo').value = estado.estilo;
$('estilo').addEventListener('change', (ev) => {
  estado.estilo = ev.target.value;
  desenharFrase();
});

$('arquivo').addEventListener('change', async (ev) => {
  const arquivo = ev.target.files?.[0];
  if (!arquivo) return;
  estado.arquivo = arquivo;
  estado.resultado = null;
  $('passoPronto').hidden = true;
  $('erroGerar').hidden = true;
  $('infoArquivo').textContent = `${arquivo.name} · ${mb(arquivo.size)} · lendo…`;
  $('botaoArquivo').textContent = 'Trocar o vídeo';
  log(`Vídeo escolhido: ${arquivo.name} · ${mb(arquivo.size)} · ${arquivo.type || 'tipo n/d'}`);
  const t0 = performance.now();
  try {
    estado.aberto = await abrir(arquivo);
  } catch (e) {
    $('infoArquivo').textContent = `Não consegui ler este vídeo: ${e.message}`;
    log(`ERRO ao ler: ${e.message}${e.info ? ' · ' + JSON.stringify(e.info) : ''}`);
    return;
  }
  const i = estado.aberto.info;
  log(`Leitura: ${i.formato} · ${i.codec} · ${i.largura}×${i.altura} · rotação ${i.rotacao}° · HDR ${i.hdr === null ? 'n/d' : i.hdr ? 'sim' : 'não'} · ${i.fps} fps · ${i.bitrateMbps} Mbps · áudio ${i.audio || 'nenhum'} · ${seg(i.duracao)} · aberto em ${seg((performance.now() - t0) / 1000)}`);
  $('infoArquivo').textContent = `${arquivo.name} · ${mb(arquivo.size)} · ${seg(i.duracao)} · ${i.largura}×${i.altura} · ${i.codec}${i.hdr ? ' · HDR' : ''}`;
  prepararTrecho(i.duracao);
});

// ---------- 2. trecho e frase ----------
function prepararTrecho(duracao) {
  estado.duracao = duracao;
  const sel = $('duracao');
  sel.innerHTML = '';
  for (let s = 4; s <= 10; s++) {
    if (s <= duracao) sel.add(new Option(`${s} s`, String(s)));
  }
  if (duracao <= 10) sel.add(new Option(`Inteiro (${seg(duracao)})`, 'inteiro'));
  const padrao = duracao >= 8 ? '8' : 'inteiro';
  sel.value = padrao;
  estado.len = padrao === 'inteiro' ? duracao : 8;
  estado.inicio = 0;
  atualizarInicioMax();
  $('passoTrecho').hidden = false;
  $('passoGerar').hidden = false;
  pararTrecho();
  $('previaVideo').src = URL.createObjectURL(estado.arquivo);
  pedirQuadro();
  desenharFrase();
}

function atualizarInicioMax() {
  const max = Math.max(0, estado.duracao - estado.len);
  const r = $('inicio');
  r.max = max.toFixed(1);
  r.disabled = max <= 0;
  if (estado.inicio > max) estado.inicio = max;
  r.value = estado.inicio;
  const fim = Math.min(estado.duracao, estado.inicio + estado.len);
  $('tempoTrecho').textContent = `de ${relogio(estado.inicio)} a ${relogio(fim)} (${seg(fim - estado.inicio)})`;
}

let quadroOcupado = false;
let quadroPendente = false;
async function pedirQuadro() {
  if (quadroOcupado) { quadroPendente = true; return; }
  quadroOcupado = true;
  try {
    const t0 = performance.now();
    const c = await quadro(estado.aberto, estado.inicio + 0.05, LARG_PREVIA);
    const ctx = $('previaQuadro').getContext('2d');
    if (c) ctx.drawImage(c, 0, 0, LARG_PREVIA, LARG_PREVIA * 16 / 9);
    $('previaCarregando').hidden = true;
    if (!rel.primeiroQuadro) { rel.primeiroQuadro = true; log(`Prévia do quadro em ${seg((performance.now() - t0) / 1000)}`); }
  } catch (e) {
    log(`ERRO na prévia: ${e.message}`);
  } finally {
    quadroOcupado = false;
    if (quadroPendente) { quadroPendente = false; pedirQuadro(); }
  }
}

function desenharFrase() {
  const camada = desenharCamada($('frase').value, estado.estilo, LARG_PREVIA, estado.posicao);
  const ctx = $('previaFrase').getContext('2d');
  ctx.clearRect(0, 0, LARG_PREVIA, LARG_PREVIA * 16 / 9);
  ctx.drawImage(camada, 0, 0);
}

$('inicio').addEventListener('input', (e) => {
  estado.inicio = Number(e.target.value);
  atualizarInicioMax();
  if (tocando) $('previaVideo').currentTime = estado.inicio;
  else pedirQuadro();
});
$('duracao').addEventListener('change', (e) => {
  estado.len = e.target.value === 'inteiro' ? estado.duracao : Number(e.target.value);
  atualizarInicioMax();
  pedirQuadro();
});
$('frase').addEventListener('input', desenharFrase);

function opcoes(id, chave, depois) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of $(id).querySelectorAll('button')) x.classList.toggle('ativo', x === b);
    estado[chave] = b.dataset.v;
    depois?.();
  });
}
opcoes('posicoes', 'posicao', desenharFrase);
opcoes('audios', 'audio', () => {
  if (estado.audio === 'original' && estado.aberto && !estado.aberto.audio) {
    $('erroGerar').hidden = false;
    $('erroGerar').textContent = 'Este vídeo não tem som: ele vai sair com a faixa muda.';
  } else {
    $('erroGerar').hidden = true;
  }
  $('previaVideo').muted = estado.audio !== 'original';
});

// tocar o trecho em loop, com a frase por cima
let tocando = false;
function pararTrecho() {
  tocando = false;
  const v = $('previaVideo');
  v.pause();
  v.hidden = true;
  $('previaQuadro').hidden = false;
  $('verTrecho').textContent = '▶ Ver o trecho';
}
$('verTrecho').addEventListener('click', async () => {
  const v = $('previaVideo');
  if (tocando) { pararTrecho(); pedirQuadro(); return; }
  tocando = true;
  v.muted = estado.audio !== 'original';
  v.currentTime = estado.inicio;
  v.hidden = false;
  $('previaQuadro').hidden = true;
  $('verTrecho').textContent = '■ Parar';
  try { await v.play(); } catch (e) { log(`aviso: não tocou o trecho (${e.message})`); pararTrecho(); }
});
$('previaVideo').addEventListener('timeupdate', () => {
  const v = $('previaVideo');
  if (tocando && v.currentTime >= estado.inicio + estado.len - 0.05) v.currentTime = estado.inicio;
});

// ---------- 3. gerar ----------
let wakeLock = null;
async function manterTelaAcesa(ligar) {
  try {
    if (ligar && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    else if (!ligar && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* sem suporte */ }
}

$('cancelar').addEventListener('click', () => { estado.cancelar = true; });

$('gerar').addEventListener('click', async () => {
  if (!estado.aberto) return;
  pararTrecho();
  estado.cancelar = false;
  $('gerar').disabled = true;
  $('andamento').hidden = false;
  $('erroGerar').hidden = true;
  $('passoPronto').hidden = true;
  $('barra').style.width = '0%';
  await manterTelaAcesa(true);
  const inicio = estado.inicio;
  const fim = Math.min(estado.duracao, inicio + estado.len);
  const camada = desenharCamada($('frase').value, estado.estilo, 1080, estado.posicao);
  const t0 = performance.now();
  log(`Edição: trecho ${seg(inicio)} a ${seg(fim)} · ${ESTILOS[estado.estilo].nome} · ${estado.posicao} · ${estado.audio === 'original' ? 'som original' : 'sem som'}`);
  try {
    const r = await editar(estado.aberto, {
      inicio, fim, camada,
      comSom: estado.audio === 'original',
      cancelado: () => estado.cancelar,
      aoProgresso: (p) => {
        $('barra').style.width = `${Math.round(p * 100)}%`;
        const gasto = (performance.now() - t0) / 1000;
        const falta = p > 0.05 ? gasto / p - gasto : null;
        $('andamentoTexto').textContent = `Editando… ${Math.round(p * 100)}%` + (falta !== null ? ` · falta cerca de ${Math.ceil(falta)} s` : '');
      },
    });
    const tempo = (performance.now() - t0) / 1000;
    const agora = new Date();
    const nome = `video-frase-${agora.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.mp4`;
    estado.resultado = new File([r.blob], nome, { type: 'video/mp4' });
    log(`Pronto: ${r.largura}×${r.altura} · ${r.quadros} quadros · ${mb(r.blob.size)} · ${r.audio} · em ${seg(tempo)} (${(tempo / (fim - inicio)).toFixed(1).replace('.', ',')}× a duração)`);
    $('resultadoVideo').src = URL.createObjectURL(r.blob);
    $('numeros').textContent = `Pronto em ${seg(tempo)} · ${mb(r.blob.size)} · ${r.largura}×${r.altura}`;
    mostrarPronto();
  } catch (e) {
    $('erroGerar').hidden = false;
    $('erroGerar').textContent = e.message === 'Edição cancelada.' ? 'Edição cancelada.' : `Não deu certo: ${e.message}`;
    log(`${e.message === 'Edição cancelada.' ? 'Cancelado' : 'ERRO na edição'}: ${e.message} · depois de ${seg((performance.now() - t0) / 1000)}`);
  } finally {
    $('gerar').disabled = false;
    $('andamento').hidden = true;
    manterTelaAcesa(false);
  }
});

// ---------- 4. salvar ----------
function podeCompartilhar(f) {
  try { return !!navigator.canShare && navigator.canShare({ files: [f] }); } catch { return false; }
}

function mostrarPronto() {
  $('passoPronto').hidden = false;
  const compartilha = podeCompartilhar(estado.resultado);
  if (ehIOS) {
    $('salvar').textContent = 'Salvar no celular';
    $('salvar2').textContent = 'Baixar arquivo (vai para o app Arquivos)';
    $('dicaSalvar').textContent = compartilha ? 'Em "Salvar no celular", toque em "Salvar vídeo": ele vai para o app Fotos.' : 'Este iPhone não deixou compartilhar: use "Baixar arquivo".';
    $('salvar').hidden = !compartilha;
  } else {
    $('salvar').textContent = 'Baixar para o celular';
    $('salvar2').textContent = 'Compartilhar (Instagram, WhatsApp…)';
    $('salvar2').hidden = !compartilha;
    $('dicaSalvar').textContent = 'O vídeo baixado aparece na galeria, no álbum Download.';
  }
  $('passoPronto').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function compartilhar() {
  try {
    await navigator.share({ files: [estado.resultado], title: 'Vídeo Frase' });
    log('Salvar: compartilhar aberto e concluído');
  } catch (e) {
    log(e.name === 'AbortError' ? 'Salvar: compartilhar fechado sem escolher' : `ERRO ao compartilhar: ${e.message}`);
  }
}
function baixar() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(estado.resultado);
  a.download = estado.resultado.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  log('Salvar: download iniciado');
}
$('salvar').addEventListener('click', () => (ehIOS ? compartilhar() : baixar()));
$('salvar2').addEventListener('click', () => (ehIOS ? baixar() : compartilhar()));
