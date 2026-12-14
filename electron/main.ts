import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const BOARDVIEW_EXTENSIONS = [
  'brd',
  'brd2',
  'bdv',
  'bv',
  'bvr',
  'fz',
  'cad',
  'gcd',
  'asc',
  'fat',
  'tgz',
  'gz',
  'zip',
  'odb',
  'ffbv',
];

let mainWindow: BrowserWindow | null = null;
let airGappedMode = true;

function getStoreDir(): string {
  return path.join(app.getPath('userData'), 'fixflow-data');
}

async function ensureStoreDir(): Promise<string> {
  const dir = getStoreDir();
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#090d16',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    title: 'FixFlow BoardViewer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL || !app.isPackaged) {
    const devUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5173';
    mainWindow.loadURL(devUrl).catch(() => {
      if (mainWindow) {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
      }
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function configureNetworkPolicy(): void {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (!airGappedMode) {
      callback({ cancel: false });
      return;
    }
    const url = details.url;
    const isLocal =
      url.startsWith('file://') ||
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('http://localhost:') ||
      url.startsWith('http://127.0.0.1:') ||
      url.startsWith('ws://localhost:') ||
      url.startsWith('ws://127.0.0.1:') ||
      url.startsWith('devtools://');
    callback({ cancel: !isLocal });
  });
}

async function scanDirectoryForBoards(
  rootDir: string,
  maxDepth = 5,
): Promise<Array<{ name: string; path: string; ext: string; size: number; modifiedAt: number }>> {
  const results: Array<{ name: string; path: string; ext: string; size: number; modifiedAt: number }> = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        const ext = lower.endsWith('.tar.gz')
          ? 'tar.gz'
          : path.extname(lower).replace(/^\./, '');
        if (BOARDVIEW_EXTENSIONS.includes(ext) || ext === 'pdf' || lower.endsWith('.tar.gz')) {
          try {
            const stat = await fs.stat(fullPath);
            results.push({
              name: entry.name,
              path: fullPath,
              ext: lower.endsWith('.tar.gz') ? 'tar.gz' : ext,
              size: stat.size,
              modifiedAt: stat.mtimeMs,
            });
          } catch {
            // Skip unreadable entry
          }
        }
      }
    }
  }

  await walk(rootDir, 0);
  return results;
}

app.whenReady().then(() => {
  configureNetworkPolicy();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('dialog:openBoardFile', async () => {
  const res = await dialog.showOpenDialog({
    title: 'Open Boardview or Bundle File',
    properties: ['openFile'],
    filters: [
      {
        name: 'All Supported Boardviews',
        extensions: BOARDVIEW_EXTENSIONS,
      },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  const bytes = await fs.readFile(filePath);
  return {
    name: path.basename(filePath),
    path: filePath,
    data: Array.from(bytes),
  };
});

ipcMain.handle('dialog:openPdfFile', async () => {
  const res = await dialog.showOpenDialog({
    title: 'Open Schematic PDF',
    properties: ['openFile'],
    filters: [{ name: 'PDF Schematics', extensions: ['pdf'] }],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const filePath = res.filePaths[0];
  const bytes = await fs.readFile(filePath);
  return {
    name: path.basename(filePath),
    path: filePath,
    data: Array.from(bytes),
  };
});

ipcMain.handle('dialog:saveProjectBundle', async (_evt, suggestedName: string, content: string) => {
  const res = await dialog.showSaveDialog({
    title: 'Export FixFlow Project Bundle (.ffbv)',
    defaultPath: suggestedName,
    filters: [{ name: 'FixFlow Bundle', extensions: ['ffbv', 'json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  await fs.writeFile(res.filePath, content, 'utf-8');
  return res.filePath;
});

ipcMain.handle('fs:readFile', async (_evt, filePath: string) => {
  const bytes = await fs.readFile(filePath);
  return {
    name: path.basename(filePath),
    path: filePath,
    data: Array.from(bytes),
  };
});

ipcMain.handle('library:selectAndScan', async () => {
  const res = await dialog.showOpenDialog({
    title: 'Select Boardview / Schematic Library Folder',
    properties: ['openDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const rootDir = res.filePaths[0];
  const files = await scanDirectoryForBoards(rootDir);
  return { rootDir, files };
});

ipcMain.handle('library:rescan', async (_evt, rootDir: string) => {
  const files = await scanDirectoryForBoards(rootDir);
  return { rootDir, files };
});

ipcMain.handle('store:readJson', async (_evt, key: string) => {
  const dir = await ensureStoreDir();
  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = path.join(dir, `${safeKey}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

ipcMain.handle('store:writeJson', async (_evt, key: string, value: unknown) => {
  const dir = await ensureStoreDir();
  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = path.join(dir, `${safeKey}.json`);
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), 'utf-8');
  return true;
});

ipcMain.handle('security:setAirGapped', async (_evt, enabled: boolean) => {
  airGappedMode = Boolean(enabled);
  return airGappedMode;
});

ipcMain.handle('app:getInfo', async () => {
  return {
    platform: process.platform,
    arch: process.arch,
    userDataDir: getStoreDir(),
    airGappedMode,
    version: app.getVersion(),
  };
});
