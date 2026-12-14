/// <reference types="vite/client" />
import type { FixFlowElectronAPI } from '../electron/preload';

declare global {
  interface Window {
    fixflowAPI?: FixFlowElectronAPI;
  }
}
