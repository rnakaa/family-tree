import { type Expression, heart, INK } from './common';

const INSIDE = '#8c2f39';
const TONGUE = '#ff8fa3';
const LIPS = '#e5677d';

type Draw = (ctx: CanvasRenderingContext2D) => void;

function line(ctx: CanvasRenderingContext2D, width = 5): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function smile(w: number, depth: number, width = 5): Draw {
  return (ctx) => {
    line(ctx, width);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(0, depth * 2, w, 0);
    ctx.stroke();
  };
}

function frown(w: number, depth: number): Draw {
  return (ctx) => {
    line(ctx);
    ctx.beginPath();
    ctx.moveTo(-w, depth);
    ctx.quadraticCurveTo(0, -depth, w, depth);
    ctx.stroke();
  };
}

/** 口をあけて笑う（D の形）。 */
function grin(
  w: number,
  h: number,
  extras: { tongue?: boolean; teeth?: boolean; fangs?: 0 | 1 | 2 } = {},
): Draw {
  return (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w, h * 1.1, 0, h);
    ctx.quadraticCurveTo(w, h * 1.1, w, 0);
    ctx.closePath();
    ctx.fillStyle = INSIDE;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (extras.tongue !== false) {
      ctx.fillStyle = TONGUE;
      ctx.beginPath();
      ctx.ellipse(0, h * 0.95, w * 0.6, h * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (extras.teeth) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w, -1, w * 2, h * 0.28);
    }
    ctx.restore();
    if (extras.fangs) {
      ctx.fillStyle = '#ffffff';
      for (const side of extras.fangs === 2 ? [-1, 1] : [1]) {
        ctx.beginPath();
        ctx.moveTo(side * w * 0.55, 0);
        ctx.lineTo(side * w * 0.35, 0);
        ctx.lineTo(side * w * 0.45, h * 0.32);
        ctx.closePath();
        ctx.fill();
      }
    }
    line(ctx, 3.5);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w, h * 1.1, 0, h);
    ctx.quadraticCurveTo(w, h * 1.1, w, 0);
    ctx.closePath();
    ctx.stroke();
  };
}

function cat(w: number, depth: number): Draw {
  return (ctx) => {
    line(ctx, 4.5);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w / 2, depth * 2, 0, 0);
    ctx.quadraticCurveTo(w / 2, depth * 2, w, 0);
    ctx.stroke();
  };
}

function flat(w: number): Draw {
  return (ctx) => {
    line(ctx);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(w, 0);
    ctx.stroke();
  };
}

function oval(rx: number, ry: number, fill = INSIDE): Draw {
  return (ctx) => {
    ctx.beginPath();
    ctx.ellipse(0, ry * 0.4, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    line(ctx, 3.5);
    ctx.stroke();
  };
}

function tongueOut(): Draw {
  return (ctx) => {
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(5, 7, 6.5, 8, 0.2, 0, Math.PI * 2);
    ctx.fill();
    line(ctx, 2.5);
    ctx.stroke();
    smile(16, 5)(ctx);
  };
}

function smirk(): Draw {
  return (ctx) => {
    line(ctx);
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.quadraticCurveTo(2, 6, 14, -5);
    ctx.stroke();
  };
}

function pout(): Draw {
  return (ctx) => {
    line(ctx, 4);
    ctx.beginPath();
    ctx.moveTo(-3, -8);
    ctx.quadraticCurveTo(7, -7, 2, -1);
    ctx.quadraticCurveTo(8, 3, -3, 6);
    ctx.stroke();
  };
}

function triangle(w: number, h: number, flatTop = true): Draw {
  return (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(w, 0);
    ctx.quadraticCurveTo(w * 0.2, h * 1.1, 0, h);
    ctx.quadraticCurveTo(-w * 0.2, h * 1.1, -w, 0);
    ctx.closePath();
    ctx.fillStyle = INSIDE;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = TONGUE;
    ctx.beginPath();
    ctx.ellipse(0, h, w * 0.5, h * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    line(ctx, 3.5);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    if (flatTop) ctx.lineTo(w, 0);
    else ctx.quadraticCurveTo(0, 4, w, 0);
    ctx.quadraticCurveTo(w * 0.2, h * 1.1, 0, h);
    ctx.quadraticCurveTo(-w * 0.2, h * 1.1, -w, 0);
    ctx.stroke();
  };
}

function wavy(): Draw {
  return (ctx) => {
    line(ctx, 4.5);
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const x = -16 + (i / 20) * 32;
      const y = Math.sin((i / 20) * Math.PI * 3) * 3;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
}

function lips(heartShape = false): Draw {
  return (ctx) => {
    ctx.fillStyle = LIPS;
    if (heartShape) {
      ctx.save();
      ctx.translate(0, 6);
      heart(ctx, 13);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(-15, 2);
    ctx.quadraticCurveTo(-7, -6, 0, -2);
    ctx.quadraticCurveTo(7, -6, 15, 2);
    ctx.quadraticCurveTo(0, 14, -15, 2);
    ctx.fill();
    ctx.strokeStyle = '#a23b4f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.quadraticCurveTo(0, 5, 14, 2);
    ctx.stroke();
  };
}

function teeth(w: number, h: number, grid = false): Draw {
  return (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-w, -h / 2, w * 2, h, h / 2);
    ctx.fill();
    line(ctx, 3.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w + 2, 0);
    ctx.lineTo(w - 2, 0);
    if (grid) {
      for (let x = -w + w / 2.5; x < w; x += w / 2.5) {
        ctx.moveTo(x, -h / 2);
        ctx.lineTo(x, h / 2);
      }
    }
    ctx.lineWidth = 2;
    ctx.stroke();
  };
}

function dimples(): Draw {
  return (ctx) => {
    smile(17, 8)(ctx);
    line(ctx, 3);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 20, -4);
      ctx.quadraticCurveTo(side * 23, 0, side * 20, 4);
      ctx.stroke();
    }
  };
}

function vShape(w: number, h: number): Draw {
  return (ctx) => {
    line(ctx, 4.5);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(0, h);
    ctx.lineTo(w, 0);
    ctx.stroke();
  };
}

function whistle(): Draw {
  return (ctx) => {
    ctx.save();
    ctx.translate(6, 0);
    oval(5, 5.5)(ctx);
    ctx.restore();
  };
}

function biteLip(): Draw {
  return (ctx) => {
    smile(16, 7)(ctx);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-6, 3, 12, 6, 2);
    ctx.fill();
    line(ctx, 2);
    ctx.stroke();
  };
}

function worried(): Draw {
  return (ctx) => {
    line(ctx, 4.5);
    ctx.beginPath();
    ctx.moveTo(-14, 5);
    ctx.lineTo(-4, -3);
    ctx.quadraticCurveTo(0, -5, 4, -3);
    ctx.lineTo(14, 5);
    ctx.stroke();
  };
}

function doubleSmile(): Draw {
  return (ctx) => {
    smile(17, 7)(ctx);
    line(ctx, 3);
    ctx.beginPath();
    ctx.moveTo(-6, 13);
    ctx.quadraticCurveTo(0, 16, 6, 13);
    ctx.stroke();
  };
}

/** 36種類の口。 */
export const mouthPresets: Draw[] = [
  smile(18, 9),
  smile(11, 6),
  smile(26, 11),
  grin(18, 14),
  grin(24, 18, { teeth: true }),
  cat(16, 5),
  cat(11, 4),
  cat(20, 3),
  flat(12),
  flat(7),
  oval(6, 6.5),
  oval(9, 11),
  teeth(15, 10),
  tongueOut(),
  smirk(),
  pout(),
  triangle(13, 13),
  frown(14, 5),
  wavy(),
  lips(),
  lips(true),
  (ctx) => {
    smile(18, 8)(ctx);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(8, 6.5);
    ctx.lineTo(13, 4.2);
    ctx.lineTo(10.5, 11);
    ctx.closePath();
    ctx.fill();
    line(ctx, 1.8);
    ctx.stroke();
  },
  grin(16, 20),
  smile(7, 4, 4),
  oval(16, 5),
  triangle(15, 14, false),
  dimples(),
  grin(18, 13, { fangs: 2, tongue: true }),
  vShape(7, 6),
  smile(9, 12),
  oval(12, 15),
  teeth(16, 11, true),
  whistle(),
  biteLip(),
  worried(),
  doubleSmile(),
];

/** 口を、原点を中心に描く。表情によっては別の口に変える。 */
export function drawMouth(
  ctx: CanvasRenderingContext2D,
  index: number,
  expression: Expression,
): void {
  switch (expression) {
    case 'happy':
    case 'wink':
      grin(15, 12)(ctx);
      return;
    case 'surprised':
      oval(8, 10)(ctx);
      return;
    case 'sleepy':
      oval(6, 8)(ctx);
      return;
    default:
      (mouthPresets[index] ?? mouthPresets[0]!)(ctx);
  }
}
