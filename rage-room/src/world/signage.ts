import { CanvasTexture, SRGBColorSpace } from 'three';

type Ctx = CanvasRenderingContext2D;
export type Rect = [number, number, number, number];

export const COND = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
export const SANS = 'Barlow, Arial, sans-serif';
export const HAND = 'Caveat, "Comic Sans MS", cursive';

export const INK = '#1f1d1a';
export const PAPER = '#f1ece0';
export const RED = '#b3261e';
export const TEAL = '#2f5d56';
export const ORANGE = '#d2602a';
export const MUSTARD = '#e0a72c';

export async function loadFonts(): Promise<void> {
  const wanted = [`800 40px "Barlow Condensed"`, `600 40px "Barlow Condensed"`, `400 20px Barlow`, `600 20px Barlow`, `700 30px Caveat`];
  await Promise.race([
    Promise.all(wanted.map((f) => document.fonts.load(f))).catch(() => {}),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
}

/** Packs many small drawings into one texture with a simple shelf layout. */
export class Atlas {
  readonly canvas = document.createElement('canvas');
  readonly texture: CanvasTexture;
  private readonly g: Ctx;
  private readonly rects = new Map<string, Rect>();
  private x = 0;
  private y = 0;
  private shelf = 0;

  constructor(w: number, h: number) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  add(name: string, w: number, h: number, draw: (g: Ctx, w: number, h: number) => void): Rect {
    const pad = 3;
    if (this.x + w + pad * 2 > this.canvas.width) {
      this.x = 0;
      this.y += this.shelf;
      this.shelf = 0;
    }
    if (this.y + h + pad * 2 > this.canvas.height) throw new Error(`Atlas full at ${name}`);
    const g = this.g;
    const px = this.x + pad;
    const py = this.y + pad;
    g.save();
    g.beginPath();
    g.rect(px - 1, py - 1, w + 2, h + 2);
    g.clip();
    g.translate(px, py);
    draw(g, w, h);
    g.restore();
    this.x += w + pad * 2;
    this.shelf = Math.max(this.shelf, h + pad * 2);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const r: Rect = [(px + 0.5) / W, 1 - (py + h - 0.5) / H, (px + w - 0.5) / W, 1 - (py + 0.5) / H];
    this.rects.set(name, r);
    return r;
  }

  rect(name: string): Rect {
    const r = this.rects.get(name);
    if (!r) throw new Error(`No atlas image "${name}"`);
    return r;
  }
}

export function text(
  g: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: { font?: string; weight?: number; align?: CanvasTextAlign; max?: number; space?: number } = {},
): void {
  g.font = `${o.weight ?? 800} ${size}px ${o.font ?? COND}`;
  g.fillStyle = color;
  g.textAlign = o.align ?? 'center';
  g.textBaseline = 'middle';
  g.letterSpacing = `${o.space ?? 0}px`;
  g.fillText(s, x, y, o.max);
  g.letterSpacing = '0px';
}

/** Hazard stripes filling the current clip. */
export function stripes(g: Ctx, x: number, y: number, w: number, h: number, step: number, a: string, b: string): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = a;
  g.fillRect(x, y, w, h);
  g.fillStyle = b;
  for (let i = -h; i < w + h; i += step * 2) {
    g.beginPath();
    g.moveTo(x + i, y + h);
    g.lineTo(x + i + step, y + h);
    g.lineTo(x + i + step + h, y);
    g.lineTo(x + i + h, y);
    g.fill();
  }
  g.restore();
}

/** The company mark: a calm circle with a crack through it. */
export function logo(g: Ctx, x: number, y: number, r: number, color: string): void {
  g.save();
  g.translate(x, y);
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = r * 0.24;
  g.beginPath();
  g.arc(0, 0, r * 0.86, -0.95, Math.PI * 2 - 1.5);
  g.stroke();
  g.lineWidth = r * 0.13;
  g.beginPath();
  g.moveTo(r * 0.42, -r * 0.95);
  g.lineTo(r * 0.08, -r * 0.35);
  g.lineTo(r * 0.32, -r * 0.12);
  g.lineTo(-r * 0.16, r * 0.42);
  g.stroke();
  g.restore();
}

/** Pictogram person built from rounded limbs. Joints are in a -1..1 box. */
export function figure(g: Ctx, x: number, y: number, s: number, color: string, pose: number[][][], head: [number, number], angle = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.strokeStyle = g.fillStyle = color;
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = s * 0.27;
  for (const line of pose) {
    g.beginPath();
    line.forEach(([px, py], i) => (i ? g.lineTo(px! * s, py! * s) : g.moveTo(px! * s, py! * s)));
    g.stroke();
  }
  g.beginPath();
  g.arc(head[0] * s, head[1] * s, s * 0.23, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

const FALLING = [
  [[0, -0.35], [0.05, 0.3]],
  [[0, -0.3], [-0.55, -0.55]],
  [[0, -0.3], [0.5, -0.7]],
  [[0.05, 0.3], [-0.35, 0.65], [-0.75, 0.5]],
  [[0.05, 0.3], [0.5, 0.55], [0.6, 1]],
];
const HANGING = [
  [[0, -0.2], [0, 0.4]],
  [[0, -0.15], [-0.22, -0.55], [-0.12, -0.95]],
  [[0, -0.15], [0.22, -0.55], [0.12, -0.95]],
  [[0, 0.4], [-0.15, 0.8], [-0.05, 1.2]],
  [[0, 0.4], [0.2, 0.75], [0.35, 1.1]],
];
const THROWING = [
  [[0, -0.3], [0, 0.35]],
  [[0, -0.25], [-0.45, -0.6], [-0.3, -1]],
  [[0, -0.25], [0.5, -0.1]],
  [[0, 0.35], [-0.4, 0.75], [-0.5, 1.2]],
  [[0, 0.35], [0.4, 0.7], [0.45, 1.2]],
];
const STANDING = [
  [[0, -0.3], [0, 0.35]],
  [[0, -0.25], [-0.32, 0.05], [-0.3, 0.4]],
  [[0, -0.25], [0.32, 0.05], [0.3, 0.4]],
  [[0, 0.35], [-0.18, 1.2]],
  [[0, 0.35], [0.18, 1.2]],
];

function paperGrain(g: Ctx, w: number, h: number): void {
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.025})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 30, 1);
  }
}

function poster(
  g: Ctx,
  w: number,
  h: number,
  bg: string,
  fg: string,
  title: string,
  sub: string[],
  art: (g: Ctx, w: number, h: number) => void,
): void {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.fillStyle = bg;
  g.fillRect(10, 10, w - 20, h * 0.66);
  g.save();
  g.beginPath();
  g.rect(10, 10, w - 20, h * 0.66);
  g.clip();
  art(g, w, h * 0.68);
  g.restore();
  text(g, title, w / 2, h * 0.77, 56, fg, { max: w - 28 });
  sub.forEach((l, i) => text(g, l, w / 2, h * 0.865 + i * 23, 21, INK, { weight: 600, max: w - 28 }));
  paperGrain(g, w, h);
}

function drawRoomSigns(a: Atlas): void {
  a.add('banner', 1220, 190, (g, w, h) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.fillStyle = TEAL;
    g.fillRect(0, h - 30, w, 30);
    logo(g, 100, 80, 56, RED);
    text(g, 'SERENITY SOLUTIONS', 185, 66, 92, INK, { align: 'left', max: 760 });
    text(g, 'Corporate rage management. Breathe in. Breathe out. Break something.', 188, 128, 30, '#4a463f', {
      align: 'left',
      weight: 600,
      max: 760,
    });
    figure(g, 1050, 84, 50, ORANGE, THROWING, [0, -0.62]);
    g.save();
    g.translate(1096, 30);
    g.rotate(0.35);
    g.fillStyle = INK;
    g.fillRect(-24, -15, 48, 30);
    g.fillStyle = PAPER;
    g.fillRect(-18, -9, 36, 6);
    g.restore();
  });
  a.add('board', 760, 330, (g, w, h) => {
    g.fillStyle = '#1f3d38';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = PAPER;
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    text(g, 'THIS FACILITY HAS GONE', w / 2, 62, 52, PAPER, { max: w - 70 });
    text(g, 'DAYS WITHOUT AN INCIDENT', w / 2, h - 62, 52, PAPER, { max: w - 70 });
  });

  const P: [number, number] = [262, 372];
  a.add('poster1', ...P, (g, w, h) =>
    poster(g, w, h, '#d9b24a', RED, 'TEAMWORK', ['None of us is as loud', 'as all of us.'], (c, W, H) => {
      for (const [x, y, r, col] of [
        [0.3, 0.72, 0.1, INK],
        [0.5, 0.68, -0.05, TEAL],
        [0.7, 0.72, 0.05, RED],
        [0.42, 0.36, 1.5, ORANGE],
        [0.6, 0.24, 2.7, PAPER],
      ] as const)
        figure(c, W * x, H * y, 50, col, FALLING, [0, -0.66], r);
    }),
  );
  a.add('poster2', ...P, (g, w, h) =>
    poster(g, w, h, TEAL, ORANGE, 'SAFETY THIRD', ['First: vibes.', 'Second: throughput.'], (c, W, H) => {
      c.fillStyle = MUSTARD;
      c.beginPath();
      c.arc(W / 2, H * 0.6, 74, Math.PI, 0);
      c.fill();
      c.beginPath();
      c.roundRect(W / 2 - 96, H * 0.6 - 4, 192, 20, 10);
      c.fill();
      c.fillStyle = '#c98f1f';
      c.fillRect(W / 2 - 11, H * 0.6 - 78, 22, 76);
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(W * 0.62, H * 0.3);
      c.lineTo(W * 0.56, H * 0.42);
      c.lineTo(W * 0.63, H * 0.47);
      c.lineTo(W * 0.57, H * 0.58);
      c.stroke();
    }),
  );
  a.add('poster3', ...P, (g, w, h) =>
    poster(g, w, h, '#7fa7a0', INK, 'HANG IN THERE', ['Maintenance is', 'on a long lunch.'], (c, W, H) => {
      c.fillStyle = INK;
      c.fillRect(0, H * 0.2, W, 13);
      figure(c, W * 0.5, H * 0.56, 74, PAPER, HANGING, [0, -0.42]);
    }),
  );
  a.add('poster4', ...P, (g, w, h) =>
    poster(g, w, h, RED, RED, 'LIFT WITH YOUR LEGS', ['Throw with your heart.'], (c, W, H) => {
      figure(c, W * 0.38, H * 0.56, 66, PAPER, THROWING, [0, -0.62]);
      c.save();
      c.translate(W * 0.72, H * 0.24);
      c.rotate(0.5);
      c.fillStyle = MUSTARD;
      c.fillRect(-38, -28, 76, 56);
      c.fillStyle = INK;
      c.fillRect(-28, -18, 56, 20);
      c.restore();
    }),
  );
  a.add('poster5', ...P, (g, w, h) =>
    poster(g, w, h, '#e7ddc9', TEAL, 'YOU ARE VALUED', ['At current market rate.', 'Terms apply.'], (c, W, H) => {
      c.fillStyle = RED;
      c.beginPath();
      c.moveTo(W / 2, H * 0.82);
      c.bezierCurveTo(W * 0.02, H * 0.5, W * 0.22, H * 0.12, W / 2, H * 0.36);
      c.bezierCurveTo(W * 0.78, H * 0.12, W * 0.98, H * 0.5, W / 2, H * 0.82);
      c.fill();
      text(c, '$4.10', W / 2, H * 0.52, 54, PAPER);
    }),
  );

  const warn = (name: string, line1: string, line2: string, art: (c: Ctx) => void): void => {
    a.add(name, 300, 216, (g, w, h) => {
      g.fillStyle = MUSTARD;
      g.fillRect(0, 0, w, h);
      g.fillStyle = INK;
      g.fillRect(8, 8, w - 16, 48);
      text(g, 'CAUTION', w / 2, 34, 44, MUSTARD, { space: 2 });
      art(g);
      text(g, line1, 196, 112, 33, INK, { max: 186 });
      text(g, line2, 196, 150, 33, INK, { max: 186 });
    });
  };
  const tri = (g: Ctx, inner: () => void): void => {
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(54, 76);
    g.lineTo(98, 160);
    g.lineTo(10, 160);
    g.closePath();
    g.fill();
    inner();
  };
  warn('caution1', 'FALLING', 'COLLEAGUES', (g) => tri(g, () => figure(g, 54, 130, 22, MUSTARD, FALLING, [0, -0.66], 0.5)));
  warn('caution2', 'EJECTOR', 'PLATE', (g) =>
    tri(g, () => {
      figure(g, 54, 120, 17, MUSTARD, STANDING, [0, -0.62]);
      g.fillStyle = MUSTARD;
      g.fillRect(32, 148, 44, 6);
    }),
  );
  warn('caution3', 'SWINGING', 'BALL', (g) =>
    tri(g, () => {
      g.strokeStyle = g.fillStyle = MUSTARD;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(54, 98);
      g.lineTo(44, 132);
      g.stroke();
      g.beginPath();
      g.arc(42, 140, 11, 0, 7);
      g.fill();
    }),
  );
  const post = (name: string, title: string, sub: string): void => {
    a.add(name, 340, 120, (g, w, h) => {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, w, h);
      stripes(g, 0, h - 16, w, 16, 14, INK, MUSTARD);
      text(g, title, w / 2, 40, 52, RED, { max: w - 24 });
      text(g, sub, w / 2, 80, 25, INK, { weight: 600, max: w - 24 });
    });
  };
  post('postBall', 'RESTRUCTURING', 'Press once per department');
  post('postEject', 'FAST-TRACK EXIT', 'Stand on plate. Trust us.');
  a.add('rackload', 420, 80, (g, w, h) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    text(g, 'MAX LOAD 900 KG', 118, 28, 30, INK, { max: 215 });
    text(g, '(OR 8 MANAGERS)', 118, 56, 25, RED, { max: 215 });
    for (let i = 0; i < 8; i++) figure(g, 250 + i * 21, 40, 17, i === 7 ? RED : INK, STANDING, [0, -0.62]);
  });
  a.add('quiet', 420, 96, (g, w, h) => {
    g.fillStyle = TEAL;
    g.fillRect(0, 0, w, h);
    text(g, 'THE QUIET ROOM', w / 2, 38, 52, PAPER, { max: w - 30 });
    text(g, 'Please scream considerately', w / 2, 74, 24, '#d9d2c2', { weight: 600 });
  });
  a.add('tools', 700, 110, (g, w, h) => {
    g.fillStyle = ORANGE;
    g.fillRect(0, 0, w, h);
    text(g, 'TOOLS OF THE TRADE', w / 2, 42, 66, PAPER, { max: w - 40 });
    text(g, 'Return all tools. Report all splinters.', w / 2, 86, 26, '#ffe9d6', { weight: 600 });
  });
  a.add('office', 420, 96, (g, w, h) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    text(g, 'OPEN-PLAN SUFFERING', w / 2, 36, 44, INK, { max: w - 24 });
    text(g, 'Hot desks. Occasionally literally.', w / 2, 73, 24, RED, { weight: 600 });
  });
  a.add('exit', 210, 96, (g, w, h) => {
    g.fillStyle = '#1f7a4a';
    g.fillRect(0, 0, w, h);
    text(g, 'EXIT', 74, 50, 66, '#eafff2');
    figure(g, 168, 46, 27, '#eafff2', THROWING, [0, -0.62]);
  });
  a.add('whiteboard', 512, 300, (g, w, h) => {
    g.fillStyle = '#f7f8f6';
    g.fillRect(0, 0, w, h);
    const pen = (s: string, x: number, y: number, size: number, c: string): void =>
      text(g, s, x, y, size, c, { font: HAND, weight: 700, align: 'left' });
    pen('Q4 ANGER TARGETS', 26, 36, 44, '#27437a');
    pen('1. Printer', 34, 92, 34, INK);
    pen('2. Printer', 34, 128, 34, INK);
    pen('3. Chad', 34, 164, 34, RED);
    pen('(remove no. 3 - Chad)', 60, 198, 26, '#3f86b0');
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(300, 90);
    g.lineTo(300, 252);
    g.lineTo(490, 252);
    g.stroke();
    g.strokeStyle = RED;
    g.lineWidth = 6;
    g.beginPath();
    [[306, 226], [336, 214], [362, 219], [396, 172], [424, 184], [452, 118], [482, 88]].forEach(([x, y], i) =>
      i ? g.lineTo(x!, y!) : g.moveTo(x!, y!),
    );
    g.stroke();
    pen('rage', 440, 74, 30, RED);
    pen('time', 446, 272, 26, INK);
    pen('do not erase!!', 30, 268, 28, '#1f7a4a');
  });
  a.add('noticeboard', 420, 270, (g, w, h) => {
    g.fillStyle = '#b98a57';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${60 + Math.random() * 80},${30 + Math.random() * 40},10,.25)`;
      g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
    const note = (x: number, y: number, r: number, W: number, H: number, c: string, lines: string[], size = 21): void => {
      g.save();
      g.translate(x, y);
      g.rotate(r);
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.fillRect(-W / 2 + 3, -H / 2 + 4, W, H);
      g.fillStyle = c;
      g.fillRect(-W / 2, -H / 2, W, H);
      lines.forEach((l, i) => text(g, l, 0, -H / 2 + 22 + i * size * 1.02, size, INK, { font: HAND, max: W - 10 }));
      g.fillStyle = RED;
      g.beginPath();
      g.arc(0, -H / 2 + 6, 5, 0, 7);
      g.fill();
      g.restore();
    };
    note(82, 70, -0.05, 126, 104, '#f5e27a', ['Whoever took', 'my yoghurt:', 'I know.', 'We all know.']);
    note(218, 66, 0.04, 118, 92, '#cfe6f2', ['LOST: patience', 'Beige. Medium.', 'Call Brenda']);
    note(346, 78, -0.03, 118, 112, '#f3c1b4', ['Yoga cancelled', 'due to the', 'incident at', 'yoga']);
    note(108, 194, 0.06, 150, 92, PAPER, ['Fire drill Tues', '(the real one', 'is Thursday)']);
    note(298, 196, -0.05, 164, 96, '#d5e8c4', ['Karaoke w/ Gary', 'Fri 7pm', '0 spots taken']);
  });
}

/** Everything hung on the walls of the building. */
export function createRoomAtlas(): Atlas {
  const a = new Atlas(2048, 1536);
  drawRoomSigns(a);
  a.texture.needsUpdate = true;
  return a;
}

/** Painted markings for the whole floor, one texture in world space. */
export function createFloorPaint(w: number, d: number): CanvasTexture {
  const S = 2048 / w;
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = Math.round(d * S);
  const g = c.getContext('2d')!;
  const X = (x: number): number => (x + w / 2) * S;
  const Z = (z: number): number => (z + d / 2) * S;
  const YEL = '#dfa526';
  const WHT = '#e9e4d6';

  const line = (x0: number, z0: number, x1: number, z1: number, wd: number, col: string): void => {
    g.strokeStyle = col;
    g.lineWidth = wd * S;
    g.beginPath();
    g.moveTo(X(x0), Z(z0));
    g.lineTo(X(x1), Z(z1));
    g.stroke();
  };

  // Target in the middle of the hall.
  g.lineCap = 'butt';
  const ring = (r: number, wd: number, col: string): void => {
    g.strokeStyle = col;
    g.lineWidth = wd * S;
    g.beginPath();
    g.arc(X(0), Z(0), r * S, 0, Math.PI * 2);
    g.stroke();
  };
  g.fillStyle = '#b23a22';
  g.beginPath();
  g.arc(X(0), Z(0), 0.5 * S, 0, 7);
  g.fill();
  ring(1.05, 0.34, WHT);
  ring(2.35, 0.1, WHT);
  // Ring lettering.
  const word = 'SMASH RESPONSIBLY';
  for (const flip of [0, Math.PI]) {
    g.save();
    g.translate(X(0), Z(0));
    g.rotate(flip);
    const step = 0.128;
    word.split('').forEach((ch, i) => {
      g.save();
      g.rotate((i - (word.length - 1) / 2) * step);
      text(g, ch, 0, -1.8 * S, 0.52 * S, WHT);
      g.restore();
    });
    g.restore();
  }

  // Walkway edges.
  line(-8.35, -4.0, -8.35, 6.4, 0.09, YEL);
  line(-8.35, 6.4, 9.4, 6.4, 0.09, YEL);
  line(4.4, -4.0, 4.4, 3.9, 0.09, YEL);
  line(4.4, 3.9, 9.6, 3.9, 0.09, YEL);
  // Loading zone in front of the shutter.
  stripes(g, X(-2.6), Z(6.55), 5.2 * S, 0.7 * S, 0.24 * S, YEL, '#24211d');
  // Drop zone under the mezzanine gap.
  g.save();
  g.strokeStyle = YEL;
  g.lineWidth = 0.09 * S;
  g.setLineDash([0.32 * S, 0.2 * S]);
  g.strokeRect(X(-1.4), Z(-4.1), 2.8 * S, 1.35 * S);
  g.restore();
  text(g, 'MIND YOUR HEAD', X(0), Z(-3.42), 0.36 * S, YEL, { max: 2.5 * S });
  // Launch pad surround.
  g.save();
  g.translate(X(3.0), Z(-2.6));
  g.beginPath();
  g.rect(-0.95 * S, -0.95 * S, 1.9 * S, 1.9 * S);
  g.rect(-0.68 * S, -0.68 * S, 1.36 * S, 1.36 * S);
  g.clip('evenodd');
  stripes(g, -S, -S, 2 * S, 2 * S, 0.16 * S, YEL, '#24211d');
  g.restore();
  // Bay numbers by the racking.
  for (const [i, z] of [-2.35, 0.55, 3.45].entries()) {
    text(g, `B${i + 1}`, X(-7.75), Z(z), 0.62 * S, WHT);
    line(-8.35, z - 1.45, -7.2, z - 1.45, 0.07, WHT);
  }
  // Arrows toward the exit nobody uses.
  for (const x of [5.4, 7.2]) {
    g.fillStyle = WHT;
    g.beginPath();
    g.moveTo(X(x + 0.55), Z(5.15));
    g.lineTo(X(x + 0.1), Z(4.85));
    g.lineTo(X(x + 0.1), Z(5.05));
    g.lineTo(X(x - 0.5), Z(5.05));
    g.lineTo(X(x - 0.5), Z(5.25));
    g.lineTo(X(x + 0.1), Z(5.25));
    g.lineTo(X(x + 0.1), Z(5.45));
    g.fill();
  }
  text(g, 'CASUALTIES THIS WAY', X(6.2), Z(5.78), 0.3 * S, WHT);

  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
