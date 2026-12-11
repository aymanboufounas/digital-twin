import * as T from 'three';
type Button = { x: number; y: number; w: number; h: number; action: string };
export function sign(w: number, h: number, width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!,
    texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
      side: T.DoubleSide,
    }),
  );
  mesh.scale.set(width, (width * h) / w, 1);
  return { canvas, ctx, mesh, texture, buttons: [] as Button[] };
}
export type Sign = ReturnType<typeof sign>;
export function clear(s: Sign, border = '#365e85') {
  const {
    ctx: c,
    canvas: { width: w, height: h },
  } = s;
  c.fillStyle = '#0b192a';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = border;
  c.lineWidth = 5;
  c.strokeRect(2.5, 2.5, w - 5, h - 5);
  s.buttons.length = 0;
}
export function ink(
  s: Sign,
  t: string,
  x: number,
  y: number,
  size: number,
  color = '#ecf5ff',
  bold = false,
) {
  const c = s.ctx;
  c.fillStyle = color;
  c.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
  c.fillText(t, x, y, s.canvas.width - x - 10);
}
export function button(s: Sign, b: Button, label: string, on = false) {
  s.buttons.push(b);
  s.ctx.fillStyle = on ? '#235ca2' : '#20374f';
  s.ctx.fillRect(b.x, b.y, b.w, b.h);
  ink(s, label, b.x + 10, b.y + b.h * 0.66, 21);
}

export function buttonAt(s: Sign, uv: T.Vector2) {
  const { canvas, texture } = s;
  const x = (uv.x * texture.repeat.x + texture.offset.x) * canvas.width;
  const y = (1 - uv.y * texture.repeat.y - texture.offset.y) * canvas.height;
  return s.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}
