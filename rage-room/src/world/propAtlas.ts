import { Atlas, figure, HAND, INK, logo, MUSTARD, ORANGE, PAPER, RED, SANS, stripes, TEAL, text } from './signage.ts';

type Ctx = CanvasRenderingContext2D;

const FALL = [
  [[0, -0.35], [0.05, 0.3]],
  [[0, -0.3], [-0.55, -0.55]],
  [[0, -0.3], [0.5, -0.7]],
  [[0.05, 0.3], [-0.35, 0.65], [-0.75, 0.5]],
  [[0.05, 0.3], [0.5, 0.55], [0.6, 1]],
];

function windowBar(g: Ctx, w: number, title: string, color: string): void {
  g.fillStyle = color;
  g.fillRect(0, 0, w, 26);
  text(g, title, 12, 14, 17, '#fff', { align: 'left', font: SANS, weight: 600 });
  for (let i = 0; i < 3; i++) {
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.fillRect(w - 20 - i * 18, 9, 9, 9);
  }
}

/** Labels, screens and printed faces for everything that can be thrown. */
export function createPropAtlas(): Atlas {
  const a = new Atlas(2048, 2048);
  const SCR: [number, number] = [384, 226];

  a.add('screenSheet', ...SCR, (g, w, h) => {
    g.fillStyle = '#fbfbf8';
    g.fillRect(0, 0, w, h);
    windowBar(g, w, 'Q4_final_FINAL_v7.xls', '#1f7a4a');
    g.strokeStyle = '#cfd6cf';
    for (let x = 0; x <= w; x += 48) g.strokeRect(x, 26, 48, h);
    for (let y = 26; y <= h; y += 18) g.strokeRect(0, y, w, 18);
    const rows = [['Item', 'Plan', 'Actual'], ['Morale', '90%', '4%'], ['Printers', '6', '2'], ['Chairs', '40', '31'], ['Hope', 'some', '#REF!'], ['Coffee', '12 L', '96 L'], ['Screams', '0', '1,204']];
    rows.forEach((r, i) => r.forEach((c, j) => text(g, c, 10 + j * 96, 36 + i * 18, 15, i ? (c === '#REF!' ? '#c0251a' : INK) : '#1f7a4a', { align: 'left', font: SANS, weight: 600 })));
    g.fillStyle = '#d2602a';
    [30, 44, 28, 62, 90].forEach((v, i) => g.fillRect(302 + i * 15, 200 - v, 11, v));
  });
  a.add('screenMail', ...SCR, (g, w, h) => {
    g.fillStyle = '#f5f6f8';
    g.fillRect(0, 0, w, h);
    windowBar(g, w, 'Inbox (4,812)', '#2f5f8a');
    const m = ['RE: RE: RE: quick question', 'Mandatory fun this Saturday', 'Per my last email', 'Who microwaved the fish', 'Your timesheet is a lie', 'Printer update: no', 'RE: the incident'];
    m.forEach((s, i) => {
      g.fillStyle = i % 2 ? '#eef1f5' : '#ffffff';
      g.fillRect(0, 28 + i * 28, w, 28);
      g.fillStyle = i < 3 ? '#2f5f8a' : '#c4ccd6';
      g.beginPath();
      g.arc(16, 42 + i * 28, 6, 0, 7);
      g.fill();
      text(g, s, 32, 43 + i * 28, 17, INK, { align: 'left', font: SANS, weight: i < 3 ? 600 : 400 });
    });
  });
  a.add('screenCrash', ...SCR, (g, w, h) => {
    g.fillStyle = '#1f6fb5';
    g.fillRect(0, 0, w, h);
    text(g, ':(', 26, 58, 74, '#fff', { align: 'left', font: SANS, weight: 400 });
    text(g, 'Your computer has had enough.', 26, 116, 23, '#fff', { align: 'left', font: SANS, weight: 600 });
    text(g, 'It is collecting some self-respect and', 26, 146, 17, '#dcebf8', { align: 'left', font: SANS, weight: 400 });
    text(g, 'will restart when it feels ready.', 26, 167, 17, '#dcebf8', { align: 'left', font: SANS, weight: 400 });
    text(g, '3% complete', 26, 198, 17, '#dcebf8', { align: 'left', font: SANS, weight: 600 });
  });
  a.add('screenCall', ...SCR, (g, w, h) => {
    g.fillStyle = '#22262b';
    g.fillRect(0, 0, w, h);
    const cols = ['#c98a5e', '#7fa7a0', '#d9b24a', '#8b6f9e', '#b35a4a', '#5d7f52'];
    cols.forEach((c, i) => {
      const x = 8 + (i % 3) * 124;
      const y = 8 + Math.floor(i / 3) * 92;
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x, y, 118, 86, 6);
      g.fill();
      g.fillStyle = 'rgba(30,20,20,.55)';
      g.beginPath();
      g.arc(x + 59, y + 38, 18, 0, 7);
      g.fill();
      g.beginPath();
      g.arc(x + 59, y + 92, 34, Math.PI, 0);
      g.fill();
    });
    text(g, "You're on mute.", w / 2, 208, 21, '#ffb1a6', { font: SANS, weight: 600 });
  });
  a.add('screenBars', ...SCR, (g, w, h) => {
    ['#d8d4c8', '#d8b52e', '#3aa7a0', '#3f9a4a', '#a8459a', '#c23a2a', '#2f4fa8'].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((i * w) / 7, 0, w / 7 + 1, h);
    });
    g.fillStyle = '#141414';
    g.fillRect(74, 84, 236, 58);
    text(g, 'NO SIGNAL. NO HOPE.', w / 2, 114, 30, '#f4f0e4', { max: 220 });
  });
  a.add('laptop', ...SCR, (g, w, h) => {
    g.fillStyle = '#f7f4ec';
    g.fillRect(0, 0, w, h);
    windowBar(g, w, 'resignation_draft_19.doc', '#6b4a86');
    ['Dear Management,', '', 'I quit.', '', 'Effective: yesterday', 'Regards (hostile)'].forEach((s, i) =>
      text(g, s, 30, 56 + i * 28, 24, INK, { align: 'left', font: HAND, weight: 700 }),
    );
  });
  a.add('keys', 460, 150, (g, w, h) => {
    g.fillStyle = '#2b2d30';
    g.fillRect(0, 0, w, h);
    const letters = ['1234567890-=', 'QWERTYUIOP[]', 'ASDFGHJKL;\'', 'ZXCVBNM,./'];
    letters.forEach((row, r) => {
      const x0 = 12 + r * 10;
      row.split('').forEach((ch, i) => {
        g.fillStyle = '#e4e0d6';
        g.beginPath();
        g.roundRect(x0 + i * 27, 10 + r * 27, 23, 23, 4);
        g.fill();
        text(g, ch, x0 + i * 27 + 11, 22 + r * 27, 14, '#333', { font: SANS, weight: 600 });
      });
    });
    g.fillStyle = '#e4e0d6';
    g.beginPath();
    g.roundRect(100, 119, 150, 22, 4);
    g.fill();
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 3; c++) {
        g.fillStyle = r === 0 && c === 2 ? '#c23a2a' : '#e4e0d6';
        g.beginPath();
        g.roundRect(368 + c * 28, 10 + r * 27, 24, 23, 4);
        g.fill();
      }
  });
  a.add('printerPanel', 220, 70, (g, w, h) => {
    g.fillStyle = '#3a3e42';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9fc7a4';
    g.fillRect(10, 12, 130, 34);
    text(g, 'PC LOAD LETTER', 75, 30, 19, '#1c2a1e', { max: 122 });
    for (const [i, c] of ['#3f9a4a', '#d9b24a', '#c23a2a'].entries()) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(160 + i * 20, 29, 7, 0, 7);
      g.fill();
    }
  });
  a.add('vending', 330, 640, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h);
    s.addColorStop(0, '#fff6df');
    s.addColorStop(1, '#ffe3b0');
    g.fillStyle = s;
    g.fillRect(0, 0, w, h);
    const cans = ['#c23a2a', '#2f5d56', '#e0a72c', '#2f5f8a', '#6b4a86', '#d2602a'];
    for (let r = 0; r < 6; r++) {
      const y = 18 + r * 104;
      for (let c = 0; c < 5; c++) {
        const x = 14 + c * 62;
        g.fillStyle = cans[(r * 2 + c) % 6]!;
        g.beginPath();
        g.roundRect(x, y, 52, 78, 9);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.35)';
        g.fillRect(x + 7, y + 4, 7, 70);
        logo(g, x + 28, y + 38, 15, PAPER);
      }
      g.fillStyle = '#6d6a62';
      g.fillRect(0, y + 82, w, 9);
    }
  });
  a.add('vendingTop', 330, 90, (g, w, h) => {
    g.fillStyle = RED;
    g.fillRect(0, 0, w, h);
    text(g, 'RAGE-ADE', w / 2, 40, 66, PAPER, { max: w - 24 });
    text(g, 'Now with 40% more regret', w / 2, 75, 21, '#ffd9c8', { weight: 600 });
  });
  a.add('can', 256, 120, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.fillRect(0, 0, w, 12);
    g.fillRect(0, h - 12, w, 12);
    for (const x of [64, 192]) text(g, 'RAGE', x, 48, 48, '#111');
    for (const x of [64, 192]) text(g, 'ADE', x, 86, 34, '#111');
  });
  a.add('fragile', 220, 130, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = RED;
    g.fillRect(5, 5, w - 10, 56);
    text(g, 'FRAGILE', w / 2, 35, 54, '#fff', { max: w - 26 });
    text(g, 'Please drop from', w / 2, 82, 22, INK, { weight: 600 });
    text(g, 'a considerate height', w / 2, 107, 22, INK, { weight: 600 });
  });
  a.add('paper', 260, 130, (g, w, h) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f5f8a';
    g.fillRect(0, 0, w, 60);
    text(g, 'COPY PAPER', w / 2, 32, 50, PAPER, { max: w - 20 });
    text(g, '2,500 sheets of', w / 2, 80, 22, INK, { weight: 600 });
    text(g, 'untapped bureaucracy', w / 2, 106, 22, INK, { weight: 600 });
  });
  a.add('stencil', 256, 200, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#c6965f';
    g.fillRect(0, 0, w, h);
    text(g, 'HANDLE', w / 2, 60, 74, '#3a2413', { max: w - 26 });
    text(g, 'WITHOUT CARE', w / 2, 124, 46, '#3a2413', { max: w - 26 });
    g.fillStyle = '#3a2413';
    for (const x of [90, 150]) {
      g.beginPath();
      g.moveTo(x, 156);
      g.lineTo(x + 20, 176);
      g.lineTo(x + 7, 176);
      g.lineTo(x + 7, 194);
      g.lineTo(x - 7, 194);
      g.lineTo(x - 7, 176);
      g.lineTo(x - 20, 176);
      g.fill();
    }
  });
  a.add('skip', 420, 150, (g, w, h) => {
    g.fillStyle = '#d9a21c';
    g.fillRect(0, 0, w, h);
    text(g, 'GENERAL WASTE', w / 2, 44, 62, '#26241f', { max: w - 24 });
    text(g, 'No tyres. No paint. No colleagues.', w / 2, 100, 27, '#26241f', { font: SANS, weight: 600, max: w - 24 });
    g.fillStyle = 'rgba(38,36,31,.55)';
    for (let i = 0; i < 26; i++) g.fillRect((i * 97) % w, (i * 53) % h, 5 + (i % 4) * 4, 1.6);
  });
  a.add('flammable', 300, 170, (g, w, h) => {
    g.fillStyle = '#b3261e';
    g.fillRect(0, 0, w, h);
    stripes(g, 0, 0, w, 24, 16, MUSTARD, INK);
    stripes(g, 0, h - 24, w, 24, 16, MUSTARD, INK);
    g.fillStyle = PAPER;
    g.beginPath();
    g.moveTo(52, 38);
    g.bezierCurveTo(88, 74, 92, 92, 78, 122);
    g.bezierCurveTo(64, 138, 34, 136, 24, 116);
    g.bezierCurveTo(16, 92, 38, 88, 52, 38);
    g.fill();
    text(g, 'VERY', 196, 64, 46, PAPER);
    text(g, 'FLAMMABLE', 196, 108, 42, PAPER, { max: 186 });
  });
  a.add('extinguisher', 180, 200, (g, w, h) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.fillStyle = RED;
    g.fillRect(0, 0, w, 44);
    text(g, 'IN CASE OF FIRE', w / 2, 24, 27, PAPER, { max: w - 12 });
    text(g, '1. Panic', w / 2, 74, 26, INK);
    text(g, '2. Point at Chad', w / 2, 108, 26, INK, { max: w - 12 });
    text(g, '3. Squeeze', w / 2, 142, 26, INK);
    text(g, 'Contents under pressure (same)', w / 2, 178, 15, RED, { weight: 600, max: w - 10 });
  });
  a.add('radio', 330, 170, (g, w, h) => {
    g.fillStyle = '#d9cdb4';
    g.fillRect(0, 0, w, h);
    for (const x of [78, w - 78]) {
      g.fillStyle = '#2b2622';
      g.beginPath();
      g.arc(x, 98, 60, 0, 7);
      g.fill();
      g.fillStyle = '#4a423a';
      g.beginPath();
      g.arc(x, 98, 36, 0, 7);
      g.fill();
      g.fillStyle = '#8b7f6e';
      g.beginPath();
      g.arc(x, 98, 13, 0, 7);
      g.fill();
    }
    g.fillStyle = '#ffcf7a';
    g.fillRect(112, 10, 106, 24);
    g.fillStyle = INK;
    for (let i = 0; i < 10; i++) g.fillRect(118 + i * 10, 14, 1.5, i % 3 ? 7 : 12);
    g.fillStyle = RED;
    g.fillRect(172, 10, 3, 24);
    text(g, 'CALM FM', w / 2, 52, 24, RED);
  });
  a.add('pcFront', 120, 260, (g, w, h) => {
    g.fillStyle = '#34373b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#4a4e53';
    g.fillRect(12, 16, w - 24, 26);
    g.fillRect(12, 50, w - 24, 26);
    g.fillStyle = '#53d07a';
    g.beginPath();
    g.arc(w / 2, 108, 9, 0, 7);
    g.fill();
    g.fillStyle = '#26292c';
    for (let y = 150; y < 240; y += 11) g.fillRect(18, y, w - 36, 5);
  });
  a.add('phone', 200, 150, (g, w, h) => {
    g.fillStyle = '#33363a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#a8c7ac';
    g.fillRect(92, 12, 96, 30);
    text(g, '38 MISSED', 140, 28, 20, '#1c2a1e', { max: 88 });
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 3; c++) {
        g.fillStyle = '#e9e5da';
        g.beginPath();
        g.roundRect(94 + c * 33, 52 + r * 23, 27, 18, 4);
        g.fill();
      }
  });
  a.add('trophy', 190, 90, (g, w, h) => {
    g.fillStyle = '#d8b75a';
    g.fillRect(0, 0, w, h);
    text(g, 'EMPLOYEE OF', w / 2, 24, 27, INK, { max: w - 14 });
    text(g, 'THE MONTH', w / 2, 48, 27, INK, { max: w - 14 });
    text(g, '(disputed)', w / 2, 74, 24, RED, { font: HAND, weight: 700 });
  });
  a.add('piano', 512, 64, (g, w, h) => {
    g.fillStyle = '#f4efe2';
    g.fillRect(0, 0, w, h);
    const n = 36;
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.fillRect((i * w) / n, 0, 1.4, h);
      if (![2, 6].includes(i % 7)) {
        g.fillStyle = '#17120e';
        g.fillRect(((i + 0.68) * w) / n, 0, (w / n) * 0.62, h * 0.62);
      }
    }
  });
  a.add('domino', 150, 330, (g, w, h) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.fillStyle = INK;
    g.fillRect(14, h / 2 - 4, w - 28, 8);
    for (const [x, y] of [[40, 40], [110, 125], [75, 82], [40, 205], [110, 205], [40, 290], [110, 290]] as const) {
      g.beginPath();
      g.arc(x, y, 15, 0, 7);
      g.fill();
    }
  });
  const book = (name: string, bg: string, fg: string, lines: string[]): void => {
    a.add(name, 150, 220, (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = fg;
      g.lineWidth = 3;
      g.strokeRect(9, 9, w - 18, h - 18);
      lines.forEach((l, i) => text(g, l, w / 2, 48 + i * 32, 32, fg, { max: w - 30 }));
      logo(g, w / 2, h - 42, 17, fg);
    });
  };
  book('book0', RED, PAPER, ['SYNERGY', 'FOR THE', 'BEREAVED']);
  book('book1', TEAL, PAPER, ['WHO', 'MOVED MY', 'STAPLER?']);
  book('book2', MUSTARD, INK, ['BREATHE', '(AND OTHER', 'THREATS)']);
  a.add('crewSticker', 170, 170, (g, w, h) => {
    g.fillStyle = MUSTARD;
    g.fillRect(0, 0, w, h);
    figure(g, w / 2, h / 2 - 8, 52, INK, FALL, [0, -0.66], 0.4);
    text(g, 'WHEE', w / 2, h - 20, 28, INK);
  });
  a.add('safe', 200, 200, (g, w, h) => {
    g.fillStyle = '#3b4a46';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d8b75a';
    g.lineWidth = 5;
    g.strokeRect(14, 14, w - 28, h - 28);
    text(g, 'PETTY CASH', w / 2, 46, 34, '#d8b75a', { max: w - 50 });
    text(g, '(and grudges)', w / 2, 74, 22, '#d8b75a', { weight: 600 });
  });
  a.add('gnomeFace', 128, 100, (g, w, h) => {
    g.fillStyle = '#e0a583';
    g.fillRect(0, 0, w, h);
    g.fillStyle = INK;
    for (const x of [44, 84]) {
      g.beginPath();
      g.arc(x, 48, 7, 0, 7);
      g.fill();
    }
    g.strokeStyle = '#f4efe6';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(28, 30);
    g.lineTo(56, 36);
    g.moveTo(100, 30);
    g.lineTo(72, 36);
    g.stroke();
  });
  a.add('orange', 64, 64, (g, w, h) => {
    g.fillStyle = ORANGE;
    g.fillRect(0, 0, w, h);
  });
  a.texture.needsUpdate = true;
  return a;
}
