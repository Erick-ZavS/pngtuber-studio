import { EventEmitter } from 'node:events';
import { Client, GatewayIntentBits, ChannelType, Events } from 'discord.js';
import { joinVoiceChannel, VoiceConnectionStatus, entersState } from '@discordjs/voice';

const EMPTY_LEAVE_MS = 3 * 60 * 1000; // sale del canal si se queda solo 3 minutos

// Bot compartido (versión en internet): puede estar en un canal de voz por servidor de Discord.
// Eventos (todos con guildId primero):
//   'voice'    (guildId, { channelId, channelName, state })
//   'members'  (guildId, members[])
//   'speaking' (guildId, userId, bool)
//   'mute'     (guildId, userId, bool)
export class DiscordHub extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.ready = false;
    this.voice = new Map(); // guildId -> { connection, channelId, channelName, state, members: Map, speaking: Set, emptyTimer }
  }

  async login(token) {
    const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
    this.client = client;
    client.on(Events.Error, err => console.error('[discord]', err.message));
    client.on(Events.VoiceStateUpdate, (oldS, newS) => {
      const gid = newS.guild.id;
      const v = this.voice.get(gid);
      if (!v) return;
      if (newS.id === client.user.id) {
        if (!newS.channelId) this.leave(gid);
        else if (newS.channelId !== v.channelId) {
          v.channelId = newS.channelId;
          v.channelName = newS.channel?.name || '';
          this.emitVoice(gid);
          this.refreshMembers(gid);
        }
        return;
      }
      if (oldS.channelId === v.channelId || newS.channelId === v.channelId) this.refreshMembers(gid);
    });
    client.on(Events.GuildDelete, g => this.leave(g.id));
    await client.login(token);
    if (!client.isReady()) await new Promise(r => client.once(Events.ClientReady, r));
    this.ready = true;
    console.log(`[discord] Bot conectado como ${client.user.tag}`);
  }

  get botId() { return this.client?.user?.id || ''; }

  inviteUrl() {
    return this.botId ? `https://discord.com/oauth2/authorize?client_id=${this.botId}&scope=bot&permissions=1049600` : '';
  }

  hasGuild(id) { return !!this.client?.guilds.cache.has(id); }

  listChannels(guildIds) {
    if (!this.ready) return [];
    return this.client.guilds.cache
      .filter(g => guildIds.includes(g.id))
      .map(g => ({
        id: g.id,
        name: g.name,
        channels: g.channels.cache
          .filter(c => c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice)
          .sort((a, b) => a.rawPosition - b.rawPosition)
          .map(c => ({ id: c.id, name: c.name }))
      }));
  }

  voiceInfo(guildId) {
    const v = this.voice.get(guildId);
    if (!v) return { guildId, channelId: '', channelName: '', state: 'idle', members: [], speaking: [] };
    return { guildId, channelId: v.channelId, channelName: v.channelName, state: v.state, members: [...v.members.values()], speaking: [...v.speaking] };
  }

  emitVoice(gid) {
    const v = this.voice.get(gid);
    this.emit('voice', gid, v ? { channelId: v.channelId, channelName: v.channelName, state: v.state } : { channelId: '', channelName: '', state: 'idle' });
  }

  async join(guildId, channelId) {
    if (!this.ready) throw new Error('El bot no está conectado.');
    const guild = this.client.guilds.cache.get(guildId);
    const channel = guild?.channels.cache.get(channelId);
    if (!channel) throw new Error('Canal de voz no encontrado.');
    const cur = this.voice.get(guildId);
    if (cur?.channelId === channelId && cur.state === 'ready') return;
    this.leave(guildId);

    const connection = joinVoiceChannel({ channelId, guildId, adapterCreator: guild.voiceAdapterCreator, selfDeaf: false, selfMute: true });
    const v = { connection, channelId, channelName: channel.name, state: 'connecting', members: new Map(), speaking: new Set(), emptyTimer: null };
    this.voice.set(guildId, v);
    this.emitVoice(guildId);

    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5000)
        ]);
      } catch {
        if (this.voice.get(guildId)?.connection === connection) this.leave(guildId);
      }
    });
    connection.on('error', err => console.error('[discord voice]', err.message));
    connection.receiver.speaking.on('start', id => { v.speaking.add(id); this.emit('speaking', guildId, id, true); });
    connection.receiver.speaking.on('end', id => { v.speaking.delete(id); this.emit('speaking', guildId, id, false); });

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 20000);
    } catch {
      this.leave(guildId);
      throw new Error('No se pudo entrar al canal de voz (¿el bot tiene permiso "Conectar"?).');
    }
    v.state = 'ready';
    this.emitVoice(guildId);
    await this.refreshMembers(guildId);
  }

  leave(guildId) {
    const v = this.voice.get(guildId);
    if (!v) return;
    this.voice.delete(guildId);
    clearTimeout(v.emptyTimer);
    try { v.connection.destroy(); } catch { /* ya cerrada */ }
    for (const id of v.speaking) this.emit('speaking', guildId, id, false);
    this.emit('members', guildId, []);
    this.emitVoice(guildId);
  }

  async refreshMembers(guildId) {
    const v = this.voice.get(guildId);
    const guild = this.client?.guilds.cache.get(guildId);
    if (!v || !guild) return;
    const states = guild.voiceStates.cache.filter(s => s.channelId === v.channelId && s.id !== this.botId);
    const next = new Map();
    for (const s of states.values()) {
      const member = s.member || await guild.members.fetch(s.id).catch(() => null);
      const muted = !!(s.selfMute || s.serverMute || s.selfDeaf || s.serverDeaf);
      const prev = v.members.get(s.id);
      next.set(s.id, {
        id: s.id,
        name: member?.displayName || member?.user?.username || s.id,
        avatarUrl: member?.displayAvatarURL({ extension: 'png', size: 256 }) || '',
        muted
      });
      if (!prev || prev.muted !== muted) this.emit('mute', guildId, s.id, muted);
    }
    for (const id of v.members.keys()) {
      if (!next.has(id)) { v.speaking.delete(id); this.emit('speaking', guildId, id, false); }
    }
    v.members = next;
    this.emit('members', guildId, [...next.values()]);

    // Ahorro de recursos: si el canal se queda vacío, el bot se va solo.
    clearTimeout(v.emptyTimer);
    if (next.size === 0) v.emptyTimer = setTimeout(() => this.leave(guildId), EMPTY_LEAVE_MS);
  }
}
