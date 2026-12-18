// Edição do vídeo dentro do navegador, sem servidor: lê o arquivo do aparelho aos pedaços
// (não carrega os 400 MB na memória), decodifica e codifica com o hardware do aparelho (WebCodecs)
// e monta o MP4 final. Biblioteca: Mediabunny (MPL-2.0), em vendor/.
import {
  Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, BufferTarget,
  CanvasSink, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, EncodedPacket,
  Quality, canEncodeVideo,
} from './vendor/mediabunny.min.js';

const FPS = 30;

// Faixa de áudio muda: sem nenhuma faixa de áudio o WhatsApp trata o vídeo como GIF.
// Quadro AAC-LC silencioso (mono, 48 kHz), gerado com o ffmpeg; ASC 0x11 0x88 = AAC-LC, 48 kHz, mono.
const AAC_MUDO = new Uint8Array([0x01, 0x18, 0x20, 0x07]);
const AAC_MUDO_CONFIG = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 1, description: new Uint8Array([0x11, 0x88]) };
const AAC_QUADRO = 1024 / 48000;

export function suportaEdicao() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';
}

export async function abrir(arquivo) {
  const input = new Input({ source: new BlobSource(arquivo), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('Esse arquivo não tem vídeo.');
  const audio = await input.getPrimaryAudioTrack();
  const [formato, duracao, podeDecodificar, hdr, stats] = await Promise.all([
    input.getFormat(),
    input.computeDuration(),
    video.canDecode(),
    video.hasHighDynamicRange().catch(() => null),
    video.computePacketStats(90).catch(() => null),
  ]);
  const info = {
    formato: formato?.name,
    codec: video.codec,
    largura: video.displayWidth,
    altura: video.displayHeight,
    rotacao: video.rotation,
    hdr,
    fps: stats ? Math.round(stats.averagePacketRate * 100) / 100 : null,
    bitrateMbps: stats ? Math.round(stats.averageBitrate / 1e5) / 10 : null,
    audio: audio ? audio.codec : null,
    duracao: Math.round(duracao * 100) / 100,
    podeDecodificar,
  };
  if (!podeDecodificar) throw Object.assign(new Error(`Este navegador não consegue ler vídeo ${video.codec}.`), { info });
  return { input, video, audio, info };
}

// Quadro do vídeo num tamanho pequeno (para a prévia), já recortado em 9:16.
export async function quadro(aberto, segundos, largura = 360) {
  if (!aberto.sinkPrevia) {
    aberto.sinkPrevia = new CanvasSink(aberto.video, { width: largura, height: Math.round((largura * 16) / 9), fit: 'cover' });
  }
  const w = await aberto.sinkPrevia.getCanvas(Math.max(0, segundos));
  return w ? w.canvas : null;
}

async function escolherTamanho() {
  const opcoes = [
    { w: 1080, h: 1920, bitrate: 12e6 },
    { w: 720, h: 1280, bitrate: 6e6 },
  ];
  for (const o of opcoes) {
    if (await canEncodeVideo('avc', { width: o.w, height: o.h, bitrate: o.bitrate })) return o;
  }
  throw new Error('Este navegador não consegue gerar vídeo MP4 (H.264).');
}

function audioMudo(duracao) {
  const total = Math.ceil(duracao / AAC_QUADRO);
  let i = 0;
  return {
    descricao: 'sem som (faixa muda)',
    async ate(t, fonte) {
      while (i < total && i * AAC_QUADRO <= t) {
        const pacote = new EncodedPacket(AAC_MUDO, 'key', i * AAC_QUADRO, AAC_QUADRO);
        await fonte.add(pacote, i === 0 ? { decoderConfig: AAC_MUDO_CONFIG } : undefined);
        i++;
      }
    },
  };
}

async function audioOriginal(trilha, inicio, fim) {
  const config = await trilha.getDecoderConfig();
  const sink = new EncodedPacketSink(trilha);
  let pacote = (await sink.getPacket(inicio)) || (await sink.getFirstPacket());
  while (pacote && pacote.timestamp < inicio - 1e-6) pacote = await sink.getNextPacket(pacote);
  let primeiro = true;
  return {
    descricao: `som original (${trilha.codec}, copiado sem perder qualidade)`,
    async ate(t, fonte) {
      while (pacote && pacote.timestamp < fim && pacote.timestamp - inicio <= t) {
        const novo = pacote.clone({ timestamp: pacote.timestamp - inicio });
        await fonte.add(novo, primeiro ? { decoderConfig: config } : undefined);
        primeiro = false;
        pacote = await sink.getNextPacket(pacote);
      }
    },
  };
}

/**
 * Gera o vídeo final: trecho [inicio, fim) recortado em 9:16, 30 fps, H.264, com a camada da frase por cima.
 * camada = canvas 9:16 transparente (desenharCamada). comSom: copia o áudio original (AAC); senão, faixa muda.
 */
export async function editar(aberto, { inicio, fim, camada, comSom, aoProgresso, cancelado }) {
  const tamanho = await escolherTamanho();
  const { w: W, h: H } = tamanho;
  const sink = new CanvasSink(aberto.video, { width: W, height: H, fit: 'cover', poolSize: 2 });
  const tela = document.createElement('canvas');
  tela.width = W;
  tela.height = H;
  const ctx = tela.getContext('2d');

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const fonteVideo = new CanvasSource(tela, { codec: 'avc', quality: new Quality({ bitrate: tamanho.bitrate }) });
  output.addVideoTrack(fonteVideo, { frameRate: FPS });
  const fonteAudio = new EncodedAudioPacketSource('aac');
  output.addAudioTrack(fonteAudio);

  const duracao = fim - inicio;
  let audio;
  if (comSom && aberto.audio && aberto.audio.codec === 'aac') audio = await audioOriginal(aberto.audio, inicio, fim);
  else audio = audioMudo(duracao);

  await output.start();
  const n = Math.max(1, Math.round(duracao * FPS));
  const instantes = Array.from({ length: n }, (_, i) => inicio + i / FPS);
  let i = 0;
  let algumQuadro = false;
  for await (const w of sink.canvasesAtTimestamps(instantes)) {
    if (cancelado?.()) {
      await output.cancel();
      throw new Error('Edição cancelada.');
    }
    if (w) {
      ctx.drawImage(w.canvas, 0, 0);
      algumQuadro = true;
    } else if (!algumQuadro) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.drawImage(camada, 0, 0, W, H);
    await audio.ate(i / FPS + 0.5, fonteAudio);
    await fonteVideo.add(i / FPS, 1 / FPS);
    i++;
    aoProgresso?.(i / n);
  }
  await audio.ate(duracao, fonteAudio);
  await output.finalize();
  const blob = new Blob([output.target.buffer], { type: 'video/mp4' });
  return { blob, largura: W, altura: H, quadros: n, audio: audio.descricao, mudo: !(comSom && aberto.audio?.codec === 'aac') };
}
