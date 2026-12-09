import { EventEmitter } from 'node:events';
import { Client, GatewayIntentBits, ChannelType, Events } from 'discord.js';
import { joinVoiceChannel, VoiceConnectionStatus, entersState } from '@discordjs/voice';
import { VoiceLevels } from './voice-level.js';

// Bot de Discord que se une a un canal de voz (silenciado) y detecta quién habla y lo fuerte que habla.
// Eventos: 'status', 'members', 'speaking' (userId, bool), 'level' (userId, 0..1), 'mute' (userId, bool)
export class DiscordBridge extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.connection = null;
    this.members = new Map(); // userId -> { id, name, avatarUrl, muted }
    this.speaking = new Set();
    this.status = { state: 'disconnected', user: null, botId: null, guildId: '', channelId: '', channelName: '', error: '' };
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.emit('status', { ...this.status });
  }

  async login(token) {
    if (!token) throw new Error('Falta el token del bot.');
    await this.logout();
    this.setStatus({ state: 'connecting', error: '' });
    const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
    this.client = client;

    client.on(Events.VoiceStateUpdate, (oldS, newS) => {
      const ch = this.status.channelId;
      if (!ch) return;
      if (newS.id === client.user.id) {
        // Si alguien mueve o desconecta al bot, seguimos el cambio.
        if (newS.channelId !== ch) this.handleBotMoved(newS);
        return;
      }
      if (oldS.channelId === ch || newS.channelId === ch) this.refreshMembers();
    });
    client.on(Events.Error, err => console.error('[discord]', err.message));

    try {
      await client.login(token);
      await new Promise((resolve, reject) => {
        if (client.isReady()) return resolve();
        client.once(Events.ClientReady, resolve);
        setTimeout(() => reject(new Error('Tiempo de espera agotado al conectar con Discord.')), 20000);
      });
    } catch (err) {
      this.client = null;
      client.destroy().catch(() => {});
      const msg = /TOKEN_INVALID|invalid token|401/i.test(err.message) ? 'Token inválido.' : err.message;
      this.setStatus({ state: 'error', error: msg });
      throw new Error(msg);
    }
    this.setStatus({ state: 'ready', user: client.user.tag, botId: client.user.id, error: '' });
  }

  async logout() {
    this.leave();
    if (this.client) {
      const c = this.client;
      this.client = null;
      await c.destroy().catch(() => {});
    }
    this.setStatus({ state: 'disconnected', user: null, botId: null, error: '' });
  }

  listChannels() {
    if (!this.client?.isReady()) return [];
    return this.client.guilds.cache.map(g => ({
      id: g.id,
      name: g.name,
      channels: g.channels.cache
        .filter(c => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice)
        .sort((a, b) => a.rawPosition - b.rawPosition)
        .map(c => ({ id: c.id, name: c.name }))
    }));
  }

  async join(guildId, channelId) {
    if (!this.client?.isReady()) throw new Error('El bot no está conectado.');
    const guild = this.client.guilds.cache.get(guildId);
    const channel = guild?.channels.cache.get(channelId);
    if (!channel) throw new Error('Canal de voz no encontrado.');
    this.leave();

    const connection = joinVoiceChannel({
      channelId, guildId,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: false, // necesita escuchar para saber quién habla
      selfMute: true
    });
    this.connection = connection;
    this.setStatus({ guildId, channelId, channelName: channel.name });

    connection.on('stateChange', (_o, n) => {
      if (n.status === VoiceConnectionStatus.Ready) this.setStatus({ state: 'in-voice', error: '' });
    });
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5000)
        ]);
      } catch {
        if (this.connection === connection) this.leave();
      }
    });
    connection.on('error', err => {
      console.error('[discord voice]', err.message);
      this.setStatus({ error: err.message });
    });

    this.levels?.destroy();
    this.levels = new VoiceLevels(connection.receiver, (id, lvl) => { if (this.speaking.has(id)) this.emit('level', id, lvl); });
    const speaking = connection.receiver.speaking;
    speaking.on('start', id => { this.speaking.add(id); this.emit('speaking', id, true); this.levels?.watch(id); });
    speaking.on('end', id => { this.speaking.delete(id); this.emit('speaking', id, false); });

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 20000);
    } catch {
      this.leave();
      const err = new Error('No se pudo entrar al canal de voz (¿el bot tiene permiso "Conectar"?).');
      this.setStatus({ state: 'ready', error: err.message });
      throw err;
    }
    await this.refreshMembers();
  }

  leave() {
    this.levels?.destroy();
    this.levels = null;
    if (this.connection) {
      const c = this.connection;
      this.connection = null;
      try { c.destroy(); } catch { /* ya destruida */ }
    }
    for (const id of this.speaking) this.emit('speaking', id, false);
    this.speaking.clear();
    this.members.clear();
    this.emit('members', []);
    if (this.status.state === 'in-voice') this.setStatus({ state: 'ready' });
    this.setStatus({ channelId: '', channelName: '' });
  }

  handleBotMoved(state) {
    if (!state.channelId) { this.leave(); return; }
    this.setStatus({ channelId: state.channelId, channelName: state.channel?.name || '' });
    this.refreshMembers();
  }

  async refreshMembers() {
    const { guildId, channelId } = this.status;
    const guild = this.client?.guilds.cache.get(guildId);
    if (!guild || !channelId) return;
    const states = guild.voiceStates.cache.filter(s => s.channelId === channelId && s.id !== this.client.user.id);
    const next = new Map();
    for (const s of states.values()) {
      let member = s.member;
      if (!member) member = await guild.members.fetch(s.id).catch(() => null);
      const user = member?.user;
      const muted = !!(s.selfMute || s.serverMute || s.selfDeaf || s.serverDeaf);
      const prev = this.members.get(s.id);
      next.set(s.id, {
        id: s.id,
        name: member?.displayName || user?.username || s.id,
        avatarUrl: member?.displayAvatarURL({ extension: 'png', size: 256 }) || user?.displayAvatarURL({ extension: 'png', size: 256 }) || '',
        muted
      });
      if (!prev || prev.muted !== muted) this.emit('mute', s.id, muted);
    }
    for (const id of this.members.keys()) {
      if (!next.has(id)) { this.speaking.delete(id); this.emit('speaking', id, false); }
    }
    this.members = next;
    this.levels?.keepOnly(new Set(next.keys()));
    this.emit('members', [...next.values()]);
  }

  inviteUrl() {
    const id = this.status.botId;
    // Permisos: Ver canales (1024) + Conectar (1048576)
    return id ? `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot&permissions=1049600` : '';
  }
}
