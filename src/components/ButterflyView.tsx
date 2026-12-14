import React, { useState } from 'react';
import { Link2, Link2Off } from 'lucide-react';
import {
  BoardDiagnosticsRecord,
  BoardTheme,
  LayerVisibility,
  PCBBoard,
  PCBPart,
  PCBPin,
  Point2D,
} from '../types/board';
import { BoardCanvas, CameraState } from './BoardCanvas';

interface ButterflyViewProps {
  board: PCBBoard;
  theme: BoardTheme;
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
  onSelectPin: (pin: PCBPin) => void;
  onSelectPart: (part: PCBPart) => void;
  onClearSelection?: () => void;
}

export const ButterflyView: React.FC<ButterflyViewProps> = ({
  board,
  theme,
  layers,
  selectedPartName,
  selectedPinId,
  selectedNetName,
  diagnostics,
  focusRequest,
  onSelectPin,
  onSelectPart,
  onClearSelection,
}) => {
  const [syncCameras, setSyncCameras] = useState(true);
  const [sharedCam, setSharedCam] = useState<CameraState | null>(null);
  const [sharedCrosshair, setSharedCrosshair] = useState<Point2D | null>(null);

  return (
    <div className="relative w-full h-full flex flex-col bg-slate-950">
      <div className="h-7 px-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-2 text-slate-300">
          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold border border-amber-500/30">
            BUTTERFLY
          </span>
          <span className="text-slate-400">Top & Mirrored Bottom</span>
        </div>
        <button
          type="button"
          onClick={() => setSyncCameras((s) => !s)}
          className={`px-2 py-0.5 rounded text-[11px] flex items-center gap-1 border transition ${
            syncCameras
              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
              : 'bg-slate-800 text-slate-400 border-slate-700'
          }`}
        >
          {syncCameras ? <Link2 className="w-3 h-3" /> : <Link2Off className="w-3 h-3" />}
          {syncCameras ? 'Linked' : 'Independent'}
        </button>
      </div>

      <div className="flex-1 grid grid-cols-2 divide-x divide-slate-700 min-h-0">
        <div className="relative min-h-0">
          <BoardCanvas
            board={board}
            theme={theme}
            sideFilter="TOP"
            flipped={false}
            layers={layers}
            selectedPartName={selectedPartName}
            selectedPinId={selectedPinId}
            selectedNetName={selectedNetName}
            diagnostics={diagnostics}
            focusRequest={focusRequest}
            externalCamera={syncCameras ? sharedCam : null}
            onCameraChange={(cam) => syncCameras && setSharedCam(cam)}
            sharedCrosshair={sharedCrosshair}
            onCrosshairMove={setSharedCrosshair}
            onSelectPin={onSelectPin}
            onSelectPart={onSelectPart}
            onClearSelection={onClearSelection}
            label="TOP"
            showMinimap={false}
          />
        </div>
        <div className="relative min-h-0">
          <BoardCanvas
            board={board}
            theme={theme}
            sideFilter="BOTTOM"
            flipped={true}
            layers={layers}
            selectedPartName={selectedPartName}
            selectedPinId={selectedPinId}
            selectedNetName={selectedNetName}
            diagnostics={diagnostics}
            focusRequest={focusRequest}
            externalCamera={syncCameras ? sharedCam : null}
            onCameraChange={(cam) => syncCameras && setSharedCam(cam)}
            sharedCrosshair={sharedCrosshair}
            onCrosshairMove={setSharedCrosshair}
            onSelectPin={onSelectPin}
            onSelectPart={onSelectPart}
            onClearSelection={onClearSelection}
            label="BOTTOM (MIRRORED)"
            showMinimap={true}
          />
        </div>
      </div>
    </div>
  );
};
