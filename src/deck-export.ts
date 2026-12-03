import type { Deck, DeckData, Slide, Block } from './decks';
import { dataset, readLocalImage, themes } from './decks';
import { imageSource } from './media';
import crest from '../prototype/assets/escudo.png';

export function slideImage(item: Block, data?: DeckData) {
  if (item.image.startsWith('local:')) return readLocalImage(item.image.slice(6));
  if (item.image === 'crest') return Promise.resolve(crest);
  if (item.image === 'cover') return Promise.resolve(data?.version.cover ? imageSource(data.version.cover.src) : undefined);
  return Promise.resolve(imageSource(item.image));
}

async function imageData(src: string) {
  if (src.startsWith('data:image/')) return src;
  const response = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(7000) });
  if (!response.ok) throw new Error('Imagem indisponível.');
  const body = await response.blob();
  const image = await createImageBitmap(body);
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 1600 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/png');
}

async function dimensions(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return [img.naturalWidth, img.naturalHeight];
}

const width = 40 / 3;
const height = 7.5;
const bounds = (item: Block) => ({ x: item.x * width / 100, y: item.y * height / 100, w: item.w * width / 100, h: item.h * height / 100 });

export async function exportDeck(deck: Deck, data?: DeckData) {
  const { default: Pptx } = await import('pptxgenjs');
  const presentation = new Pptx();
  presentation.layout = 'LAYOUT_WIDE';
  presentation.title = deck.title;
  presentation.author = 'Internacional de Limeira';
  presentation.subject = 'Inter Insights';
  const palette = themes[deck.theme];
  const resolved = dataset(deck, data);
  const warnings: string[] = [];
  const cache = new Map<string, Promise<{ image: string; dimensions: number[] }>>();
  function getImage(src: string) {
    let entry = cache.get(src);
    if (!entry) {
      entry = imageData(src).then(async image => ({ image, dimensions: await dimensions(image) }));
      cache.set(src, entry);
    }
    return entry;
  }
  async function render(page: Slide) {
    const slide = presentation.addSlide();
    slide.background = { color: page.background || palette.bg };
    for (const item of page.blocks) {
      const area = bounds(item);
      const color = item.color || palette.text;
      const base = { ...area, color, margin: 0, fontFace: 'Aptos' as const };
      if (['title','text','quote'].includes(item.kind)) {
        if (item.text) slide.addText(item.kind === 'quote' ? '“' + item.text + '”' : item.text, {
          ...base, fontSize: item.size, bold: item.kind === 'title', italic: item.kind === 'quote',
          align: item.align, valign: 'middle', fit: 'shrink', breakLine: false
        });
      } else if (item.kind === 'metrics') {
        const gap = .12;
        const cardWidth = (area.w - 2 * gap) / 3;
        resolved.metrics.forEach(([label, value], index) => {
          const x = area.x + index * (cardWidth + gap);
          slide.addShape(presentation.ShapeType.rect, { x, y: area.y, w: cardWidth, h: area.h, line: { transparency: 100 }, fill: { color: palette.panel } });
          slide.addText(value, { ...base, x: x + .08, y: area.y + area.h * .12, w: cardWidth - .16, h: area.h * .48,
            fontSize: Math.min(item.size * 1.8, 40), bold: true, align: 'center', color: palette.accent, fit: 'shrink' });
          slide.addText(label, { ...base, x: x + .08, y: area.y + area.h * .63, w: cardWidth - .16, h: area.h * .25,
            fontSize: Math.min(item.size, 14), align: 'center', fit: 'shrink' });
        });
      } else if (item.kind === 'image') {
        try {
          const src = await slideImage(item, data);
          if (!src) throw new Error('Imagem não encontrada neste dispositivo.');
          const { image, dimensions: [imageWidth, imageHeight] } = await getImage(src);
          const scale = Math.min(area.w / imageWidth, area.h / imageHeight);
          const w = imageWidth * scale, h = imageHeight * scale;
          slide.addImage({ data: image, x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h });
        } catch {
          warnings.push(page.name);
          slide.addText('Imagem indisponível', { ...base, fontSize: 14, fit: 'shrink' });
        }
      } else {
        const values = resolved.series(item.source);
        if (!values.length) {
          slide.addText('Sem dados para a fonte selecionada.', { ...base, fontSize: 18, fit: 'shrink' });
        } else if (item.kind === 'table') {
          const shown = values.slice(0, 8);
          const rows = [{ text: 'Categoria' }, { text: 'Respostas' }].map(cell => ({ ...cell, options: { bold: true, color: palette.accent } }));
          slide.addTable([rows, ...shown.map(([label, value]) => [{ text: label }, { text: String(value) }])], {
            ...base, autoPage: false, rowH: area.h / (shown.length + 1), colW: [area.w * .72, area.w * .28],
            fontSize: Math.min(item.size, 14), fill: { color: palette.panel }, border: { color: palette.bg, pt: .8 }
          });
        } else {
          slide.addChart(item.style === 'line' ? presentation.ChartType.line : presentation.ChartType.bar,
            [{ name: 'Respostas', labels: values.map(([label]) => label), values: values.map(([, value]) => value) }], {
              ...area, barDir: item.style === 'bar' ? 'bar' : 'col', showLegend: false, showValue: item.style !== 'line',
              chartColors: [item.color || palette.accent], catAxisLabelColor: color, valAxisLabelColor: color,
              catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, dataLabelColor: color,
              valAxisMinVal: 0, chartArea: { fill: { color: page.background || palette.bg } },
              plotArea: { fill: { color: page.background || palette.bg } }
            });
        }
      }
    }
  }
  for (const page of deck.slides) await render(page);
  const name = deck.title.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'apresentacao';
  await presentation.writeFile({ fileName: name + '.pptx' });
  return [...new Set(warnings)];
}
