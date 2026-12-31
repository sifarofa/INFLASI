/**
 * Crisp Canvas 2D vector icons inside purple-bordered white circles
 * matching the 11 expenditure group icons in BPS BRS Gambar 2 PDF.
 */
export function drawGroupCircleIcon(
  ctx: CanvasRenderingContext2D,
  kelompokKode: string,
  cx: number,
  cy: number,
  r: number,
  color = '#662c91',
  ringColor = '#662c91'
) {
  // Outer circle ring
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.stroke();

  // Inner icon coordinate space scaled to r
  ctx.translate(cx, cy);
  const s = r / 26;
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kelompokKode) {
    case '01': {
      // Grocery bag with baguette, leafy greens & bottle silhouette
      ctx.beginPath();
      ctx.roundRect(-13, -1, 26, 16, 2.5);
      ctx.fill();
      // Baguette peeking left
      ctx.save();
      ctx.translate(-6, -7);
      ctx.rotate(-0.45);
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.5, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Leafy celery center
      ctx.beginPath();
      ctx.arc(1, -9, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(6, -11, 3.8, 0, Math.PI * 2);
      ctx.fill();
      // Bottle peeking right
      ctx.beginPath();
      ctx.roundRect(6, -12, 5.5, 13, 1.5);
      ctx.fill();
      // Subtle white highlight lines on bag
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9, 6);
      ctx.lineTo(9, 6);
      ctx.moveTo(-9, 10.5);
      ctx.lineTo(2, 10.5);
      ctx.stroke();
      break;
    }
    case '02': {
      // Dress silhouette matching PDF icon
      ctx.beginPath();
      ctx.moveTo(-6, -14);
      ctx.lineTo(-10, -7);
      ctx.lineTo(-5, -2);
      ctx.lineTo(-12, 12);
      ctx.quadraticCurveTo(0, 16, 12, 12);
      ctx.lineTo(5, -2);
      ctx.lineTo(10, -7);
      ctx.lineTo(6, -14);
      ctx.quadraticCurveTo(0, -8, -6, -14);
      ctx.closePath();
      ctx.fill();
      // White waist & skirt pleats
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-5.5, -2);
      ctx.lineTo(5.5, -2);
      ctx.moveTo(-3.5, -1);
      ctx.lineTo(-6, 12.5);
      ctx.moveTo(0, -1);
      ctx.lineTo(0, 13.5);
      ctx.moveTo(3.5, -1);
      ctx.lineTo(6, 12.5);
      ctx.stroke();
      break;
    }
    case '03': {
      // House with roof, chimney, door & windows
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(15, -1);
      ctx.lineTo(11, -1);
      ctx.lineTo(11, 13);
      ctx.lineTo(-11, 13);
      ctx.lineTo(-11, -1);
      ctx.lineTo(-15, -1);
      ctx.closePath();
      ctx.fill();
      // Chimney
      ctx.fillRect(6, -12, 4, 7);
      // White door & window
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3.5, 4, 7, 9);
      ctx.fillRect(-7.5, -2.5, 4.5, 4.5);
      ctx.fillRect(3, -2.5, 4.5, 4.5);
      break;
    }
    case '04': {
      // Electrical wall outlet + 2-prong plug below
      ctx.beginPath();
      ctx.arc(0, -7, 8, 0, Math.PI * 2);
      ctx.lineWidth = 2.6;
      ctx.stroke();
      // Two socket holes
      ctx.beginPath();
      ctx.arc(-3, -7, 1.4, 0, Math.PI * 2);
      ctx.arc(3, -7, 1.4, 0, Math.PI * 2);
      ctx.fill();
      // Plug body below
      ctx.beginPath();
      ctx.roundRect(-4.5, 5, 9, 6.5, 2);
      ctx.fill();
      // Prongs
      ctx.fillRect(-3, 1.5, 2, 4.5);
      ctx.fillRect(1, 1.5, 2, 4.5);
      // Cord down
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 11.5);
      ctx.lineTo(0, 16);
      ctx.stroke();
      break;
    }
    case '05': {
      // Medical kit with white plus cross
      ctx.beginPath();
      ctx.roundRect(-13, -7.5, 26, 18, 3);
      ctx.fill();
      // Handle on top
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(-5.5, -12.5, 11, 6, 2);
      ctx.stroke();
      // White plus cross
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2.2, -3.5, 4.4, 10);
      ctx.fillRect(-5, -0.7, 10, 4.4);
      break;
    }
    case '06': {
      // Airplane facing right
      ctx.beginPath();
      // Fuselage
      ctx.ellipse(0, 0, 15, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // Main wings
      ctx.beginPath();
      ctx.moveTo(2, -1);
      ctx.lineTo(-5, -14);
      ctx.lineTo(-1, -14);
      ctx.lineTo(7, -1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(2, 1);
      ctx.lineTo(-5, 14);
      ctx.lineTo(-1, 14);
      ctx.lineTo(7, 1);
      ctx.closePath();
      ctx.fill();
      // Tail fins
      ctx.beginPath();
      ctx.moveTo(-11, -1);
      ctx.lineTo(-15, -7);
      ctx.lineTo(-12.5, -7);
      ctx.lineTo(-8, -1);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-11, 1);
      ctx.lineTo(-15, 7);
      ctx.lineTo(-12.5, 7);
      ctx.lineTo(-8, 1);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case '07': {
      // Smartphone upright
      ctx.beginPath();
      ctx.roundRect(-9.5, -15, 19, 30, 3);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-7, -11, 14, 20.5);
      // Home button circle
      ctx.beginPath();
      ctx.arc(0, 12.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case '08': {
      // Running soccer player kicking a ball
      // Head
      ctx.beginPath();
      ctx.arc(4, -12, 3.2, 0, Math.PI * 2);
      ctx.fill();
      // Torso & limbs
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(2, -8);
      ctx.lineTo(-1, 1);
      // Back leg
      ctx.lineTo(-6, 11);
      // Front kicking leg
      ctx.moveTo(-1, 1);
      ctx.lineTo(6, 5);
      ctx.lineTo(10, 12);
      // Arms
      ctx.moveTo(1.5, -6);
      ctx.lineTo(-6, -2);
      ctx.moveTo(1.5, -6);
      ctx.lineTo(8, -2);
      ctx.stroke();
      // Ball
      ctx.beginPath();
      ctx.arc(-8, 11, 3.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case '09': {
      // Graduation cap (mortarboard)
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(15, -3);
      ctx.lineTo(0, 5);
      ctx.lineTo(-15, -3);
      ctx.closePath();
      ctx.fill();
      // Cap skull base
      ctx.beginPath();
      ctx.moveTo(-8.5, 2.5);
      ctx.lineTo(-8.5, 9.5);
      ctx.quadraticCurveTo(0, 14, 8.5, 9.5);
      ctx.lineTo(8.5, 2.5);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
      // Tassel
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(12, -1);
      ctx.lineTo(12, 9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(12, 10, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case '10': {
      // Fast food burger + tall drink cup with straw
      // Tall cup (right)
      ctx.beginPath();
      ctx.moveTo(1, -6);
      ctx.lineTo(12, -6);
      ctx.lineTo(10.5, 13);
      ctx.lineTo(2.5, 13);
      ctx.closePath();
      ctx.fill();
      // Lid
      ctx.fillRect(0, -8.5, 13, 2.5);
      // Straw
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(6.5, -8.5);
      ctx.lineTo(6.5, -13);
      ctx.lineTo(11, -15);
      ctx.stroke();
      // Burger (left)
      ctx.beginPath();
      ctx.arc(-6, 4, 7.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-13.5, 6, 15, 2.6);
      ctx.beginPath();
      ctx.roundRect(-13.5, 10, 15, 3.2, 1.5);
      ctx.fill();
      break;
    }
    case '11':
    default: {
      // Crossed scissors + hair comb
      ctx.save();
      ctx.rotate(-0.65);
      // Comb
      ctx.fillRect(-11, -2.5, 22, 4.5);
      for (let i = -10; i <= 10; i += 3.2) {
        ctx.fillRect(i, 2, 1.6, 5.5);
      }
      ctx.restore();
      ctx.save();
      ctx.rotate(0.65);
      // Scissor blades
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-10, -1);
      ctx.lineTo(12, -1);
      ctx.stroke();
      // Finger rings
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-9.5, -5.5, 3.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-9.5, 4.5, 3.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}
