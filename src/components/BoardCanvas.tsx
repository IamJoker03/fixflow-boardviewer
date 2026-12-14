import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoardDiagnosticsRecord,
  BoardTheme,
  LayerVisibility,
  PCBBoard,
  PCBPart,
  PCBPin,
  Point2D,
} from '../types/board';
import { computeMyceliumSegments, findPartAt, findPinAt } from '../utils/geometry';

export interface CameraState {
  cx: number;
  cy: number;
  zoom: number;
}

export interface BoardCanvasProps {
  board: PCBBoard;
  theme?: BoardTheme;
  sideFilter: 'TOP' | 'BOTTOM' | 'ALL';
  flipped: boolean;
  mirroredVertically?: boolean;
  layers: LayerVisibility;
  selectedPartName: string | null;
  selectedPinId: string | null;
  selectedNetName: string | null;
  diagnostics: BoardDiagnosticsRecord;
  focusRequest?: {
    x: number;
    y: number;
    zoomScale?: number;
    nonce: number;
  } | null;
  externalCamera?: CameraState | null;
  onCameraChange?: (cam: CameraState) => void;
  sharedCrosshair?: Point2D | null;
  onCrosshairMove?: (pt: Point2D | null) => void;
  onSelectPin: (pin: PCBPin) => void;
  onSelectPart: (part: PCBPart) => void;
  onClearSelection?: () => void;
  label?: string;
  showMinimap?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  good: '#10b981',
  suspect: '#f59e0b',
  faulty: '#ef4444',
  shorted: '#f43f5e',
  open: '#a855f7',
};

const TRACE_PALETTE = [
  'rgba(34, 197, 94, 0.42)',
  'rgba(6, 182, 212, 0.42)',
  'rgba(168, 85, 247, 0.36)',
  'rgba(234, 179, 8, 0.35)',
];

function hashNetColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return TRACE_PALETTE[Math.abs(h) % TRACE_PALETTE.length];
}

function getPartPalette(part: PCBPart, isSelected: boolean, isHovered: boolean) {
  const prefix = part.name.charAt(0).toUpperCase();
  let fill = 'rgba(34, 37, 42, 0.92)';
  let stroke = '#525866';

  if (prefix === 'C') {
    fill = 'rgba(48, 34, 22, 0.92)';
    stroke = '#92400e';
  } else if (prefix === 'R') {
    fill = 'rgba(28, 32, 39, 0.92)';
    stroke = '#475569';
  } else if (prefix === 'L') {
    fill = 'rgba(38, 33, 28, 0.92)';
    stroke = '#78716c';
  } else if (prefix === 'J' || prefix === 'P') {
    fill = 'rgba(26, 30, 36, 0.94)';
    stroke = '#71717a';
  }

  if (isHovered) {
    stroke = '#38bdf8';
  }
  if (isSelected) {
    fill = 'rgba(250, 204, 21, 0.16)';
    stroke = '#facc15';
  }

  return { fill, stroke };
}

function isPriorityRefDes(name: string): boolean {
  const c = name.charAt(0).toUpperCase();
  return c === 'U' || c === 'J' || c === 'P' || c === 'Q' || c === 'L' || c === 'F' || c === 'Y';
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  board,
  theme = 'flexbv',
  sideFilter,
  flipped,
  mirroredVertically = false,
  layers,
  selectedPartName,
  selectedPinId,
  selectedNetName,
  diagnostics,
  focusRequest,
  externalCamera,
  onCameraChange,
  sharedCrosshair,
  onCrosshairMove,
  onSelectPin,
  onSelectPart,
  onClearSelection,
  label,
  showMinimap = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [hoveredInfo, setHoveredInfo] = useState<{
    wx: number;
    wy: number;
    pin: PCBPin | null;
    part: PCBPart | null;
  } | null>(null);

  const fitCamera = useCallback(
    (w: number, h: number): CameraState => {
      const bw = Math.max(board.bounds.width, 1);
      const bh = Math.max(board.bounds.height, 1);
      const zoom = Math.min((w * 0.9) / bw, (h * 0.9) / bh);
      return {
        cx: (board.bounds.minX + board.bounds.maxX) / 2,
        cy: (board.bounds.minY + board.bounds.maxY) / 2,
        zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : 1,
      };
    },
    [board],
  );

  const [camera, setCamera] = useState<CameraState>(() => fitCamera(800, 600));
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // Sort parts largest-area first so smaller components sit cleanly on top of large shields/sockets
  const sortedParts = useMemo(() => {
    return [...board.parts].sort((a, b) => b.width * b.height - a.width * a.height);
  }, [board.parts]);

  useEffect(() => {
    const next = fitCamera(size.width, size.height);
    setCamera(next);
    onCameraChange?.(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);

  useEffect(() => {
    if (!externalCamera) return;
    setCamera(externalCamera);
  }, [externalCamera]);

  useEffect(() => {
    if (!focusRequest) return;
    const baseZoom = fitCamera(size.width, size.height).zoom;
    const targetZoom = focusRequest.zoomScale
      ? Math.max(cameraRef.current.zoom, baseZoom * focusRequest.zoomScale)
      : baseZoom;
    const next = {
      cx: focusRequest.x,
      cy: focusRequest.y,
      zoom: targetZoom,
    };
    setCamera(next);
    onCameraChange?.(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 100);
        const h = Math.max(Math.floor(entry.contentRect.height), 100);
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const boardMidX = (board.bounds.minX + board.bounds.maxX) / 2;
  const boardMidY = (board.bounds.minY + board.bounds.maxY) / 2;

  const worldToScreen = useCallback(
    (wx: number, wy: number, cam: CameraState, w: number, h: number): Point2D => {
      const mx = flipped ? 2 * boardMidX - wx : wx;
      const my = mirroredVertically ? 2 * boardMidY - wy : wy;
      const camMx = flipped ? 2 * boardMidX - cam.cx : cam.cx;
      const camMy = mirroredVertically ? 2 * boardMidY - cam.cy : cam.cy;
      return {
        x: w / 2 + (mx - camMx) * cam.zoom,
        y: h / 2 - (my - camMy) * cam.zoom,
      };
    },
    [boardMidX, boardMidY, flipped, mirroredVertically],
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number, cam: CameraState, w: number, h: number): Point2D => {
      const camMx = flipped ? 2 * boardMidX - cam.cx : cam.cx;
      const camMy = mirroredVertically ? 2 * boardMidY - cam.cy : cam.cy;
      const mx = camMx + (sx - w / 2) / cam.zoom;
      const my = camMy - (sy - h / 2) / cam.zoom;
      return {
        x: flipped ? 2 * boardMidX - mx : mx,
        y: mirroredVertically ? 2 * boardMidY - my : my,
      };
    },
    [boardMidX, boardMidY, flipped, mirroredVertically],
  );

  const myceliumSegments = useMemo(() => {
    if (!layers.myceliumNetWeb || !selectedNetName) return [];
    const net = board.nets.get(selectedNetName);
    if (!net || net.isNoConnect) return [];
    return computeMyceliumSegments(net.pins);
  }, [board, layers.myceliumNetWeb, selectedNetName]);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startCam: CameraState;
  } | null>(null);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startCam: { ...cameraRef.current },
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (dragRef.current?.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 3) {
        dragRef.current.moved = true;
      }
      if (dragRef.current.moved) {
        const z = dragRef.current.startCam.zoom;
        const dWorldX = (flipped ? 1 : -1) * (dx / z);
        const dWorldY = (mirroredVertically ? -1 : 1) * (dy / z);
        const next: CameraState = {
          cx: dragRef.current.startCam.cx + dWorldX,
          cy: dragRef.current.startCam.cy + dWorldY,
          zoom: z,
        };
        setCamera(next);
        onCameraChange?.(next);
        return;
      }
    }

    const world = screenToWorld(sx, sy, cameraRef.current, size.width, size.height);
    const defaultTol = board.units === 'mils' ? 12 : board.units === 'inch' ? 0.012 : 0.35;
    const hitTol = Math.max(7 / cameraRef.current.zoom, defaultTol);
    const pin = layers.pins ? findPinAt(board, world.x, world.y, sideFilter, hitTol) : null;
    const part = pin
      ? board.parts.find((p) => p.name === pin.partName) ?? null
      : findPartAt(board, world.x, world.y, sideFilter);

    setHoveredInfo({ wx: world.x, wy: world.y, pin, part });
    onCrosshairMove?.({ x: world.x, y: world.y });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.moved || e.button !== 0) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld(sx, sy, cameraRef.current, size.width, size.height);
    const defaultTol = board.units === 'mils' ? 12 : board.units === 'inch' ? 0.012 : 0.35;
    const hitTol = Math.max(8 / cameraRef.current.zoom, defaultTol);

    const pin = layers.pins ? findPinAt(board, world.x, world.y, sideFilter, hitTol) : null;
    if (pin) {
      onSelectPin(pin);
      return;
    }

    const part = findPartAt(board, world.x, world.y, sideFilter);
    if (part) {
      onSelectPart(part);
      return;
    }

    onClearSelection?.();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const cam = cameraRef.current;
    const worldBefore = screenToWorld(sx, sy, cam, size.width, size.height);
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const minZoom = fitCamera(size.width, size.height).zoom * 0.25;
    const maxZoom = minZoom * 200;
    const nextZoom = Math.min(Math.max(cam.zoom * factor, minZoom), maxZoom);

    const camMx =
      (flipped ? 2 * boardMidX - worldBefore.x : worldBefore.x) - (sx - size.width / 2) / nextZoom;
    const camMy =
      (mirroredVertically ? 2 * boardMidY - worldBefore.y : worldBefore.y) +
      (sy - size.height / 2) / nextZoom;

    const nextCam: CameraState = {
      cx: flipped ? 2 * boardMidX - camMx : camMx,
      cy: mirroredVertically ? 2 * boardMidY - camMy : camMy,
      zoom: nextZoom,
    };
    setCamera(nextCam);
    onCameraChange?.(nextCam);
  };

  // Main high-DPI render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isFlex = theme === 'flexbv';

    ctx.save();
    ctx.scale(dpr, dpr);

    // Outer workspace background (FlexBV classic neutral slate vs Midnight dark)
    ctx.fillStyle = isFlex ? '#cfd4dc' : '#0b0e14';
    ctx.fillRect(0, 0, size.width, size.height);

    // Subtle workspace grid (only visible in Midnight or at very low contrast in FlexBV)
    if (!isFlex) {
      const gridSpacingWorld =
        board.units === 'mils'
          ? camera.zoom > 0.3
            ? 100
            : 500
          : camera.zoom > 15
          ? 1
          : camera.zoom > 3
          ? 5
          : 20;
      const stepPx = gridSpacingWorld * camera.zoom;
      if (stepPx >= 18) {
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
        ctx.lineWidth = 1;
        const topLeft = screenToWorld(0, 0, camera, size.width, size.height);
        const botRight = screenToWorld(size.width, size.height, camera, size.width, size.height);
        const minGX =
          Math.floor(Math.min(topLeft.x, botRight.x) / gridSpacingWorld) * gridSpacingWorld;
        const maxGX =
          Math.ceil(Math.max(topLeft.x, botRight.x) / gridSpacingWorld) * gridSpacingWorld;
        const minGY =
          Math.floor(Math.min(topLeft.y, botRight.y) / gridSpacingWorld) * gridSpacingWorld;
        const maxGY =
          Math.ceil(Math.max(topLeft.y, botRight.y) / gridSpacingWorld) * gridSpacingWorld;

        ctx.beginPath();
        for (let gx = minGX; gx <= maxGX; gx += gridSpacingWorld) {
          const p = worldToScreen(gx, boardMidY, camera, size.width, size.height);
          ctx.moveTo(p.x, 0);
          ctx.lineTo(p.x, size.height);
        }
        for (let gy = minGY; gy <= maxGY; gy += gridSpacingWorld) {
          const p = worldToScreen(boardMidX, gy, camera, size.width, size.height);
          ctx.moveTo(0, p.y);
          ctx.lineTo(size.width, p.y);
        }
        ctx.stroke();
      }
    }

    // PCB Substrate & Gold/Copper Edge Outline
    if (layers.outline && board.outline.length >= 2) {
      ctx.save();
      ctx.beginPath();
      board.outline.forEach((pt, idx) => {
        const sp = worldToScreen(pt.x, pt.y, camera, size.width, size.height);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();

      if (isFlex) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
      }

      ctx.fillStyle = isFlex ? '#141614' : '#0f151b';
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = isFlex ? '#d4a017' : '#eab308';
      ctx.lineWidth = 2.25;
      ctx.stroke();
      ctx.restore();
    }

    // Copper traces
    if (layers.copperTraces && board.traces.length > 0) {
      for (const tr of board.traces) {
        const p1 = worldToScreen(tr.x1, tr.y1, camera, size.width, size.height);
        const p2 = worldToScreen(tr.x2, tr.y2, camera, size.width, size.height);
        const isSel = selectedNetName && tr.net === selectedNetName;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = isSel ? '#22d3ee' : hashNetColor(tr.net);
        ctx.lineWidth = isSel ? Math.max(2.2, camera.zoom * 0.22) : Math.max(1.1, camera.zoom * 0.14);
        ctx.stroke();
      }
    }

    // Components (sorted largest -> smallest, skipping scattered mechanical/pseudo-parts unless selected)
    for (const part of sortedParts) {
      const isSelected = part.name === selectedPartName;
      if (part.isScattered && !isSelected) continue;
      if (sideFilter !== 'ALL' && part.side !== 'BOTH' && part.side !== sideFilter) continue;
      if (part.side === 'TOP' && !layers.topParts) continue;
      if (part.side === 'BOTTOM' && !layers.bottomParts) continue;

      const p1 = worldToScreen(part.minX, part.minY, camera, size.width, size.height);
      const p2 = worldToScreen(part.maxX, part.maxY, camera, size.width, size.height);
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);

      if (rw < 1.5 || rh < 1.5) continue;
      if (rx + rw < 0 || ry + rh < 0 || rx > size.width || ry > size.height) continue;

      const isHovered = hoveredInfo?.part?.name === part.name;
      const { fill, stroke } = getPartPalette(part, isSelected, isHovered);

      ctx.fillStyle = fill;
      ctx.fillRect(rx, ry, rw, rh);

      ctx.strokeStyle = stroke;
      ctx.lineWidth = isSelected ? 2 : isHovered ? 1.5 : 1;
      ctx.strokeRect(rx, ry, rw, rh);

      // Pin-1 corner dot for ICs/connectors when visible
      if (isPriorityRefDes(part.name) && rw >= 16 && rh >= 16) {
        ctx.beginPath();
        ctx.arc(rx + 4.5, ry + 4.5, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = '#d97706';
        ctx.fill();
      }

      // LOD Silkscreen RefDes Labels (Amber/Orange like FlexBV)
      if (layers.partLabels) {
        const major = isPriorityRefDes(part.name);
        const minW = major ? 22 : 34;
        const minH = major ? 11 : 15;
        if (rw >= minW && rh >= minH) {
          const fontSize = Math.min(Math.max(Math.floor(Math.min(rw * 0.28, rh * 0.42)), 9), 15);
          ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillStyle = isSelected ? '#fef08a' : '#f59e0b';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(part.name, rx + rw / 2, ry + rh / 2, rw - 6);
        }
      }
    }

    // Mycelium net web (MST)
    if (myceliumSegments.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const seg of myceliumSegments) {
        const a = worldToScreen(seg.from.x, seg.from.y, camera, size.width, size.height);
        const b = worldToScreen(seg.to.x, seg.to.y, camera, size.width, size.height);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Pins / Pads
    if (layers.pins) {
      for (const pin of board.pins) {
        if (sideFilter !== 'ALL' && pin.side !== 'BOTH' && pin.side !== sideFilter) continue;
        const sp = worldToScreen(pin.x, pin.y, camera, size.width, size.height);
        if (sp.x < -20 || sp.y < -20 || sp.x > size.width + 20 || sp.y > size.height + 20) {
          continue;
        }

        const netObj = board.nets.get(pin.net);
        const isPinSelected = pin.id === selectedPinId;
        const isSameNet = Boolean(
          selectedNetName && pin.net === selectedNetName && !netObj?.isNoConnect,
        );
        const isHovered = hoveredInfo?.pin?.id === pin.id;

        const measKey = `${pin.partName}.${pin.pinNumber}`;
        const meas = diagnostics.measurements[measKey];

        // FlexBV-style clean pad palette
        let fill = '#b8c0cc'; // crisp silver signal pad
        if (netObj?.isGround) fill = '#525b68'; // muted ground pad
        else if (netObj?.isNoConnect) fill = '#333a45'; // dim NC pad
        else if (netObj?.isPowerRail) fill = '#d97706'; // subtle amber power rail

        if (meas && meas.status !== 'unknown' && STATUS_COLORS[meas.status]) {
          fill = STATUS_COLORS[meas.status];
        }
        if (isSameNet) fill = '#22c55e'; // vibrant FlexBV green on active net
        if (isPinSelected) fill = '#facc15';

        const rWorld = pin.radius ?? (board.units === 'mils' ? 8 : 0.22);
        const rPx = Math.min(Math.max(rWorld * camera.zoom, 1.6), 16);

        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();

        // Through-hole drill center dot for larger / BOTH-side pins
        if (pin.side === 'BOTH' && rPx >= 4.2 && !isPinSelected) {
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rPx * 0.36, 0, Math.PI * 2);
          ctx.fillStyle = '#0f1110';
          ctx.fill();
        }

        if (isPinSelected || isSameNet || isHovered) {
          ctx.strokeStyle = isPinSelected ? '#ffffff' : isSameNet ? '#bbf7d0' : '#f8fafc';
          ctx.lineWidth = isPinSelected ? 2 : 1.25;
          ctx.stroke();
        }

        // Pin number inside pad when zoomed in enough
        if (layers.pinNumbers && rPx >= 7) {
          ctx.font = `700 ${Math.min(Math.floor(rPx * 0.85), 10)}px ui-monospace, monospace`;
          ctx.fillStyle = '#090d16';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pin.pinNumber, sp.x, sp.y);
        }

        // Diode overlay badge
        if (layers.diodeOverlays && meas?.diodeMode && rPx >= 4.5) {
          ctx.font = '700 9px ui-monospace, monospace';
          const text = meas.diodeMode;
          const tw = ctx.measureText(text).width + 6;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.fillRect(sp.x - tw / 2, sp.y - rPx - 14, tw, 12);
          ctx.strokeStyle = STATUS_COLORS[meas.status] ?? '#22d3ee';
          ctx.lineWidth = 1;
          ctx.strokeRect(sp.x - tw / 2, sp.y - rPx - 14, tw, 12);
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, sp.x, sp.y - rPx - 8);
        }
      }
    }

    // Zoom Ring
    if (layers.zoomRing) {
      let targetPt: Point2D | null = null;
      if (selectedPinId) {
        const p = board.pins.find((x) => x.id === selectedPinId);
        if (p) targetPt = { x: p.x, y: p.y };
      } else if (selectedPartName) {
        const part = board.parts.find((x) => x.name === selectedPartName);
        if (part) targetPt = { x: part.x, y: part.y };
      }
      if (targetPt) {
        const sp = worldToScreen(targetPt.x, targetPt.y, camera, size.width, size.height);
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 17, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Ghostmark crosshair
    const crossPt =
      sharedCrosshair ?? (hoveredInfo ? { x: hoveredInfo.wx, y: hoveredInfo.wy } : null);
    if (layers.crosshair && crossPt) {
      const sp = worldToScreen(crossPt.x, crossPt.y, camera, size.width, size.height);
      ctx.save();
      ctx.strokeStyle = isFlex ? 'rgba(15, 23, 42, 0.28)' : 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sp.x, 0);
      ctx.lineTo(sp.x, size.height);
      ctx.moveTo(0, sp.y);
      ctx.lineTo(size.width, sp.y);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [
    board,
    boardMidX,
    boardMidY,
    camera,
    diagnostics,
    hoveredInfo,
    layers,
    mirroredVertically,
    myceliumSegments,
    screenToWorld,
    selectedNetName,
    selectedPartName,
    selectedPinId,
    sharedCrosshair,
    sideFilter,
    size,
    sortedParts,
    theme,
    worldToScreen,
  ]);

  // Render Bird's-Eye Minimap (just like FlexBV6 top-right overview window)
  useEffect(() => {
    if (!showMinimap || !minimapRef.current) return;
    const mc = minimapRef.current;
    const mw = 136;
    const mh = 92;
    const dpr = window.devicePixelRatio || 1;
    mc.width = mw * dpr;
    mc.height = mh * dpr;
    const ctx = mc.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = theme === 'flexbv' ? 'rgba(255, 255, 255, 0.92)' : 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(0, 0, mw, mh);

    const bw = Math.max(board.bounds.width, 1);
    const bh = Math.max(board.bounds.height, 1);
    const mZoom = Math.min((mw - 14) / bw, (mh - 14) / bh);
    const mCam: CameraState = { cx: boardMidX, cy: boardMidY, zoom: mZoom };

    // Outline
    if (board.outline.length >= 2) {
      ctx.beginPath();
      board.outline.forEach((pt, idx) => {
        const sp = worldToScreen(pt.x, pt.y, mCam, mw, mh);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fillStyle = theme === 'flexbv' ? '#1e2022' : '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#d4a017';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Current viewport box
    const tl = screenToWorld(0, 0, camera, size.width, size.height);
    const br = screenToWorld(size.width, size.height, camera, size.width, size.height);
    const p1 = worldToScreen(tl.x, tl.y, mCam, mw, mh);
    const p2 = worldToScreen(br.x, br.y, mCam, mw, mh);
    const vx = Math.min(p1.x, p2.x);
    const vy = Math.min(p1.y, p2.y);
    const vw = Math.abs(p2.x - p1.x);
    const vh = Math.abs(p2.y - p1.y);

    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.4;
    ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeRect(vx, vy, vw, vh);

    ctx.restore();
  }, [
    board,
    boardMidX,
    boardMidY,
    camera,
    screenToWorld,
    showMinimap,
    size,
    theme,
    worldToScreen,
  ]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const mw = 136;
    const mh = 92;
    const bw = Math.max(board.bounds.width, 1);
    const bh = Math.max(board.bounds.height, 1);
    const mZoom = Math.min((mw - 14) / bw, (mh - 14) / bh);
    const mCam: CameraState = { cx: boardMidX, cy: boardMidY, zoom: mZoom };
    const targetWorld = screenToWorld(mx, my, mCam, mw, mh);
    const next = { ...cameraRef.current, cx: targetWorld.x, cy: targetWorld.y };
    setCamera(next);
    onCameraChange?.(next);
  };

  const isFlex = theme === 'flexbv';

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none"
      onMouseLeave={() => {
        setHoveredInfo(null);
        onCrosshairMove?.(null);
      }}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-crosshair"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      />

      {label && (
        <div
          className={`pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold tracking-wider flex items-center gap-1.5 border ${
            isFlex
              ? 'bg-slate-900/90 border-slate-700 text-amber-300'
              : 'bg-slate-900/90 border-slate-700 text-cyan-300'
          }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          {label}
        </div>
      )}

      {/* Bird's-Eye Minimap (FlexBV6 style) */}
      {showMinimap && (
        <div className="absolute top-2 right-2 rounded border border-slate-500/60 shadow-lg overflow-hidden">
          <canvas
            ref={minimapRef}
            onClick={handleMinimapClick}
            title="Click to jump viewport"
            className="w-[136px] h-[92px] block cursor-pointer"
          />
        </div>
      )}

      {/* Compact Status HUD */}
      <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[11px] font-mono">
        <div className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-slate-200 shadow-sm">
          {hoveredInfo?.pin ? (
            <span>
              <span className="text-amber-300 font-bold">{hoveredInfo.pin.partName}</span>
              <span className="text-slate-500">.</span>
              <span className="text-white">{hoveredInfo.pin.pinNumber}</span>
              <span className="mx-1.5 text-slate-600">|</span>
              <span className="text-emerald-300">{hoveredInfo.pin.net}</span>
            </span>
          ) : hoveredInfo?.part ? (
            <span>
              <span className="text-amber-300 font-bold">{hoveredInfo.part.name}</span>
              {hoveredInfo.part.value && (
                <span className="ml-1.5 text-slate-400">({hoveredInfo.part.value})</span>
              )}
              <span className="ml-1.5 text-slate-500">[{hoveredInfo.part.side}]</span>
            </span>
          ) : (
            <span className="text-slate-400">
              {board.name} · {board.format} · {board.parts.length} parts · {board.pins.length} pins
            </span>
          )}
        </div>

        <div className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-slate-300 shadow-sm">
          {hoveredInfo
            ? `X:${hoveredInfo.wx.toFixed(1)} Y:${hoveredInfo.wy.toFixed(1)} ${board.units}`
            : `Zoom:${camera.zoom.toFixed(2)}x`}
        </div>
      </div>
    </div>
  );
};
