import { Texture } from 'pixi.js';
import { FORGE, names, RUNE, WILD } from './engine';

const path = import.meta.env.BASE_URL + 'assets/forja-da-aurora/';
async function load(name: string) {
  const img = new Image();
  img.src = path + name + '.png';
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function surface(width = 320, height = width) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

const colors = ['#60def9', '#73f9ae', '#af99ff', '#ff89e2', '#ff6960', '#ffca59'];
function emblem(id: number, sheet: HTMLImageElement | null) {
  const ctx = surface();
  if (sheet && id >= 6 && id < WILD) {
    const x = ((id % 2) * sheet.width) / 2;
    const y = id >= 8 ? 605 : 0;
    const height = id >= 8 ? sheet.height - y : 600;
    ctx.drawImage(
      sheet,
      x,
      y,
      sheet.width / 2,
      height,
      4,
      160 - height / 4,
      sheet.width / 4,
      height / 2
    );
    return Texture.from(ctx.canvas);
  }
  const rune = id >= RUNE;
  const color = colors[id] ?? (rune ? '#ffd570' : '#56ffe2');
  ctx.translate(160, 160);
  if (id >= WILD) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 21;
    const metal = ctx.createLinearGradient(0, -130, 0, 125);
    ['#fffccb', '#ffaf2a', '#7b3614', '#ffe595', '#8a420a'].forEach((c, i) =>
      metal.addColorStop(i / 4, c)
    );
    ctx.beginPath();
    if (rune) ctx.arc(0, 0, 129, 0, 2 * Math.PI);
    else
      for (let i = 0; i < 8; i++)
        ctx.lineTo(137 * Math.cos((i * Math.PI) / 4), 128 * Math.sin((i * Math.PI) / 4));
    ctx.closePath();
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.scale(0.88, 0.88);
    const gem = ctx.createRadialGradient(0, -40, 6, 0, 0, 147);
    gem.addColorStop(0, rune ? '#db7226' : '#148b8a');
    gem.addColorStop(1, rune ? '#410819' : '#032037');
    ctx.fillStyle = gem;
    ctx.fill();
    ctx.strokeStyle = '#fff2a5';
    ctx.lineWidth = 4;
    ctx.stroke();
    if (rune) {
      for (let i = 0; i < 24; i++) {
        ctx.rotate(Math.PI / 12);
        ctx.fillStyle = '#ffdb73';
        ctx.fillRect(-2, -118, 4, 11);
      }
    }
  }
  if (id === FORGE) {
    ctx.fillStyle = '#ffdc72';
    ctx.beginPath();
    for (const [x, y] of [
      [-104, -50],
      [103, -50],
      [95, -16],
      [53, -7],
      [32, 25],
      [67, 53],
      [67, 69],
      [-57, 69],
      [-57, 53],
      [-22, 25],
      [-42, -3],
      [-80, -14],
    ])
      ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = 'white';
    ctx.fillRect(-107, -56, 213, 10);
    ctx.font = 'bold 70px serif';
    ctx.fillText('✦', -30, -58);
    return Texture.from(ctx.canvas);
  }
  const label = rune
    ? ['R', 'U', 'N', 'A', '+4'][id - RUNE]
    : id === WILD
      ? 'WILD'
      : (names[id] ?? '').slice(0, 2);
  const size =
    id === WILD ? 83 : rune ? (label.length === 2 ? 126 : 182) : label.length === 2 ? 205 : 270;
  ctx.font = '900 ' + size + 'px Georgia,serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const y = size * 0.08;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 19;
  ctx.strokeStyle = '#061426';
  ctx.strokeText(label, 0, y + 9);
  ctx.lineWidth = 11;
  ctx.strokeStyle = color;
  ctx.strokeText(label, 0, y + 6);
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#19203b';
  ctx.strokeText(label, 0, y);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fffffb';
  ctx.strokeText(label, 0, y - 2);
  const polish = ctx.createLinearGradient(0, -size * 0.36, 0, size * 0.36);
  ['#fff', color, '#fff', color, '#152139', color, '#fff'].forEach((c, i) =>
    polish.addColorStop([0, 0.21, 0.44, 0.47, 0.52, 0.75, 1][i], c)
  );
  ctx.fillStyle = polish;
  ctx.fillText(label, 0, y);
  return Texture.from(ctx.canvas);
}

export async function artwork() {
  const [sky, sheet] = await Promise.all([load('fjord'), load('relics')]);
  const icons = Array.from({ length: 17 }, (_, i) => emblem(i, sheet));
  for (const icon of icons) icon.source.autoGenerateMipmaps = true;
  const background = sky ? Texture.from(sky) : null;
  return {
    icons,
    background,
    dispose() {
      icons.forEach((texture) => texture.destroy(true));
      background?.destroy(true);
    },
  };
}
