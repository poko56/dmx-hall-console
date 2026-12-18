import type { Command } from './engine';
import type { BoardId, LiveFrame, OutputStatus, PortInfo, Show } from './types';

/** ฟังก์ชันที่หน้าจอเรียกได้ (ผ่าน preload) */
export interface Api {
  init(): Promise<{ show: Show; status: OutputStatus; version: string; platform: string; note: string }>;
  send(c: Command): void;
  listPorts(): Promise<PortInfo[]>;
  connect(path: string, board: BoardId): Promise<void>;
  disconnect(): Promise<void>;
  openShow(): Promise<string>;
  saveShowAs(): Promise<string>;
  newShow(): Promise<string>;
  onFrame(cb: (f: LiveFrame) => void): void;
  onShow(cb: (s: Show) => void): void;
  onStatus(cb: (s: OutputStatus) => void): void;
  onMenu(cb: (action: string) => void): void;
}

declare global { interface Window { api: Api } }
