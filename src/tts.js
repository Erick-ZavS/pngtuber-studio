import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

// Texto a voz con las voces instaladas en Windows (System.Speech, sin internet ni claves).
// En otros sistemas devuelve null y el overlay usa la voz del navegador.
const IS_WIN = process.platform === 'win32';

function powershell(script, env, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      env: { ...process.env, ...env }, windowsHide: true
    });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    const t = setTimeout(() => { p.kill(); reject(new Error('La voz tardó demasiado.')); }, timeout);
    p.on('error', e => { clearTimeout(t); reject(e); });
    p.on('close', code => { clearTimeout(t); code === 0 ? resolve(out) : reject(new Error(err.trim() || `PowerShell terminó con ${code}`)); });
  });
}

// El texto y la voz van en variables de entorno: nunca se mezclan con el código del script.
const SPEAK = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($env:ONDA_VOICE) { try { $s.SelectVoice($env:ONDA_VOICE) } catch {} }
$s.Rate = [int]$env:ONDA_RATE
$s.SetOutputToWaveFile($env:ONDA_OUT)
$s.Speak($env:ONDA_TEXT)
$s.Dispose()`;

const VOICES = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name + '|' + $_.VoiceInfo.Gender }`;

export class Tts {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.pending = new Map(); // hash -> Promise<file>
    this.voicesCache = null;
  }

  get available() { return IS_WIN; }

  async voices() {
    if (!IS_WIN) return [];
    this.voicesCache ??= powershell(VOICES).then(out => out.split(/\r?\n/).filter(Boolean).map(l => {
      const [name, lang, gender] = l.split('|');
      return { name, lang, gender };
    })).catch(() => []);
    return this.voicesCache;
  }

  // Genera (o reutiliza) un WAV y devuelve su nombre de archivo, o null si no hay voces del sistema.
  async speak(text, { voice = '', rate = 0 } = {}) {
    if (!IS_WIN) return null;
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!text) return null;
    const hash = crypto.createHash('sha1').update(`${voice}|${rate}|${text}`).digest('hex').slice(0, 20);
    const file = `${hash}.wav`;
    const full = path.join(this.dir, file);
    if (fs.existsSync(full)) return file;
    if (!this.pending.has(hash)) {
      const job = powershell(SPEAK, { ONDA_TEXT: text, ONDA_VOICE: voice, ONDA_RATE: String(Math.round(rate)), ONDA_OUT: full })
        .then(() => { this.cleanup(); return file; })
        .finally(() => this.pending.delete(hash));
      this.pending.set(hash, job);
    }
    return this.pending.get(hash);
  }

  // Conserva solo los 60 audios más recientes.
  cleanup() {
    try {
      const files = fs.readdirSync(this.dir).filter(f => f.endsWith('.wav'))
        .map(f => ({ f, t: fs.statSync(path.join(this.dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
      for (const { f } of files.slice(60)) fs.rmSync(path.join(this.dir, f), { force: true });
    } catch { /* sin importancia */ }
  }
}

// Texto que se lee en voz alta para una alerta.
export function ttsText(template, alert, maxChars) {
  const msg = String(alert.message || '').replace(/\[emote:\d+:([^\]]+)\]/g, '$1').replace(/https?:\/\/\S+/g, 'enlace');
  if (!msg.trim()) return '';
  const amount = alert.amount ? String(alert.amount) : '';
  const text = String(template || '{message}').replace(/\{(\w+)\}/g, (_, k) => ({
    user: alert.user, message: msg, amount, reward: alert.reward, platform: alert.platform === 'kick' ? 'Kick' : 'Twitch',
    currency: alert.platform === 'kick' ? 'KICKs' : 'bits'
  })[k] ?? '');
  return text.slice(0, maxChars);
}
