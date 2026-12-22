"use client";

import { useRef, useState } from "react";

/** Preview size on screen, and the size of the saved picture. */
const VIEW = 200;
const OUTPUT = 320;

/** Drag to position and zoom a picture inside a circle; returns a square JPEG data URL. */
export function PhotoCropper({ src, onDone, onCancel }: { src: string; onDone: (image: string) => void; onCancel: () => void }) {
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  /** Centre of the circle, as a fraction of the picture. */
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });

  // At zoom 1 the picture's short side exactly fills the circle.
  const scale = natural ? (VIEW / Math.min(natural.w, natural.h)) * zoom : 1;
  const w = (natural?.w ?? 0) * scale;
  const h = (natural?.h ?? 0) * scale;
  /** Keep the circle fully covered. */
  const clamp = (v: number, size: number) => Math.min(1 - VIEW / 2 / size, Math.max(VIEW / 2 / size, v));
  const x = natural ? clamp(center.x, w) : 0.5;
  const y = natural ? clamp(center.y, h) : 0.5;

  function save() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUTPUT;
    const side = VIEW / scale;
    canvas.getContext("2d")!.drawImage(img.current!, x * natural!.w - side / 2, y * natural!.h - side / 2, side, side, 0, 0, OUTPUT, OUTPUT);
    onDone(canvas.toDataURL("image/jpeg", 0.85));
  }

  return (
    <div className="cropper">
      <div
        className="cropper-view"
        style={{ width: VIEW, height: VIEW }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!drag.current || !natural) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          drag.current = { x: e.clientX, y: e.clientY };
          setCenter({ x: clamp(x - dx / w, w), y: clamp(y - dy / h, h) });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local file being cropped */}
        <img
          ref={img}
          src={src}
          alt=""
          draggable={false}
          style={{ width: w || undefined, height: h || undefined, transform: `translate(${VIEW / 2 - x * w}px, ${VIEW / 2 - y * h}px)`, opacity: natural ? 1 : 0 }}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => setFailed(true)}
        />
      </div>
      {failed ? (
        <p className="error">That file can&apos;t be opened as a picture. Try another one.</p>
      ) : (
        <label className="cropper-zoom">
          Drag to position, slide to zoom
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
      )}
      <div className="row">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn primary" disabled={!natural || failed} onClick={save}>Use photo</button>
      </div>
    </div>
  );
}
