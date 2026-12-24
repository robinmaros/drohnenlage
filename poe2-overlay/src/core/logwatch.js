'use strict';
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { byStringId, nodes } = require('./planner');

const LEVEL = /:\s(\S+)\s\(([^)]+)\)\s(?:is now level|ist (?:jetzt|nun) (?:Stufe|Level))\s(\d+)/i;
const ALLOC = /Successfully (un|de)?allocated passive skill id:\s*([^,\s]+)/i;

const CANDIDATES = () => {
  const out = [];
  for (const d of ['C', 'D', 'E', 'F', 'G']) {
    for (const p of ['Program Files (x86)\\Grinding Gear Games\\Path of Exile 2', 'Program Files\\Grinding Gear Games\\Path of Exile 2', 'Grinding Gear Games\\Path of Exile 2',
      'Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile 2', 'SteamLibrary\\steamapps\\common\\Path of Exile 2', 'Steam\\steamapps\\common\\Path of Exile 2',
      'Games\\Path of Exile 2', 'Program Files\\Epic Games\\PathOfExile2']) out.push(`${d}:\\${p}\\logs\\Client.txt`);
  }
  return out;
};
const findLog = () => CANDIDATES().find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;

function parseLine(line) {
  let m = line.match(ALLOC);
  if (m) { const id = byStringId.get(m[2]); return id ? { type: m[1] ? 'unalloc' : 'alloc', id, node: nodes[id].n } : null; }
  m = line.match(LEVEL);
  if (m) return { type: 'level', char: m[1], cls: m[2], level: +m[3] };
  return null;
}

/** Liest nur neu angehängte Zeilen der Logdatei. */
class LogWatcher extends EventEmitter {
  start(file) {
    this.stop();
    this.file = file; this.rest = Buffer.alloc(0);
    try { this.pos = fs.statSync(file).size; } catch { return false; }
    this.timer = setInterval(() => this.poll(), 1000);
    return true;
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  poll() {
    let fd;
    try {
      const size = fs.statSync(this.file).size;
      if (size < this.pos) { this.pos = 0; this.rest = Buffer.alloc(0); }
      if (size === this.pos) return;
      const len = Math.min(size - this.pos, 4 << 20), buf = Buffer.alloc(len);
      fd = fs.openSync(this.file, 'r');
      const n = fs.readSync(fd, buf, 0, len, this.pos);
      this.pos += n;
      // Nur bis zum letzten Zeilenende auswerten; Bytes statt Text puffern, damit Umlaute heil bleiben
      const all = this.rest.length ? Buffer.concat([this.rest, buf.subarray(0, n)]) : buf.subarray(0, n);
      const cut = all.lastIndexOf(10) + 1;
      this.rest = Buffer.from(all.subarray(cut));
      for (const l of all.subarray(0, cut).toString('utf8').split('\n')) { const e = parseLine(l); if (e) this.emit('event', e); }
    } catch { /* Datei kurz gesperrt: nächster Versuch in einer Sekunde */ } finally { if (fd != null) fs.closeSync(fd); }
  }
}

/** Baut den Baum des zuletzt gespielten Charakters aus dem Log nach (alles seit dessen Stufe 2). */
function reconstruct(file, tailBytes = 64 << 20) {
  const size = fs.statSync(file).size, start = Math.max(0, size - tailBytes);
  const buf = Buffer.alloc(size - start), fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
  const ev = buf.toString('utf8').split('\n').map(parseLine).filter(Boolean);
  // Gruppenmitglieder steigen auch auf: der eigene Charakter ist der mit den meisten Aufstiegen in letzter Zeit
  const recent = ev.filter((e) => e.type === 'level').slice(-30), cnt = {};
  for (const e of recent) cnt[e.char] = (cnt[e.char] || 0) + 1;
  const char = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  let from = 0, level = 0;
  ev.forEach((e, i) => { if (e.type === 'level' && e.char === char) { level = e.level; if (e.level === 2) from = i; } });
  const set = new Set();
  for (const e of ev.slice(from)) { if (e.type === 'alloc') set.add(e.id); if (e.type === 'unalloc') set.delete(e.id); }
  return { char, level, allocated: [...set] };
}

module.exports = { LogWatcher, findLog, parseLine, reconstruct };
