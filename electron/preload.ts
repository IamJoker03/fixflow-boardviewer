import { contextBridge, ipcRenderer } from 'electron';

export interface OpenedFileResult {
  name: string;
  path: string;
  data: number[];
}

export interface LibraryScanEntry {
  name: string;
  path: string;
  ext: string;
  size: number;
  modifiedAt: number;
}

export interface FixFlowElectronAPI {
  isElectron: true;
  openBoardFile: () => Promise<OpenedFileResult | null>;
  openPdfFile: () => Promise<OpenedFileResult | null>;
  saveProjectBundle: (suggestedName: string, content: string) => Promise<string | null>;
  readFile: (filePath: string) => Promise<OpenedFileResult>;
  selectAndScanLibrary: () => Promise<{ rootDir: string; files: LibraryScanEntry[] } | null>;
  rescanLibrary: (rootDir: string) => Promise<{ rootDir: string; files: LibraryScanEntry[] }>;
  readStoreJson: <T = unknown>(key: string) => Promise<T | null>;
  writeStoreJson: (key: string, value: unknown) => Promise<boolean>;
  setAirGapped: (enabled: boolean) => Promise<boolean>;
  getAppInfo: () => Promise<{
    platform: string;
    arch: string;
    userDataDir: string;
    airGappedMode: boolean;
    version: string;
  }>;
}

const api: FixFlowElectronAPI = {
  isElectron: true,
  openBoardFile: () => ipcRenderer.invoke('dialog:openBoardFile'),
  openPdfFile: () => ipcRenderer.invoke('dialog:openPdfFile'),
  saveProjectBundle: (suggestedName, content) =>
    ipcRenderer.invoke('dialog:saveProjectBundle', suggestedName, content),
  readFile: (filePath) => ipcRenderer.invoke('fs:readFile', filePath),
  selectAndScanLibrary: () => ipcRenderer.invoke('library:selectAndScan'),
  rescanLibrary: (rootDir) => ipcRenderer.invoke('library:rescan', rootDir),
  readStoreJson: (key) => ipcRenderer.invoke('store:readJson', key),
  writeStoreJson: (key, value) => ipcRenderer.invoke('store:writeJson', key, value),
  setAirGapped: (enabled) => ipcRenderer.invoke('security:setAirGapped', enabled),
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
};

contextBridge.exposeInMainWorld('fixflowAPI', api);
